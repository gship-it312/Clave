import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { SkillErrorCategory } from '../../skillTypes';
import {
  GeneratedExercise,
  TwoHandCoordinationAnswerPayload,
  TwoHandPartNoteItem,
} from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface TwoHandEvaluationOutcome extends ExerciseEvaluationOutcome {
  rightHandErrorCount: number;
  leftHandErrorCount: number;
  simultaneousErrorCount: number;
  wrongHandCount: number;
  dominantErrorHand: 'right' | 'left' | 'both' | 'none';
  rightHandAssessed: boolean;
  leftHandAssessed: boolean;
  rightHandAccuracy: number | null;
  leftHandAccuracy: number | null;
}

function classifyTwoHandAttempts(
  payload: TwoHandCoordinationAnswerPayload,
  attempts: readonly NoteAttempt[]
) {
  const noteById = new Map<string, TwoHandPartNoteItem>(payload.notes.map((n) => [n.id, n]));
  const rhByBeat = new Map<number, TwoHandPartNoteItem>(
    payload.rightHandNotes.map((n) => [Math.round(n.startBeat * 1000) / 1000, n])
  );
  const lhByBeat = new Map<number, TwoHandPartNoteItem>(
    payload.leftHandNotes.map((n) => [Math.round(n.startBeat * 1000) / 1000, n])
  );

  const minRightMidi = Math.min(...payload.rightHandNotes.map((n) => n.midi));
  const maxLeftMidi = Math.max(...payload.leftHandNotes.map((n) => n.midi));

  const weakNotes: Record<number, number> = {};
  const errorSet = new Set<SkillErrorCategory>();
  const rightAttempts: NoteAttempt[] = [];
  const leftAttempts: NoteAttempt[] = [];
  let rightHandErrorCount = 0;
  let leftHandErrorCount = 0;
  let simultaneousErrorCount = 0;
  let wrongHandCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let firstProblemDetail = '';

  for (const a of attempts) {
    const baseId = a.noteId.split('-err-')[0];
    const located = noteById.get(baseId);
    const expectedHand: 'right' | 'left' =
      located?.hand ?? (a.expectedMidi >= 60 ? 'right' : 'left');
    const handLabel = expectedHand === 'right' ? 'right hand' : 'left hand';
    const measureNum = located ? located.measureIndex + 1 : 1;

    if (expectedHand === 'right') rightAttempts.push(a);
    else leftAttempts.push(a);

    if (a.judgment === 'perfect') continue;

    if (expectedHand === 'right') rightHandErrorCount++;
    else leftHandErrorCount++;
    if (located?.simultaneousWithOtherHand) simultaneousErrorCount++;

    if (a.judgment === 'early') {
      earlyCount++;
      errorSet.add('early-onset');
      if (!firstProblemDetail) {
        firstProblemDetail = `Bar ${measureNum}: ${handLabel} entered early${located?.simultaneousWithOtherHand ? ' on a simultaneous beat' : ''}.`;
      }
    } else if (a.judgment === 'late') {
      lateCount++;
      errorSet.add('late-onset');
      if (!firstProblemDetail) {
        firstProblemDetail = `Bar ${measureNum}: ${handLabel} landed late${located?.simultaneousWithOtherHand ? ' on a simultaneous beat' : ''}.`;
      }
    } else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      if (a.playedMidi === null) {
        errorSet.add('missed-note');
        if (!firstProblemDetail) {
          const expName = midiToNoteName(a.expectedMidi, payload.preferFlats);
          firstProblemDetail = `Bar ${measureNum}: missed ${handLabel} note ${expName}.`;
        }
      } else {
        const playedName = midiToNoteName(a.playedMidi, payload.preferFlats);
        const expectedName = midiToNoteName(a.expectedMidi, payload.preferFlats);
        const samePitchClass =
          ((a.playedMidi % 12) + 12) % 12 === ((a.expectedMidi % 12) + 12) % 12;
        const beatKey = located ? Math.round(located.startBeat * 1000) / 1000 : -1;
        const partner =
          expectedHand === 'right' ? lhByBeat.get(beatKey) : rhByBeat.get(beatKey);

        const crossedIntoOtherHand =
          (expectedHand === 'right' && a.playedMidi <= maxLeftMidi) ||
          (expectedHand === 'left' && a.playedMidi >= minRightMidi) ||
          (partner !== undefined && a.playedMidi === partner.midi);

        if (crossedIntoOtherHand) {
          wrongHandCount++;
          errorSet.add('wrong-hand');
          if (samePitchClass) errorSet.add('wrong-octave');
          if (!firstProblemDetail) {
            const otherHand = expectedHand === 'right' ? 'left' : 'right';
            firstProblemDetail = `Bar ${measureNum}: played ${playedName} (${otherHand}-hand register) instead of ${handLabel} ${expectedName}.`;
          }
        } else if (samePitchClass) {
          errorSet.add('wrong-octave');
          if (!firstProblemDetail) {
            firstProblemDetail = `Bar ${measureNum}: ${handLabel} played ${playedName} instead of ${expectedName} (wrong octave).`;
          }
        } else {
          errorSet.add('wrong-pitch');
          if (!firstProblemDetail) {
            firstProblemDetail = `Bar ${measureNum}: ${handLabel} played ${playedName} instead of ${expectedName}.`;
          }
        }
      }
    }
  }

  if (earlyCount + lateCount >= 2 || (simultaneousErrorCount > 0 && earlyCount + lateCount >= 1)) {
    errorSet.add('rhythm-mismatch');
  }

  return {
    weakNotes,
    errorSet,
    rightAttempts,
    leftAttempts,
    rightHandErrorCount,
    leftHandErrorCount,
    simultaneousErrorCount,
    wrongHandCount,
    firstProblemDetail,
  };
}

