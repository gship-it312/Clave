import { NoteEvent, Piece, PracticeMode } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import {
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  RhythmSymbolKind,
  SightReadingAnswerPayload,
  SightReadingDimensionFocus,
  SightReadingNoteItem,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  KEY_SIGNATURE_CATALOG,
  StaffClef,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { buildStructuredRhythmEvents } from '../rhythmNotation';
import { createSeededRng, deriveSeed } from '../seededRandom';
import {
  CuratedUnrehearsedExcerpt,
  selectUnrehearsedSightReadingExcerpt,
} from '../../../data/unrehearsedSightReadingPool';

export const SIGHT_READING_GENERATOR_ID = 'sight-reading-v1';
export const SIGHT_READING_GENERATOR_VERSION = 1;

const KEY_SCALE_STEPS: Readonly<Record<string, readonly number[]>> = {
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

const DIMENSION_LABELS: Readonly<Record<SightReadingDimensionFocus, string>> = {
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

const CURRICULUM_STAGE_LABELS: Readonly<Record<1 | 2 | 3 | 4 | 5 | 6, string>> = {
  1: 'Stage 1: Single-Staff Short Patterns',
  2: 'Stage 2: Treble, Bass & Alternating Staves',
  3: 'Stage 3: Simple Two-Hand Separated Registers',
  4: 'Stage 4: Simultaneous Independent Two-Hand Rhythms',
  5: 'Stage 5: Unfamiliar Continuity & Recovery',
  6: 'Stage 6: Unrehearsed Repertoire Transfer',
};

const TWO_HAND_SR_DIMENSIONS = new Set<SightReadingDimensionFocus>([
  'alternating-staves',
  'two-hand-simple',
  'two-hand-independent',
  'unfamiliar-continuity',
  'repertoire-transfer',
]);

export function parseSightReadingStage(
  val?: string | number
): (1 | 2 | 3 | 4 | 5 | 6) | undefined {
  if (val === undefined || val === null) return undefined;
  const n = typeof val === 'number' ? val : Number(String(val).trim());
  if (Number.isInteger(n) && n >= 1 && n <= 6) {
    return n as 1 | 2 | 3 | 4 | 5 | 6;
  }
  return undefined;
}

function usesExtendedCurriculumStage(config: ExerciseGeneratorConfig): boolean {
  const c = config.constraints;
  const explicitStage = parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage);
  if (explicitStage !== undefined) {
    if (explicitStage >= 3) return true;
    if (
      explicitStage === 2 &&
      (c.sightReadingDimension === 'alternating-staves' ||
        c.clef === 'grand' ||
        c.hand === 'both' ||
        (c.pedagogicalStage !== undefined && c.clef !== 'treble' && c.clef !== 'bass'))
    ) {
      return true;
    }
    return false;
  }
  if (c.sightReadingDimension && TWO_HAND_SR_DIMENSIONS.has(c.sightReadingDimension)) return true;
  return config.difficulty >= 7;
}

const RHYTHM_CELLS_4_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1, 2],
  [2, 1, 1],
  [1, 1, 1, 1],
  [2, 2],
];

const RHYTHM_CELLS_4_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1, 2],
  [1, 0.5, 0.5, 2],
  [2, 0.5, 0.5, 1],
  [1, 1, 0.5, 0.5, 1],
];

const RHYTHM_CELLS_3_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1, 1],
  [2, 1],
  [1, 2],
  [3],
];

const RHYTHM_CELLS_3_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1, 1],
  [1, 0.5, 0.5, 1],
];

const RHYTHM_CELLS_2_4_SIMPLE: ReadonlyArray<readonly number[]> = [
  [1, 1],
  [2],
];

const RHYTHM_CELLS_2_4_EIGHTHS: ReadonlyArray<readonly number[]> = [
  [0.5, 0.5, 1],
  [1, 0.5, 0.5],
];

