import { NoteEvent, Piece } from '../../../types/music';
import { StaffClef, NoteLetter } from '../musicalContracts';
import {
  HarmonyAccidental,
  INTERVAL_DEFINITIONS,
  IntervalDefinition,
  WrittenPitch,
  analyzeWrittenInterval,
  computeWrittenIntervalTarget,
  createWrittenPitch,
} from '../harmonyTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  IntervalAnswerPayload,
  IntervalExerciseMode,
  IntervalNoteEndpoint,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const INTERVAL_EXERCISE_GENERATOR_ID = 'interval-exercise-v1';
export const INTERVAL_EXERCISE_GENERATOR_VERSION = 1;

const NATURAL_LETTERS: readonly NoteLetter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const ACCIDENTAL_ANCHOR_CANDIDATES: ReadonlyArray<{ letter: NoteLetter; accidental: HarmonyAccidental }> = [
  { letter: 'F', accidental: '#' },
  { letter: 'C', accidental: '#' },
  { letter: 'B', accidental: 'b' },
  { letter: 'E', accidental: 'b' },
  { letter: 'A', accidental: 'b' },
];

function getMaxStageForDifficulty(difficulty: number): 1 | 2 | 3 | 4 | 5 {
  if (difficulty <= 1) return 1;
  if (difficulty === 2) return 2;
  if (difficulty === 3) return 3;
  if (difficulty === 4) return 4;
  return 5;
}

function getAllowedIntervalVocabulary(config: ExerciseGeneratorConfig): IntervalDefinition[] {
  const explicit = config.constraints.allowedIntervals;
  if (explicit && explicit.length > 0) {
    const allowedSet = new Set(explicit);
    return INTERVAL_DEFINITIONS.filter((def) => allowedSet.has(def.semitones));
  }
  const maxStage = getMaxStageForDifficulty(config.difficulty);
  return INTERVAL_DEFINITIONS.filter((def) => def.stage <= maxStage);
}

function buildAnchorCandidates(config: ExerciseGeneratorConfig): WrittenPitch[] {
  const { minMidi, maxMidi, allowAccidentals, clef: reqClef, hand } = config.constraints;
  const clef: StaffClef =
    reqClef === 'bass' || (reqClef !== 'treble' && hand === 'left') ? 'bass' : 'treble';

  const anchors: WrittenPitch[] = [];
  for (let oct = 1; oct <= 7; oct++) {
    for (const letter of NATURAL_LETTERS) {
      const pitch = createWrittenPitch(letter, '', oct, clef);
      if (pitch.midi >= minMidi && pitch.midi <= maxMidi) {
        anchors.push(pitch);
      }
    }
    if (allowAccidentals) {
      for (const spec of ACCIDENTAL_ANCHOR_CANDIDATES) {
        const pitch = createWrittenPitch(spec.letter, spec.accidental, oct, clef);
        if (pitch.midi >= minMidi && pitch.midi <= maxMidi) {
          anchors.push(pitch);
        }
      }
    }
  }
  return anchors;
}

interface CandidateIntervalPair {
  anchor: WrittenPitch;
  target: WrittenPitch;
  interval: IntervalDefinition;
  direction: 'ascending' | 'descending' | 'unison';
}

function buildValidCandidates(config: ExerciseGeneratorConfig): CandidateIntervalPair[] {
  const { minMidi, maxMidi, allowAccidentals } = config.constraints;
  const vocab = getAllowedIntervalVocabulary(config);
  const anchors = buildAnchorCandidates(config);
  const allowDescending = config.difficulty >= 2;

  const pairs: CandidateIntervalPair[] = [];
  for (const anchor of anchors) {
    for (const interval of vocab) {
      const directions: Array<'ascending' | 'descending'> =
        interval.semitones === 0
          ? ['ascending']
          : allowDescending
            ? ['ascending', 'descending']
            : ['ascending'];

      for (const dir of directions) {
        const target = computeWrittenIntervalTarget(anchor, interval, dir, false);
        if (!target) continue;
        if (target.midi < minMidi || target.midi > maxMidi) continue;
        if (!allowAccidentals && target.accidental !== '') continue;
        if (!config.constraints.allowLedgerLines) {
          if (anchor.ledgerLines > 0 || target.ledgerLines > 0) continue;
        }
        const analyzed = analyzeWrittenInterval(anchor, target);
        if (!analyzed || analyzed.interval.id !== interval.id) continue;

        pairs.push({
          anchor,
          target,
          interval,
          direction: analyzed.direction,
        });
      }
    }
  }
  return pairs;
}

