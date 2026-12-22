import type {
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseValidationResult,
  TwoHandTexturePattern,
} from '../../exerciseTypes';
import {
  KeyHandPosition,
  SUPPORTED_TWO_HAND_KEYS,
  TwoHandSupportedKeyId,
  resolveForKeyId,
} from './keyHandPositions';

export const PATTERN_STAGE_MAP: Readonly<Record<TwoHandTexturePattern, number>> = {
  'alternating-hands': 1,
  'simultaneous-anchors': 2,
  'repeated-bass-accompaniment': 3,
  'sustained-bass-melody': 4,
  'patterned-bass-melody': 5,
  'varied-two-hand': 6,
};

export const PATTERN_LABELS: Readonly<Record<TwoHandTexturePattern, string>> = {
  'alternating-hands': 'Stage 1: Separate Hand Handoff',
  'simultaneous-anchors': 'Stage 2: Simultaneous Beat Anchors',
  'repeated-bass-accompaniment': 'Stage 3: Repeated Bass Pulse & Melody',
  'sustained-bass-melody': 'Stage 4: Sustained Bass & Moving Melody',
  'patterned-bass-melody': 'Stage 5: Broken-Bass Ostinato & Melody',
  'varied-two-hand': 'Stage 6: Varied Two-Hand Coordination',
};

export const DEFAULT_CONSTRAINTS: ExerciseConstraints = {
  clef: 'grand',
  minMidi: 48, // C3
  maxMidi: 72, // C5
  allowAccidentals: false,
  allowLedgerLines: true,
  tempoBpm: 68,
  timeSignature: [4, 4],
  bars: 2,
  hand: 'both',
  hintAvailable: true,
};

export function getExplicitRequestedKeyId(
  config: ExerciseGeneratorConfig
): { explicitKeyId?: TwoHandSupportedKeyId; errors: string[] } {
  const { allowAccidentals, sharpsOrFlats, scaleKeyId } = config.constraints;
  const errors: string[] = [];

  if (scaleKeyId !== undefined && !SUPPORTED_TWO_HAND_KEYS.has(scaleKeyId)) {
    errors.push(
      `Unsupported two-hand key "${scaleKeyId}". Supported keys are c-major, g-major, and f-major.`
    );
  }
  if (sharpsOrFlats !== undefined && sharpsOrFlats !== 0 && sharpsOrFlats !== 1 && sharpsOrFlats !== -1) {
    errors.push(
      `Unsupported two-hand sharpsOrFlats (${sharpsOrFlats}). Supported values are 0 (C Major), 1 (G Major), and -1 (F Major).`
    );
  }

  let keyFromKeySig: TwoHandSupportedKeyId | undefined;
  if (sharpsOrFlats === 0) keyFromKeySig = 'c-major';
  else if (sharpsOrFlats === 1) keyFromKeySig = 'g-major';
  else if (sharpsOrFlats === -1) keyFromKeySig = 'f-major';

  const keyFromId =
    scaleKeyId && SUPPORTED_TWO_HAND_KEYS.has(scaleKeyId)
      ? (scaleKeyId as TwoHandSupportedKeyId)
      : undefined;

  if (keyFromId && keyFromKeySig && keyFromId !== keyFromKeySig) {
    errors.push(
      `Conflicting key constraints: scaleKeyId="${keyFromId}" disagrees with sharpsOrFlats=${sharpsOrFlats}.`
    );
  }

  const explicitKeyId = keyFromId ?? keyFromKeySig;
  if (!allowAccidentals && explicitKeyId && explicitKeyId !== 'c-major') {
    errors.push(
      `Requested key "${explicitKeyId}" requires allowAccidentals=true.`
    );
  }

  return { explicitKeyId, errors };
}

