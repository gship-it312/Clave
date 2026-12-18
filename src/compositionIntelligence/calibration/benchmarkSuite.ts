import { BUILTIN_REPERTOIRE } from '../../data/repertoire';
import type { NoteEvent, Piece } from '../../types/music';
import { analyzeComposition, validateCompositionAnalysis } from '../index';
import type {
  AnalysisOptions,
  CompositionAnalysis,
  DifficultyBand,
  EvidenceConfidence,
} from '../types';

export type BenchmarkArchetypeId =
  | 'beginner-melody'
  | 'two-hand-piece'
  | 'block-chords'
  | 'alberti-broken-chords'
  | 'scales'
  | 'arpeggios'
  | 'triplets'
  | 'syncopation'
  | 'polyphony'
  | 'leaps'
  | 'dense-chords'
  | 'unusual-meters'
  | 'ambiguous-midi';

export interface BenchmarkArchetypeSpec {
  id: BenchmarkArchetypeId;
  label: string;
  fixtureNotes: string;
  piece: Piece;
  options?: AnalysisOptions;
  expectedScoreRange: readonly [number, number];
  expectedBands: readonly DifficultyBand[];
  expectedSkillIds: readonly string[];
  forbiddenSkillIds?: readonly string[];
  expectedGapIds?: readonly string[];
  expectedConfidence?: EvidenceConfidence;
}

export interface BenchmarkEvaluationRow {
  id: string;
  label: string;
  overallScore: number;
  typicalScore: number;
  peakScore: number;
  overallBand: DifficultyBand;
  confidence: EvidenceConfidence;
  matchedSkillIds: string[];
  gapIds: string[];
  durationMs: number;
  validationValid: boolean;
  passed: boolean;
  failures: string[];
}

export interface BuiltinCalibrationRow {
  pieceId: string;
  title: string;
  declaredDifficulty: Piece['difficulty'];
  overallScore: number;
  overallBand: DifficultyBand;
  typicalScore: number;
  peakScore: number;
  confidence: EvidenceConfidence;
  skillCount: number;
  durationMs: number;
  validationValid: boolean;
}

export interface BenchmarkCalibrationReport {
  archetypeRows: BenchmarkEvaluationRow[];
  builtinRows: BuiltinCalibrationRow[];
  allPassed: boolean;
  totalDurationMs: number;
  maxArchetypeDurationMs: number;
  maxBuiltinDurationMs: number;
}

function mkNote(
  id: string,
  midi: number,
  startBeat: number,
  durationBeats = 1,
  hand: 'right' | 'left' = midi >= 60 ? 'right' : 'left',
  extra: Partial<NoteEvent> = {}
): NoteEvent {
  return { id, midi, startBeat, durationBeats, hand, ...extra };
}

function mkPiece(overrides: Partial<Piece> & { id: string; title: string; notes: NoteEvent[] }): Piece {
  const maxEnd = Math.max(4, ...overrides.notes.map((n) => n.startBeat + n.durationBeats));
  return {
    composer: 'Regression Fixtures',
    category: 'composition',
    difficulty: 'Intermediate',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 84,
    totalBeats: maxEnd,
    description:
      'Authored regression fixtures. Expected ranges are developer estimates, not validated against teachers or learners.',
    ...overrides,
  };
}

function buildBeginnerMelodyPiece(): Piece {
  // 4 measures of stepwise five-finger C4-G4 melody in quarter and half notes
  const seq: Array<[number, number, number]> = [
    [60, 0, 1], [62, 1, 1], [64, 2, 2],
    [65, 4, 1], [64, 5, 1], [62, 6, 2],
    [60, 8, 1], [62, 9, 1], [64, 10, 1], [65, 11, 1],
    [67, 12, 2], [60, 14, 2],
  ];
  return mkPiece({
    id: 'bench-01-beginner-melody',
    title: 'Benchmark 01: Beginner Five-Finger Melody',
    difficulty: 'Foundational',
    defaultTempo: 76,
    notes: seq.map(([m, b, d], i) => mkNote(`bm-${i}`, m, b, d, 'right')),
  });
}

