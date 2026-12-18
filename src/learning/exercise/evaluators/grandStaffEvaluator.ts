import { midiToNoteName } from '../../../utils/musicTheory';
import { GeneratedExercise, GrandStaffAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

export function evaluateGrandStaffAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedMidi?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'grand-staff') {
    throw new Error(`Expected grand-staff payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: GrandStaffAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  const targetIdx = payload.targetNoteIndex ?? 0;
  const targetNote = payload.notes[targetIdx];
  const expectedMidi = payload.expectedMidi ?? targetNote.midi;
  const expectedName = payload.expectedNoteName ?? targetNote.noteName;
  const expectedClef = payload.expectedClef ?? targetNote.clef;
  const expectedLetter = targetNote.letter;

  const staffPositionExplanation = targetNote.isMiddleC
    ? expectedClef === 'treble'
      ? 'Middle C sits on one ledger line just below the treble staff (right hand)'
      : 'Middle C sits on one ledger line just above the bass staff (left hand)'
    : targetNote.isLedgerLineNote
      ? `${expectedName} sits ${targetNote.ledgerLines} ledger ${targetNote.ledgerLines === 1 ? 'line' : 'lines'} ${targetNote.staffStepFromBottomLine < 0 ? 'below' : 'above'} the ${expectedClef} staff`
      : `${expectedName} is on the ${expectedClef} staff (${targetNote.hand === 'right' ? 'right hand' : 'left hand'})`;

  // MIDI / Virtual Keyboard input path
  if (input.playedMidi !== undefined) {
    const playedName = midiToNoteName(input.playedMidi, payload.preferFlats);
    const samePitchClass = ((input.playedMidi % 12) + 12) % 12 === ((expectedMidi % 12) + 12) % 12;

    if (input.playedMidi === expectedMidi) {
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
        feedback: `Correct — ${staffPositionExplanation}.`,
      };
    }

    if (samePitchClass) {
      const direction = input.playedMidi > expectedMidi ? 'high' : 'low';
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
        feedback: `You played ${playedName} — right note letter (${expectedLetter}), just in the wrong octave (too ${direction}). ${staffPositionExplanation}.`,
      };
    }

    const wrongClefRegister =
      (expectedClef === 'treble' && expectedMidi >= 62 && input.playedMidi <= 55) ||
      (expectedClef === 'bass' && expectedMidi <= 57 && input.playedMidi >= 64);

    if (wrongClefRegister) {
      return {
        exerciseId: exercise.id,
        targetSkillIds: exercise.targetSkillIds,
        supportingSkillIds: exercise.supportingSkillIds,
        completed: false,
        correct: false,
        accuracy: 0,
        usedHint,
        responseMs,
        errorCategories: ['wrong-hand', 'wrong-pitch'],
        feedback: `You played ${playedName} in the ${expectedClef === 'treble' ? 'bass' : 'treble'} register. Watch which staff carries the target note: ${staffPositionExplanation}.`,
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
      feedback: `You played ${playedName}. ${staffPositionExplanation}.`,
    };
  }

  // Multiple-choice path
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
      feedback: 'Select a note name or play the matching piano key.',
    };
  }

  const isCorrect = Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;
  if (isCorrect) {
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
      feedback: `Correct — ${staffPositionExplanation}.`,
    };
  }

  const selectedLetter = selectedId.trim().toUpperCase().replace(/-?\d+$/, '');
  const isOctaveError = selectedLetter === expectedLetter.toUpperCase();

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: false,
    correct: false,
    accuracy: 0,
    usedHint,
    responseMs,
    errorCategories: [isOctaveError ? 'wrong-octave' : 'wrong-pitch'],
    feedback: isOctaveError
      ? `Right letter (${expectedLetter}), check the octave and clef: ${staffPositionExplanation}.`
      : `That was ${selectedId}. ${staffPositionExplanation}.`,
  };
}
