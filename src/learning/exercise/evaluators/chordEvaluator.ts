import { midiToNoteName } from '../../../utils/musicTheory';
import { ChordAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { formatTriadQualityLabel } from '../harmonyTheory';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

export function evaluateChordAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedMidis?: readonly number[];
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'chord') {
    throw new Error(`Expected chord payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload: ChordAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  if (payload.mode === 'build-triad') {
    const uniqueSorted = Array.from(
      new Set((input.playedMidis ?? []).filter((m) => Number.isInteger(m)))
    ).sort((a, b) => a - b);

    if (uniqueSorted.length < 3) {
      return {
        exerciseId: exercise.id,
        targetSkillIds: exercise.targetSkillIds,
        supportingSkillIds: exercise.supportingSkillIds,
        completed: false,
        correct: false,
        accuracy: Math.round((uniqueSorted.length / 3) * 100) / 100,
        usedHint,
        responseMs,
        errorCategories: ['incomplete-chord'],
        feedback: `Select or play all 3 notes of ${payload.chordDisplayName} (currently ${uniqueSorted.length} of 3).`,
      };
    }

    const expectedSorted = [...payload.expectedMidis].sort((a, b) => a - b);
    const exactMatch =
      uniqueSorted.length === 3 &&
      uniqueSorted.every((m, idx) => m === expectedSorted[idx]);

    if (exactMatch) {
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
        feedback: `Correct — ${payload.notes.map((n) => n.noteName).join('–')} builds ${payload.chordDisplayName}.`,
      };
    }

    const expectedPcs = new Set(expectedSorted.map((m) => ((m % 12) + 12) % 12));
    const playedPcs = new Set(uniqueSorted.map((m) => ((m % 12) + 12) % 12));
    const samePitchClasses =
      expectedPcs.size === playedPcs.size &&
      Array.from(expectedPcs).every((pc) => playedPcs.has(pc));

    if (samePitchClasses) {
      return {
        exerciseId: exercise.id,
        targetSkillIds: exercise.targetSkillIds,
        supportingSkillIds: exercise.supportingSkillIds,
        completed: false,
        correct: false,
        accuracy: 0.5,
        usedHint,
        responseMs,
        errorCategories: ['wrong-octave'],
        feedback: `Those are the right pitch classes for ${payload.rootLabel} ${formatTriadQualityLabel(payload.quality)}, but check the exact octave and ${payload.inversionLabel} voicing (${payload.notes.map((n) => n.noteName).join('–')}).`,
      };
    }

    const expectedSet = new Set(expectedSorted);
    const matchedNotes = uniqueSorted.filter((m) => expectedSet.has(m)).length;
    const playedNames = uniqueSorted.map((m) => midiToNoteName(m, payload.preferFlats)).join('–');
    const missingItem = payload.notes.find((n) => !uniqueSorted.includes(n.midi));
    const roleHint = missingItem
      ? ` Check the ${missingItem.chordToneRole} (${missingItem.noteName}).`
      : '';

    return {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: false,
      correct: false,
      accuracy: Math.round((matchedNotes / 3) * 100) / 100,
      usedHint,
      responseMs,
      errorCategories: ['wrong-pitch'],
      feedback: `You played ${playedNames}.${roleHint} ${payload.chordDisplayName} uses ${payload.notes.map((n) => n.noteName).join('–')}.`,
    };
  }

  // Multiple-choice path (identify-quality or identify-inversion)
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
      feedback: 'Select a chord option to answer.',
    };
  }

  const isCorrect = Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;
  const noteNames = payload.notes.map((n) => n.noteName).join('–');
  const rootItem = payload.notes.find((n) => n.chordToneRole === 'root') ?? payload.notes[0];
  const thirdItem = payload.notes.find((n) => n.chordToneRole === 'third') ?? payload.notes[1];

  const qualityExplanation =
    payload.quality === 'major'
      ? `contains a Major 3rd (4 semitones) from ${rootItem.noteName} to ${thirdItem.noteName}, so it is Major`
      : payload.quality === 'minor'
        ? `contains a Minor 3rd (3 semitones) from ${rootItem.noteName} to ${thirdItem.noteName}, so it is Minor`
        : `${payload.chordDisplayName}`;

  const inversionExplanation =
    payload.inversion === 0
      ? `places the root (${payload.notes[0].noteName}) in the bass with stacked 3rds above`
      : payload.inversion === 1
        ? `places the 3rd (${payload.notes[0].noteName}) in the bass with the root on top (a 4th from ${payload.notes[1].noteName} to ${payload.notes[2].noteName})`
        : `places the 5th (${payload.notes[0].noteName}) in the bass with a 4th from ${payload.notes[0].noteName} to the root ${payload.notes[1].noteName}`;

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
    feedback:
      payload.mode === 'identify-inversion'
        ? isCorrect
          ? `Correct — ${noteNames} is ${payload.chordDisplayName}: it ${inversionExplanation}.`
          : `Examine the bass note (${payload.notes[0].noteName}): ${noteNames} ${inversionExplanation}, making it ${payload.inversionLabel}.`
        : isCorrect
          ? `Correct — ${noteNames} is ${payload.chordDisplayName}; it ${qualityExplanation}.`
          : `Look closely at the root and 3rd: ${noteNames} ${qualityExplanation} (${payload.chordDisplayName}).`,
  };
}
