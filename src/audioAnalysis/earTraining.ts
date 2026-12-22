import type { EarTrainingChallenge, EarTrainingEvaluation, EarTrainingKind } from './types';

interface PatternDef {
  id: string;
  label: string;
  semitones: number[];
}

const INTERVALS: readonly PatternDef[] = [
  { id: 'm2', label: 'Minor 2nd', semitones: [0, 1] },
  { id: 'M2', label: 'Major 2nd', semitones: [0, 2] },
  { id: 'm3', label: 'Minor 3rd', semitones: [0, 3] },
  { id: 'M3', label: 'Major 3rd', semitones: [0, 4] },
  { id: 'P4', label: 'Perfect 4th', semitones: [0, 5] },
  { id: 'P5', label: 'Perfect 5th', semitones: [0, 7] },
  { id: 'P8', label: 'Octave', semitones: [0, 12] },
];

const CHORDS: readonly PatternDef[] = [
  { id: 'maj', label: 'Major Triad', semitones: [0, 4, 7] },
  { id: 'min', label: 'Minor Triad', semitones: [0, 3, 7] },
  { id: 'dim', label: 'Diminished Triad', semitones: [0, 3, 6] },
  { id: 'aug', label: 'Augmented Triad', semitones: [0, 4, 8] },
  { id: 'dom7', label: 'Dominant 7th', semitones: [0, 4, 7, 10] },
];

const MODES: readonly PatternDef[] = [
  { id: 'ionian', label: 'Ionian (Major)', semitones: [0, 2, 4, 5, 7, 9, 11, 12] },
  { id: 'dorian', label: 'Dorian', semitones: [0, 2, 3, 5, 7, 9, 10, 12] },
  { id: 'mixolydian', label: 'Mixolydian', semitones: [0, 2, 4, 5, 7, 9, 10, 12] },
  { id: 'aeolian', label: 'Aeolian (Natural Minor)', semitones: [0, 2, 3, 5, 7, 8, 10, 12] },
];

const CADENCES: readonly PatternDef[] = [
  { id: 'authentic', label: 'Authentic (V → I)', semitones: [7, 11, 14, 0, 4, 7] },
  { id: 'plagal', label: 'Plagal (IV → I)', semitones: [5, 9, 12, 0, 4, 7] },
  { id: 'half', label: 'Half (I → V)', semitones: [0, 4, 7, 7, 11, 14] },
  { id: 'deceptive', label: 'Deceptive (V → vi)', semitones: [7, 11, 14, 9, 12, 16] },
];

const MELODIC_MOTIFS: readonly PatternDef[] = [
  { id: 'step-up-down', label: '1 – 2 – 3 – 2 – 1', semitones: [0, 2, 4, 2, 0] },
  { id: 'triad-arch', label: '1 – 3 – 5 – 3 – 1', semitones: [0, 4, 7, 4, 0] },
  { id: 'leap-resolve', label: '1 – 5 – 4 – 3 – 2 – 1', semitones: [0, 7, 5, 4, 2, 0] },
  { id: 'minor-turn', label: '1 – ♭3 – 4 – ♭3 – 1', semitones: [0, 3, 5, 3, 0] },
];

const RHYTHM_PATTERNS: ReadonlyArray<{ id: string; label: string; onsetsMs: number[] }> = [
  { id: 'four-quarters', label: 'Four Even Quarters', onsetsMs: [0, 500, 1000, 1500] },
  { id: 'quarter-two-eighths', label: 'Quarter – Two Eighths – Quarter', onsetsMs: [0, 500, 750, 1000] },
  { id: 'syncopated', label: 'Short – Long – Short', onsetsMs: [0, 250, 750, 1250] },
  { id: 'waltz', label: 'Triple Pulse (3/4)', onsetsMs: [0, 500, 1000] },
];

const SKILL_ID_BY_KIND: Readonly<Record<EarTrainingKind, string>> = {
  interval: 'intervals-basic',
  chord: 'chords-triads',
  mode: 'scales-modes',
  cadence: 'harmony-cadences',
  'rhythm-dictation': 'rhythm-dictation',
  'melodic-dictation': 'melody-imitation',
};

function seededIndex(seed: number, length: number): number {
  const x = Math.abs(Math.sin(seed * 12.9898 + 78.233) * 43758.5453);
  return Math.floor((x - Math.floor(x)) * length);
}

/**
 * Generates a deterministic ear-training or dictation challenge linked to a
 * stable Clave Skill ID.
 */
