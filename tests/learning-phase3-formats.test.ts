import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import {
  exportPieceAsMidi,
  exportPieceAsMusicXml,
  exportUniversalMusicDocumentJson,
  parseMidiFile,
  parseMusicXml,
  parseScoreJson,
  previewScoreImportFromFile,
  previewScoreImportFromText,
} from '../src/utils/scoreImporters';
import { extractMusicXmlFromMxl } from '../src/utils/mxlReader';
import { migrateMusicDocument } from '../src/musicModel';
import { zipSync, strToU8 } from 'fflate';

describe('Phase 3: Formats, Exporters, Import Preview & Loss/Warning Reports', () => {
  it('round-trips built-in repertoire pieces through MusicXML export -> parseMusicXml', () => {
    const samplePieces = [
      BUILTIN_REPERTOIRE[0], // C Major scale (both hands)
      ...BUILTIN_REPERTOIRE.filter((p) => p.sharpsOrFlats !== 0 || p.timeSignature[0] !== 4).slice(0, 3),
    ];

    for (const piece of samplePieces) {
      const xml = exportPieceAsMusicXml(piece);
      assert.match(xml, /<score-partwise version="3\.1">/);
      assert.match(xml, /<software>Clave<\/software>/);

      const reimported = parseMusicXml(xml, piece.title);
      assert.equal(reimported.title, piece.title, `Title mismatch for ${piece.id}`);
      assert.equal(reimported.sharpsOrFlats, piece.sharpsOrFlats, `Key fifths mismatch for ${piece.id}`);
      assert.deepEqual(reimported.timeSignature, piece.timeSignature, `Meter mismatch for ${piece.id}`);
      assert.equal(reimported.defaultTempo, piece.defaultTempo, `Tempo mismatch for ${piece.id}`);
      assert.equal(reimported.notes.length, piece.notes.length, `Note count mismatch for ${piece.id}`);

      const origSorted = [...piece.notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
      const impSorted = [...reimported.notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
      for (let i = 0; i < origSorted.length; i++) {
        assert.equal(impSorted[i].midi, origSorted[i].midi, `MIDI mismatch on note ${i} of ${piece.id}`);
        assert.ok(
          Math.abs(impSorted[i].startBeat - origSorted[i].startBeat) < 0.01,
          `Onset mismatch on note ${i} of ${piece.id}: ${impSorted[i].startBeat} vs ${origSorted[i].startBeat}`
        );
      }
    }
  });

  it('round-trips built-in repertoire pieces through Standard MIDI (SMF Format 1) export -> parseMidiFile', () => {
    const piece = BUILTIN_REPERTOIRE[0];
    const midiBytes = exportPieceAsMidi(piece);
    assert.equal(midiBytes[0], 0x4d); // 'M'
    assert.equal(midiBytes[1], 0x54); // 'T'
    assert.equal(midiBytes[2], 0x68); // 'h'
    assert.equal(midiBytes[3], 0x64); // 'd'

    const arrayBuffer = midiBytes.buffer.slice(
      midiBytes.byteOffset,
      midiBytes.byteOffset + midiBytes.byteLength
    ) as ArrayBuffer;
    const reimported = parseMidiFile(arrayBuffer, piece.title);

    assert.equal(reimported.title, piece.title);
    assert.equal(reimported.sharpsOrFlats, piece.sharpsOrFlats);
    assert.deepEqual(reimported.timeSignature, piece.timeSignature);
    assert.equal(reimported.defaultTempo, piece.defaultTempo);
    assert.equal(reimported.notes.length, piece.notes.length);

    const origSorted = [...piece.notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi || a.hand.localeCompare(b.hand));
    const impSorted = [...reimported.notes].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi || a.hand.localeCompare(b.hand));
    for (let i = 0; i < origSorted.length; i++) {
      assert.equal(impSorted[i].midi, origSorted[i].midi);
      assert.equal(impSorted[i].hand, origSorted[i].hand);
      assert.ok(Math.abs(impSorted[i].startBeat - origSorted[i].startBeat) < 0.01);
      assert.ok(Math.abs(impSorted[i].durationBeats - origSorted[i].durationBeats) < 0.01);
    }
  });

  it('exports and re-imports canonical Universal Music Document v1 JSON losslessly', () => {
    const piece = BUILTIN_REPERTOIRE[0];
    const json = exportUniversalMusicDocumentJson(piece);
    const parsedDoc = migrateMusicDocument(JSON.parse(json));
    assert.equal(parsedDoc.ok, true);
    assert.equal(parsedDoc.migratedFrom, 'umd-v1');

    const reimportedPiece = parseScoreJson(json, 'Fallback');
    assert.equal(reimportedPiece.title, piece.title);
    assert.equal(reimportedPiece.notes.length, piece.notes.length);

    const report = previewScoreImportFromText({ text: json, format: 'json' });
    assert.equal(report.format, 'json');
    assert.ok(report.warnings.some((w) => w.code === 'umd-json-imported'));
  });

  it('emits actionable loss and warning reports for MusicXML, ABC, and MIDI previews', async () => {
    const richXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>
      </attributes>
      <barline location="left"><repeat direction="forward"/></barline>
      <direction><direction-type><dynamics><mf/></dynamics></direction-type><sound tempo="100"/></direction>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>1</duration>
        <type>quarter</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>
        <tie type="start"/>
        <lyric><text>La</text></lyric>
      </note>
      <barline location="right"><repeat direction="backward"/></barline>
    </measure>
    <measure number="2">
      <attributes>
        <time><beats>3</beats><beat-type>4</beat-type></time>
        <key><fifths>2</fifths></key>
      </attributes>
      <direction><sound tempo="80"/></direction>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>3</duration><type>half</type></note>
    </measure>
  </part>
</score-partwise>`;

    const xmlReport = previewScoreImportFromText({ text: richXml, format: 'musicxml' });
    const xmlCodes = new Set(xmlReport.warnings.map((w) => w.code));
    assert.ok(xmlCodes.has('mid-piece-meter'));
    assert.ok(xmlCodes.has('mid-piece-key'));
    assert.ok(xmlCodes.has('mid-piece-tempo'));
    assert.ok(xmlCodes.has('repeats-not-expanded'));
    assert.ok(xmlCodes.has('tuplets-simplified'));
    assert.ok(xmlCodes.has('expressions-not-played'));
    assert.ok(xmlCodes.has('ties-or-slurs'));
    assert.ok(xmlCodes.has('transposing-part'));

    const abcText = `X:1
T:Repeat Study
M:4/4
L:1/4
Q:1/4=100
K:C
|: (3CDE F G | [M:3/4] ~A B c :|`;
    const abcReport = previewScoreImportFromText({ text: abcText, format: 'abc' });
    const abcCodes = new Set(abcReport.warnings.map((w) => w.code));
    assert.ok(abcCodes.has('repeats-not-expanded'));
    assert.ok(abcCodes.has('tuplets-simplified'));
    assert.ok(abcCodes.has('mid-piece-meter'));
    assert.ok(abcCodes.has('expressions-not-played'));

    // Compressed MXL preview
    const mxlBytes = zipSync({
      'META-INF/container.xml': strToU8(
        `<container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>`
      ),
      'score.musicxml': strToU8(exportPieceAsMusicXml(BUILTIN_REPERTOIRE[0])),
    });
    const mxlFile = new File([mxlBytes.buffer.slice(mxlBytes.byteOffset, mxlBytes.byteOffset + mxlBytes.byteLength) as ArrayBuffer], 'scale.mxl', {
      type: 'application/vnd.recordare.musicxml',
    });
    const mxlReport = await previewScoreImportFromFile(mxlFile);
    assert.equal(mxlReport.format, 'mxl');
    assert.ok(mxlReport.warnings.some((w) => w.code === 'mxl-compressed'));
    assert.equal(mxlReport.noteCount, BUILTIN_REPERTOIRE[0].notes.length);
  });

  it('rejects unsafe path-traversal .mxl archives cleanly', () => {
    const evilMxl = zipSync({
      'META-INF/container.xml': strToU8(
        `<container><rootfiles><rootfile full-path="../secret.xml"/></rootfiles></container>`
      ),
      '../secret.xml': strToU8(`<score-partwise/>`),
    });
    const buf = evilMxl.buffer.slice(evilMxl.byteOffset, evilMxl.byteOffset + evilMxl.byteLength) as ArrayBuffer;
    assert.throws(() => extractMusicXmlFromMxl(buf), /does not contain a MusicXML score/i);
  });
});
