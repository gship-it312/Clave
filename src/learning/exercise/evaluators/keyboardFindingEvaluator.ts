import { midiToNoteName } from '../../../utils/musicTheory';
import { GeneratedExercise, KeyboardFindingAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

export function evaluateKeyboardFindingInput(
  exercise: GeneratedExercise,
  input: {
    playedMidi: number;
    alreadyFoundMidis?: ReadonlySet<number>;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'keyboard-finding') {
    throw new Error(`Expected keyboard-finding payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: KeyboardFindingAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  const preferFlats = payload.targetNoteName.includes('b');
  const playedName = midiToNoteName(input.playedMidi, preferFlats);
  const playedPc = ((input.playedMidi % 12) + 12) % 12;
  const targetPc =
    payload.targetPitchClass ?? ((payload.expectedMidis[0] % 12) + 12) % 12;

  if (payload.requireAllOccurrences) {
    const found = new Set<number>(input.alreadyFoundMidis ?? []);
    const isMatch = payload.expectedMidis.includes(input.playedMidi);
    if (isMatch) {
      found.add(input.playedMidi);
    }
    const remaining = payload.expectedMidis.filter((m) => !found.has(m));
    const completed = remaining.length === 0;

    if (isMatch) {
      return {
        exerciseId: exercise.id,
        targetSkillIds: exercise.targetSkillIds,
        supportingSkillIds: exercise.supportingSkillIds,
        completed,
        correct: true,
        accuracy: found.size / Math.max(1, payload.expectedMidis.length),
        usedHint,
        responseMs,
        errorCategories: [],
        remainingMidis: remaining,
        feedback: completed
          ? `You found every ${payload.targetNoteName} key in range.`
          : `Good — that's ${playedName}. ${remaining.length} more ${payload.targetNoteName} ${remaining.length === 1 ? 'key' : 'keys'} left to find.`,
      };
    }

    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: false,
      correct: false,
      accuracy: found.size / Math.max(1, payload.expectedMidis.length),
      usedHint,
      responseMs,
      errorCategories: ['wrong-pitch'],
      remainingMidis: remaining,
      feedback: `That key is ${playedName}. Look for ${payload.targetNoteName} using the ${payload.hintBlackKeyGroup === 'two' ? 'two-black-key' : 'three-black-key'} group.`,
    };
  }

  // Single target (either exact octave or any octave in range)
  const isTargetMatch = payload.expectedMidis.includes(input.playedMidi);
  if (isTargetMatch) {
    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: true,
      correct: true,
      accuracy: 1,
      usedHint,
      responseMs,
      errorCategories: [],
      feedback: `That was the correct key (${playedName}).`,
    };
  }

  if (payload.requireExactOctave && playedPc === targetPc) {
    const expected = payload.expectedMidis[0];
    const direction = input.playedMidi > expected ? 'high' : 'low';
    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: false,
      correct: false,
      accuracy: 0,
      usedHint,
      responseMs,
      errorCategories: ['wrong-octave'],
      feedback: `You found ${payload.targetNoteName.replace(/-?\d+$/, '')}, one or more octaves too ${direction} (${playedName}). Try ${payload.targetNoteName}.`,
    };
  }

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: false,
    correct: false,
    accuracy: 0,
    usedHint,
    responseMs,
    errorCategories: ['wrong-pitch'],
    feedback: `You played ${playedName}. Look for ${payload.targetNoteName}.`,
  };
}