function buildTwoHandPiece(): Piece {
  const notes: NoteEvent[] = [];
  const rh = [
    [64, 0, 1], [65, 1, 1], [67, 2, 1], [69, 3, 1],
    [67, 4, 1], [65, 5, 0.5], [64, 5.5, 0.5], [62, 6, 2],
    [60, 8, 1], [64, 9, 1], [67, 10, 1], [65, 11, 1],
    [64, 12, 1], [62, 13, 1], [60, 14, 2],
  ];
  const lh = [
    [48, 0, 2], [55, 2, 2],
    [53, 4, 2], [55, 6, 2],
    [48, 8, 2], [52, 10, 2],
    [55, 12, 2], [48, 14, 2],
  ];
  rh.forEach(([m, b, d], i) => notes.push(mkNote(`th-r-${i}`, m, b, d, 'right')));
  lh.forEach(([m, b, d], i) => notes.push(mkNote(`th-l-${i}`, m, b, d, 'left')));
  return mkPiece({
    id: 'bench-02-two-hand-piece',
    title: 'Benchmark 02: Balanced Two-Hand Study',
    difficulty: 'Foundational',
    defaultTempo: 80,
    notes,
  });
}

function buildBlockChordsPiece(): Piece {
  const notes: NoteEvent[] = [];
  const chords: Array<{ bass: number; rh: [number, number, number] }> = [
    { bass: 48, rh: [60, 64, 67] }, // C root
    { bass: 45, rh: [60, 65, 69] }, // F/A 1st inv
    { bass: 47, rh: [62, 67, 71] }, // G/B 1st inv
    { bass: 43, rh: [60, 64, 67] }, // C/G 2nd inv
    { bass: 48, rh: [60, 64, 67] }, // C root
    { bass: 41, rh: [60, 65, 69] }, // F root
    { bass: 43, rh: [59, 62, 67] }, // G root
    { bass: 48, rh: [60, 64, 67] }, // C root
  ];
  chords.forEach((ch, idx) => {
    const b = idx * 2;
    notes.push(mkNote(`bc-lh-${idx}`, ch.bass, b, 2, 'left'));
    ch.rh.forEach((m, ri) => notes.push(mkNote(`bc-rh-${idx}-${ri}`, m, b, 2, 'right')));
  });
  return mkPiece({
    id: 'bench-03-block-chords',
    title: 'Benchmark 03: Block Chords & Inversions',
    difficulty: 'Intermediate',
    defaultTempo: 78,
    notes,
  });
}

function buildAlbertiPiece(): Piece {
  const notes: NoteEvent[] = [];
  const lhMeasures = [
    [48, 55, 52, 55, 48, 55, 52, 55],
    [47, 55, 50, 55, 48, 55, 52, 55],
    [45, 52, 48, 52, 43, 50, 47, 50],
    [48, 55, 52, 55, 48, 55, 52, 55],
  ];
  lhMeasures.forEach((pat, m) => {
    pat.forEach((midi, i) => {
      notes.push(mkNote(`alb-lh-${m}-${i}`, midi, m * 4 + i * 0.5, 0.5, 'left'));
    });
  });
  const rhMelody: Array<[number, number, number]> = [
    [72, 0, 2], [76, 2, 1], [79, 3, 1],
    [74, 4, 2], [72, 6, 2],
    [69, 8, 1.5], [71, 9.5, 0.5], [72, 10, 1], [74, 11, 1],
    [72, 12, 4],
  ];
  rhMelody.forEach(([m, b, d], i) => notes.push(mkNote(`alb-rh-${i}`, m, b, d, 'right')));
  return mkPiece({
    id: 'bench-04-alberti-broken-chords',
    title: 'Benchmark 04: Classical Alberti Companion',
    difficulty: 'Intermediate',
    defaultTempo: 96,
    notes,
  });
}