export function createEarTrainingChallenge(
  kind: EarTrainingKind,
  seed = 1,
  rootMidi = 60
): EarTrainingChallenge {
  const skillId = SKILL_ID_BY_KIND[kind];
  const safeRoot = Math.max(48, Math.min(72, Math.round(rootMidi)));

  if (kind === 'rhythm-dictation') {
    const target = RHYTHM_PATTERNS[seededIndex(seed, RHYTHM_PATTERNS.length)];
    return {
      id: `ear-${kind}-${seed}`,
      kind,
      skillId,
      prompt: 'Listen to the pulse pattern and identify its rhythm.',
      rootMidi: safeRoot,
      notesMidi: target.onsetsMs.map(() => safeRoot),
      onsetsMs: [...target.onsetsMs],
      correctAnswerId: target.id,
      options: RHYTHM_PATTERNS.map((p) => ({ id: p.id, label: p.label })),
      difficulty: 4,
      isMonophonicMicFriendly: true,
    };
  }

  const bank =
    kind === 'interval'
      ? INTERVALS
      : kind === 'chord'
        ? CHORDS
        : kind === 'mode'
          ? MODES
          : kind === 'cadence'
            ? CADENCES
            : MELODIC_MOTIFS;

  const target = bank[seededIndex(seed, bank.length)];
  const stepMs = kind === 'chord' ? 0 : kind === 'cadence' ? 420 : kind === 'mode' ? 320 : 480;
  const onsetsMs =
    kind === 'cadence'
      ? [0, 0, 0, 750, 750, 750]
      : target.semitones.map((_, idx) => idx * stepMs);

  const promptByKind: Record<Exclude<EarTrainingKind, 'rhythm-dictation'>, string> = {
    interval: 'Identify the interval between the two notes.',
    chord: 'Identify the chord quality.',
    mode: 'Identify the scale mode.',
    cadence: 'Identify the harmonic cadence.',
    'melodic-dictation': 'Identify the scale-degree contour of the motif.',
  };

  return {
    id: `ear-${kind}-${seed}`,
    kind,
    skillId,
    prompt: promptByKind[kind],
    rootMidi: safeRoot,
    notesMidi: target.semitones.map((s) => safeRoot + s),
    onsetsMs,
    correctAnswerId: target.id,
    options: bank.map((item) => ({ id: item.id, label: item.label })),
    difficulty: kind === 'interval' ? 3 : kind === 'chord' ? 4 : kind === 'mode' ? 6 : 5,
    isMonophonicMicFriendly: kind === 'interval' || kind === 'mode' || kind === 'melodic-dictation',
  };
}

export function evaluateEarTrainingAnswer(
  challenge: EarTrainingChallenge,
  selectedAnswerId: string
): EarTrainingEvaluation {
  const correct = selectedAnswerId === challenge.correctAnswerId;
  const expectedLabel =
    challenge.options.find((o) => o.id === challenge.correctAnswerId)?.label ?? challenge.correctAnswerId;
  return {
    correct,
    confidence: 1,
    feedback: correct
      ? `Correct — ${expectedLabel}.`
      : `Not quite — that was ${expectedLabel}.`,
  };
}

/**
 * Evaluates a single sung/played monophonic microphone pitch against a target MIDI note.
 */
export function evaluateMicPitchMatch(
  targetMidi: number,
  detectedFreqHz: number | null,
  centsTolerance = 35
): EarTrainingEvaluation {
  if (detectedFreqHz === null || !Number.isFinite(detectedFreqHz) || detectedFreqHz <= 0) {
    return {
      correct: false,
      confidence: 0,
      centsError: null,
      feedback: 'No reliable monophonic pitch detected. Hold one clear note closer to the mic.',
    };
  }
  const detectedMidiFloat = 69 + 12 * Math.log2(detectedFreqHz / 440);
  const centsError = Math.round((detectedMidiFloat - targetMidi) * 100 * 10) / 10;
  const absError = Math.abs(centsError);
  const correct = absError <= centsTolerance;
  const direction = centsError > 0 ? 'sharp' : 'flat';

  return {
    correct,
    confidence: Math.round(Math.max(0, Math.min(1, 1 - absError / 120)) * 100) / 100,
    centsError,
    feedback: correct
      ? `In tune (${centsError > 0 ? '+' : ''}${centsError} cents).`
      : `${Math.round(absError)} cents ${direction} of target.`,
  };
}
