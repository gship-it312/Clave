import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { GeneratedExercise } from '../exerciseTypes';
import { evaluateArpeggioPatternPerformance } from './arpeggioPatternEvaluator';
import { evaluateBluesGroovePerformance } from './bluesGrooveEvaluator';
import { evaluateChordProgressionAnswer } from './chordProgressionEvaluator';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';
import { evaluatePolyphonicCounterpointPerformance } from './polyphonicCounterpointEvaluator';
import { evaluateSeventhChordAnswer } from './seventhChordEvaluator';
import { evaluateSightReadingPerformance } from './sightReadingEvaluator';
import { evaluateTwoHandPerformance } from './twoHandEvaluator';

export function summarizeSequencePerformanceExercise(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak: number;
  durationSec: number;
  usedHint?: boolean;
}): ExerciseEvaluationOutcome {
  const { exercise, attempts, maxStreak, durationSec, usedHint = false } = params;
  if (exercise.answerPayload.kind === 'sight-reading') {
    return evaluateSightReadingPerformance(params);
  }
  if (exercise.answerPayload.kind === 'two-hand') {
    return evaluateTwoHandPerformance(params);
  }
  if (exercise.answerPayload.kind === 'chord-progression') {
    return evaluateChordProgressionAnswer(exercise, {
      attempts,
      maxStreak,
      durationSec,
      usedHint,
    });
  }
  if (exercise.answerPayload.kind === 'arpeggio-pattern') {
    return evaluateArpeggioPatternPerformance(params);
  }
  if (exercise.answerPayload.kind === 'seventh-chord-harmony') {
    return evaluateSeventhChordAnswer(exercise, {
      attempts,
      maxStreak,
      durationSec,
      usedHint,
    });
  }
  if (exercise.answerPayload.kind === 'blues-groove') {
    return evaluateBluesGroovePerformance(params);
  }
  if (exercise.answerPayload.kind === 'polyphonic-counterpoint') {
    return evaluatePolyphonicCounterpointPerformance(params);
  }
  if (!exercise.piece) {
    throw new Error('Cannot summarize sequence performance without exercise.piece.');
  }

  const weakNotes: Record<number, number> = {};
  const errorSet = new Set<SkillErrorCategory>();

  for (const a of attempts) {
    if (a.judgment === 'early') {
      errorSet.add('early-onset');
    } else if (a.judgment === 'late') {
      errorSet.add('late-onset');
    } else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      if (a.playedMidi === null) {
        errorSet.add('missed-note');
      } else if (((a.playedMidi % 12) + 12) % 12 === ((a.expectedMidi % 12) + 12) % 12) {
        errorSet.add('wrong-octave');
      } else {
        errorSet.add('wrong-pitch');
      }
    }
  }

  const accuracyPct = computeAccuracyPct(attempts, 0);
  const accuracy = accuracyPct / 100;
  const sessionRecord = summarizeSession({
    piece: exercise.piece,
    mode: exercise.practiceMode,
    handFilter: exercise.constraints.hand,
    tempoBpm: exercise.constraints.tempoBpm,
    attempts,
    maxStreak,
    durationSec,
    weakNotes,
  });

  const errorCategories = Array.from(errorSet);
  const correct = accuracyPct >= 80 && !errorSet.has('missed-note');
  const isGrandStaff = exercise.answerPayload.kind === 'grand-staff';
  let feedback: string;
  if (accuracyPct === 100 && errorCategories.length === 0) {
    feedback = isGrandStaff
      ? 'Clean grand-staff reading across both clefs and the Middle C bridge.'
      : 'Every note in the sequence was played cleanly.';
  } else if (errorSet.has('wrong-octave')) {
    feedback = isGrandStaff
      ? 'Good contour — watch which clef carries the Middle C crossing so the octave stays exact.'
      : 'Good rhythm and pattern — check the octave position on the missed note.';
  } else if (errorSet.has('early-onset') || errorSet.has('late-onset')) {
    feedback = 'The notes were mostly right. Try keeping a steadier pulse with the beat.';
  } else if (accuracyPct >= 75) {
    feedback = 'Almost there — repeat the short pattern once more for steady control.';
  } else {
    feedback = isGrandStaff
      ? 'Follow one clef at a time across the dashed Middle C bridge, then link both staves together.'
      : 'Let’s try slowing down or practicing one phrase at a time.';
  }

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: attempts.length > 0,
    correct,
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories,
    feedback,
    sessionRecord,
    dimensionResults: sessionRecord.performanceReport?.dimensions,
    performanceReport: sessionRecord.performanceReport,
  });
}