export function resolveCandidateKeysForConfig(
  config: ExerciseGeneratorConfig,
  stage: number
): { candidatePositions: KeyHandPosition[]; errors: string[] } {
  const { minMidi, maxMidi, allowAccidentals } = config.constraints;
  const { explicitKeyId, errors } = getExplicitRequestedKeyId(config);
  if (errors.length > 0) {
    return { candidatePositions: [], errors };
  }

  if (explicitKeyId) {
    const resolved = resolveForKeyId(explicitKeyId, minMidi, maxMidi);
    if (!resolved.position) {
      return {
        candidatePositions: [],
        errors: [resolved.error ?? `Key ${explicitKeyId} cannot fit range [${minMidi}, ${maxMidi}].`],
      };
    }
    return { candidatePositions: [resolved.position], errors: [] };
  }

  const candidateIds: TwoHandSupportedKeyId[] =
    allowAccidentals && stage >= 5
      ? ['c-major', 'g-major', 'f-major']
      : ['c-major'];

  const validPositions: KeyHandPosition[] = [];
  const rangeErrors: string[] = [];
  for (const keyId of candidateIds) {
    const resolved = resolveForKeyId(keyId, minMidi, maxMidi);
    if (resolved.position) {
      validPositions.push(resolved.position);
    } else if (resolved.error) {
      rangeErrors.push(resolved.error);
    }
  }

  if (validPositions.length === 0) {
    return { candidatePositions: [], errors: rangeErrors };
  }
  return { candidatePositions: validPositions, errors: [] };
}

export function resolvePatternAndStage(
  config: ExerciseGeneratorConfig,
  rngPick: <T>(items: readonly T[]) => T
): { pattern: TwoHandTexturePattern; stage: number } {
  if (config.constraints.twoHandPattern) {
    const p = config.constraints.twoHandPattern;
    return { pattern: p, stage: PATTERN_STAGE_MAP[p] };
  }

  const d = config.difficulty;
  let pattern: TwoHandTexturePattern;
  if (d <= 1) {
    pattern = 'alternating-hands';
  } else if (d === 2) {
    pattern = 'simultaneous-anchors';
  } else if (d === 3) {
    pattern = rngPick(['alternating-hands', 'simultaneous-anchors']);
  } else if (d === 4) {
    pattern = 'repeated-bass-accompaniment';
  } else if (d === 5) {
    pattern = 'sustained-bass-melody';
  } else if (d === 6) {
    pattern = 'patterned-bass-melody';
  } else {
    pattern = 'varied-two-hand';
  }

  return { pattern, stage: PATTERN_STAGE_MAP[pattern] };
}

export function validateTwoHandConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { hand, clef, minMidi, maxMidi, timeSignature, bars } = config.constraints;

  if (hand !== 'both') {
    errors.push(`Two-hand coordination generator requires hand="both" (got "${hand}").`);
  }
  if (clef !== undefined && clef !== 'grand') {
    errors.push(`Two-hand coordination requires grand-staff clef ("grand"), got "${clef}".`);
  }

  const [num, den] = timeSignature;
  if (!(den === 4 && (num === 4 || num === 3))) {
    errors.push(
      `Two-hand coordination currently supports 4/4 and 3/4 meters (got ${num}/${den}).`
    );
  }

  if (minMidi > 55) {
    errors.push(
      `minMidi (${minMidi}) is too high to place left-hand bass accompaniment without crossing middle C.`
    );
  }
  if (maxMidi < 67) {
    errors.push(
      `maxMidi (${maxMidi}) is too low to place a 5-finger right-hand treble melody above bass accompaniment.`
    );
  }
  if (bars < 1 || bars > 8) {
    errors.push(`Two-hand coordination bars (${bars}) must be between 1 and 8.`);
  }

  const stage = config.constraints.twoHandPattern
    ? PATTERN_STAGE_MAP[config.constraints.twoHandPattern]
    : config.difficulty >= 7
      ? 6
      : config.difficulty === 6
        ? 5
        : config.difficulty === 5
          ? 4
          : config.difficulty === 4
            ? 3
            : config.difficulty <= 1
              ? 1
              : 2;
  const keyCheck = resolveCandidateKeysForConfig(config, stage);
  if (keyCheck.errors.length > 0 && keyCheck.candidatePositions.length === 0) {
    errors.push(...keyCheck.errors);
  }

  return { valid: errors.length === 0, errors };
}
