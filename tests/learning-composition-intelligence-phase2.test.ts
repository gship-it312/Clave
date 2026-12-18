import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  ANALYZER_VERSION,
  DIFFICULTY_MODEL_VERSION,
  SKILL_MAPPING_VERSION,
  analyzeComposition,
  validateCompositionAnalysis,
} from '../src/compositionIntelligence/index.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { isKnownSkillId } from '../src/learning/skillCatalog.ts';
import type { NoteEvent, Piece } from '../src/types/music.ts';
import { parseMidiFile } from '../src/utils/scoreImporters.ts';

function encodeVlq(val: number): number[] {
  const out = [val & 0x7f];
  let rem = val >>> 7;
  while (rem > 0) {
    out.unshift((rem & 0x7f) | 0x80);
    rem >>>= 7;
  }
  return out;
}

function buildMidiBytes(options: { includeTempoEvent?: boolean; tempoUsecPerBeat?: number }): ArrayBuffer {
  const trackBytes: number[] = [];
  if (options.includeTempoEvent) {
    const uspb = options.tempoUsecPerBeat ?? 400_000; // 150 BPM
    trackBytes.push(0x00, 0xff, 0x51, 0x03, (uspb >>> 16) & 0xff, (uspb >>> 8) & 0xff, uspb & 0xff);
  }
  // 8 sixteenth notes (ticks = 120 at TPQ 480 -> 0.25 beat each) across two hands
  const midis = [64, 67, 72, 67, 64, 67, 72, 67];
  for (let i = 0; i < midis.length; i++) {
    trackBytes.push(
      ...(i === 0 ? [0x00] : [0x00]),
      0x90,
      midis[i],
      88,
      ...encodeVlq(120),
      0x80,
      midis[i],
      0
    );
  }
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);
  const len = trackBytes.length;
  const bytes = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b,
    (len >>> 24) & 0xff,
    (len >>> 16) & 0xff,
    (len >>> 8) & 0xff,
    len & 0xff,
    ...trackBytes,
  ]);
  return bytes.buffer;
}

function note(
  id: string,
  midi: number,
  startBeat: number,
  durationBeats = 1,
  hand: 'right' | 'left' = midi >= 60 ? 'right' : 'left',
  extra: Partial<NoteEvent> = {}
): NoteEvent {
  return { id, midi, startBeat, durationBeats, hand, ...extra };
}

function makePiece(overrides: Partial<Piece> & { notes: NoteEvent[] }): Piece {
  const maxEnd = Math.max(4, ...overrides.notes.map((n) => n.startBeat + n.durationBeats));
  return {
    id: 'benchmark-fixture',
    title: 'Benchmark Study',
    composer: 'Test Suite',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 88,
    totalBeats: maxEnd,
    description: 'Deterministic Phase 2 benchmark piece.',
    ...overrides,
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const val of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(val);
    }
  }
  return obj;
}