export function evaluateTwoHandPerformance(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak: number;
  durationSec: number;
  usedHint?: boolean;
}): TwoHandEvaluationOutcome {
  const { exercise, attempts, maxStreak, durationSec, usedHint = false } = params;
  if (exercise.answerPayload.kind !== 'two-hand') {
    throw new Error(`Expected two-hand payload, received ${exercise.answerPayload.kind}.`);
  }
  if (!exercise.piece) {
    throw new Error('Cannot evaluate two-hand performance without exercise.piece.');
  }

  const payload: TwoHandCoordinationAnswerPayload = exercise.answerPayload;
  const stats = classifyTwoHandAttempts(payload, attempts);

  const rightHandAssessed = stats.rightAttempts.length > 0;
  const leftHandAssessed = stats.leftAttempts.length > 0;
  const rightHandAccuracy = rightHandAssessed
    ? computeAccuracyPct(stats.rightAttempts, 100) / 100
    : null;
  const leftHandAccuracy = leftHandAssessed
    ? computeAccuracyPct(stats.leftAttempts, 100) / 100
    : null;

  const dominantErrorHand: 'right' | 'left' | 'both' | 'none' =
    stats.rightHandErrorCount === 0 && stats.leftHandErrorCount === 0
      ? 'none'
      : stats.rightHandErrorCount > 0 && stats.leftHandErrorCount > 0
        ? 'both'
        : stats.rightHandErrorCount > 0
          ? 'right'
          : 'left';

  const accuracyPct = computeAccuracyPct(attempts, 0);
  const accuracy = accuracyPct / 100;

  const sessionRecord = summarizeSession({
    piece: exercise.piece,
    mode: exercise.practiceMode,
    handFilter: 'both',
    tempoBpm: payload.tempoBpm,
    attempts,
    maxStreak,
    durationSec,
    weakNotes: stats.weakNotes,
  });

  const errorCategories = Array.from(stats.errorSet);
  const correct =
    rightHandAssessed &&
    leftHandAssessed &&
    accuracyPct >= 80 &&
    !stats.errorSet.has('missed-note') &&
    stats.wrongHandCount === 0;

  let feedback: string;
  if (!rightHandAssessed || !leftHandAssessed) {
    const missingLabel = !rightHandAssessed && !leftHandAssessed
      ? 'Neither hand was assessed.'
      : !rightHandAssessed
        ? 'Right hand was not assessed in this attempt.'
        : 'Left hand was not assessed in this attempt.';
    feedback = `Incomplete two-hand performance (${accuracyPct}%). ${missingLabel}`;
  } else if (accuracyPct === 100 && errorCategories.length === 0) {
    feedback = `Clean two-hand coordination on ${payload.patternLabel.replace(/^Stage \d+:\s*/, '')} (${payload.keyLabel}, ${payload.timeSignature.join('/')}). Both hands stayed aligned.`;
  } else if (dominantErrorHand === 'left') {
    feedback = `Right hand held the melody cleanly, while the left hand (bass accompaniment) had ${stats.leftHandErrorCount} ${stats.leftHandErrorCount === 1 ? 'slip' : 'slips'}. ${stats.firstProblemDetail}`;
  } else if (dominantErrorHand === 'right') {
    feedback = `Left hand stayed steady, while the right hand (treble melody) had ${stats.rightHandErrorCount} ${stats.rightHandErrorCount === 1 ? 'slip' : 'slips'}. ${stats.firstProblemDetail}`;
  } else if (dominantErrorHand === 'both') {
    feedback = `Both hands drifted (${stats.leftHandErrorCount} left-hand, ${stats.rightHandErrorCount} right-hand errors${stats.simultaneousErrorCount > 0 ? `, ${stats.simultaneousErrorCount} on simultaneous beats` : ''}). ${stats.firstProblemDetail}`;
  } else {
    feedback = `Good coordination progress (${accuracyPct}%). Keep each hand anchored in its own clef.`;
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
    rightHandErrorCount: stats.rightHandErrorCount,
    leftHandErrorCount: stats.leftHandErrorCount,
    simultaneousErrorCount: stats.simultaneousErrorCount,
    wrongHandCount: stats.wrongHandCount,
    dominantErrorHand,
    rightHandAssessed,
    leftHandAssessed,
    rightHandAccuracy,
    leftHandAccuracy,
  });
}
