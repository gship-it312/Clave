import { isBlackKey, midiToNoteName } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  KeyboardFindingAnswerPayload,
  KeyboardFindingVariant,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const KEYBOARD_FINDING_GENERATOR_ID = 'keyboard-finding-v1';
export const KEYBOARD_FINDING_GENERATOR_VERSION = 1;

function getBlackKeyGroupForPitchClass(pc: number): 'two' | 'three' {
  const norm = ((pc % 12) + 12) % 12;
  // C (0), C# (1), D (2), D# (3), E (4) belong to the 2-black-key landmark
  // F (5), F# (6), G (7), G# (8), A (9), A# (10), B (11) belong to the 3-black-key landmark
  return norm <= 4 ? 'two' : 'three';
}

function buildLandmarkHint(targetLabel: string, group: 'two' | 'three', isSharpOrFlat: boolean): string {
  const base = targetLabel.replace(/-?\d+$/, '');
  if (isSharpOrFlat) {
    return group === 'two'
      ? `${base} is part of the group of two black keys.`
      : `${base} is part of the group of three black keys.`;
  }
  const whiteHints: Record<string, string> = {
    C: 'Look just to the left of the group of two black keys.',
    D: 'D sits right between the group of two black keys.',
    E: 'Look just to the right of the group of two black keys.',
    F: 'Look just to the left of the group of three black keys.',
    G: 'G sits on the left inside gap of the group of three black keys.',
    A: 'A sits on the right inside gap of the group of three black keys.',
    B: 'Look just to the right of the group of three black keys.',
  };
  return whiteHints[base] ?? `Use the ${group}-black-key landmark group to find ${targetLabel}.`;
}

function collectAllowedMidis(
  minMidi: number,
  maxMidi: number,
  allowAccidentals: boolean
): number[] {
  const list: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    if (!allowAccidentals && isBlackKey(m)) continue;
    list.push(m);
  }
  return list;
}

export function validateKeyboardFindingConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { minMidi, maxMidi, allowAccidentals } = config.constraints;
  const available = collectAllowedMidis(minMidi, maxMidi, allowAccidentals);
  if (available.length === 0) {
    errors.push(
      `No keyboard keys exist in MIDI range [${minMidi}, ${maxMidi}] with allowAccidentals=${allowAccidentals}.`
    );
  }
  return { valid: errors.length === 0, errors };
}

export const keyboardFindingGenerator: ExerciseGeneratorDefinition = {
  generatorId: KEYBOARD_FINDING_GENERATOR_ID,
  generatorVersion: KEYBOARD_FINDING_GENERATOR_VERSION,
  supportedTypes: ['keyboard-note-finding'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 48,
    maxMidi: 72,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 1,
    hand: 'both',
    hintAvailable: true,
  },
  validateConfig: validateKeyboardFindingConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const { minMidi, maxMidi, allowAccidentals, sharpsOrFlats } = config.constraints;
    const available = collectAllowedMidis(minMidi, maxMidi, allowAccidentals);
    if (available.length === 0) {
      throw new Error('No playable MIDI keys match the supplied keyboard-finding range.');
    }

    const blackKeys = available.filter((m) => isBlackKey(m));
    const prioritizeAccidentals =
      config.targetSkillIds.includes('accidentals-sharps-flats') &&
      blackKeys.length > 0 &&
      rng.chance(0.7);

    const anchorMidi = prioritizeAccidentals ? rng.pick(blackKeys) : rng.pick(available);
    const targetPitchClass = ((anchorMidi % 12) + 12) % 12;
    const samePitchClassInRange = available.filter((m) => m % 12 === targetPitchClass);

    const preferFlats =
      sharpsOrFlats !== undefined
        ? sharpsOrFlats < 0
        : isBlackKey(anchorMidi)
          ? rng.chance(0.5)
          : false;

    const octaveAwareSkill =
      config.targetSkillIds.includes('keyboard-octave-navigation') || config.difficulty >= 2;
    const landmarkSkill = config.targetSkillIds.includes('keyboard-black-key-groups');

    const roll = rng.next();
    let variant: KeyboardFindingVariant;
    if (octaveAwareSkill && samePitchClassInRange.length >= 2) {
      variant = roll < 0.45 ? 'find-octave-note' : roll < 0.8 ? 'find-all-occurrences' : 'find-named-note';
    } else if (landmarkSkill && config.difficulty <= 2) {
      variant = roll < 0.5 ? 'black-key-group' : 'find-named-note';
    } else {
      variant = octaveAwareSkill ? 'find-octave-note' : 'find-named-note';
    }

    const requireExactOctave = variant === 'find-octave-note';
    const requireAllOccurrences =
      variant === 'find-all-occurrences' && samePitchClassInRange.length >= 2;

    const fullName = midiToNoteName(anchorMidi, preferFlats);
    const letterName = fullName.replace(/-?\d+$/, '');
    const targetNoteName = requireExactOctave ? fullName : letterName;
    const expectedMidis = requireExactOctave ? [anchorMidi] : samePitchClassInRange;
    const hintBlackKeyGroup = getBlackKeyGroupForPitchClass(targetPitchClass);

    const answerPayload: KeyboardFindingAnswerPayload = {
      kind: 'keyboard-finding',
      variant,
      targetNoteName,
      targetPitchClass,
      expectedMidis,
      requireExactOctave,
      requireAllOccurrences,
      hintBlackKeyGroup,
    };

    const id = computeExerciseId({
      generatorId: KEYBOARD_FINDING_GENERATOR_ID,
      generatorVersion: KEYBOARD_FINDING_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const title = requireAllOccurrences
      ? `Find Every ${targetNoteName} Key`
      : requireExactOctave
        ? `Find ${targetNoteName} on the Keyboard`
        : `Locate ${targetNoteName} by Black-Key Landmarks`;

    const instructions = requireAllOccurrences
      ? `Play or click all ${expectedMidis.length} occurrences of ${targetNoteName} within the highlighted range.`
      : requireExactOctave
        ? `Play or click the exact key ${targetNoteName} (check the octave!).`
        : `Play or click any ${targetNoteName} key on the keyboard using the groups of two and three black keys.`;

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
    });

    return {
      id,
      fingerprint,
      generatorId: KEYBOARD_FINDING_GENERATOR_ID,
      generatorVersion: KEYBOARD_FINDING_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText: config.constraints.hintAvailable
        ? buildLandmarkHint(targetNoteName, hintBlackKeyGroup, isBlackKey(anchorMidi))
        : undefined,
      answerPayload,
      evaluationProfile: requireAllOccurrences
        ? 'keyboard-finding-multi-v1'
        : requireExactOctave
          ? 'keyboard-finding-octave-v1'
          : 'keyboard-finding-any-v1',
      practiceMode: 'wait',
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
