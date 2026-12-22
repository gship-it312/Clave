import {
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseValidationResult,
  MelodyImitationChoiceOption,
} from '../../exerciseTypes';
import {
  KEY_SIGNATURE_CATALOG,
  buildPitchSpelling,
} from '../../musicalContracts';
import { getDiatonicScalePitchClasses } from '../sightReadingExerciseGenerator';

export const DEFAULT_CONSTRAINTS: ExerciseConstraints = {
  clef: 'treble',
  minMidi: 60, // C4
  maxMidi: 72, // C5
  allowAccidentals: false,
  allowLedgerLines: true,
  tempoBpm: 76,
  timeSignature: [4, 4],
  bars: 2,
  hand: 'right',
  hintAvailable: true,
};

export function resolveStage(difficulty: number): number {
  if (difficulty <= 1) return 1;
  if (difficulty === 2) return 2;
  if (difficulty === 3) return 3;
  if (difficulty === 4) return 4;
  return 5;
}

export function resolveKeyId(
  config: ExerciseGeneratorConfig,
  stage: number,
  rngPick: <T>(items: readonly T[]) => T
): string {
  const { allowAccidentals, sharpsOrFlats, scaleKeyId } = config.constraints;
  if (!allowAccidentals) return 'c-major';
  if (scaleKeyId && KEY_SIGNATURE_CATALOG[scaleKeyId]) return scaleKeyId;
  if (sharpsOrFlats === 1) return 'g-major';
  if (sharpsOrFlats === -1) return 'f-major';
  if (stage >= 5) return rngPick(['c-major', 'g-major', 'f-major']);
  return 'c-major';
}

export function buildDiatonicPool(keyId: string, minMidi: number, maxMidi: number): number[] {
  const pcs = getDiatonicScalePitchClasses(keyId);
  const pool: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (pcs.has(pc)) {
      pool.push(m);
    }
  }
  return pool;
}

export function describeMelodicContour(
  midis: readonly number[],
  preferFlats: boolean
): string {
  if (midis.length === 0) return '';
  if (midis.length === 1) return `single note ${buildPitchSpelling(midis[0], preferFlats).formattedName}`;

  const segments: string[] = [];
  for (let i = 1; i < midis.length; i++) {
    const diff = midis[i] - midis[i - 1];
    if (diff === 0) segments.push('repeat');
    else if (diff > 0 && diff <= 2) segments.push('step up');
    else if (diff > 2) segments.push('skip up');
    else if (diff < 0 && diff >= -2) segments.push('step down');
    else segments.push('skip down');
  }

  // Collapse immediate identical consecutive motions for crisp readability
  const compact: string[] = [];
  for (const seg of segments) {
    if (compact[compact.length - 1] !== seg) {
      compact.push(seg);
    }
  }

  const startName = buildPitchSpelling(midis[0], preferFlats).formattedName;
  return `Starts on ${startName}: ${compact.slice(0, 3).join(' → ')}`;
}

export function buildRhythmDurationsForPhrase(params: {
  noteCount: number;
  hasRhythmVariation: boolean;
  beatsPerMeasure: number;
  rngPick: <T>(items: readonly T[]) => T;
}): number[] {
  const { noteCount, hasRhythmVariation, beatsPerMeasure, rngPick } = params;
  if (!hasRhythmVariation) {
    return Array.from({ length: noteCount }, () => 1);
  }

  // Build simple rhythmic patterns (quarters, paired eighths, final half) that respect bar boundaries
  const candidatePatterns: Record<number, number[][]> = {
    4: [
      [1, 1, 0.5, 1.5],
      [1, 0.5, 0.5, 2],
      [2, 1, 0.5, 0.5],
      [1, 1, 1, 2],
    ],
    5: [
      [1, 0.5, 0.5, 1, 1],
      [0.5, 0.5, 1, 1, 2],
      [1, 1, 0.5, 0.5, 1],
    ],
    6: [
      [1, 0.5, 0.5, 1, 1, 2],
      [0.5, 0.5, 1, 1, 1, 2],
      [1, 1, 0.5, 0.5, 1, 1],
    ],
  };

  const options = candidatePatterns[noteCount];
  if (!options) {
    return Array.from({ length: noteCount }, (_, idx) => (idx === noteCount - 1 ? 2 : 1));
  }

  // Filter out any duration that would cross a barline cleanly
  const safe = options.filter((pattern) => {
    let beat = 0;
    for (const d of pattern) {
      const startBar = Math.floor((beat + 1e-6) / beatsPerMeasure);
      const endBar = Math.floor((beat + d - 1e-6) / beatsPerMeasure);
      if (endBar > startBar) return false;
      beat = Math.round((beat + d) * 1000) / 1000;
    }
    return true;
  });

  if (safe.length > 0) return [...rngPick(safe)];
  return Array.from({ length: noteCount }, () => 1);
}