function buildScalesPiece(): Piece {
  // Deliberately NOT tagged category:'scale' or id:'scale-*' so the rule must detect real scalar motion
  const scaleDegrees = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
  const pattern = [...scaleDegrees, ...scaleDegrees.slice(0, -1).reverse()];
  const notes: NoteEvent[] = pattern.map((m, i) =>
    mkNote(`sc-${i}`, m, i * 0.5, 0.5, 'right')
  );
  return mkPiece({
    id: 'bench-05-diatonic-runs',
    title: 'Benchmark 05: Two-Octave Scalar Passagework',
    category: 'etude',
    difficulty: 'Intermediate',
    defaultTempo: 96,
    notes,
  });
}

function buildArpeggiosPiece(): Piece {
  // Deliberately NOT named with 'arpeggio' in ID so detection relies on musical structure
  const chordRoots = [
    [48, 52, 55, 60, 64, 67, 72, 67, 64, 60, 55, 52], // C major
    [45, 48, 52, 57, 60, 64, 69, 64, 60, 57, 52, 48], // A minor
    [41, 45, 48, 53, 57, 60, 65, 60, 57, 53, 48, 45], // F major
    [43, 47, 50, 55, 59, 62, 67, 62, 59, 55, 50, 47], // G major
  ];
  const notes: NoteEvent[] = [];
  chordRoots.forEach((sweep, m) => {
    sweep.forEach((midi, idx) => {
      const start = m * 6 + idx * 0.5;
      const hand = idx < 3 || idx >= 10 ? 'left' : 'right';
      notes.push(mkNote(`arp-s-${m}-${idx}`, midi, start, 0.5, hand));
    });
  });
  return mkPiece({
    id: 'bench-06-broken-chord-sweeps',
    title: 'Benchmark 06: Hand-Over-Hand Broken Sweeps',
    category: 'etude',
    difficulty: 'Intermediate',
    defaultTempo: 92,
    notes,
  });
}

function buildTripletsPiece(): Piece {
  const notes: NoteEvent[] = [];
  const pitches = [60, 64, 67, 62, 65, 69, 64, 67, 71, 65, 69, 72];
  for (let bar = 0; bar < 4; bar++) {
    notes.push(mkNote(`trip-lh-${bar}`, bar % 2 === 0 ? 48 : 43, bar * 4, 4, 'left'));
    for (let beat = 0; beat < 4; beat++) {
      for (let sub = 0; sub < 3; sub++) {
        const midi = pitches[(beat * 3 + sub) % pitches.length];
        const start = Number((bar * 4 + beat + sub / 3).toFixed(4));
        notes.push(mkNote(`trip-rh-${bar}-${beat}-${sub}`, midi, start, 0.333, 'right'));
      }
    }
  }
  return mkPiece({
    id: 'bench-07-triplet-study',
    title: 'Benchmark 07: Triplet Flow Study',
    difficulty: 'Intermediate',
    defaultTempo: 84,
    notes,
  });
}

function buildSyncopationPiece(): Piece {
  const notes: NoteEvent[] = [];
  for (let bar = 0; bar < 4; bar++) {
    const b = bar * 4;
    notes.push(mkNote(`sync-l-${bar}`, bar % 2 === 0 ? 48 : 43, b, 4, 'left'));
    notes.push(mkNote(`sync-r-${bar}-0`, 64, b + 0.5, 1.5, 'right'));
    notes.push(mkNote(`sync-r-${bar}-1`, 67, b + 2.5, 1.5, 'right'));
    notes.push(mkNote(`sync-r-${bar}-2`, 65, b + 3.5, 1.0, 'right'));
  }
  return mkPiece({
    id: 'bench-08-syncopation',
    title: 'Benchmark 08: Syncopated Dotted Melody',
    difficulty: 'Intermediate',
    defaultTempo: 88,
    notes,
  });
}