function getRhythmCellPool(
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

function buildDiatonicScalePool(params: {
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

function resolveStageAndFocus(config: ExerciseGeneratorConfig): {
  stage: number;
  dimensionFocus: SightReadingDimensionFocus;
  clef: StaffClef;
  hand: 'right' | 'left';
  keyId: string;
  allowAccidentals: boolean;
  allowEighths: boolean;
  allowPositionShifts: boolean;
  maxIntervalSemitones: number;
  timeSignature: [number, number];
  bars: number;
  tempoBpm: number;
  recommendedMode: PracticeMode;
  minMidi: number;
  maxMidi: number;
} {
  const c = config.constraints;
  const diff = Math.max(1, Math.min(10, Math.round(config.difficulty)));
  const rng = createSeededRng(deriveSeed(config.seed, `stage-d${diff}`));

  const explicitStage = parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage);
  const explicitDimension = c.sightReadingDimension;
  let stage: number;
  let dimensionFocus: SightReadingDimensionFocus;

  if (explicitDimension) {
    dimensionFocus = explicitDimension;
    stage =
      explicitDimension === 'five-finger-stepwise'
        ? 1
        : explicitDimension === 'bass-five-finger' || explicitDimension === 'gentle-skips'
          ? 2
          : explicitDimension === 'position-shift' || explicitDimension === 'rhythmic-variety'
            ? 3
            : 4;
  } else if (explicitStage === 1) {
    stage = 1;
    dimensionFocus = 'five-finger-stepwise';
  } else if (explicitStage === 2) {
    stage = 2;
    dimensionFocus =
      c.clef === 'bass'
        ? 'bass-five-finger'
        : c.clef === 'treble'
          ? 'gentle-skips'
          : rng.next() < 0.5
            ? 'bass-five-finger'
            : 'gentle-skips';
  } else if (diff <= 2) {
    stage = 1;
    dimensionFocus = 'five-finger-stepwise';
  } else if (diff === 3) {
    stage = 2;
    if (c.clef === 'bass') {
      dimensionFocus = 'bass-five-finger';
    } else if (c.clef === 'treble') {
      dimensionFocus = 'gentle-skips';
    } else if (c.maxIntervalSemitones !== undefined && c.maxIntervalSemitones <= 2) {
      dimensionFocus = 'bass-five-finger';
    } else {
      dimensionFocus = rng.next() < 0.5 ? 'bass-five-finger' : 'gentle-skips';
    }
  } else if (diff === 4) {
    stage = 3;
    if (c.allowEighths === true || c.allowPositionShifts === false) {
      dimensionFocus = 'rhythmic-variety';
    } else if (c.allowPositionShifts === true || c.allowEighths === false) {
      dimensionFocus = 'position-shift';
    } else {
      dimensionFocus = rng.next() < 0.5 ? 'position-shift' : 'rhythmic-variety';
    }
  } else {
    stage = 4;
    if (c.allowAccidentals === false) {
      dimensionFocus = c.allowEighths ? 'rhythmic-variety' : 'gentle-skips';
    } else {
      dimensionFocus = 'key-signature';
    }
  }

  // Clef & hand resolution (strictly single-staff, single-hand)
  const clef: StaffClef =
    c.clef === 'bass'
      ? 'bass'
      : c.clef === 'treble'
        ? 'treble'
        : dimensionFocus === 'bass-five-finger'
          ? 'bass'
          : stage >= 3 && rng.next() < 0.35 && !explicitDimension
            ? 'bass'
            : 'treble';
  const hand: 'right' | 'left' = clef === 'treble' ? 'right' : 'left';

  // Key signature resolution
  let keyId = 'c-major';
  const allowAccidentals =
    c.allowAccidentals !== undefined ? c.allowAccidentals : stage >= 4;

  if (allowAccidentals) {
    if (c.scaleKeyId && KEY_SCALE_STEPS[c.scaleKeyId]) {
      keyId = c.scaleKeyId;
    } else if (c.sharpsOrFlats === 2) {
      keyId = 'd-major';
    } else if (c.sharpsOrFlats === 1) {
      keyId = 'g-major';
    } else if (c.sharpsOrFlats === -1) {
      keyId = 'f-major';
    } else if (dimensionFocus === 'key-signature' || stage >= 4) {
      keyId = rng.next() < 0.5 ? 'g-major' : 'f-major';
    }
  }

  // Rhythmic & interval caps (changing one primary dimension per stage)
  const allowEighths =
    c.allowEighths !== undefined
      ? c.allowEighths
      : dimensionFocus === 'rhythmic-variety';

  const allowPositionShifts =
    c.allowPositionShifts !== undefined
      ? c.allowPositionShifts
      : dimensionFocus === 'position-shift';

  const maxIntervalSemitones =
    c.maxIntervalSemitones !== undefined
      ? Math.min(7, c.maxIntervalSemitones)
      : dimensionFocus === 'five-finger-stepwise' || dimensionFocus === 'bass-five-finger'
        ? 2
        : dimensionFocus === 'position-shift'
          ? 5
          : 4;

  // Time signature & bars
  const defaultSig: [number, number] =
    dimensionFocus === 'gentle-skips' && rng.next() < 0.45 ? [3, 4] : [4, 4];
  const timeSignature: [number, number] =
    c.timeSignature &&
    (c.timeSignature[0] === 2 || c.timeSignature[0] === 3 || c.timeSignature[0] === 4) &&
    c.timeSignature[1] === 4
      ? c.timeSignature
      : defaultSig;

  const bars = Math.max(
    1,
    Math.min(2, c.bars ?? (diff <= 1 ? 1 : 2))
  );

  // Register range (respecting explicit constraints, else tight 5- or 6-note position window)
  let naturalMin = clef === 'treble' ? 60 : 48; // C4 or C3
  let naturalMax = clef === 'treble' ? 67 : 55; // G4 or G3

  if (keyId === 'g-major' || keyId === 'd-major') {
    naturalMin = clef === 'treble' ? 62 : 50; // D4–A4 or D3–A3
    naturalMax = clef === 'treble' ? 69 : 57;
  } else if (keyId === 'a-minor') {
    naturalMin = clef === 'treble' ? 57 : 45;
    naturalMax = clef === 'treble' ? 67 : 55;
  } else if (keyId === 'f-major') {
    naturalMin = clef === 'treble' ? 65 : 53; // F4–C5 or F3–C4 (includes Bb4 / Bb3)
    naturalMax = clef === 'treble' ? 72 : 60;
  } else if (allowPositionShifts) {
    // Allow 1-step shift above 5-finger position
    naturalMin = clef === 'treble' ? 60 : 48;
    naturalMax = clef === 'treble' ? 69 : 57;
  }

  let safeMin = Math.max(c.minMidi, naturalMin);
  let safeMax = Math.min(c.maxMidi, naturalMax);
  if (
    safeMin > safeMax ||
    buildDiatonicScalePool({ keyId, minMidi: safeMin, maxMidi: safeMax }).length < 4
  ) {
    safeMin = c.minMidi;
    safeMax = c.maxMidi;
  }

  // Ensure single-bar excerpts in 2/4 or 3/4 still contain >= 4 notes
  const effectiveBars = timeSignature[0] <= 3 && bars < 2 ? 2 : bars;

  const tempoBpm = Math.max(
    54,
    Math.min(92, c.tempoBpm || (stage <= 1 ? 68 : stage <= 3 ? 72 : 76))
  );

  const recommendedMode: PracticeMode =
    config.practiceMode ?? (diff >= 6 ? 'flow' : 'wait');

  return {
    stage,
    dimensionFocus,
    clef,
    hand,
    keyId,
    allowAccidentals,
    allowEighths,
    allowPositionShifts,
    maxIntervalSemitones,
    timeSignature,
    bars: effectiveBars,
    tempoBpm,
    recommendedMode,
    minMidi: safeMin,
    maxMidi: safeMax,
  };
}

function assignFingeringsAndCountShifts(params: {
  midis: readonly number[];
  clef: StaffClef;
  preferFlats: boolean;
  allowPositionShifts: boolean;
}): { fingers: Array<1 | 2 | 3 | 4 | 5>; shiftCount: number } {
  const { midis, clef, preferFlats, allowPositionShifts } = params;
  const diatonics = midis.map(
    (m) => buildStaffPositionInfo(m, clef, preferFlats).diatonicFromC4
  );
  const minDiatonic = Math.min(...diatonics);
  const maxDiatonic = Math.max(...diatonics);

  // Base 5-finger anchor covers [anchor .. anchor + 4]
  let anchor = minDiatonic;
  let shiftCount = 0;
  const fingers: Array<1 | 2 | 3 | 4 | 5> = [];

  for (let i = 0; i < diatonics.length; i++) {
    const d = diatonics[i];
    if (d < anchor || d > anchor + 4) {
      if (allowPositionShifts) {
        anchor = d < anchor ? d : d - 4;
        shiftCount += 1;
      }
    } else if (maxDiatonic - minDiatonic <= 4) {
      anchor = minDiatonic;
    }

    const offset = Math.max(0, Math.min(4, d - anchor));
    const finger = (clef === 'treble' ? offset + 1 : 5 - offset) as 1 | 2 | 3 | 4 | 5;
    fingers.push(finger);
  }

  return { fingers, shiftCount };
}

function generateContourNotes(params: {
  pool: readonly number[];
  count: number;
  maxIntervalSemitones: number;
  allowPositionShifts: boolean;
  requiredPitchClass?: number;
  tonicPitchClass: number;
  seed: number;
}): number[] {
  const {
    pool,
    count,
    maxIntervalSemitones,
    allowPositionShifts,
    requiredPitchClass,
    tonicPitchClass,
    seed,
  } = params;
  const rng = createSeededRng(deriveSeed(seed, 'contour'));

  if (pool.length === 0) {
    return Array.from({ length: count }, () => 60);
  }

  // Pick tonic-anchored starting note if available inside pool
  const tonicIndices = pool
    .map((m, idx) => ({ m, idx }))
    .filter((entry) => ((entry.m % 12) + 12) % 12 === tonicPitchClass);
  const startIdx =
    tonicIndices.length > 0
      ? tonicIndices[0].idx
      : Math.floor(rng.next() * Math.min(3, pool.length));

  // Without position shifts, clamp note pool to a 5-note window around start
  const activePool =
    !allowPositionShifts && pool.length > 5
      ? pool.slice(Math.max(0, Math.min(pool.length - 5, startIdx)), Math.max(0, Math.min(pool.length - 5, startIdx)) + 5)
      : [...pool];

  const adjustedStartIdx = Math.max(0, activePool.indexOf(pool[startIdx]));
  const indices: number[] = [adjustedStartIdx];

  for (let step = 1; step < count; step++) {
    const prevIdx = indices[step - 1];
    const prevMidi = activePool[prevIdx];
    const isLastNote = step === count - 1;

    // On final note, prefer returning to tonic or stepwise resolution
    if (isLastNote) {
      const tonicEnd = activePool.findIndex(
        (m) =>
          ((m % 12) + 12) % 12 === tonicPitchClass &&
          Math.abs(m - prevMidi) <= maxIntervalSemitones
      );
      if (tonicEnd !== -1 && tonicEnd !== prevIdx) {
        indices.push(tonicEnd);
        continue;
      }
    }

    const maxDiatonicJump = maxIntervalSemitones <= 2 ? 1 : maxIntervalSemitones <= 4 ? 2 : 3;
    const candidates: number[] = [];
    for (let idx = 0; idx < activePool.length; idx++) {
      if (idx === prevIdx) continue;
      const semitoneDist = Math.abs(activePool[idx] - prevMidi);
      const diatonicDist = Math.abs(idx - prevIdx);
      if (semitoneDist <= maxIntervalSemitones && diatonicDist <= maxDiatonicJump) {
        candidates.push(idx);
      }
    }

    if (candidates.length === 0) {
      const fallback = prevIdx + 1 < activePool.length ? prevIdx + 1 : Math.max(0, prevIdx - 1);
      indices.push(fallback);
    } else {
      // Slightly prefer stepwise neighbors for singable sight-reading contour
      const stepwise = candidates.filter((idx) => Math.abs(idx - prevIdx) === 1);
      if (stepwise.length > 0 && (maxIntervalSemitones <= 2 || rng.next() < 0.7)) {
        indices.push(stepwise[Math.floor(rng.next() * stepwise.length)]);
      } else {
        indices.push(candidates[Math.floor(rng.next() * candidates.length)]);
      }
    }
  }

  const midis = indices.map((idx) => activePool[idx]);

  // If practicing a 1-accidental key signature (F# in G major or Bb in F major), ensure it appears
  if (
    requiredPitchClass !== undefined &&
    !midis.some((m) => ((m % 12) + 12) % 12 === requiredPitchClass)
  ) {
    const reqMidi = activePool.find((m) => ((m % 12) + 12) % 12 === requiredPitchClass);
    if (reqMidi !== undefined && midis.length >= 3) {
      // Find a slot whose neighbors stay within maxIntervalSemitones
      for (let i = 1; i < midis.length - 1; i++) {
        if (
          Math.abs(midis[i - 1] - reqMidi) <= maxIntervalSemitones &&
          Math.abs(midis[i + 1] - reqMidi) <= maxIntervalSemitones
        ) {
          midis[i] = reqMidi;
          break;
        }
      }
    }
  }

  return midis;
}

export const sightReadingExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: SIGHT_READING_GENERATOR_ID,
  generatorVersion: SIGHT_READING_GENERATOR_VERSION,
  supportedTypes: ['simple-sight-reading'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 72,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 68,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'right',
    hintAvailable: true,
  },

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    const c = config.constraints;
    const extended = usesExtendedCurriculumStage(config);
    const explicitStage = parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage);
    const twoHandAllowed =
      extended &&
      ((explicitStage ?? 0) >= 2 ||
        (c.sightReadingDimension && TWO_HAND_SR_DIMENSIONS.has(c.sightReadingDimension)) ||
        (explicitStage === undefined && config.difficulty >= 7));

    if (!twoHandAllowed) {
      if (c.clef === 'grand') {
        errors.push(
          'Elementary sight-reading v1 is strictly single-staff; grand staff belongs to two-hand coordination (WP 10.6).'
        );
      }
      if (c.hand === 'both') {
        errors.push(
          'Elementary sight-reading v1 trains single-hand reading ("right" on treble or "left" on bass).'
        );
      }
      if (c.clef === 'treble' && c.hand === 'left') {
        errors.push('Treble clef sight-reading requires hand="right".');
      }
      if (c.clef === 'bass' && c.hand === 'right') {
        errors.push('Bass clef sight-reading requires hand="left".');
      }
    }
    if (c.bars > 4) {
      errors.push('Elementary sight-reading excerpts should remain short (1 to 4 bars).');
    }
    if (c.timeSignature[1] !== 4 || c.timeSignature[0] < 2 || c.timeSignature[0] > 4) {
      errors.push('Elementary sight-reading v1 supports 2/4, 3/4, or 4/4 meters.');
    }
    if (
      c.scaleKeyId &&
      !KEY_SCALE_STEPS[c.scaleKeyId]
    ) {
      errors.push(
        `Unsupported sight-reading key "${c.scaleKeyId}". Supported keys: c-major, g-major, f-major, d-major, and a-minor.`
      );
    }
    if (
      c.allowAccidentals === false &&
      ((c.scaleKeyId && c.scaleKeyId !== 'c-major' && c.scaleKeyId !== 'a-minor') ||
        (c.sharpsOrFlats !== undefined && c.sharpsOrFlats !== 0))
    ) {
      errors.push(
        'Non-C-Major key signature contradicts constraints.allowAccidentals=false.'
      );
    }

    // Check that at least 4 diatonic notes exist inside requested MIDI range
    const keyId =
      c.scaleKeyId ??
      (c.sharpsOrFlats === 2
        ? 'd-major'
        : c.sharpsOrFlats === 1
          ? 'g-major'
          : c.sharpsOrFlats === -1
            ? 'f-major'
            : 'c-major');
    const pool = buildDiatonicScalePool({
      keyId,
      minMidi: c.minMidi,
      maxMidi: c.maxMidi,
    });
    if (pool.length < 4) {
      errors.push(
        `Range [${c.minMidi}, ${c.maxMidi}] contains fewer than 4 diatonic notes in ${keyId}.`
      );
    }

    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    // Extended Clave 17 Stages (alternating staves + two-hand reading Stages 3..6)
    if (usesExtendedCurriculumStage(config)) {
      const c = config.constraints;
      const requestedStage: 1 | 2 | 3 | 4 | 5 | 6 =
        parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage) ??
        (c.sightReadingDimension === 'alternating-staves'
          ? 2
          : c.sightReadingDimension === 'two-hand-simple'
            ? 3
            : c.sightReadingDimension === 'two-hand-independent'
              ? 4
              : c.sightReadingDimension === 'unfamiliar-continuity'
                ? 5
                : c.sightReadingDimension === 'repertoire-transfer'
                  ? 6
                  : config.difficulty >= 9
                    ? 6
                    : config.difficulty >= 8
                      ? 5
                      : 4);

      if (
        requestedStage >= 2 &&
        (requestedStage >= 3 ||
          c.sightReadingDimension === 'alternating-staves' ||
          c.clef === 'grand' ||
          c.hand === 'both' ||
          c.pedagogicalStage !== undefined)
      ) {
        const rng = createSeededRng(deriveSeed(config.seed, `sr-ext-${requestedStage}`));
        const dimensionFocus: SightReadingDimensionFocus =
          c.sightReadingDimension ??
          (requestedStage === 2
            ? 'alternating-staves'
            : requestedStage === 3
              ? 'two-hand-simple'
              : requestedStage === 4
                ? 'two-hand-independent'
                : requestedStage === 5
                  ? 'unfamiliar-continuity'
                  : 'repertoire-transfer');

        const stage6Selection =
          requestedStage === 6
            ? selectUnrehearsedSightReadingExcerpt({
                seenStimulusIds: c.seenStimulusIds,
                exposureRecords: c.repertoireExposureRecords,
                rehearsedPieceIds: c.rehearsedPieceIds,
                customPieces: c.customRepertoirePieces,
                seed: config.seed,
                forceGeneratedFallback: c.forceGeneratedFallback,
              })
            : null;
        const repertoireExcerpt: CuratedUnrehearsedExcerpt | null = stage6Selection?.excerpt ?? null;

        const keyId =
          repertoireExcerpt?.keyId ??
          (c.scaleKeyId && KEY_SCALE_STEPS[c.scaleKeyId]
            ? c.scaleKeyId
            : requestedStage >= 5
              ? rng.pick(['g-major', 'f-major', 'd-major', 'a-minor'] as const)
              : 'c-major');
        const keyDef = KEY_SIGNATURE_CATALOG[keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];
        const timeSignature: [number, number] = repertoireExcerpt
          ? [...repertoireExcerpt.timeSignature] as [number, number]
          : c.timeSignature &&
              (c.timeSignature[0] === 2 || c.timeSignature[0] === 3 || c.timeSignature[0] === 4) &&
              c.timeSignature[1] === 4
            ? c.timeSignature
            : [4, 4];
        const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
        const bars = repertoireExcerpt
          ? repertoireExcerpt.bars
          : Math.max(2, Math.min(4, c.bars || 2));
        const totalBeats = bars * beatsPerMeasure;
        const tempoBpm = repertoireExcerpt
          ? repertoireExcerpt.tempoBpm
          : Math.max(58, Math.min(92, c.tempoBpm || (requestedStage >= 5 ? 74 : 68)));

        const noteItems: SightReadingNoteItem[] = [];
        const noteEvents: NoteEvent[] = [];
        const rhRhythmOnsets: number[] = [];
        const rhRhythmDurs: number[] = [];
        let noteIdx = 0;

        if (repertoireExcerpt) {
          for (const rawNote of repertoireExcerpt.notes) {
            const hand: 'right' | 'left' = rawNote.hand === 'left' ? 'left' : 'right';
            const clef: StaffClef = hand === 'left' ? 'bass' : 'treble';
            const pitch = buildPitchSpelling(rawNote.midi, keyDef.preferFlats);
            const staff = buildStaffPositionInfo(rawNote.midi, clef, keyDef.preferFlats);
            const finger = (rawNote.finger ?? (hand === 'right' ? 3 : 3)) as 1 | 2 | 3 | 4 | 5;
            const measureIndex = Math.max(0, Math.floor((rawNote.startBeat + 1e-6) / beatsPerMeasure));
            const beatInMeasure = Math.round((rawNote.startBeat - measureIndex * beatsPerMeasure) * 1000) / 1000;
            const sym: RhythmSymbolKind =
              rawNote.durationBeats >= 4
                ? 'whole'
                : rawNote.durationBeats >= 3
                  ? 'dotted-half'
                  : rawNote.durationBeats >= 2
                    ? 'half'
                    : rawNote.durationBeats >= 1.5
                      ? 'dotted-quarter'
                      : rawNote.durationBeats < 1
                        ? 'eighth'
                        : 'quarter';
            const ev = toNoteEvent(
              {
                pitch,
                staff,
                hand,
                finger,
                startBeat: rawNote.startBeat,
                durationBeats: rawNote.durationBeats,
                velocity: rawNote.velocity ?? 84,
              },
              `sr-n${noteIdx + 1}`
            );
            noteEvents.push(ev);
            noteItems.push({
              index: noteIdx++,
              midi: rawNote.midi,
              noteName: pitch.formattedName,
              letter: pitch.letter,
              accidental: pitch.accidentalSymbol,
              octave: pitch.octave,
              diatonicFromC4: staff.diatonicFromC4,
              clef,
              hand,
              staffStepFromBottomLine: staff.staffStepFromBottomLine,
              ledgerLines: staff.ledgerLines,
              finger,
              startBeat: rawNote.startBeat,
              durationBeats: rawNote.durationBeats,
              measureIndex,
              beatInMeasure,
              symbol: sym,
            });
            if (hand === 'right') {
              rhRhythmOnsets.push(rawNote.startBeat);
              rhRhythmDurs.push(rawNote.durationBeats);
            }
          }
          if (rhRhythmOnsets.length === 0) {
            for (const item of noteItems) {
              rhRhythmOnsets.push(item.startBeat);
              rhRhythmDurs.push(item.durationBeats);
            }
          }
        } else {
          const rhPool = buildDiatonicScalePool({ keyId, minMidi: 60, maxMidi: 72 });
          const lhPool = buildDiatonicScalePool({ keyId, minMidi: 48, maxMidi: 57 });

          for (let bar = 0; bar < bars; bar++) {
            const barStart = bar * beatsPerMeasure;
            if (dimensionFocus === 'alternating-staves') {
              const isTrebleBar = bar % 2 === 0;
              const pool = isTrebleBar ? rhPool : lhPool;
              const clef: StaffClef = isTrebleBar ? 'treble' : 'bass';
              const hand: 'right' | 'left' = isTrebleBar ? 'right' : 'left';
              const barMidis = generateContourNotes({
                pool,
                count: beatsPerMeasure,
                maxIntervalSemitones: 4,
                allowPositionShifts: false,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 17,
              });
              barMidis.forEach((m, bIdx) => {
                const startBeat = barStart + bIdx;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, clef, keyDef.preferFlats);
                const finger = (hand === 'right' ? Math.min(5, Math.max(1, (bIdx % 4) + 1)) : Math.min(5, Math.max(1, 5 - (bIdx % 4)))) as 1 | 2 | 3 | 4 | 5;
                const ev = toNoteEvent({ pitch, staff, hand, finger, startBeat, durationBeats: 1, velocity: 82 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef,
                  hand,
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger,
                  startBeat,
                  durationBeats: 1,
                  measureIndex: bar,
                  beatInMeasure: bIdx,
                  symbol: 'quarter',
                });
                rhRhythmOnsets.push(startBeat);
                rhRhythmDurs.push(1);
              });
            } else {
              // Simultaneous two-hand sight-reading (Stages 3..6 generated fallback)
              const lhBeats = requestedStage === 3 ? [0, 2] : [0];
              const lhDur = requestedStage === 3 ? Math.min(2, beatsPerMeasure) : beatsPerMeasure;
              const lhMidis = generateContourNotes({
                pool: lhPool,
                count: lhBeats.length,
                maxIntervalSemitones: 5,
                allowPositionShifts: false,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 31 + 3,
              });
              lhBeats.forEach((bOffset, idx) => {
                const m = lhMidis[idx];
                const startBeat = barStart + bOffset;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, 'bass', keyDef.preferFlats);
                const ev = toNoteEvent({ pitch, staff, hand: 'left', finger: idx === 0 ? 5 : 2, startBeat, durationBeats: lhDur, velocity: 78 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef: 'bass',
                  hand: 'left',
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger: idx === 0 ? 5 : 2,
                  startBeat,
                  durationBeats: lhDur,
                  measureIndex: bar,
                  beatInMeasure: bOffset,
                  symbol: lhDur >= 4 ? 'whole' : lhDur === 3 ? 'dotted-half' : 'half',
                });
              });

              const rhCell =
                requestedStage >= 4 && beatsPerMeasure === 4
                  ? rng.pick([[1, 0.5, 0.5, 2], [0.5, 0.5, 1, 1, 1], [1, 1, 0.5, 0.5, 1]])
                  : Array.from({ length: beatsPerMeasure }, () => 1);
              const rhMidis = generateContourNotes({
                pool: rhPool,
                count: rhCell.length,
                maxIntervalSemitones: requestedStage >= 5 ? 7 : 5,
                allowPositionShifts: requestedStage >= 5,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 19,
              });

              let beatCursor = 0;
              rhCell.forEach((dur, idx) => {
                const m = rhMidis[idx];
                const startBeat = barStart + beatCursor;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, 'treble', keyDef.preferFlats);
                const sym = dur >= 2 ? 'half' : dur < 1 ? 'eighth' : 'quarter';
                const ev = toNoteEvent({ pitch, staff, hand: 'right', finger: ((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5, startBeat, durationBeats: dur, velocity: 86 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef: 'treble',
                  hand: 'right',
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger: ((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5,
                  startBeat,
                  durationBeats: dur,
                  measureIndex: bar,
                  beatInMeasure: beatCursor,
                  symbol: sym,
                });
                rhRhythmOnsets.push(startBeat);
                rhRhythmDurs.push(dur);
                beatCursor += dur;
              });
            }
          }
        }

        const rhythmEvents = buildStructuredRhythmEvents({
          timeSignature,
          onsetBeats: rhRhythmOnsets,
          durationsBeats: rhRhythmDurs,
          isRestAt: rhRhythmDurs.map(() => false),
        });

        const startNote = noteItems[0];
        const stageLabel = CURRICULUM_STAGE_LABELS[requestedStage];
        const recommendedMode: PracticeMode = requestedStage >= 4 ? 'flow' : 'wait';

        const isRepertoireTransfer = Boolean(requestedStage === 6 && repertoireExcerpt);
        const isStage6GeneratedFallback = Boolean(requestedStage === 6 && !repertoireExcerpt);
        const isUnfamiliarNotVerified = Boolean(
          isRepertoireTransfer &&
            stage6Selection?.unfamiliarityStatus === 'unfamiliarity-not-verified'
        );
        const isUnfamiliarTransfer =
          requestedStage === 5 ||
          isRepertoireTransfer ||
          isStage6GeneratedFallback ||
          dimensionFocus === 'unfamiliar-continuity';

        const stimulusSourceCategory = isRepertoireTransfer
          ? 'unfamiliar-repertoire'
          : 'unfamiliar-generated';
        const stimulusSource: 'generated' | 'repertoire' = isRepertoireTransfer ? 'repertoire' : 'generated';
        const transferKind: 'unfamiliar-pattern' | 'unrehearsed-repertoire' = isRepertoireTransfer
          ? 'unrehearsed-repertoire'
          : 'unfamiliar-pattern';

        const pieceId = computeExerciseId({
          generatorId: SIGHT_READING_GENERATOR_ID,
          generatorVersion: SIGHT_READING_GENERATOR_VERSION,
          exerciseType: 'simple-sight-reading',
          seed: config.seed,
        });
        const stimulusId = repertoireExcerpt ? repertoireExcerpt.stimulusId : `sr-gen-${pieceId}`;

        const unfamiliarContextReason = isUnfamiliarNotVerified
          ? `Unfamiliarity not verified — user-imported score (${repertoireExcerpt!.meta.sourceTitle}) has unknown prior exposure; not counted as verified repertoire transfer.`
          : isRepertoireTransfer
            ? `Unrehearsed repertoire excerpt (${repertoireExcerpt!.meta.sourceTitle}, bars ${repertoireExcerpt!.meta.excerptRangeBars.join('–')})`
            : isStage6GeneratedFallback
              ? 'Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire — curated/custom unseen repertoire pool exhausted or bypassed)'
              : requestedStage === 5
                ? 'Synthetic unfamiliar pattern for pulse continuity and slip recovery (not repertoire transfer)'
                : undefined;

        const assessmentConditions = {
          preparationPreviewSec: isRepertoireTransfer ? 15 : 10,
          tempoPolicy: 'fixed-metronome' as const,
          playbackAllowed: false,
          continueAfterErrors: requestedStage >= 5,
          hintsDisabled: isRepertoireTransfer,
          hiddenBeforeStart: isRepertoireTransfer,
        };

        const title = isRepertoireTransfer
          ? `Unrehearsed Repertoire: ${repertoireExcerpt!.meta.sourceTitle}`
          : isStage6GeneratedFallback
            ? `Generated Unfamiliar-Pattern Reading (${keyDef.label} · ${timeSignature.join('/')})`
            : `Sight-Reading ${stageLabel} (${keyDef.label} · ${timeSignature.join('/')})`;

        const instructions = isRepertoireTransfer
          ? `Unrehearsed repertoire first-attempt protocol (${repertoireExcerpt!.meta.composer}, bars ${repertoireExcerpt!.meta.excerptRangeBars.join('–')}): reveal the score only when ready to begin and read continuously without hints or prior preview.`
          : isStage6GeneratedFallback
            ? `Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire): no unseen repertoire excerpt remained, so read this freshly generated ${keyDef.label} passage in Flow Mode without stopping.`
            : requestedStage === 5
              ? `Continuity & recovery reading in ${keyDef.label}: maintain pulse across the barlines and recover immediately onto the next beat if a note slips.`
              : `${stageLabel}: scan ${keyDef.label} and ${timeSignature.join('/')} meter, then read straight through at a steady pulse.`;

        const piece: Piece = {
          id: `${pieceId}-piece`,
          title,
          composer: isRepertoireTransfer
            ? repertoireExcerpt!.meta.composer
            : requestedStage >= 5
              ? 'Generated Unfamiliar Sight-Reading Pattern'
              : 'Sight-Reading Studio',
          category: isRepertoireTransfer ? 'composition' : 'etude',
          difficulty: difficultyNumberToLabel(config.difficulty),
          keySignature: keyDef.label,
          sharpsOrFlats: keyDef.sharpsOrFlats,
          timeSignature,
          defaultTempo: tempoBpm,
          defaultHand: 'both',
          totalBeats,
          notes: noteEvents,
          description: instructions,
        };

        const continuityWindowMs = c.pauseThresholdMs ?? 1400;
        const answerPayload: SightReadingAnswerPayload = {
          kind: 'sight-reading',
          clef: 'grand',
          hand: 'both',
          keyId: keyDef.id,
          keyLabel: keyDef.label,
          sharpsOrFlats: keyDef.sharpsOrFlats,
          preferFlats: keyDef.preferFlats,
          timeSignature,
          beatsPerMeasure,
          totalBeats,
          bars,
          stage: requestedStage,
          curriculumStage: requestedStage,
          curriculumStageLabel: stageLabel,
          dimensionFocus,
          dimensionLabel: isStage6GeneratedFallback
            ? 'Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire)'
            : DIMENSION_LABELS[dimensionFocus],
          allowAccidentals: keyId !== 'c-major' || noteItems.some((n) => n.accidental !== ''),
          allowEighths: requestedStage >= 4 || noteItems.some((n) => n.durationBeats < 1 - 0.001),
          maxIntervalSemitones: requestedStage >= 5 ? 12 : 5,
          positionShiftCount: requestedStage >= 5 ? 1 : 0,
          minMidi: Math.min(...noteItems.map((n) => n.midi)),
          maxMidi: Math.max(...noteItems.map((n) => n.midi)),
          startingNoteName: startNote.noteName,
          startingFinger: startNote.finger,
          tempoBpm,
          notes: noteItems,
          rhythmEvents,
          expectedNotes: noteEvents,
          recommendedMode,
          isUnfamiliarTransfer,
          pauseThresholdMs: continuityWindowMs,
          continuityWindowMs,
          stimulusId,
          stimulusSource,
          stimulusSourceCategory,
          transferKind,
          ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
          noveltyCheckPassed: requestedStage === 6 ? Boolean(stage6Selection?.noveltyCheckPassed) : undefined,
          isFirstAttempt: requestedStage === 6 ? isRepertoireTransfer : undefined,
          hiddenBeforeStart: assessmentConditions.hiddenBeforeStart,
          hintsDisabled: assessmentConditions.hintsDisabled,
          ...(stage6Selection ? { exposureStatus: stage6Selection.exposureStatus } : {}),
          ...(stage6Selection ? { unfamiliarityStatus: stage6Selection.unfamiliarityStatus } : {}),
          ...(repertoireExcerpt ? { repertoireSourceMeta: repertoireExcerpt.meta } : {}),
          assessmentConditions,
        };

        return {
          id: pieceId,
          fingerprint: computeExerciseFingerprint({
            exerciseType: 'simple-sight-reading',
            answerPayload,
            piece,
          }),
          generatorId: SIGHT_READING_GENERATOR_ID,
          generatorVersion: SIGHT_READING_GENERATOR_VERSION,
          seed: config.seed,
          exerciseType: 'simple-sight-reading',
          targetSkillIds: config.targetSkillIds,
          supportingSkillIds: config.supportingSkillIds ?? [],
          difficulty: config.difficulty,
          difficultyLabel: difficultyNumberToLabel(config.difficulty),
          title,
          instructions,
          hintText: isRepertoireTransfer
            ? undefined
            : `Keep moving across barlines—if a note slips, skip forward to the next downbeat rather than stopping.`,
          piece,
          expectedNotes: noteEvents,
          answerPayload,
          evaluationProfile: isRepertoireTransfer
            ? 'sight-reading-repertoire-transfer-v1'
            : `sight-reading-stage-${requestedStage}`,
          practiceMode: recommendedMode,
          constraints: {
            ...config.constraints,
            clef: 'grand',
            hand: 'both',
            minMidi: Math.min(...noteItems.map((n) => n.midi)),
            maxMidi: Math.max(...noteItems.map((n) => n.midi)),
            allowAccidentals: answerPayload.allowAccidentals,
            hintAvailable: !assessmentConditions.hintsDisabled,
            sightReadingStage: requestedStage,
            pedagogicalStage: requestedStage,
            sightReadingDimension: dimensionFocus,
            bars,
            timeSignature,
          },
          pedagogicalStage: requestedStage,
          pedagogicalStageLabel: stageLabel,
          taskMode: isRepertoireTransfer
            ? 'unrehearsed-repertoire-transfer'
            : requestedStage === 5 || isStage6GeneratedFallback
              ? 'unfamiliar-continuity-reading'
              : dimensionFocus,
          assessedDimensions:
            requestedStage === 5
              ? ['pitch-accuracy', 'rhythm-accuracy', 'continuity', 'slip-recovery']
              : requestedStage === 6
                ? ['pitch-accuracy', 'rhythm-accuracy', 'continuity', ...(isRepertoireTransfer ? ['repertoire-transfer'] : [])]
                : ['pitch-accuracy', 'rhythm-accuracy'],
          stimulusId,
          stimulusSource,
          stimulusSourceCategory,
          ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
          ...(isUnfamiliarTransfer
            ? {
                transferEvidence: {
                  isTransferAttempt: true,
                  unfamiliarContext: true,
                  transferKind,
                  stimulusSourceCategory,
                  contextId: isRepertoireTransfer
                    ? `sr-repertoire-${stimulusId}`
                    : `sr-stage-${requestedStage}-${dimensionFocus}`,
                  contextLabel: unfamiliarContextReason ?? `${stageLabel} (${keyDef.label})`,
                  verified: false,
                  eligibleSkillIds: config.targetSkillIds.includes('sight-reading-elementary')
                    ? ['sight-reading-elementary']
                    : [...config.targetSkillIds],
                },
              }
            : {}),
          createdAt,
        };
      }
    }

    const resolved = resolveStageAndFocus(config);
    const keyDef = KEY_SIGNATURE_CATALOG[resolved.keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];
    const beatsPerMeasure = getBeatsPerMeasure(resolved.timeSignature);
    const totalBeats = resolved.bars * beatsPerMeasure;
    const rng = createSeededRng(deriveSeed(config.seed, 'sight-rhythm'));

    // Build deterministic rhythm sequence across all bars, guaranteeing >= 4 notes total
    const rawPool = getRhythmCellPool(resolved.timeSignature, resolved.allowEighths);
    const minNotesPerBar = Math.ceil(4 / resolved.bars);
    const cellPool = rawPool.filter((cell) => cell.length >= minNotesPerBar);
    const activeCells = cellPool.length > 0 ? cellPool : [[1, 1, 1, 1]];
    const durationsBeats: number[] = [];
    const onsetBeats: number[] = [];
    let cursor = 0;

    for (let bar = 0; bar < resolved.bars; bar++) {
      // Keep final bar slightly calmer (prefer ending on half or quarter cadence)
      const picked =
        bar === resolved.bars - 1 && !resolved.allowEighths
          ? activeCells[0]
          : activeCells[Math.floor(rng.next() * activeCells.length)];
      for (const dur of picked) {
        onsetBeats.push(Math.round(cursor * 1000) / 1000);
        durationsBeats.push(dur);
        cursor += dur;
      }
    }

    // Keep within compact elementary length (4..10 notes max)
    const isRestAt = durationsBeats.map(() => false);
    const rhythmEvents = buildStructuredRhythmEvents({
      timeSignature: resolved.timeSignature,
      onsetBeats,
      durationsBeats,
      isRestAt,
    });

    const pool = buildDiatonicScalePool({
      keyId: resolved.keyId,
      minMidi: resolved.minMidi,
      maxMidi: resolved.maxMidi,
    });

    const tonicPc = KEY_SCALE_STEPS[resolved.keyId][0];
    const requiredPc =
      resolved.keyId === 'g-major' || resolved.keyId === 'd-major'
        ? 6 // F#
        : resolved.keyId === 'f-major'
          ? 10 // Bb
          : undefined;

    const midis = generateContourNotes({
      pool,
      count: durationsBeats.length,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      allowPositionShifts: resolved.allowPositionShifts,
      requiredPitchClass: requiredPc,
      tonicPitchClass: tonicPc,
      seed: config.seed,
    });

    const { fingers, shiftCount } = assignFingeringsAndCountShifts({
      midis,
      clef: resolved.clef,
      preferFlats: keyDef.preferFlats,
      allowPositionShifts: resolved.allowPositionShifts,
    });

    const noteItems: SightReadingNoteItem[] = [];
    const noteEvents: NoteEvent[] = [];

    for (let i = 0; i < midis.length; i++) {
      const midi = midis[i];
      const pitch = buildPitchSpelling(midi, keyDef.preferFlats);
      const staff = buildStaffPositionInfo(midi, resolved.clef, keyDef.preferFlats);
      const rEvent = rhythmEvents[i];
      const finger = fingers[i];

      const structured: StructuredMusicalNote = {
        pitch,
        staff,
        hand: resolved.hand,
        finger,
        startBeat: onsetBeats[i],
        durationBeats: durationsBeats[i],
        velocity: 84,
      };
      const ev = toNoteEvent(structured, `sr-n${i + 1}`);
      noteEvents.push(ev);

      noteItems.push({
        index: i,
        midi,
        noteName: pitch.formattedName,
        letter: pitch.letter,
        accidental: pitch.accidentalSymbol,
        octave: pitch.octave,
        diatonicFromC4: staff.diatonicFromC4,
        clef: resolved.clef,
        hand: resolved.hand,
        staffStepFromBottomLine: staff.staffStepFromBottomLine,
        ledgerLines: staff.ledgerLines,
        finger,
        startBeat: onsetBeats[i],
        durationBeats: durationsBeats[i],
        measureIndex: rEvent.measureIndex,
        beatInMeasure: rEvent.beatInMeasure,
        symbol: rEvent.symbol,
      });
    }

    const actualMin = Math.min(...midis);
    const actualMax = Math.max(...midis);
    const clefLabel = resolved.clef === 'treble' ? 'Treble Clef' : 'Bass Clef';
    const handLabel = resolved.hand === 'right' ? 'Right Hand' : 'Left Hand';
    const meterLabel = resolved.timeSignature.join('/');
    const dimensionLabel = DIMENSION_LABELS[resolved.dimensionFocus];
    const startNote = noteItems[0];

    const keyReminder =
      resolved.keyId === 'd-major'
        ? 'Watch the F# and C# in the D Major key signature.'
        : resolved.keyId === 'g-major'
          ? 'Watch the F# in the G Major key signature.'
          : resolved.keyId === 'f-major'
            ? 'Watch the Bb in the F Major key signature.'
            : resolved.keyId === 'a-minor'
              ? 'Hear the A Minor tonal center (no sharps or flats in the key signature).'
              : 'All pitches stay inside C Major natural notes.';

    const title = `Sight-Reading (${clefLabel} · ${keyDef.label} · ${meterLabel})`;
    const instructions = `Scan the ${clefLabel.toLowerCase()}, ${keyDef.label} key signature, and ${meterLabel} meter first, then sight-read this ${resolved.bars}-bar ${handLabel.toLowerCase()} passage starting on ${startNote.noteName} (finger ${startNote.finger}). ${keyReminder}`;
    const hintText = `Keep your ${handLabel.toLowerCase()} anchored at ${startNote.noteName} (finger ${startNote.finger}) and read note steps/skips relative to it without looking down at your hands.`;

    const exerciseConstraints: ExerciseConstraints = {
      ...config.constraints,
      clef: resolved.clef,
      hand: resolved.hand,
      minMidi: actualMin,
      maxMidi: actualMax,
      allowAccidentals: resolved.allowAccidentals,
      allowEighths: resolved.allowEighths,
      allowPositionShifts: resolved.allowPositionShifts,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      scaleKeyId: keyDef.id,
      timeSignature: resolved.timeSignature,
      bars: resolved.bars,
      tempoBpm: resolved.tempoBpm,
      sightReadingDimension: resolved.dimensionFocus,
    };

    const pieceId = computeExerciseId({
      generatorId: SIGHT_READING_GENERATOR_ID,
      generatorVersion: SIGHT_READING_GENERATOR_VERSION,
      exerciseType: 'simple-sight-reading',
      seed: config.seed,
    });

    const piece: Piece = {
      id: `${pieceId}-piece`,
      title,
      composer: 'Sight-Reading Studio',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keyDef.label,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      timeSignature: resolved.timeSignature,
      defaultTempo: resolved.tempoBpm,
      defaultHand: resolved.hand,
      totalBeats,
      notes: noteEvents,
      description: instructions,
    };

    const curriculumStage = (resolved.stage === 1 ? 1 : 2) as 1 | 2;
    const answerPayload: SightReadingAnswerPayload = {
      kind: 'sight-reading',
      clef: resolved.clef,
      hand: resolved.hand,
      keyId: keyDef.id,
      keyLabel: keyDef.label,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      preferFlats: keyDef.preferFlats,
      timeSignature: resolved.timeSignature,
      beatsPerMeasure,
      totalBeats,
      bars: resolved.bars,
      stage: resolved.stage,
      curriculumStage,
      curriculumStageLabel: CURRICULUM_STAGE_LABELS[curriculumStage],
      dimensionFocus: resolved.dimensionFocus,
      dimensionLabel,
      allowAccidentals: resolved.allowAccidentals,
      allowEighths: resolved.allowEighths,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      positionShiftCount: shiftCount,
      minMidi: actualMin,
      maxMidi: actualMax,
      startingNoteName: startNote.noteName,
      startingFinger: startNote.finger,
      tempoBpm: resolved.tempoBpm,
      notes: noteItems,
      rhythmEvents,
      expectedNotes: noteEvents,
      recommendedMode: resolved.recommendedMode,
      pauseThresholdMs: config.constraints.pauseThresholdMs ?? 1400,
    };

    return {
      id: pieceId,
      fingerprint: computeExerciseFingerprint({
        exerciseType: 'simple-sight-reading',
        answerPayload,
        piece,
      }),
      generatorId: SIGHT_READING_GENERATOR_ID,
      generatorVersion: SIGHT_READING_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: 'simple-sight-reading',
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      expectedNotes: noteEvents,
      answerPayload,
      evaluationProfile: `sight-reading-stage-${resolved.stage}`,
      practiceMode: resolved.recommendedMode,
      constraints: {
        ...exerciseConstraints,
        pedagogicalStage: curriculumStage,
      },
      pedagogicalStage: curriculumStage,
      pedagogicalStageLabel: CURRICULUM_STAGE_LABELS[curriculumStage],
      createdAt,
    };
  },
};
