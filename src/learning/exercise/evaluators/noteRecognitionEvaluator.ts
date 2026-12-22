import { midiToNoteName } from '../../../utils/musicTheory';
import { GeneratedExercise, NoteRecognitionAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, normalizeLabel } from './evaluatorMetadata';

export function evaluateNoteRecognitionAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoice?: string;
    playedMidi?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'note-recognition') {
    throw new Error(`Expected note-recognition payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: NoteRecognitionAnswerPayload = exercise.answerPayload;
  const preferFlats = Boolean(payload.preferFlats);
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  // Keyboard or MIDI input path (consistent across virtual keyboard and Web MIDI)
  if (input.playedMidi !== undefined) {
    const playedName = midiToNoteName(input.playedMidi, preferFlats);
    const playedLetter = playedName.replace(/-?\d+$/, '');
    const samePitchClass = ((input.playedMidi % 12) + 12) % 12 === ((payload.promptMidi % 12) + 12) % 12;

    if (payload.acceptAnyOctave ? samePitchClass : input.playedMidi === payload.promptMidi) {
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
        feedback: usedHint
          ? `That was ${playedName} (with the landmark hint). Try locating it again without the hint.`
          : `That was the correct note (${playedName}).`,
      };
    }

    if (samePitchClass && !payload.acceptAnyOctave) {
      const direction = input.playedMidi > payload.promptMidi ? 'high' : 'low';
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
        feedback: `You played ${playedName} — right note letter (${playedLetter}), just in the wrong octave (too ${direction}). Try ${payload.expectedNoteName}.`,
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
      feedback: `You played ${playedName}. Look closely at the ${payload.clef} staff and try ${payload.expectedNoteName}.`,
    };
  }

  // Multiple-choice answer path
  const selected = normalizeLabel(input.selectedChoice ?? '');
  const expectedExact = normalizeLabel(payload.expectedNoteName);
  const expectedLetter = normalizeLabel(payload.expectedLetter);

  if (!selected) {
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
      feedback: 'Select a note name or play a key to answer.',
    };
  }

  const isCorrect = payload.acceptAnyOctave
    ? selected.replace(/-?\d+$/, '') === expectedLetter
    : selected === expectedExact;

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
      feedback: `That was the correct note (${payload.acceptAnyOctave ? payload.expectedLetter : payload.expectedNoteName}).`,
    };
  }

  const selectedLetter = selected.replace(/-?\d+$/, '');
  const isOctaveMismatch = !payload.acceptAnyOctave && selectedLetter === expectedLetter;

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: false,
    correct: false,
    accuracy: 0,
    usedHint,
    responseMs,
    errorCategories: [isOctaveMismatch ? 'wrong-octave' : 'wrong-pitch'],
    feedback: isOctaveMismatch
      ? `Right note letter (${payload.expectedLetter}), check the octave — look for ${payload.expectedNoteName}.`
      : `That choice was ${input.selectedChoice}. The written note is ${payload.acceptAnyOctave ? payload.expectedLetter : payload.expectedNoteName}.`,
  };
}
