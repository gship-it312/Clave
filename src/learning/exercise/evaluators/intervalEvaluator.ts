import { midiToNoteName } from '../../../utils/musicTheory';
import { GeneratedExercise, IntervalAnswerPayload } from '../exerciseTypes';
import { getIntervalDefinitionById } from '../harmonyTheory';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

export function evaluateIntervalAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedMidi?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'interval') {
    throw new Error(`Expected interval payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: IntervalAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  if (payload.mode === 'build-on-keyboard') {
    if (input.playedMidi === undefined) {
      return {
        exerciseId: exercise.id,
        targetSkillIds: exercise.targetSkillIds,
        supportingSkillIds: exercise.supportingSkillIds,
        completed: false,
        correct: false,
        accuracy: 0,
        usedHint,
        responseMs,
        errorCategories: ['unsupported-input'],
        feedback: `Play the key a ${payload.intervalLabel} ${payload.direction === 'unison' ? 'unison with' : payload.direction + ' from'} ${payload.anchorNote.noteName}.`,
      };
    }

    const playedName = midiToNoteName(input.playedMidi, payload.preferFlats);
    const samePc = ((input.playedMidi % 12) + 12) % 12 === ((payload.expectedMidi % 12) + 12) % 12;

    if (input.playedMidi === payload.expectedMidi) {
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
        feedback: `Correct — ${payload.anchorNote.noteName} to ${payload.targetNote.noteName} is a ${payload.intervalLabel} (${payload.semitones} ${payload.semitones === 1 ? 'semitone' : 'semitones'}).`,
      };
    }

    if (samePc) {
      const octDir = input.playedMidi > payload.expectedMidi ? 'high' : 'low';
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
        feedback: `You played ${playedName} — right pitch class (${payload.targetNote.letter}${payload.targetNote.accidental}), but one octave too ${octDir}. Aim for ${payload.targetNote.noteName} (${payload.semitones} semitones from ${payload.anchorNote.noteName}).`,
      };
    }

    const playedDelta = Math.abs(input.playedMidi - payload.anchorNote.midi);
    const dirMatches =
      payload.direction === 'unison' ||
      (payload.direction === 'ascending' && input.playedMidi >= payload.anchorNote.midi) ||
      (payload.direction === 'descending' && input.playedMidi <= payload.anchorNote.midi);

    const dirNote = dirMatches
      ? ''
      : ` Check the direction: move ${payload.direction} from ${payload.anchorNote.noteName}.`;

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
      feedback: `You played ${playedName} (${playedDelta} ${playedDelta === 1 ? 'semitone' : 'semitones'} from ${payload.anchorNote.noteName}). A ${payload.intervalLabel} spans ${payload.semitones} semitones (${payload.targetNote.noteName}).${dirNote}`,
    };
  }

  // Multiple-choice path (identify-notation or identify-by-ear)
  const selectedId = input.selectedChoiceId ?? '';
  if (!selectedId) {
    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: false,
      correct: false,
      accuracy: 0,
      usedHint,
      responseMs,
      errorCategories: ['unsupported-input'],
      feedback: 'Select an interval name to answer.',
    };
  }

  const isCorrect = Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;
  const chosenDef = getIntervalDefinitionById(selectedId);

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: isCorrect,
    correct: isCorrect,
    accuracy: isCorrect ? 1 : 0,
    usedHint,
    responseMs,
    errorCategories: isCorrect ? [] : ['wrong-pitch'],
    feedback: isCorrect
      ? `Correct — ${payload.anchorNote.noteName} to ${payload.targetNote.noteName} is a ${payload.intervalLabel} (${payload.semitones} semitones, ${payload.genericSize} staff steps).`
      : `That was ${chosenDef?.label ?? selectedId}. ${payload.anchorNote.noteName} to ${payload.targetNote.noteName} spans ${payload.genericSize} staff steps and ${payload.semitones} semitones (${payload.intervalLabel}).`,
  };
}
