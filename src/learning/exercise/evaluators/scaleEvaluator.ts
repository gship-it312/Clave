import { midiToNoteName } from '../../../utils/musicTheory';
import { GeneratedExercise, ScaleAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

function evaluateScaleNextNoteKeyboard(
  exercise: GeneratedExercise,
  payload: ScaleAnswerPayload,
  playedMidi: number,
  usedHint: boolean,
  responseMs: number | null
): ExerciseEvaluationOutcome {
  const targetIdx = payload.targetNoteIndex ?? 0;
  const targetItem = payload.notes[targetIdx];
  const prevItem = targetIdx > 0 ? payload.notes[targetIdx - 1] : null;
  const expectedMidi = payload.expectedMidi ?? targetItem.midi;
  const playedName = midiToNoteName(playedMidi, payload.preferFlats);
  const samePc = ((playedMidi % 12) + 12) % 12 === ((expectedMidi % 12) + 12) % 12;

  if (playedMidi === expectedMidi) {
    const crossingNote =
      targetItem.fingerTransition === 'thumb-under'
        ? ` Pass finger 1 (thumb) under finger ${prevItem?.finger ?? 3} onto ${targetItem.noteName}.`
        : targetItem.fingerTransition === 'finger-over'
          ? ` Cross finger ${targetItem.finger} over the thumb onto ${targetItem.noteName}.`
          : '';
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
      feedback: `Correct — the scale continues with ${targetItem.noteName} (degree ${targetItem.scaleDegree}, finger ${targetItem.finger}).${crossingNote}`,
    };
  }

  if (samePc) {
    const direction = playedMidi > expectedMidi ? 'high' : 'low';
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
      feedback: `You played ${playedName} — right note letter (${targetItem.letter}), one octave too ${direction}. Step directly from ${prevItem?.noteName ?? ''} to ${targetItem.noteName}.`,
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
    feedback: `You played ${playedName}. In ${payload.keyLabel}, the step after ${prevItem?.noteName ?? ''} is ${targetItem.noteName}.`,
  };
}

export function evaluateScaleAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedMidi?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'scale') {
    throw new Error(`Expected scale payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  if (payload.mode === 'next-note' && input.playedMidi !== undefined) {
    return evaluateScaleNextNoteKeyboard(exercise, payload, input.playedMidi, usedHint, responseMs);
  }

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
      feedback: 'Select an option to answer.',
    };
  }

  const targetIdx = payload.targetNoteIndex ?? 0;
  const targetItem = payload.notes[targetIdx];
  const prevItem = targetIdx > 0 ? payload.notes[targetIdx - 1] : null;
  const isCorrect = Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;

  if (payload.mode === 'next-note') {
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
        ? `Correct — ${targetItem.noteName} is degree ${targetItem.scaleDegree} of ${payload.keyLabel} (finger ${targetItem.finger}).`
        : `Look at the key pattern of ${payload.keyLabel}: after ${prevItem?.noteName ?? ''}, the next scale tone is ${targetItem.noteName}.`,
    };
  }

  if (payload.mode === 'select-fingering') {
    const handLabel = payload.hand === 'right' ? 'right hand' : 'left hand';
    const transitionReason =
      targetItem.fingerTransition === 'thumb-under'
        ? `because the thumb passes under finger ${prevItem?.finger ?? 3} after ${prevItem?.noteName ?? ''}`
        : targetItem.fingerTransition === 'finger-over'
          ? `because finger ${targetItem.finger} crosses over the thumb after ${prevItem?.noteName ?? ''}`
          : payload.keyId === 'f-major' && payload.hand === 'right' && targetItem.noteName.startsWith('Bb')
            ? 'because keeping finger 4 on Bb keeps the thumb off the black key'
            : `following the ${payload.hand === 'right' ? 'RH' : 'LH'} ${payload.keyLabel} scale pattern`;

    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: isCorrect,
      correct: isCorrect,
      accuracy: isCorrect ? 1 : 0,
      usedHint,
      responseMs,
      errorCategories: isCorrect ? [] : ['wrong-order'],
      feedback: isCorrect
        ? `Correct — the ${handLabel} uses finger ${targetItem.finger} on ${targetItem.noteName} ${transitionReason}.`
        : `On ${targetItem.noteName} in ${payload.keyLabel} (${handLabel} ${payload.direction}), use finger ${targetItem.finger} ${transitionReason}.`,
    };
  }

  // identify-crossing
  const crossingIdx = payload.crossingIndices[0] ?? targetIdx;
  const crossPrev = payload.notes[crossingIdx - 1];
  const crossCur = payload.notes[crossingIdx];
  const actionText =
    crossCur?.fingerTransition === 'thumb-under'
      ? `thumb passes under from finger ${crossPrev?.finger} to finger 1`
      : `finger ${crossCur?.finger} crosses over finger ${crossPrev?.finger}`;

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: isCorrect,
    correct: isCorrect,
    accuracy: isCorrect ? 1 : 0,
    usedHint,
    responseMs,
    errorCategories: isCorrect ? [] : ['wrong-order'],
    feedback: isCorrect
      ? `Correct — at ${crossPrev?.noteName} → ${crossCur?.noteName}, the ${actionText}.`
      : `Trace the ${payload.hand === 'right' ? 'right-hand' : 'left-hand'} fingers step by step: the crossing happens at ${crossPrev?.noteName} (${crossPrev?.finger}) → ${crossCur?.noteName} (${crossCur?.finger}), where the ${actionText}.`,
  };
}