export function buildNotationChoices(params: {
  targetMidis: readonly number[];
  stagePool: readonly number[];
  preferFlats: boolean;
  rngShuffle: <T>(items: readonly T[]) => T[];
}): { choices: MelodyImitationChoiceOption[]; expectedChoiceId: string } {
  const { targetMidis, stagePool, preferFlats, rngShuffle } = params;
  const serialize = (arr: readonly number[]) => arr.join(',');
  const usedKeys = new Set<string>([serialize(targetMidis)]);

  const formatLabel = (arr: readonly number[]) =>
    arr.map((m) => buildPitchSpelling(m, preferFlats).formattedName).join(' – ');

  const rawOptions: MelodyImitationChoiceOption[] = [
    {
      id: 'phrase-target',
      label: formatLabel(targetMidis),
      contourSummary: describeMelodicContour(targetMidis, preferFlats),
      midis: [...targetMidis],
      distractorKind: 'correct',
    },
  ];

  // 1. Order-swap distractor (exact same pitches, reordered)
  for (let i = 0; i < targetMidis.length - 1; i++) {
    if (targetMidis[i] !== targetMidis[i + 1]) {
      const swapped = [...targetMidis];
      const tmp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = tmp;
      const key = serialize(swapped);
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        rawOptions.push({
          id: 'phrase-order',
          label: formatLabel(swapped),
          contourSummary: describeMelodicContour(swapped, preferFlats),
          midis: swapped,
          distractorKind: 'wrong-order',
        });
        break;
      }
    }
  }

  // 2. Inverted-contour distractor (keeps starting pitch, flips subsequent steps)
  if (targetMidis.length >= 2) {
    const inverted = [targetMidis[0]];
    for (let i = 1; i < targetMidis.length; i++) {
      const prevTargetIdx = stagePool.indexOf(targetMidis[i - 1]);
      const curTargetIdx = stagePool.indexOf(targetMidis[i]);
      const curInvIdx = stagePool.indexOf(inverted[i - 1]);
      if (prevTargetIdx >= 0 && curTargetIdx >= 0 && curInvIdx >= 0) {
        const stepDelta = curTargetIdx - prevTargetIdx;
        const nextIdx = Math.max(0, Math.min(stagePool.length - 1, curInvIdx - stepDelta));
        inverted.push(stagePool[nextIdx]);
      } else {
        inverted.push(targetMidis[i]);
      }
    }
    const key = serialize(inverted);
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      rawOptions.push({
        id: 'phrase-contour',
        label: formatLabel(inverted),
        contourSummary: describeMelodicContour(inverted, preferFlats),
        midis: inverted,
        distractorKind: 'wrong-contour',
      });
    }
  }

  // 3. Single-pitch altered distractor(s) until 4 unique options exist
  let fallbackCounter = 0;
  for (let pos = targetMidis.length - 1; pos >= 1 && rawOptions.length < 4; pos--) {
    const curIdx = stagePool.indexOf(targetMidis[pos]);
    for (const delta of [1, -1, 2, -2]) {
      if (rawOptions.length >= 4) break;
      const nextIdx = curIdx + delta;
      if (nextIdx >= 0 && nextIdx < stagePool.length) {
        const altered = [...targetMidis];
        altered[pos] = stagePool[nextIdx];
        const key = serialize(altered);
        if (!usedKeys.has(key)) {
          usedKeys.add(key);
          fallbackCounter++;
          rawOptions.push({
            id: `phrase-pitch-${fallbackCounter}`,
            label: formatLabel(altered),
            contourSummary: describeMelodicContour(altered, preferFlats),
            midis: altered,
            distractorKind: 'wrong-pitch',
          });
        }
      }
    }
  }

  // Extra safety fallback if pool was minimal
  for (let i = 0; i < stagePool.length && rawOptions.length < 4; i++) {
    const alt = [...targetMidis];
    alt[alt.length - 1] = stagePool[i];
    const key = serialize(alt);
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      fallbackCounter++;
      rawOptions.push({
        id: `phrase-alt-${fallbackCounter}`,
        label: formatLabel(alt),
        contourSummary: describeMelodicContour(alt, preferFlats),
        midis: alt,
        distractorKind: 'wrong-pitch',
      });
    }
  }

  return {
    choices: rngShuffle(rawOptions),
    expectedChoiceId: 'phrase-target',
  };
}

export function validateMelodyImitationConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { hand, minMidi, maxMidi, clef, tempoBpm } = config.constraints;

  if (hand === 'both') {
    errors.push('Melody imitation generator expects a single-hand ("right" or "left") phrase.');
  }
  if (clef === 'grand') {
    errors.push('Melody imitation generator requires a single-staff clef ("treble" or "bass").');
  }
  if (!Number.isFinite(tempoBpm) || tempoBpm < 40 || tempoBpm > 180) {
    errors.push(`Melody imitation tempoBpm (${tempoBpm}) must be between 40 and 180.`);
  }

  const keyId =
    config.constraints.allowAccidentals && config.constraints.sharpsOrFlats === 1
      ? 'g-major'
      : config.constraints.allowAccidentals && config.constraints.sharpsOrFlats === -1
        ? 'f-major'
        : 'c-major';
  const pool = buildDiatonicPool(keyId, minMidi, maxMidi);
  if (pool.length < 3) {
    errors.push(
      `Melody imitation requires at least 3 diatonic scale pitches inside [${minMidi}, ${maxMidi}] (found ${pool.length}).`
    );
  }

  return { valid: errors.length === 0, errors };
}
