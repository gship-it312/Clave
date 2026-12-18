import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  ANALYZER_VERSION,
  ANALYSIS_SCHEMA_VERSION,
  computePieceContentFingerprint,
  extractCompositionFeatures,
  validateCompositionFeatureExtraction,
} from '../src/compositionIntelligence/index.ts';
import { BUILTIN_REPERTOIRE, parseCustomNoteSequence } from '../src/data/repertoire.ts';
import type { NoteEvent, Piece } from '../src/types/music.ts';
import {
  SAMPLE_ABC_TEMPLATE,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_SEQUENCE_TEMPLATE,
  exportPieceAsJson,
  parseAbcNotation,
  parseCsvBeatSheet,
  parseMidiFile,
  parseMusicXml,
  parseScoreJson,
} from '../src/utils/scoreImporters.ts';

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

function buildNote(overrides: Partial<NoteEvent> & { id: string; midi: number; startBeat: number }): NoteEvent {
  return {
    durationBeats: 1,
    hand: overrides.midi >= 60 ? 'right' : 'left',
    ...overrides,
  };
}

function buildTestPiece(overrides: Partial<Piece> & { notes: NoteEvent[] }): Piece {
  const maxEnd = Math.max(
    4,
    ...overrides.notes.map((n) => n.startBeat + n.durationBeats)
  );
  return {
    id: 'test-piece',
    title: 'Test Study',
    composer: 'Fixture',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 96,
    totalBeats: maxEnd,
    description: 'Deterministic fixture piece.',
    ...overrides,
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

describe('Composition Intelligence Phase 1: Pure Foundation & Feature Extraction', () => {
  test('keeps src/compositionIntelligence free of React, UI components, and browser DOM globals', () => {
    const rootDir = path.resolve(process.cwd(), 'src/compositionIntelligence');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(rootDir);
    assert.ok(files.length >= 10);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(content),
        false,
        `Module ${path.relative(process.cwd(), file)} must not depend on React or UI components`
      );
      assert.equal(
        /\b(window|document)\./.test(content),
        false,
        `Module ${path.relative(process.cwd(), file)} must not depend on browser DOM globals`
      );
    }
  });

  test('runs deterministically without mutating any built-in repertoire Piece', () => {
    assert.equal(ANALYSIS_SCHEMA_VERSION, 1);
    assert.equal(ANALYZER_VERSION, '1.0.0');
    assert.ok(BUILTIN_REPERTOIRE.length >= 15);

    for (const original of BUILTIN_REPERTOIRE) {
      const cloned: Piece = JSON.parse(JSON.stringify(original));
      deepFreeze(cloned);

      const first = extractCompositionFeatures(cloned);
      const second = extractCompositionFeatures(cloned);

      assert.deepStrictEqual(first, second, `Expected deterministic output for ${original.id}`);
      assert.equal(first.context.pieceFingerprint, computePieceContentFingerprint(original));

      const validation = validateCompositionFeatureExtraction(first);
      assert.equal(
        validation.valid,
        true,
        `Validation errors for ${original.id}: ${validation.errors.join('; ')}`
      );
    }
  });

  test('supports pieces imported from MIDI, MusicXML, ABC, CSV, JSON, and custom sequence formats', () => {
    const midiTrack0: number[] = [
      // Track name: Piano Solo (no explicit RH/LH label -> pitch-fallback)
      0x00, 0xff, 0x03, 10, ...asciiBytes('Piano Solo'),
      0x00, 0x90, 64, 80,
      ...encodeVlq(480), 0x80, 64, 0,
      0x00, 0x90, 48, 70,
      ...encodeVlq(480), 0x80, 48, 0,
      0x00, 0xff, 0x2f, 0x00,
    ];
    const midiPiece = parseMidiFile(buildMidiBuffer({ format: 0, ppqn: 480, tracks: [midiTrack0] }), 'MIDI Fixture');

    const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>XML Mini Etude</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;
    const xmlPiece = parseMusicXml(musicXml);
    const abcPiece = parseAbcNotation(SAMPLE_ABC_TEMPLATE);
    const csvPiece = parseCsvBeatSheet(SAMPLE_CSV_TEMPLATE);
    const seqPiece = parseCustomNoteSequence('Custom Seq', SAMPLE_SEQUENCE_TEMPLATE, 96);
    const jsonPiece = parseScoreJson(exportPieceAsJson(csvPiece));

    const importedSamples: Array<{ kind: 'midi' | 'musicxml' | 'abc' | 'csv' | 'sequence' | 'json'; piece: Piece }> = [
      { kind: 'midi', piece: midiPiece },
      { kind: 'musicxml', piece: xmlPiece },
      { kind: 'abc', piece: abcPiece },
      { kind: 'csv', piece: csvPiece },
      { kind: 'sequence', piece: seqPiece },
      { kind: 'json', piece: jsonPiece },
    ];

    for (const sample of importedSamples) {
      const features = extractCompositionFeatures(sample.piece, { sourceKind: sample.kind });
      assert.equal(features.context.sourceKind, sample.kind);
      const validation = validateCompositionFeatureExtraction(features);
      assert.equal(
        validation.valid,
        true,
        `Validation failed for ${sample.kind}: ${validation.errors.join('; ')}`
      );
    }
  });

  test('upholds evidence honesty: absent pedal, missing fingerings, and MIDI ledger-line uncertainty', () => {
    const midiSingleTrack = parseMidiFile(
      buildMidiBuffer({
        format: 0,
        ppqn: 480,
        tracks: [
          [
            0x00, 0x90, 84, 80, // C6 (high MIDI pitch)
            ...encodeVlq(480), 0x80, 84, 0,
            0x00, 0x90, 36, 72, // C2 (low MIDI pitch)
            ...encodeVlq(480), 0x80, 36, 0,
            0x00, 0xff, 0x2f, 0x00,
          ],
        ],
      }),
      'Range Check MIDI'
    );

    const midiFeatures = extractCompositionFeatures(midiSingleTrack, { sourceKind: 'midi' });

    // 1. Missing pedal -> unknown, never "pedal unnecessary"
    assert.equal(midiFeatures.performanceMetadata.sustainPedalStatus, 'unknown');
    const pedalEv = midiFeatures.allEvidence.find((e) => e.featureId === 'sustain-pedal-usage');
    assert.ok(pedalEv);
    assert.equal(pedalEv.epistemicStatus, 'unknown');
    assert.equal(/unnecessary|no\s+pedal\s+required/i.test(pedalEv.explanation), false);

    // 2. Absent fingerings -> unknown
    assert.equal(midiFeatures.techniqueMovement.fingeringCoverageStatus, 'unknown');
    assert.equal(midiFeatures.techniqueMovement.fingeringTaggedNoteCount, 0);

    // 3. MIDI pitch range alone -> ledgerLineReadingStatus === 'unknown'
    assert.equal(midiFeatures.pitchReading.ledgerLineReadingStatus, 'unknown');
    const ledgerEv = midiFeatures.allEvidence.find((e) => e.featureId === 'pitch-ledger-line-demand');
    assert.ok(ledgerEv);
    assert.equal(ledgerEv.epistemicStatus, 'unknown');

    // 4. Low-confidence pitch-fallback MIDI degrades hand-specific & texture confidence
    assert.equal(midiFeatures.context.handProvenance.hasProvisionalAssignments, true);
    assert.equal(midiFeatures.context.handProvenance.effectiveConfidence, 'low');
    assert.equal(midiFeatures.textureCoordination.handSpecificConfidence, 'low');

    // 5. Explicit pedal metadata & fingerings flip statuses cleanly to measured
    const annotatedPiece = buildTestPiece({
      notes: [
        buildNote({ id: 'n1', midi: 60, startBeat: 0, hand: 'right', finger: 1 }),
        buildNote({ id: 'n2', midi: 64, startBeat: 1, hand: 'right', finger: 3 }),
      ],
    });
    const annotatedFeatures = extractCompositionFeatures(annotatedPiece, {
      sourceKind: 'musicxml',
      sourceMetadata: {
        hasExplicitPedalData: true,
        pedalEventCount: 3,
        hasClefLayout: true,
        explicitMeasureBoundaries: true,
      },
    });
    assert.equal(annotatedFeatures.performanceMetadata.sustainPedalStatus, 'measured');
    assert.equal(annotatedFeatures.techniqueMovement.fingeringCoverageStatus, 'measured');
    assert.equal(annotatedFeatures.techniqueMovement.fingeringTaggedNoteCount, 2);
    assert.equal(annotatedFeatures.context.measureBoundariesEstimated, false);
    assert.equal(validateCompositionFeatureExtraction(annotatedFeatures).valid, true);
  });

  test('preserves duplicate MIDI notes and records duplicate review provenance', () => {
    const dupPiece = buildTestPiece({
      id: 'midi-dup-study',
      notes: [
        buildNote({
          id: 'd1',
          midi: 60,
          startBeat: 0,
          hand: 'right',
          sourceTrackIndex: 0,
          handAssignmentSource: 'track-label',
          handAssignmentConfidence: 'high',
        }),
        buildNote({
          id: 'd2',
          midi: 60,
          startBeat: 0.02,
          hand: 'right',
          sourceTrackIndex: 1,
          handAssignmentSource: 'track-label',
          handAssignmentConfidence: 'high',
        }),
        buildNote({
          id: 'd3',
          midi: 67,
          startBeat: 1,
          hand: 'right',
          sourceTrackIndex: 0,
          handAssignmentSource: 'track-label',
          handAssignmentConfidence: 'high',
        }),
      ],
    });

    const features = extractCompositionFeatures(dupPiece, {
      sourceKind: 'midi',
      duplicateReviewChoice: 'keep-all',
    });

    assert.equal(features.context.notes.length, 3);
    assert.equal(features.context.duplicateProvenance.duplicateClusterCount, 1);
    assert.equal(features.context.duplicateProvenance.duplicateInvolvedNoteCount, 2);
    assert.equal(features.context.duplicateProvenance.reviewChoice, 'keep-all');
    assert.equal(features.context.duplicateProvenance.preservesAllOriginalNotes, true);
  });

  test('extracts harmony, Alberti/broken texture, rhythm meter, and local passage hotspots', () => {
    // 8-bar fixture: mm. 1-3 & 5-8 calm C major Alberti; m. 4 has dense chromatic chord + huge leap
    const notes: NoteEvent[] = [];
    let idx = 0;
    for (let bar = 0; bar < 8; bar++) {
      const barStart = bar * 4;
      if (bar === 3) {
        // Demanding bar 4 (1-indexed measure 4): rapid 16ths + chromatic tones + 14-semitone leap + 10-semitone LH chord
        notes.push(
          buildNote({ id: `r${idx++}`, midi: 60, startBeat: barStart, durationBeats: 0.25, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 61, startBeat: barStart + 0.25, durationBeats: 0.25, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 63, startBeat: barStart + 0.5, durationBeats: 0.25, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 66, startBeat: barStart + 0.75, durationBeats: 0.25, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 81, startBeat: barStart + 1.5, durationBeats: 0.5, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 62, startBeat: barStart + 2.5, durationBeats: 0.75, hand: 'right' }),
          buildNote({ id: `l${idx++}`, midi: 36, startBeat: barStart, durationBeats: 2, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 46, startBeat: barStart, durationBeats: 2, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 43, startBeat: barStart, durationBeats: 2, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 55, startBeat: barStart + 2, durationBeats: 2, hand: 'left' })
        );
      } else {
        // Simple Alberti bass C3-G3-E3-G3 + half-note C4 / E4 melody
        notes.push(
          buildNote({ id: `r${idx++}`, midi: 72, startBeat: barStart, durationBeats: 2, hand: 'right' }),
          buildNote({ id: `r${idx++}`, midi: 76, startBeat: barStart + 2, durationBeats: 2, hand: 'right' }),
          buildNote({ id: `l${idx++}`, midi: 48, startBeat: barStart, durationBeats: 1, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 55, startBeat: barStart + 1, durationBeats: 1, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 52, startBeat: barStart + 2, durationBeats: 1, hand: 'left' }),
          buildNote({ id: `l${idx++}`, midi: 55, startBeat: barStart + 3, durationBeats: 1, hand: 'left' })
        );
      }
    }

    const piece = buildTestPiece({
      id: 'hotspot-fixture',
      timeSignature: [4, 4],
      totalBeats: 32,
      notes,
    });

    const features = extractCompositionFeatures(piece, { sourceKind: 'clave-score' });

    assert.equal(features.rhythmMeter.meterFamily, 'duple');
    assert.ok(features.harmony.classifiedChordCount >= 1);
    assert.ok(features.textureCoordination.accompanimentPatterns.includes('alberti-or-broken-chord'));

    // Passage analyzer must highlight m. 4 as the top hotspot rather than flattening over 8 measures
    assert.ok(features.passages.hotspots.length >= 1);
    const topHotspot = features.passages.hotspots[0];
    assert.ok(
      topHotspot.startMeasure <= 4 && topHotspot.endMeasure >= 4,
      `Expected measure 4 in top hotspot, got mm. ${topHotspot.startMeasure}-${topHotspot.endMeasure}`
    );
    assert.equal(topHotspot.measureBoundariesEstimated, true);
    assert.equal(validateCompositionFeatureExtraction(features).valid, true);
  });
});