function toEndpoint(pitch: WrittenPitch): IntervalNoteEndpoint {
  return {
    midi: pitch.midi,
    noteName: pitch.noteName,
    letter: pitch.letter,
    accidental: pitch.accidental,
    octave: pitch.octave,
    diatonicFromC4: pitch.diatonicFromC4,
    staffStepFromBottomLine: pitch.staffStepFromBottomLine,
    ledgerLines: pitch.ledgerLines,
  };
}

function selectIntervalMode(config: ExerciseGeneratorConfig, rngPick: <T>(items: readonly T[]) => T): IntervalExerciseMode {
  if (config.constraints.intervalMode) return config.constraints.intervalMode;
  if (config.difficulty <= 1) {
    return rngPick(['identify-notation', 'build-on-keyboard']);
  }
  return rngPick(['identify-notation', 'build-on-keyboard', 'identify-by-ear']);
}

export const intervalExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: INTERVAL_EXERCISE_GENERATOR_ID,
  generatorVersion: INTERVAL_EXERCISE_GENERATOR_VERSION,
  supportedTypes: ['interval-identification'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 79,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 1,
    hand: 'right',
    hintAvailable: true,
    choiceCount: 4,
  },

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    const vocab = getAllowedIntervalVocabulary(config);
    if (vocab.length === 0) {
      errors.push('allowedIntervals matched no supported interval definitions.');
    }
    const candidates = buildValidCandidates(config);
    if (candidates.length === 0) {
      errors.push(
        `No valid written intervals fit constraints [minMidi=${config.constraints.minMidi}, maxMidi=${config.constraints.maxMidi}, allowAccidentals=${config.constraints.allowAccidentals}].`
      );
    }
    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    const rng = createSeededRng(config.seed);
    const candidates = buildValidCandidates(config);
    if (candidates.length === 0) {
      throw new Error('intervalExerciseGenerator cannot produce an interval matching constraints.');
    }

    const maxStage = getMaxStageForDifficulty(config.difficulty);
    // Focus slightly toward newly introduced stage at the learner's current difficulty
    const currentStageCandidates = candidates.filter((c) => c.interval.stage === maxStage);
    const pool =
      !config.constraints.allowedIntervals &&
      currentStageCandidates.length > 0 &&
      rng.chance(0.65)
        ? currentStageCandidates
        : candidates;

    const chosen = rng.pick(pool);
    const mode = selectIntervalMode(config, (items) => rng.pick(items));
    const clef: StaffClef = chosen.anchor.clef;
    const hand = clef === 'bass' ? 'left' : 'right';

    let presentation: 'melodic' | 'harmonic';
    if (chosen.interval.semitones === 0) {
      presentation = 'melodic';
    } else if (config.constraints.intervalPresentation) {
      presentation = config.constraints.intervalPresentation;
    } else if (mode === 'build-on-keyboard') {
      presentation = 'melodic';
    } else {
      presentation = config.difficulty >= 2 && rng.chance(0.4) ? 'harmonic' : 'melodic';
    }

    const preferFlats =
      chosen.anchor.accidental === 'b' || chosen.target.accidental === 'b';

    const exerciseId = computeExerciseId({
      generatorId: INTERVAL_EXERCISE_GENERATOR_ID,
      generatorVersion: INTERVAL_EXERCISE_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const buildNoteEvent = (pitch: WrittenPitch, suffix: string, startBeat: number, durationBeats: number): NoteEvent => ({
      id: `${exerciseId}-${suffix}`,
      midi: pitch.midi,
      startBeat,
      durationBeats,
      hand,
      preferFlats: pitch.accidental === 'b' ? true : pitch.accidental === '#' ? false : preferFlats,
    });

    const notes: NoteEvent[] =
      mode === 'build-on-keyboard'
        ? [buildNoteEvent(chosen.anchor, 'n1', 0, 2)]
        : presentation === 'harmonic'
          ? [
              buildNoteEvent(chosen.anchor, 'n1', 0, 4),
              buildNoteEvent(chosen.target, 'n2', 0, 4),
            ]
          : [
              buildNoteEvent(chosen.anchor, 'n1', 0, 2),
              buildNoteEvent(chosen.target, 'n2', 2, 2),
            ];

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `${chosen.interval.label} (${chosen.anchor.noteName} → ${chosen.target.noteName})`,
      composer: 'Clave Harmony Studio',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: preferFlats ? 'F Major' : 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: hand,
      totalBeats: 4,
      notes,
      description: `Interval reading and recognition: ${chosen.interval.label}.`,
    };

    let choices: IntervalAnswerPayload['choices'];
    let expectedChoiceId: string | undefined;

    if (mode !== 'build-on-keyboard') {
      const targetCount = Math.max(2, Math.min(6, config.constraints.choiceCount ?? 4));
      const vocab = getAllowedIntervalVocabulary(config);
      const primaryDistractors = vocab.filter((v) => v.id !== chosen.interval.id);
      const fallbackDistractors = INTERVAL_DEFINITIONS.filter(
        (v) => v.id !== chosen.interval.id && !primaryDistractors.some((p) => p.id === v.id)
      );
      const distractorPool = [
        ...rng.shuffle(primaryDistractors),
        ...rng.shuffle(fallbackDistractors),
      ].slice(0, targetCount - 1);

      const allChoices = rng.shuffle([chosen.interval, ...distractorPool]);
      choices = allChoices.map((def) => ({
        id: def.id,
        label: def.label,
        detail: `${def.semitones} ${def.semitones === 1 ? 'semitone' : 'semitones'}`,
      }));
      expectedChoiceId = chosen.interval.id;
    }

    const dirPhrase =
      chosen.direction === 'unison'
        ? 'repeated'
        : presentation === 'harmonic'
          ? 'played together (harmonic)'
          : chosen.direction;

    const title =
      mode === 'build-on-keyboard'
        ? `Build ${chosen.interval.label}`
        : mode === 'identify-by-ear'
          ? 'Interval Ear Recognition'
          : 'Identify the Written Interval';

    const instructions =
      mode === 'build-on-keyboard'
        ? `Starting from ${chosen.anchor.noteName}, play a ${chosen.interval.label} ${chosen.direction === 'unison' ? 'on the same key' : chosen.direction} on the keyboard or MIDI.`
        : mode === 'identify-by-ear'
          ? `Listen to the ${presentation} interval and select its interval name.`
          : `Identify the ${dirPhrase} interval shown on the ${clef} staff.`;

    const hintText =
      chosen.interval.semitones === 0
        ? 'Both notes occupy the exact same staff position and key (0 semitones).'
        : `Count the staff letter steps from ${chosen.anchor.letter} (${chosen.interval.genericSize} generic steps) and verify ${chosen.interval.semitones} half steps.`;

    const answerPayload: IntervalAnswerPayload = {
      kind: 'interval',
      mode,
      presentation,
      direction: chosen.direction,
      clef,
      intervalId: chosen.interval.id,
      intervalLabel: chosen.interval.label,
      shortLabel: chosen.interval.shortLabel,
      semitones: chosen.interval.semitones,
      genericSize: chosen.interval.genericSize,
      stage: chosen.interval.stage,
      anchorNote: toEndpoint(chosen.anchor),
      targetNote: toEndpoint(chosen.target),
      preferFlats,
      ...(choices ? { choices, expectedChoiceId } : {}),
      expectedMidi: chosen.target.midi,
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id: exerciseId,
      fingerprint,
      generatorId: INTERVAL_EXERCISE_GENERATOR_ID,
      generatorVersion: INTERVAL_EXERCISE_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      answerPayload,
      evaluationProfile: `interval-${mode}`,
      practiceMode: 'wait',
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