function buildPolyphonyPiece(): Piece {
  const notes: NoteEvent[] = [];
  const rhShape = [72, 74, 76, 77, 76, 74];
  const lhShape = [48, 50, 52, 53, 55, 52];
  for (let bar = 0; bar < 6; bar++) {
    const b = bar * 4;
    notes.push(
      mkNote(`poly-r-${bar}-0`, rhShape[(bar + 0) % rhShape.length], b, 1, 'right'),
      mkNote(`poly-r-${bar}-1`, rhShape[(bar + 1) % rhShape.length], b + 1.5, 1, 'right'),
      mkNote(`poly-r-${bar}-2`, rhShape[(bar + 2) % rhShape.length], b + 2.5, 1.5, 'right'),
      mkNote(`poly-l-${bar}-0`, lhShape[(bar + 0) % lhShape.length], b + 0.5, 1, 'left'),
      mkNote(`poly-l-${bar}-1`, lhShape[(bar + 1) % lhShape.length], b + 2, 1, 'left'),
      mkNote(`poly-l-${bar}-2`, lhShape[(bar + 2) % lhShape.length], b + 3, 1, 'left')
    );
  }
  return mkPiece({
    id: 'bench-09-polyphony',
    title: 'Benchmark 09: Two-Part Contrapuntal Invention',
    difficulty: 'Advanced',
    defaultTempo: 86,
    notes,
  });
}

function buildLeapsPiece(): Piece {
  const notes: NoteEvent[] = [];
  const rhLeaps = [60, 76, 62, 79, 64, 81, 60, 77, 62, 79, 64, 83, 60, 76, 64, 72];
  rhLeaps.forEach((m, i) => {
    notes.push(mkNote(`leap-r-${i}`, m, i * 0.5, 0.5, 'right'));
    if (i % 2 === 0) {
      notes.push(mkNote(`leap-l-${i}`, i % 4 === 0 ? 48 : 36, i * 0.5, 1, 'left'));
    }
  });
  return mkPiece({
    id: 'bench-10-leaps',
    title: 'Benchmark 10: Wide Melodic Leaps',
    difficulty: 'Intermediate',
    defaultTempo: 92,
    notes,
  });
}

function buildDenseChordsPiece(): Piece {
  const notes: NoteEvent[] = [];
  const chords: Array<{ lh: number[]; rh: number[] }> = [
    { lh: [36, 43, 48], rh: [60, 64, 67, 72] }, // 12-semitone octave voicing
    { lh: [41, 48, 53], rh: [60, 65, 69, 72] },
    { lh: [43, 50, 55], rh: [59, 62, 67, 71] },
    { lh: [36, 48, 52], rh: [60, 64, 67, 72] },
    { lh: [38, 45, 50], rh: [60, 65, 69, 72] },
    { lh: [43, 47, 55], rh: [59, 65, 67, 71] },
  ];
  chords.forEach((ch, idx) => {
    const b = idx * 2;
    ch.lh.forEach((m, li) => notes.push(mkNote(`dc-l-${idx}-${li}`, m, b, 2, 'left')));
    ch.rh.forEach((m, ri) => notes.push(mkNote(`dc-r-${idx}-${ri}`, m, b, 2, 'right')));
  });
  return mkPiece({
    id: 'bench-11-dense-chords',
    title: 'Benchmark 11: Dense Four-Note Octave Chords',
    difficulty: 'Advanced',
    defaultTempo: 74,
    notes,
  });
}

function buildUnusualMetersPiece(): Piece {
  const notes: NoteEvent[] = [];
  for (let bar = 0; bar < 4; bar++) {
    const b = bar * 5;
    notes.push(mkNote(`um-l-${bar}-0`, 48, b, 3, 'left'));
    notes.push(mkNote(`um-l-${bar}-1`, 55, b + 3, 2, 'left'));
    [60, 62, 64, 67, 69].forEach((m, beat) => {
      notes.push(mkNote(`um-r-${bar}-${beat}`, m, b + beat, 1, 'right'));
    });
  }
  return mkPiece({
    id: 'bench-12-unusual-meters',
    title: 'Benchmark 12: Asymmetric 5/4 Dance',
    timeSignature: [5, 4],
    totalBeats: 20,
    difficulty: 'Intermediate',
    defaultTempo: 100,
    notes,
  });
}