describe('Composition Intelligence Phase 2: Skill Mapping, Difficulty & Explainability', () => {
  test('maps all built-in repertoire pieces cleanly to valid Skill Catalog IDs without mutating Piece', () => {
    assert.equal(ANALYZER_VERSION, '1.0.0');
    assert.equal(SKILL_MAPPING_VERSION, '1.0.0');
    assert.equal(DIFFICULTY_MODEL_VERSION, '1.0.0');

    for (const original of BUILTIN_REPERTOIRE) {
      const frozen: Piece = deepFreeze(JSON.parse(JSON.stringify(original)));
      const first = analyzeComposition(frozen);
      const second = analyzeComposition(frozen);

      assert.deepStrictEqual(first, second, `Non-deterministic analysis on ${original.id}`);
      assert.equal(frozen.difficulty, original.difficulty);

      const validation = validateCompositionAnalysis(first);
      assert.equal(
        validation.valid,
        true,
        `Analysis validation failed on ${original.id}: ${validation.errors.join('; ')}`
      );

      for (const req of first.skillRequirements) {
        assert.equal(isKnownSkillId(req.skillId), true, `Unknown skill ID ${req.skillId}`);
      }
      assert.equal(first.dimensions.length, 7);
    }
  });

  test('ranks built-in pedagogical progression sensibly from Foundational etudes to classical repertoire', () => {
    const byId = new Map(BUILTIN_REPERTOIRE.map((p) => [p.id, p]));

    const l1 = analyzeComposition(byId.get('etude-l1-landmarks-pulse')!);
    const l3 = analyzeComposition(byId.get('etude-l3-two-hand-study')!);
    const bach = analyzeComposition(byId.get('bach-prelude-c')!);
    const mozart = analyzeComposition(byId.get('mozart-k545')!);
    const satie = analyzeComposition(byId.get('satie-gymnopedie-1')!);
    const scaleA = analyzeComposition(byId.get('scale-a-harmonic-minor')!);

    assert.equal(l1.overallDifficulty, 'Foundational');
    assert.ok(
      l1.overallDifficultyScore < l3.overallDifficultyScore,
      `Expected L1 (${l1.overallDifficultyScore}) < L3 (${l3.overallDifficultyScore})`
    );
    assert.ok(
      l3.overallDifficultyScore < bach.overallDifficultyScore,
      `Expected L3 (${l3.overallDifficultyScore}) < Bach Prelude (${bach.overallDifficultyScore})`
    );
    assert.ok(
      l3.overallDifficultyScore < mozart.overallDifficultyScore,
      `Expected L3 (${l3.overallDifficultyScore}) < Mozart K.545 (${mozart.overallDifficultyScore})`
    );

    assert.ok(bach.skillRequirements.some((r) => r.skillId === 'arpeggio-alberti-patterns'));
    assert.ok(bach.skillRequirements.some((r) => r.skillId === 'chord-progressions-diatonic'));
    assert.ok(mozart.skillRequirements.some((r) => r.skillId === 'arpeggio-alberti-patterns'));
    assert.ok(mozart.skillRequirements.some((r) => r.skillId === 'scale-major-crossover'));
    assert.ok(satie.skillRequirements.some((r) => r.skillId === 'rhythm-triple-meter-3-4'));
    assert.ok(scaleA.skillRequirements.some((r) => r.skillId === 'scale-harmonic-minor'));
  });

  test('covers benchmark genres: block chords, syncopation, counterpoint, and compound 6/8 catalog gaps', () => {
    // 1. Block chords with root & inverted triads
    const blockChordsPiece = makePiece({
      id: 'bench-block-chords',
      notes: [
        // C root
        note('c1', 60, 0, 2, 'right'), note('c2', 64, 0, 2, 'right'), note('c3', 67, 0, 2, 'right'), note('b1', 48, 0, 2, 'left'),
        // F/A 1st inv
        note('c4', 60, 2, 2, 'right'), note('c5', 65, 2, 2, 'right'), note('c6', 69, 2, 2, 'right'), note('b2', 45, 2, 2, 'left'),
        // G/B 1st inv
        note('c7', 62, 4, 2, 'right'), note('c8', 67, 4, 2, 'right'), note('c9', 71, 4, 2, 'right'), note('b3', 47, 4, 2, 'left'),
        // C/G 2nd inv
        note('c10', 60, 6, 2, 'right'), note('c11', 64, 6, 2, 'right'), note('c12', 67, 6, 2, 'right'), note('b4', 43, 6, 2, 'left'),
      ],
    });
    const chordsAnalysis = analyzeComposition(blockChordsPiece);
    assert.ok(chordsAnalysis.skillRequirements.some((r) => r.skillId === 'triads-major-minor-root'));
    assert.ok(chordsAnalysis.skillRequirements.some((r) => r.skillId === 'triad-inversions-voice-leading'));
    assert.equal(validateCompositionAnalysis(chordsAnalysis).valid, true);

    // 2. Syncopated dotted melody + bass
    const syncopatedPiece = makePiece({
      id: 'bench-syncopation',
      notes: [
        note('s1', 64, 0.5, 1.5, 'right'), note('s2', 67, 2.5, 1.5, 'right'),
        note('s3', 65, 4.5, 1.5, 'right'), note('s4', 64, 6.5, 1.5, 'right'),
        note('s5', 62, 8.5, 1.5, 'right'), note('s6', 60, 10.5, 1.5, 'right'),
        note('l1', 48, 0, 4, 'left'), note('l2', 53, 4, 4, 'left'), note('l3', 43, 8, 4, 'left'),
      ],
    });
    const syncAnalysis = analyzeComposition(syncopatedPiece);
    assert.ok(syncAnalysis.skillRequirements.some((r) => r.skillId === 'rhythm-syncopation-dotted'));

    // 3. Independent two-part counterpoint
    const counterpointNotes: NoteEvent[] = [];
    for (let bar = 0; bar < 4; bar++) {
      const b = bar * 4;
      counterpointNotes.push(
        note(`rh-${bar}-0`, 72 + (bar % 2), b, 1, 'right'),
        note(`rh-${bar}-1`, 74, b + 1.5, 1, 'right'),
        note(`rh-${bar}-2`, 76, b + 2.5, 1.5, 'right'),
        note(`lh-${bar}-0`, 48, b + 0.5, 1, 'left'),
        note(`lh-${bar}-1`, 52, b + 2, 1, 'left'),
        note(`lh-${bar}-2`, 55, b + 3, 1, 'left')
      );
    }
    const counterpointAnalysis = analyzeComposition(
      makePiece({ id: 'bench-counterpoint', notes: counterpointNotes })
    );
    assert.ok(
      counterpointAnalysis.skillRequirements.some((r) => r.skillId === 'two-hand-polyphonic-counterpoint')
    );

    // 4. Compound 6/8 meter reports a catalog coverage gap rather than inventing an unknown skill ID
    const compound68 = makePiece({
      id: 'bench-compound-68',
      timeSignature: [6, 8],
      totalBeats: 6,
      notes: [
        note('m1', 60, 0, 0.5, 'right'), note('m2', 62, 0.5, 0.5, 'right'), note('m3', 64, 1, 0.5, 'right'),
        note('m4', 65, 1.5, 0.5, 'right'), note('m5', 64, 2, 0.5, 'right'), note('m6', 62, 2.5, 0.5, 'right'),
      ],
    });
    const compoundAnalysis = analyzeComposition(compound68);
    assert.ok(compoundAnalysis.catalogGaps.some((g) => g.id === 'gap-compound-meter-6-8'));
    assert.equal(validateCompositionAnalysis(compoundAnalysis).valid, true);
  });

  test('does not let raw duration, note count, nominal tempo, or one outlier dominate difficulty', () => {
    // 1. Long 32-bar beginner C-major quarter-note melody at high nominal BPM (180)
    const longSimpleNotes: NoteEvent[] = [];
    const fiveFinger = [60, 62, 64, 65, 67, 65, 64, 62];
    for (let i = 0; i < 128; i++) {
      longSimpleNotes.push(note(`ls-${i}`, fiveFinger[i % fiveFinger.length], i, 1, 'right'));
    }
    const longSimple = analyzeComposition(
      makePiece({
        id: 'long-simple-180bpm',
        defaultTempo: 180,
        totalBeats: 128,
        notes: longSimpleNotes,
      })
    );
    const bach = analyzeComposition(BUILTIN_REPERTOIRE.find((p) => p.id === 'bach-prelude-c')!);

    assert.ok(
      longSimple.overallDifficulty === 'Foundational' || longSimple.overallDifficulty === 'Beginner',
      `Expected long simple quarter-note piece to remain Foundational/Beginner, got ${longSimple.overallDifficulty} (${longSimple.overallDifficultyScore})`
    );
    assert.ok(
      longSimple.overallDifficultyScore < bach.overallDifficultyScore,
      `32-bar beginner melody (${longSimple.overallDifficultyScore}) must not outscore Bach Prelude (${bach.overallDifficultyScore})`
    );

    // 2. Single isolated leap outlier in an 8-bar beginner piece raises peak, not typical
    const diatonicFiveFinger = [60, 62, 64, 65, 67];
    const outlierNotes: NoteEvent[] = [];
    for (let i = 0; i < 32; i++) {
      outlierNotes.push(note(`o-${i}`, i === 15 ? 88 : diatonicFiveFinger[i % 5], i, 1, 'right'));
    }
    const outlierAnalysis = analyzeComposition(
      makePiece({
        id: 'single-outlier-piece',
        defaultTempo: 80,
        totalBeats: 32,
        notes: outlierNotes,
      })
    );
    assert.ok(
      outlierAnalysis.typicalDifficultyScore < 2.2,
      `Expected typicalDifficultyScore < 2.2 despite 1 outlier, got ${outlierAnalysis.typicalDifficultyScore}`
    );
    assert.ok(
      outlierAnalysis.peakDifficultyScore >= outlierAnalysis.typicalDifficultyScore,
      'peakDifficultyScore should capture local peak separately from typicalDifficultyScore'
    );
    // 1 non-diatonic note out of 32 must NOT trigger accidentals-sharps-flats
    const strayAccidentalNotes = outlierNotes.map((n, idx) =>
      idx === 12 ? { ...n, midi: 61 } : n
    );
    const strayAnalysis = analyzeComposition(
      makePiece({ id: 'one-accidental', notes: strayAccidentalNotes })
    );
    assert.equal(
      strayAnalysis.skillRequirements.some((r) => r.skillId === 'accidentals-sharps-flats'),
      false
    );
  });

  test('enforces pedal honesty and lowers confidence when hand assignment is provisional', () => {
    const provisionalMidi = makePiece({
      id: 'midi-provisional',
      notes: [
        note('p1', 64, 0, 1, 'right', {
          sourceTrackIndex: 0,
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        }),
        note('p2', 48, 0, 1, 'left', {
          sourceTrackIndex: 0,
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        }),
        note('p3', 67, 1, 1, 'right', {
          sourceTrackIndex: 0,
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        }),
        note('p4', 43, 1, 1, 'left', {
          sourceTrackIndex: 0,
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        }),
      ],
    });

    const midiAnalysis = analyzeComposition(provisionalMidi, { sourceKind: 'midi' });
    assert.equal(midiAnalysis.confidence, 'low');
    assert.equal(
      midiAnalysis.dimensions.find((d) => d.id === 'coordination')?.confidence,
      'low'
    );
    assert.equal(
      midiAnalysis.skillRequirements.some((r) => r.skillId === 'pedaling-syncopated-legato'),
      false
    );
    assert.equal(validateCompositionAnalysis(midiAnalysis).valid, true);

    const withPedal = analyzeComposition(provisionalMidi, {
      sourceKind: 'midi',
      sourceMetadata: { hasExplicitPedalData: true, pedalEventCount: 6 },
    });
    assert.equal(
      withPedal.skillRequirements.some((r) => r.skillId === 'pedaling-syncopated-legato'),
      true
    );
  });

  test('CI-01: black-key skill checks real black keys via pitch-black-key-ratio', () => {
    const cMajorScale = makePiece({
      id: 'ci01-white-c-scale',
      notes: [60, 62, 64, 65, 67, 69, 71, 72].map((midi, i) => note(`w-${i}`, midi, i, 1, 'right')),
    });
    const whiteAnalysis = analyzeComposition(cMajorScale);
    assert.equal(
      whiteAnalysis.skillRequirements.some((r) => r.skillId === 'keyboard-black-key-groups'),
      false
    );

    // 4 black keys (F#4=66, G#4=68, Bb4=70, F#4=66) across 12 notes => 33% (>=15% -> essential)
    const fSharpBbEssential = makePiece({
      id: 'ci01-black-key-groups-essential',
      notes: [60, 62, 64, 66, 67, 68, 70, 72, 60, 64, 66, 67].map((midi, i) =>
        note(`b-${i}`, midi, i, 1, 'right')
      ),
    });
    const essentialAnalysis = analyzeComposition(fSharpBbEssential);
    const essentialReq = essentialAnalysis.skillRequirements.find(
      (r) => r.skillId === 'keyboard-black-key-groups'
    );
    assert.ok(essentialReq, 'Expected keyboard-black-key-groups for F#/Bb fixture');
    assert.equal(essentialReq.importance, 'essential');
    assert.ok(essentialReq.evidenceIds.includes('pitch-black-key-ratio'));
    assert.match(essentialReq.explanation, /4 of 12 notes \(33%\)/);

    // 3 black keys out of 32 notes => 9.4% (>=5% and <15% -> useful)
    const whiteBed = Array.from({ length: 29 }, (_, i) => note(`wb-${i}`, [60, 62, 64, 65, 67][i % 5], i, 1, 'right'));
    const usefulFixture = makePiece({
      id: 'ci01-black-key-groups-useful',
      notes: [
        ...whiteBed,
        note('bk-1', 66, 29, 1, 'right'),
        note('bk-2', 70, 30, 1, 'right'),
        note('bk-3', 66, 31, 1, 'right'),
      ],
    });
    const usefulReq = analyzeComposition(usefulFixture).skillRequirements.find(
      (r) => r.skillId === 'keyboard-black-key-groups'
    );
    assert.ok(usefulReq);
    assert.equal(usefulReq.importance, 'useful');
  });

  test('CI-02: staff-reading requirements emit only when hasClefLayout is true', () => {
    const twoHandPiece = makePiece({
      id: 'ci02-two-hand-clef',
      notes: [
        note('r1', 64, 0, 1, 'right'),
        note('r2', 65, 1, 1, 'right'),
        note('r3', 67, 2, 1, 'right'),
        note('r4', 69, 3, 1, 'right'),
        note('l1', 48, 0, 1, 'left'),
        note('l2', 50, 1, 1, 'left'),
        note('l3', 52, 2, 1, 'left'),
        note('l4', 53, 3, 1, 'left'),
      ],
    });

    const midiOnly = analyzeComposition(twoHandPiece, { sourceKind: 'midi' });
    assert.equal(
      midiOnly.skillRequirements.some(
        (r) =>
          r.skillId === 'treble-clef-lines-spaces' ||
          r.skillId === 'bass-clef-lines-spaces' ||
          r.skillId === 'grand-staff-middle-c-bridge'
      ),
      false
    );
    assert.ok(midiOnly.limitations.some((l) => /Staff reading was not assessed/i.test(l)));

    const musicXml = analyzeComposition(twoHandPiece, { sourceKind: 'musicxml' });
    assert.ok(musicXml.skillRequirements.some((r) => r.skillId === 'treble-clef-lines-spaces'));
    assert.ok(musicXml.skillRequirements.some((r) => r.skillId === 'bass-clef-lines-spaces'));
    assert.ok(musicXml.skillRequirements.some((r) => r.skillId === 'grand-staff-middle-c-bridge'));
  });

  test('CI-03: MIDI without tempo event emits default-tempo-assumed and neutralises tempo difficulty while preserving playback defaultTempo', () => {
    const parsedNoTempo = parseMidiFile(buildMidiBytes({ includeTempoEvent: false }), 'no-tempo.mid');
    assert.equal(parsedNoTempo.defaultTempo, 90);
    assert.equal(parsedNoTempo.tempoSource, 'default');

    const analysisNoTempo = analyzeComposition(parsedNoTempo, { sourceKind: 'midi' });
    assert.ok(analysisNoTempo.limitations.some((l) => /No MIDI tempo event/i.test(l)));
    const tempoDimDefault = analysisNoTempo.dimensions.find((d) => d.id === 'tempo-performance');
    assert.equal(tempoDimDefault?.confidence, 'low');
    assert.equal(tempoDimDefault?.level, 1.0);
    assert.equal(parsedNoTempo.defaultTempo, 90);

    const parsedWithTempo = parseMidiFile(
      buildMidiBytes({ includeTempoEvent: true, tempoUsecPerBeat: 400_000 }),
      'with-tempo.mid'
    );
    assert.equal(parsedWithTempo.defaultTempo, 150);
    assert.equal(parsedWithTempo.tempoSource, 'event');

    const analysisWithTempo = analyzeComposition(parsedWithTempo, { sourceKind: 'midi' });
    assert.equal(
      analysisWithTempo.limitations.some((l) => /No MIDI tempo event/i.test(l)),
      false
    );
    const tempoDimExplicit = analysisWithTempo.dimensions.find((d) => d.id === 'tempo-performance');
    assert.ok((tempoDimExplicit?.level ?? 1) > 1.0);

    // Built-in pieces remain unaffected
    const mozart = analyzeComposition(BUILTIN_REPERTOIRE.find((p) => p.id === 'mozart-k545')!);
    assert.equal(
      mozart.limitations.some((l) => /No MIDI tempo event/i.test(l)),
      false
    );
  });

  test('CI-04: marks technique & coordination provisional iff hand assignment confidence is low without altering scores', () => {
    const baseNotes = [
      note('n1', 64, 0, 1, 'right'),
      note('n2', 48, 0, 1, 'left'),
      note('n3', 67, 1, 1, 'right'),
      note('n4', 52, 1, 1, 'left'),
      note('n5', 72, 2, 1, 'right'),
      note('n6', 43, 2, 1, 'left'),
    ];
    const provisionalPiece = makePiece({
      id: 'ci04-provisional',
      notes: baseNotes.map((n) => ({
        ...n,
        sourceTrackIndex: 0,
        handAssignmentSource: 'pitch-fallback' as const,
        handAssignmentConfidence: 'low' as const,
      })),
    });
    const confirmedPiece = makePiece({
      id: 'ci04-confirmed',
      notes: baseNotes.map((n, i) => ({
        ...n,
        sourceTrackIndex: i % 2,
        handAssignmentSource: 'track-label' as const,
        handAssignmentConfidence: 'high' as const,
      })),
    });

    const provAnalysis = analyzeComposition(provisionalPiece, { sourceKind: 'midi' });
    const confAnalysis = analyzeComposition(confirmedPiece, { sourceKind: 'midi' });

    for (const dim of provAnalysis.dimensions) {
      const expectProv = dim.id === 'technique' || dim.id === 'coordination';
      assert.equal(dim.provisional, expectProv, `Expected provisional=${expectProv} on ${dim.id}`);
      const confDim = confAnalysis.dimensions.find((d) => d.id === dim.id);
      assert.equal(confDim?.provisional, false);
      assert.equal(dim.level, confDim?.level, `Provisional flag must not change numeric score on ${dim.id}`);
    }
    assert.equal(validateCompositionAnalysis(provAnalysis).valid, true);
  });

  test('CI-12: derives rhythm, harmony, and structure confidences from underlying evidence', () => {
    // Rhythm: clean grid vs. unaligned offsets
    const onGrid = makePiece({
      id: 'ci12-rhythm-grid',
      notes: [0, 1, 2, 3, 4, 5, 6, 7].map((b, i) => note(`rg-${i}`, 60 + (i % 4), b, 1, 'right')),
    });
    const offGrid = makePiece({
      id: 'ci12-rhythm-offgrid',
      notes: [0.11, 0.89, 1.38, 2.12, 2.63, 3.14, 3.88, 4.41].map((b, i) =>
        note(`ro-${i}`, 60 + (i % 4), b, 0.4, 'right')
      ),
    });
    const onGridRhythm = analyzeComposition(onGrid).dimensions.find((d) => d.id === 'rhythm')!;
    const offGridRhythm = analyzeComposition(offGrid).dimensions.find((d) => d.id === 'rhythm')!;
    assert.equal(onGridRhythm.confidence, 'high');
    assert.equal(offGridRhythm.confidence, 'low');
    assert.match(onGridRhythm.explanation, /grid alignment/i);

    // Harmony: 6+ classified verticalities vs. 0 verticalities
    const richHarmonyNotes: NoteEvent[] = [];
    const chords = [
      [48, 60, 64, 67],
      [45, 60, 64, 69],
      [41, 57, 60, 65],
      [43, 59, 62, 67],
      [48, 60, 64, 67],
      [43, 59, 62, 65],
    ];
    chords.forEach((chord, idx) => {
      chord.forEach((midi, ni) => {
        richHarmonyNotes.push(note(`h-${idx}-${ni}`, midi, idx * 2, 2, midi >= 60 ? 'right' : 'left'));
      });
    });
    const richHarmony = analyzeComposition(
      makePiece({ id: 'ci12-harmony-high', notes: richHarmonyNotes })
    ).dimensions.find((d) => d.id === 'harmony')!;
    const bareMelodyHarmony = analyzeComposition(onGrid).dimensions.find((d) => d.id === 'harmony')!;
    assert.equal(richHarmony.confidence, 'high');
    assert.equal(bareMelodyHarmony.confidence, 'low');

    // Structure: exact motifs & explicit barlines vs. estimated barlines & no motifs
    const motifNotes: NoteEvent[] = [];
    for (let bar = 0; bar < 4; bar++) {
      const b = bar * 4;
      motifNotes.push(
        note(`m-${bar}-0`, 60, b, 1, 'right'),
        note(`m-${bar}-1`, 62, b + 1, 1, 'right'),
        note(`m-${bar}-2`, 64, b + 2, 1, 'right'),
        note(`m-${bar}-3`, 67, b + 3, 1, 'right')
      );
    }
    const structured = analyzeComposition(
      makePiece({ id: 'ci12-struct-high', notes: motifNotes }),
      { sourceKind: 'musicxml', sourceMetadata: { explicitMeasureBoundaries: true } }
    ).dimensions.find((d) => d.id === 'structure')!;
    const freeform = analyzeComposition(
      makePiece({
        id: 'ci12-struct-low',
        notes: [60, 71, 61, 74].map((midi, i) => note(`f-${i}`, midi, i * 1.37, 1, 'right')),
      }),
      { sourceKind: 'midi', sourceMetadata: { explicitMeasureBoundaries: false } }
    ).dimensions.find((d) => d.id === 'structure')!;
    assert.equal(structured.confidence, 'high');
    assert.equal(freeform.confidence, 'low');
  });
});

