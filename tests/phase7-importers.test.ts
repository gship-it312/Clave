import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_TEXT_LENGTH,
  SAMPLE_ABC_TEMPLATE,
  SAMPLE_CSV_TEMPLATE,
  detectTextFormat,
  exportPieceAsCsv,
  exportPieceAsJson,
  importScoreFromFile,
  importScoreFromText,
  parseAbcNotation,
  parseCsvBeatSheet,
  parseMidiFile,
  parseMusicXml,
  parseScoreJson,
} from '../src/utils/scoreImporters.ts';
import { parseCustomNoteSequence } from '../src/data/repertoire.ts';

function encodeVlq(value: number): number[] {
  const bytes: number[] = [];
  let v = value & 0x7f;
  bytes.unshift(v);
  let rem = value >>> 7;
  while (rem > 0) {
    v = (rem & 0x7f) | 0x80;
    bytes.unshift(v);
    rem >>>= 7;
  }
  return bytes;
}

function asciiBytes(str: string): number[] {
  return Array.from(str, (ch) => ch.charCodeAt(0));
}

function uint32BE(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16BE(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function buildMidiBuffer(params: {
  format: number;
  ppqn: number;
  tracks: number[][];
}): ArrayBuffer {
  const bytes: number[] = [
    ...asciiBytes('MThd'),
    ...uint32BE(6),
    ...uint16BE(params.format),
    ...uint16BE(params.tracks.length),
    ...uint16BE(params.ppqn),
  ];

  for (const trackBody of params.tracks) {
    bytes.push(...asciiBytes('MTrk'), ...uint32BE(trackBody.length), ...trackBody);
  }

  return new Uint8Array(bytes).buffer;
}

describe('Phase 7: CSV / TSV beat sheet & JSON score importers', () => {
  it('parses CSV metadata, chords, rests, named durations, TSV rows, and round-trips CSV export', () => {
    const piece = parseCsvBeatSheet(SAMPLE_CSV_TEMPLATE);
    assert.equal(piece.title, 'Pachelbel Canon Cadence (Beat Sheet)');
    assert.equal(piece.composer, 'Community Arrangement');
    assert.equal(piece.keySignature, 'C Major');
    assert.deepEqual(piece.timeSignature, [4, 4]);
    assert.equal(piece.defaultTempo, 76);
    assert.ok(piece.notes.length > 10);

    const exportedCsv = exportPieceAsCsv(piece);
    const reimported = parseCsvBeatSheet(exportedCsv);
    assert.equal(reimported.notes.length, piece.notes.length);
    assert.equal(reimported.defaultTempo, piece.defaultTempo);
    assert.deepEqual(reimported.timeSignature, piece.timeSignature);
    assert.deepEqual(
      reimported.notes.map((n) => [n.midi, n.startBeat, n.durationBeats, n.hand, n.finger]),
      piece.notes.map((n) => [n.midi, n.startBeat, n.durationBeats, n.hand, n.finger])
    );

    const tsv = [
      '# time: 3/4',
      '# tempo: 90',
      'measure\tbeat\thand\tnote\tduration\tfinger',
      '1\t1\trh\tC4+E4\thalf\t1',
      '1\t3\trh\trest\tquarter\t',
      '2\t1\tlh\tC3\tdotted-half\t5',
    ].join('\n');
    const tsvPiece = parseCsvBeatSheet(tsv, 'TSV Test');
    assert.deepEqual(tsvPiece.timeSignature, [3, 4]);
    assert.equal(tsvPiece.notes.length, 3);
    assert.equal(tsvPiece.notes[0].durationBeats, 2);
    assert.equal(tsvPiece.notes[2].startBeat, 3);
    assert.equal(tsvPiece.notes[2].durationBeats, 3);
    assert.equal(tsvPiece.notes[2].hand, 'left');

    assert.throws(() => parseCsvBeatSheet('foo,bar,baz\n1,2,3'), /note.*pitch/i);
  });

  it('parses Clave JSON formats and rejects malformed or NaN note entries cleanly', () => {
    const wrapped = exportPieceAsJson(parseCsvBeatSheet(SAMPLE_CSV_TEMPLATE));
    const parsedWrapped = parseScoreJson(wrapped);
    assert.equal(parsedWrapped.title, 'Pachelbel Canon Cadence (Beat Sheet)');

    const nestedPieceJson = JSON.stringify({
      piece: {
        title: 'Nested Piece',
        timeSignature: [6, 8],
        defaultTempo: 108,
        notes: [
          { note: 'C4', startBeat: 0, durationBeats: 0.5, hand: 'right', finger: 1 },
          { note: 'G3', startBeat: 0.5, durationBeats: 0.5, hand: 'left', finger: 5 },
          // Malformed entries that must be filtered out without producing NaN
          { midi: 64, startBeat: 'bad', durationBeats: 1 },
          { midi: 64, startBeat: -1, durationBeats: 1 },
          { midi: 64, startBeat: 1, durationBeats: 0 },
          { midi: 10, startBeat: 1, durationBeats: 1 }, // below A0 (21)
        ],
      },
    });
    const parsedNested = parseScoreJson(nestedPieceJson);
    assert.equal(parsedNested.title, 'Nested Piece');
    assert.deepEqual(parsedNested.timeSignature, [6, 8]);
    assert.equal(parsedNested.defaultTempo, 108);
    assert.equal(parsedNested.notes.length, 2);
    assert.ok(parsedNested.notes.every((n) => Number.isFinite(n.startBeat) && Number.isFinite(n.durationBeats)));

    const rawArrayJson = JSON.stringify([
      { midi: 60, startBeat: 0, durationBeats: 1 },
      { midi: 64, startBeat: 1, durationBeats: 1 },
    ]);
    const parsedArray = parseScoreJson(rawArrayJson, 'Raw Array');
    assert.equal(parsedArray.title, 'Raw Array');
    assert.equal(parsedArray.notes.length, 2);

    assert.throws(() => parseScoreJson('{bad json'), /Invalid JSON/i);
    assert.throws(() => parseScoreJson('{"title":"No Notes"}'), /notes/i);
  });
});

describe('Phase 7: Standard MIDI File (SMF) binary parser', () => {
  it('parses Format 1 multi-track MIDI, preserves earliest meta events, excludes percussion, and assigns hands', () => {
    const ppqn = 480;
    // Track 0: tempo 120 BPM at tick 0 (500_000 us), later tempo 60 BPM at tick 960, time sig 3/4, key sig D major (+2)
    const metaTrack: number[] = [
      ...encodeVlq(0), 0xff, 0x03, 10, ...asciiBytes('Test Title'),
      ...encodeVlq(0), 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // 500000 us = 120 BPM
      ...encodeVlq(0), 0xff, 0x58, 0x04, 3, 2, 24, 8, // 3/4
      ...encodeVlq(0), 0xff, 0x59, 0x02, 2, 0, // D Major
      ...encodeVlq(960), 0xff, 0x51, 0x03, 0x0f, 0x42, 0x40, // 1000000 us = 60 BPM later (must not overwrite opening tempo)
      ...encodeVlq(0), 0xff, 0x2f, 0x00,
    ];

    // Track 1 (RH): C4 quarter note via vel=0 NoteOff, plus percussion ch 9 note ignored
    const rhTrack: number[] = [
      ...encodeVlq(0), 0xff, 0x03, 10, ...asciiBytes('Right Hand'),
      ...encodeVlq(0), 0x90, 60, 96, // C4 On
      ...encodeVlq(0), 0x99, 36, 100, // Percussion ch 9 On (ignored)
      ...encodeVlq(480), 0x90, 60, 0, // C4 Off via vel=0
      ...encodeVlq(0), 0x89, 36, 0, // Percussion ch 9 Off
      ...encodeVlq(0), 0xff, 0x2f, 0x00,
    ];

    // Track 2 (LH): C3 half note + hanging E3 note
    const lhTrack: number[] = [
      ...encodeVlq(0), 0xff, 0x03, 9, ...asciiBytes('Left Hand'),
      ...encodeVlq(0), 0x91, 48, 80, // C3 On
      ...encodeVlq(960), 0x81, 48, 0, // C3 Off
      ...encodeVlq(0), 0x91, 52, 75, // E3 On (left unclosed to test clean hanging closure)
      ...encodeVlq(0), 0xff, 0x2f, 0x00,
    ];

    const buf = buildMidiBuffer({
      format: 1,
      ppqn,
      tracks: [metaTrack, rhTrack, lhTrack],
    });

    const piece = parseMidiFile(buf);
    assert.equal(piece.title, 'Test Title');
    assert.equal(piece.defaultTempo, 120);
    assert.deepEqual(piece.timeSignature, [3, 4]);
    assert.equal(piece.keySignature, 'D Major');
    assert.equal(piece.sharpsOrFlats, 2);
    assert.equal(piece.notes.length, 3);

    const c3 = piece.notes.find((n) => n.midi === 48)!;
    const e3 = piece.notes.find((n) => n.midi === 52)!;
    const c4 = piece.notes.find((n) => n.midi === 60)!;
    assert.equal(c3.hand, 'left');
    assert.equal(c3.durationBeats, 2);
    assert.equal(e3.hand, 'left');
    assert.equal(e3.startBeat, 2);
    assert.equal(e3.durationBeats, 0.5);
    assert.equal(c4.hand, 'right');
    assert.equal(c4.durationBeats, 1);
  });

  it('handles truncated track events safely without phantom C-1 notes and rejects corrupt MIDI headers', () => {
    // Valid Format 0 track containing one valid C4 note followed by a truncated NoteOn with missing data byte
    const truncatedTrack: number[] = [
      ...encodeVlq(0), 0x90, 60, 90,
      ...encodeVlq(480), 0x80, 60, 0,
      ...encodeVlq(120), 0x90, // truncated! missing midi & vel
    ];
    const validWithTruncatedTail = buildMidiBuffer({
      format: 0,
      ppqn: 480,
      tracks: [truncatedTrack],
    });
    const piece = parseMidiFile(validWithTruncatedTail, 'Truncated Tail');
    assert.equal(piece.notes.length, 1);
    assert.equal(piece.notes[0].midi, 60);

    // Invalid header tag
    assert.throws(() => parseMidiFile(new Uint8Array(asciiBytes('RIFF0000123456')).buffer), /MThd/i);

    // Format 2 rejected
    const fmt2 = buildMidiBuffer({ format: 2, ppqn: 480, tracks: [[0x00, 0xff, 0x2f, 0x00]] });
    assert.throws(() => parseMidiFile(fmt2), /Format 2/i);

    // SMPTE division rejected
    const smpte = buildMidiBuffer({ format: 0, ppqn: 0xe728, tracks: [[0x00, 0xff, 0x2f, 0x00]] });
    assert.throws(() => parseMidiFile(smpte), /SMPTE/i);

    // headerLen < 6 rejected
    const badLen = new Uint8Array([
      ...asciiBytes('MThd'),
      ...uint32BE(4),
      ...uint16BE(0),
      ...uint16BE(1),
      ...uint16BE(480),
    ]).buffer;
    assert.throws(() => parseMidiFile(badLen), /header/i);

    // Zero tracks rejected
    const zeroTracks = buildMidiBuffer({ format: 0, ppqn: 480, tracks: [] });
    assert.throws(() => parseMidiFile(zeroTracks), /track count/i);
  });
});

describe('Phase 7: MusicXML parser & multi-part synchronization', () => {
  it('parses multi-part score-partwise XML without cross-part meter leakage or measure drift', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Two-Part Sync Study</work-title></work>
  <identification><creator type="composer">Test Composer</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>RH</part-name></score-part>
    <score-part id="P2"><part-name>LH</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><sound tempo="100"/></direction>
      <note><grace/><pitch><step>F</step><octave>5</octave></pitch></note>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>2</duration>
        <tie type="start"/>
        <notations><technical><fingering>1</fingering></technical></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>B</step><octave>4</octave></pitch>
        <duration>2</duration>
      </note>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>2</duration>
        <tie type="stop"/>
      </note>
      <note><rest/><duration>4</duration></note>
    </measure>
    <measure number="2">
      <attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <note>
        <pitch><step>F</step><alter>1</alter><octave>4</octave></pitch>
        <duration>6</duration>
      </note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>2</divisions></attributes>
      <note><rest measure="yes"/></note>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>D</step><octave>3</octave></pitch>
        <duration>4</duration>
      </note>
      <backup><duration>2</duration></backup>
      <forward><duration>2</duration></forward>
      <note>
        <pitch><step>A</step><octave>3</octave></pitch>
        <duration>2</duration>
      </note>
    </measure>
  </part>
</score-partwise>`;

    const piece = parseMusicXml(xml);
    assert.equal(piece.title, 'Two-Part Sync Study');
    assert.equal(piece.composer, 'Test Composer');
    assert.equal(piece.keySignature, 'G Major');
    assert.equal(piece.sharpsOrFlats, 1);
    assert.deepEqual(piece.timeSignature, [4, 4]); // P1 bar 2 change to 3/4 does not clobber initial 4/4
    assert.equal(piece.defaultTempo, 100);

    // G4 tied across beat 0..2 should merge into 1 note of durationBeats = 2, plus chord B4 (dur 1)
    const g4 = piece.notes.find((n) => n.midi === 67 && n.hand === 'right')!;
    assert.equal(g4.startBeat, 0);
    assert.equal(g4.durationBeats, 2);
    assert.equal(g4.finger, 1);

    const b4 = piece.notes.find((n) => n.midi === 71 && n.hand === 'right')!;
    assert.equal(b4.startBeat, 0);
    assert.equal(b4.durationBeats, 1);

    // Measure 2 starts at beat 4 in BOTH P1 and P2 even though P2 Measure 1 only had <rest measure="yes"/>
    const fSharp4 = piece.notes.find((n) => n.midi === 66)!;
    assert.equal(fSharp4.startBeat, 4);
    assert.equal(fSharp4.durationBeats, 3);

    const d3 = piece.notes.find((n) => n.midi === 50)!;
    assert.equal(d3.hand, 'left');
    assert.equal(d3.startBeat, 4);
    assert.equal(d3.durationBeats, 2);

    const a3 = piece.notes.find((n) => n.midi === 57)!;
    assert.equal(a3.hand, 'left');
    assert.equal(a3.startBeat, 6);
    assert.equal(a3.durationBeats, 1);
  });

  it('rejects timewise MusicXML and malformed XML syntax', () => {
    assert.throws(
      () => parseMusicXml('<score-timewise><measure/></score-timewise>'),
      /timewise/i
    );
    assert.throws(
      () => parseMusicXml('<score-partwise><part id="P1"><measure></score-partwise>'),
      /Invalid XML/i
    );
  });
});

describe('Phase 7: ABC notation, custom sequence, auto-detect & file bounds', () => {
  it('parses ABC headers, voices, bar accidentals, ties, chords, tuplets & inline directives', () => {
    const samplePiece = parseAbcNotation(SAMPLE_ABC_TEMPLATE);
    assert.equal(samplePiece.title, 'Minuet in G (Opening)');
    assert.equal(samplePiece.keySignature, 'G Major');
    assert.deepEqual(samplePiece.timeSignature, [3, 4]);
    assert.equal(samplePiece.defaultTempo, 96);
    assert.ok(samplePiece.notes.some((n) => n.hand === 'right'));
    assert.ok(samplePiece.notes.some((n) => n.hand === 'left'));

    const abc = [
      'X:1',
      'T:Inline & Tuplet Test',
      'M:4/4',
      'L:1/8',
      'K:C',
      '^F F | F2- F2 | (3CDE [L:1/4] [CEG] | [M:3/8] c d e |',
    ].join('\n');
    const piece = parseAbcNotation(abc);
    // Bar 1: ^F4 (66) + carried F#4 (66)
    assert.equal(piece.notes[0].midi, 66);
    assert.equal(piece.notes[1].midi, 66);
    // Bar 2: F4 (65) tied 1 + 1 = 2 beats
    assert.equal(piece.notes[2].midi, 65);
    assert.equal(piece.notes[2].durationBeats, 2);
    // Bar 3: triplet (3CDE -> each 0.5 * 2/3 = 0.333 beats
    assert.ok(Math.abs(piece.notes[3].durationBeats - 0.333) <= 0.002);
    assert.ok(Math.abs(piece.notes[4].durationBeats - 0.333) <= 0.002);
    assert.ok(Math.abs(piece.notes[5].durationBeats - 0.333) <= 0.002);
    // [L:1/4] chord [CEG] -> 1 beat each
    assert.equal(piece.notes[6].durationBeats, 1);
    assert.equal(piece.notes[7].durationBeats, 1);
    assert.equal(piece.notes[8].durationBeats, 1);
  });

  it('parses custom sequence rests/chords, enforces 88-key range, detects formats, and validates size limits', async () => {
    const seq = parseCustomNoteSequence('Seq Test', 'C4:1, R:1, C3:2+E4:2+G4:2, C9:1', 300);
    assert.equal(seq.defaultTempo, 220); // clamped
    assert.equal(seq.notes.length, 4); // rest & out-of-range C9 excluded
    assert.equal(seq.notes[0].startBeat, 0);
    assert.equal(seq.notes[1].startBeat, 2); // shifted past 1-beat rest

    assert.equal(detectTextFormat(SAMPLE_CSV_TEMPLATE), 'csv');
    assert.equal(detectTextFormat(SAMPLE_ABC_TEMPLATE), 'abc');
    assert.equal(detectTextFormat('[{"midi":60}]'), 'json');
    assert.equal(detectTextFormat('<score-partwise><part/></score-partwise>'), 'musicxml');
    assert.equal(detectTextFormat('C4:1, E4:1, G4:1'), 'sequence');

    const viaAuto = importScoreFromText({
      title: 'Override Title',
      composer: 'Override Composer',
      tempoBpm: 105,
      text: 'C4:1, E4:1, G4:1',
    });
    assert.equal(viaAuto.title, 'Override Title');
    assert.equal(viaAuto.composer, 'Override Composer');
    assert.equal(viaAuto.defaultTempo, 105);

    const oversizedText = 'C'.repeat(MAX_IMPORT_TEXT_LENGTH + 1);
    assert.throws(() => importScoreFromText({ text: oversizedText }), /limit/i);
    assert.throws(() => importScoreFromText({ text: '   ' }), /empty/i);

    const emptyFile = new File([], 'empty.csv', { type: 'text/csv' });
    await assert.rejects(() => importScoreFromFile(emptyFile), /empty/i);

    const oversizedFile = {
      name: 'huge.mid',
      size: MAX_IMPORT_FILE_BYTES + 1,
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => '',
    } as unknown as File;
    await assert.rejects(() => importScoreFromFile(oversizedFile), /5 MB/i);

    const csvFile = new File([SAMPLE_CSV_TEMPLATE], 'pachelbel_study.csv', { type: 'text/csv' });
    const importedFilePiece = await importScoreFromFile(csvFile);
    assert.equal(importedFilePiece.title, 'Pachelbel Canon Cadence (Beat Sheet)');
  });
});