function buildAmbiguousMidiPiece(): Piece {
  const notes: NoteEvent[] = [
    mkNote('amb-1', 64, 0, 1, 'right', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    // Intentional near-simultaneous duplicate pitch cluster
    mkNote('amb-1-dup', 64, 0.01, 0.95, 'right', {
      sourceTrackIndex: 1,
      sourceTrackName: 'Track 2',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-2', 48, 0, 1, 'left', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-3', 67, 1, 1, 'right', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-4', 52, 1, 1, 'left', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-5', 69, 2, 1, 'right', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-6', 45, 2, 1, 'left', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-7', 65, 3, 1, 'right', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
    mkNote('amb-8', 53, 3, 1, 'left', {
      sourceTrackIndex: 0,
      sourceTrackName: 'Track 1',
      handAssignmentSource: 'pitch-fallback',
      handAssignmentConfidence: 'low',
    }),
  ];
  return mkPiece({
    id: 'midi-ambiguous-13',
    title: 'Benchmark 13: Unlabeled Single-Split MIDI Import',
    composer: 'MIDI Import',
    category: 'custom',
    difficulty: 'Foundational',
    description: 'Standard MIDI import with pitch-60 split and layered duplicate pitch.',
    notes,
  });
}

export const REGRESSION_FIXTURE_SUITE: readonly BenchmarkArchetypeSpec[] = [
  {
    id: 'beginner-melody',
    label: 'Beginner Melody',
    fixtureNotes: 'Single-hand five-finger C4–G4 quarter/half notes; should remain Foundational.',
    piece: buildBeginnerMelodyPiece(),
    expectedScoreRange: [1.0, 1.85],
    expectedBands: ['Foundational'],
    expectedSkillIds: ['rh-five-finger-c4', 'rhythm-basic-durations'],
    forbiddenSkillIds: ['pedaling-syncopated-legato', 'two-hand-polyphonic-counterpoint'],
    expectedConfidence: 'high',
  },
  {
    id: 'two-hand-piece',
    label: 'Two-Hand Piece',
    fixtureNotes: 'Balanced RH eighth/quarter melody over half-note LH bass anchors.',
    piece: buildTwoHandPiece(),
    options: { sourceKind: 'clave-score', sourceMetadata: { hasClefLayout: true } },
    expectedScoreRange: [1.8, 3.0],
    expectedBands: ['Beginner', 'Early Intermediate'],
    expectedSkillIds: ['two-hand-melody-accompaniment', 'treble-clef-lines-spaces', 'bass-clef-lines-spaces'],
  },
  {
    id: 'block-chords',
    label: 'Block Chords',
    fixtureNotes: 'Three-note RH triads + LH bass in root and inverted voicings.',
    piece: buildBlockChordsPiece(),
    expectedScoreRange: [2.2, 3.8],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['triads-major-minor-root', 'triad-inversions-voice-leading'],
  },
  {
    id: 'alberti-broken-chords',
    label: 'Alberti / Broken Chords',
    fixtureNotes: 'Eighth-note LH Alberti accompaniment under classical RH phrase.',
    piece: buildAlbertiPiece(),
    expectedScoreRange: [2.4, 3.9],
    expectedBands: ['Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['arpeggio-alberti-patterns', 'two-hand-melody-accompaniment'],
  },
  {
    id: 'scales',
    label: 'Scales',
    fixtureNotes: 'Two-octave ascending and descending stepwise runs requiring thumb crossovers.',
    piece: buildScalesPiece(),
    expectedScoreRange: [1.6, 3.0],
    expectedBands: ['Foundational', 'Beginner', 'Early Intermediate'],
    expectedSkillIds: ['scale-major-crossover'],
  },
  {
    id: 'arpeggios',
    label: 'Arpeggios',
    fixtureNotes: 'Broken triad sweeps across two+ octaves.',
    piece: buildArpeggiosPiece(),
    expectedScoreRange: [2.0, 3.6],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['arpeggio-alberti-patterns', 'keyboard-octave-navigation'],
  },
  {
    id: 'triplets',
    label: 'Triplets',
    fixtureNotes: 'Explicit triplet subdivision metadata flags gap-tuplet-subdivisions cleanly.',
    piece: buildTripletsPiece(),
    options: { sourceKind: 'musicxml', sourceMetadata: { hasExplicitTupletData: true } },
    expectedScoreRange: [2.0, 3.6],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['two-hand-melody-accompaniment'],
    expectedGapIds: ['gap-tuplet-subdivisions'],
  },
  {
    id: 'syncopation',
    label: 'Syncopation',
    fixtureNotes: 'Dotted and off-beat syncopated melody over sustained bass.',
    piece: buildSyncopationPiece(),
    expectedScoreRange: [2.2, 3.8],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['rhythm-syncopation-dotted'],
  },
  {
    id: 'polyphony',
    label: 'Polyphony',
    fixtureNotes: 'Two staggered independent contrapuntal voices.',
    piece: buildPolyphonyPiece(),
    expectedScoreRange: [2.5, 4.4],
    expectedBands: ['Early Intermediate', 'Intermediate', 'Upper Intermediate'],
    expectedSkillIds: ['two-hand-polyphonic-counterpoint'],
  },
  {
    id: 'leaps',
    label: 'Leaps',
    fixtureNotes: 'Repeated wide octave+ melodic skips driving technique/leap demand.',
    piece: buildLeapsPiece(),
    expectedScoreRange: [2.3, 4.0],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['intervals-basic-recognition', 'keyboard-octave-navigation'],
  },
  {
    id: 'dense-chords',
    label: 'Dense Chords',
    fixtureNotes: 'Four-note wide voicings >= 11 semitones flagging wide chord catalog gap.',
    piece: buildDenseChordsPiece(),
    expectedScoreRange: [2.7, 4.5],
    expectedBands: ['Early Intermediate', 'Intermediate', 'Upper Intermediate'],
    expectedSkillIds: ['triads-major-minor-root'],
    expectedGapIds: ['gap-wide-octave-chord-voicings'],
  },
  {
    id: 'unusual-meters',
    label: 'Unusual Meters',
    fixtureNotes: 'Irregular 5/4 asymmetric meter elevating rhythm demand & reporting catalog gap.',
    piece: buildUnusualMetersPiece(),
    expectedScoreRange: [2.0, 3.6],
    expectedBands: ['Beginner', 'Early Intermediate', 'Intermediate'],
    expectedSkillIds: ['two-hand-melody-accompaniment'],
    expectedGapIds: ['gap-irregular-meter'],
  },
  {
    id: 'ambiguous-midi',
    label: 'Ambiguous MIDI',
    fixtureNotes: 'Provisional pitch-60 split + duplicate cluster lowers confidence honestly, preserves notes, and withholds staff-reading skills without clef layout.',
    piece: buildAmbiguousMidiPiece(),
    options: { sourceKind: 'midi' },
    expectedScoreRange: [1.6, 3.4],
    expectedBands: ['Foundational', 'Beginner', 'Early Intermediate'],
    expectedSkillIds: ['rhythm-basic-durations'],
    forbiddenSkillIds: [
      'pedaling-syncopated-legato',
      'treble-clef-lines-spaces',
      'bass-clef-lines-spaces',
      'grand-staff-middle-c-bridge',
    ],
    expectedConfidence: 'low',
  },
];

/** @deprecated Use REGRESSION_FIXTURE_SUITE instead. */
export const TEACHER_BENCHMARK_SUITE = REGRESSION_FIXTURE_SUITE;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function runCompositionBenchmarkCalibration(): BenchmarkCalibrationReport {
  const totalStart = nowMs();

  const archetypeRows: BenchmarkEvaluationRow[] = REGRESSION_FIXTURE_SUITE.map((spec) => {
    const start = nowMs();
    const analysis: CompositionAnalysis = analyzeComposition(spec.piece, spec.options);
    const durationMs = Number((nowMs() - start).toFixed(3));
    const validation = validateCompositionAnalysis(analysis);

    const matchedSkillIds = analysis.skillRequirements.map((r) => r.skillId);
    const gapIds = analysis.catalogGaps.map((g) => g.id);
    const failures: string[] = [];

    if (!validation.valid) {
      failures.push(`Validation errors: ${validation.errors.join('; ')}`);
    }
    if (
      analysis.overallDifficultyScore < spec.expectedScoreRange[0] ||
      analysis.overallDifficultyScore > spec.expectedScoreRange[1]
    ) {
      failures.push(
        `overallDifficultyScore ${analysis.overallDifficultyScore} outside [${spec.expectedScoreRange[0]}, ${spec.expectedScoreRange[1]}]`
      );
    }
    if (!spec.expectedBands.includes(analysis.overallDifficulty)) {
      failures.push(
        `overallDifficulty "${analysis.overallDifficulty}" not in [${spec.expectedBands.join(', ')}]`
      );
    }
    for (const skillId of spec.expectedSkillIds) {
      if (!matchedSkillIds.includes(skillId)) {
        failures.push(`Missing expected skill "${skillId}"`);
      }
    }
    for (const forbidden of spec.forbiddenSkillIds ?? []) {
      if (matchedSkillIds.includes(forbidden)) {
        failures.push(`Forbidden skill matched: "${forbidden}"`);
      }
    }
    for (const gapId of spec.expectedGapIds ?? []) {
      if (!gapIds.includes(gapId)) {
        failures.push(`Missing expected catalog gap "${gapId}"`);
      }
    }
    if (spec.expectedConfidence && analysis.confidence !== spec.expectedConfidence) {
      failures.push(
        `Expected confidence "${spec.expectedConfidence}", got "${analysis.confidence}"`
      );
    }

    return {
      id: spec.id,
      label: spec.label,
      overallScore: analysis.overallDifficultyScore,
      typicalScore: analysis.typicalDifficultyScore,
      peakScore: analysis.peakDifficultyScore,
      overallBand: analysis.overallDifficulty,
      confidence: analysis.confidence,
      matchedSkillIds,
      gapIds,
      durationMs,
      validationValid: validation.valid,
      passed: failures.length === 0,
      failures,
    };
  });

  const builtinRows: BuiltinCalibrationRow[] = BUILTIN_REPERTOIRE.map((piece) => {
    const start = nowMs();
    const analysis = analyzeComposition(piece, { sourceKind: 'clave-score' });
    const durationMs = Number((nowMs() - start).toFixed(3));
    const validation = validateCompositionAnalysis(analysis);
    return {
      pieceId: piece.id,
      title: piece.title,
      declaredDifficulty: piece.difficulty,
      overallScore: analysis.overallDifficultyScore,
      overallBand: analysis.overallDifficulty,
      typicalScore: analysis.typicalDifficultyScore,
      peakScore: analysis.peakDifficultyScore,
      confidence: analysis.confidence,
      skillCount: analysis.skillRequirements.length,
      durationMs,
      validationValid: validation.valid,
    };
  });

  const totalDurationMs = Number((nowMs() - totalStart).toFixed(3));
  const maxArchetypeDurationMs = Math.max(0, ...archetypeRows.map((r) => r.durationMs));
  const maxBuiltinDurationMs = Math.max(0, ...builtinRows.map((r) => r.durationMs));

  return {
    archetypeRows,
    builtinRows,
    allPassed:
      archetypeRows.every((r) => r.passed) && builtinRows.every((r) => r.validationValid),
    totalDurationMs,
    maxArchetypeDurationMs,
    maxBuiltinDurationMs,
  };
}
