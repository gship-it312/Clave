import { SightReadingDimensionFocus } from '../../exerciseTypes';

export const KEY_SCALE_STEPS: Readonly<Record<string, readonly number[]>> = {
  // pitch classes ordered ascending from tonic
  'c-major': [0, 2, 4, 5, 7, 9, 11],
  'g-major': [7, 9, 11, 0, 2, 4, 6],
  'f-major': [5, 7, 9, 10, 0, 2, 4],
  'd-major': [2, 4, 6, 7, 9, 11, 1],
  'a-minor': [9, 11, 0, 2, 4, 5, 7],
};

export function getDiatonicScalePitchClasses(keyId: string): ReadonlySet<number> {
  const steps = KEY_SCALE_STEPS[keyId] ?? KEY_SCALE_STEPS['c-major'];
  return new Set(steps);
}

export const DIMENSION_LABELS: Readonly<Record<SightReadingDimensionFocus, string>> = {
  'five-finger-stepwise': 'Treble 5-Finger Stepwise',
  'bass-five-finger': 'Bass Clef 5-Finger Stepwise',
  'gentle-skips': 'Skips up to a 3rd',
  'position-shift': 'Single 1-Step Hand Shift',
  'rhythmic-variety': 'Paired Eighth-Note Pulse',
  'key-signature': '1-Accidental Key Signature',
  'alternating-staves': 'Alternating Treble & Bass Staves',
  'two-hand-simple': 'Simple Two-Hand Separated Registers',
  'two-hand-independent': 'Simultaneous Two-Hand Independent Rhythms',
  'unfamiliar-continuity': 'Unfamiliar Excerpt Continuity & Recovery',
  'repertoire-transfer': 'Unrehearsed Repertoire Sight-Reading Transfer',
};

export const CURRICULUM_STAGE_LABELS: Readonly<Record<1 | 2 | 3 | 4 | 5 | 6, string>> = {
  1: 'Stage 1: Single-Staff Short Patterns',
  2: 'Stage 2: Treble, Bass & Alternating Staves',
  3: 'Stage 3: Simple Two-Hand Separated Registers',
  4: 'Stage 4: Simultaneous Independent Two-Hand Rhythms',
  5: 'Stage 5: Unfamiliar Continuity & Recovery',
  6: 'Stage 6: Unrehearsed Repertoire Transfer',
};

export const TWO_HAND_SR_DIMENSIONS = new Set<SightReadingDimensionFocus>([
  'alternating-staves',
  'two-hand-simple',
  'two-hand-independent',
  'unfamiliar-continuity',
  'repertoire-transfer',
]);

export const RHYTHM_CELLS_4_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1, 2],
  [2, 1, 1],
  [1, 1, 1, 1],
  [2, 2],
];

export const RHYTHM_CELLS_4_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1, 2],
  [1, 0.5, 0.5, 2],
  [2, 0.5, 0.5, 1],
  [1, 1, 0.5, 0.5, 1],
];

export const RHYTHM_CELLS_3_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1, 1],
  [2, 1],
  [1, 2],
  [3],
];

export const RHYTHM_CELLS_3_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1, 1],
  [1, 0.5, 0.5, 1],
];

export const RHYTHM_CELLS_2_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1],
  [2],
];

export const RHYTHM_CELLS_2_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1],
  [1, 0.5, 0.5],
];

export function getRhythmCellPool(
  timeSignature: [number, number],
  allowEighths: boolean
): ReadonlyArray<readonly number[]> {
  const [num, den] = timeSignature;
  if (den === 4 && num === 3) {
    return allowEighths ? RHYTHM_CELLS_3_4_EIGHTHS : RHYTHM_CELLS_3_4_SIMPLE;
  }
  if (den === 4 && num === 2) {
    return allowEighths ? RHYTHM_CELLS_2_4_EIGHTHS : RHYTHM_CELLS_2_4_SIMPLE;
  }
  return allowEighths ? RHYTHM_CELLS_4_4_EIGHTHS : RHYTHM_CELLS_4_4_SIMPLE;
}

export function buildDiatonicScalePool(params: {
  keyId: string;
  minMidi: number;
  maxMidi: number;
}): number[] {
  const allowedPcs = getDiatonicScalePitchClasses(params.keyId);
  const pool: number[] = [];
  for (let m = params.minMidi; m <= params.maxMidi; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (allowedPcs.has(pc)) {
      pool.push(m);
    }
  }
  return pool;
}
