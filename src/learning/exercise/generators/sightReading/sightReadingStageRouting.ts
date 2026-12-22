import { PracticeMode } from '../../../../types/music';
import {
  ExerciseGeneratorConfig,
  SightReadingDimensionFocus,
} from '../../exerciseTypes';
import { StaffClef } from '../../musicalContracts';
import { createSeededRng, deriveSeed } from '../../seededRandom';
import {
  KEY_SCALE_STEPS,
  TWO_HAND_SR_DIMENSIONS,
  buildDiatonicScalePool,
} from './sightReadingConstants';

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

export function usesExtendedCurriculumStage(config: ExerciseGeneratorConfig): boolean {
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

export function resolveStageAndFocus(config: ExerciseGeneratorConfig): {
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
