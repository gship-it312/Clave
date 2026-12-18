import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { DimensionEvaluationResult, SkillErrorCategory } from '../../skillTypes';
import {
  GeneratedExercise,
  SightReadingAnswerPayload,
  SightReadingNoteItem,
} from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface SightReadingEvaluationOutcome extends ExerciseEvaluationOutcome {
  pitchAccuracy: number;
  rhythmAccuracy: number;
  continuityScore: number;
  pauseCount: number;
  maxPauseMs: number;
  recoveredAfterErrorCount: number;
  lookAheadScore: number;
}

type SightReadingNoteLookup = Map<string, { item: SightReadingNoteItem; idx: number }>;

function buildSightReadingNoteLookup(payload: SightReadingAnswerPayload): SightReadingNoteLookup {
  const noteById: SightReadingNoteLookup = new Map(
    payload.notes.map((n, idx) => [`sr-n${idx + 1}`, { item: n, idx }])
  );
  for (let i = 0; i < payload.notes.length; i++) {
    const expNote = payload.expectedNotes[i];
    if (expNote) {
      noteById.set(expNote.id, { item: payload.notes[i], idx: i });
    }
  }
  return noteById;
}

function analyzeSightReadingErrors(params: {
  payload: SightReadingAnswerPayload;
  attempts: readonly NoteAttempt[];
  noteById: SightReadingNoteLookup;
  playedMidis?: readonly number[];
}) {
  const { payload, attempts, noteById, playedMidis } = params;
  const expectedMidis = payload.notes.map((n) => n.midi);
  const weakNotes: Record<number, number> = {};
  const errorSet = new Set<SkillErrorCategory>();

  let earlyCount = 0;
  let lateCount = 0;
  let wrongPitchCount = 0;
  let wrongOctaveCount = 0;
  let missedCount = 0;
  let orderErrorDetected = false;
  let firstProblemMeasure: number | null = null;
  let firstProblemDetail = '';

  if (playedMidis && playedMidis.length === expectedMidis.length) {
    const exactMatch = playedMidis.every((m, i) => m === expectedMidis[i]);
    if (!exactMatch) {
      const sortedPlayed = [...playedMidis].sort((a, b) => a - b);
      const sortedExpected = [...expectedMidis].sort((a, b) => a - b);
      if (sortedPlayed.every((m, i) => m === sortedExpected[i])) {
        orderErrorDetected = true;
        errorSet.add('wrong-order');
        firstProblemDetail =
          'The right keys were pressed, but out of score order — read left to right across the bar.';
      }
    }
  }

  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    const located = noteById.get(a.noteId.split('-err-')[0]);
    const measureNum = located ? located.item.measureIndex + 1 : 1;

    if (a.judgment === 'early') {
      earlyCount++;
      errorSet.add('early-onset');
      if (firstProblemMeasure === null) firstProblemMeasure = measureNum;
    } else if (a.judgment === 'late') {
      lateCount++;
      errorSet.add('late-onset');
      if (firstProblemMeasure === null) firstProblemMeasure = measureNum;
    } else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      if (firstProblemMeasure === null) firstProblemMeasure = measureNum;
      if (a.playedMidi === null) {
        missedCount++;
        errorSet.add('missed-note');
      } else {
        const samePitchClass =
          ((a.playedMidi % 12) + 12) % 12 === ((a.expectedMidi % 12) + 12) % 12;
        if (samePitchClass) {
          wrongOctaveCount++;
          errorSet.add('wrong-octave');
          if (!firstProblemDetail) {
            firstProblemDetail = `Bar ${measureNum}: played ${midiToNoteName(a.playedMidi, payload.preferFlats)} instead of ${midiToNoteName(a.expectedMidi, payload.preferFlats)} (right note letter, wrong octave).`;
          }
        } else {
          const matchesNeighbor =
            located !== undefined &&
            ((located.idx + 1 < payload.notes.length &&
              payload.notes[located.idx + 1].midi === a.playedMidi) ||
              (located.idx > 0 && payload.notes[located.idx - 1].midi === a.playedMidi));
          if (matchesNeighbor) {
            orderErrorDetected = true;
            errorSet.add('wrong-order');
            if (!firstProblemDetail) {
              firstProblemDetail = `Bar ${measureNum}: played ${midiToNoteName(a.playedMidi, payload.preferFlats)} ahead of or out of order before ${midiToNoteName(a.expectedMidi, payload.preferFlats)}.`;
            }
          } else {
            wrongPitchCount++;
            errorSet.add('wrong-pitch');
            if (!firstProblemDetail) {
              const targetStaff =
                located?.item.clef ?? (payload.clef === 'grand' ? 'treble' : payload.clef);
              firstProblemDetail = `Bar ${measureNum}: played ${midiToNoteName(a.playedMidi, payload.preferFlats)} where the ${targetStaff} staff writes ${midiToNoteName(a.expectedMidi, payload.preferFlats)}.`;
            }
          }
        }
      }
    }
  }

  if (earlyCount + lateCount >= 2 || (earlyCount + lateCount >= 1 && missedCount >= 1)) {
    errorSet.add('rhythm-mismatch');
  }
  const satisfiedNoteIds = new Set(
    attempts.filter((a) => a.judgment !== 'miss').map((a) => a.noteId)
  );
  const coveredExpectedCount = payload.expectedNotes.filter((n) => satisfiedNoteIds.has(n.id)).length;
  if (coveredExpectedCount < payload.expectedNotes.length && playedMidis === undefined) {
    if (
      attempts.some((a) => a.judgment === 'miss' && a.playedMidi === null) ||
      attempts.length === 0
    ) {
      errorSet.add('missed-note');
    }
  }

  return {
    weakNotes,
    errorSet,
    earlyCount,
    lateCount,
    wrongPitchCount,
    wrongOctaveCount,
    missedCount,
    orderErrorDetected,
    firstProblemMeasure,
    firstProblemDetail,
  };
}

function computeSightReadingContinuity(params: {
  payload: SightReadingAnswerPayload;
  attempts: readonly NoteAttempt[];
  noteById: SightReadingNoteLookup;
  missedCount: number;
  orderErrorDetected: boolean;
  rhythmAccuracy: number;
}) {
  const { payload, attempts, noteById, missedCount, orderErrorDetected, rhythmAccuracy } = params;
  const sortedAttempts = [...attempts]
    .filter((a) => Number.isFinite(a.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);
  const msPerBeat = 60000 / Math.max(30, payload.tempoBpm || 72);
  const basePauseThresholdMs = Math.max(
    payload.pauseThresholdMs ?? 1400,
    Math.round(msPerBeat * 2.2)
  );

  let pauseCount = 0;
  let maxPauseMs = 0;
  let recoveredAfterErrorCount = 0;

  for (let i = 1; i < sortedAttempts.length; i++) {
    const prev = sortedAttempts[i - 1];
    const curr = sortedAttempts[i];
    const gapMs = Math.max(0, curr.timestamp - prev.timestamp);
    if (gapMs > maxPauseMs) maxPauseMs = Math.round(gapMs);

    const prevLoc = noteById.get(prev.noteId.split('-err-')[0]);
    const currLoc = noteById.get(curr.noteId.split('-err-')[0]);
    const expectedBeatDelta =
      prevLoc && currLoc ? Math.max(0.5, currLoc.item.startBeat - prevLoc.item.startBeat) : 1;
    const allowedGapMs = Math.max(
      basePauseThresholdMs,
      Math.round(expectedBeatDelta * msPerBeat * 1.85)
    );
    if (gapMs > allowedGapMs) pauseCount++;
  }

  for (let i = 0; i < sortedAttempts.length; i++) {
    const errAttempt = sortedAttempts[i];
    if (
      errAttempt.judgment === 'miss' ||
      errAttempt.judgment === 'early' ||
      errAttempt.judgment === 'late'
    ) {
      if (sortedAttempts.slice(i + 1, i + 3).some((next) => next.judgment === 'perfect')) {
        recoveredAfterErrorCount++;
      }
    }
  }

  const rawContinuity =
    attempts.length === 0
      ? 0
      : 1 -
        pauseCount * 0.25 -
        missedCount * 0.18 -
        (orderErrorDetected ? 0.25 : 0) +
        Math.min(0.08, recoveredAfterErrorCount * 0.04) -
        (pauseCount > 0 ? Math.min(0.08, recoveredAfterErrorCount * 0.04) : 0);
  const continuityScore = Math.round(Math.max(0, Math.min(1, rawContinuity)) * 100) / 100;
  const lookAheadScore =
    attempts.length === 0
      ? 0
      : Math.round(
          Math.max(0, Math.min(1, continuityScore * 0.65 + rhythmAccuracy * 0.35)) * 100
        ) / 100;

  return { pauseCount, maxPauseMs, recoveredAfterErrorCount, continuityScore, lookAheadScore };
}

function buildSightReadingFeedback(params: {
  payload: SightReadingAnswerPayload;
  accuracyPct: number;
  errorSet: Set<SkillErrorCategory>;
  continuityPassed: boolean;
  continuityScore: number;
  pauseCount: number;
  orderErrorDetected: boolean;
  firstProblemDetail: string;
  firstProblemMeasure: number | null;
  earlyCount: number;
  lateCount: number;
  missedCount: number;
  wrongPitchCount: number;
}): string {
  const {
    payload,
    accuracyPct,
    errorSet,
    continuityPassed,
    continuityScore,
    pauseCount,
    orderErrorDetected,
    firstProblemDetail,
    firstProblemMeasure,
    earlyCount,
    lateCount,
    missedCount,
    wrongPitchCount,
  } = params;

  const staffDesc = payload.clef === 'grand' ? 'grand staff' : `${payload.clef} staff`;
  const handDesc =
    payload.hand === 'both' ? 'both hands' : payload.hand === 'right' ? 'right hand' : 'left hand';
  const keyCue =
    payload.keyId === 'd-major'
      ? 'Remember F# and C# in D Major.'
      : payload.keyId === 'g-major'
        ? 'Remember the F# in G Major.'
        : payload.keyId === 'f-major'
          ? 'Remember the Bb in F Major.'
          : payload.keyId === 'a-minor'
            ? `Keep ${handDesc} oriented to A Minor intervals across the ${staffDesc}.`
            : `Keep ${handDesc} reading intervals across the ${staffDesc}.`;

  if (accuracyPct === 100 && errorSet.size === 0 && continuityPassed) {
    return `Clean sight-reading in ${payload.keyLabel} (${payload.timeSignature.join('/')}) on the ${staffDesc}.`;
  }
  if ((payload.curriculumStage ?? (payload.stage <= 4 ? payload.stage : 4)) >= 5 && !continuityPassed) {
    return `Sight-reading fluency paused ${pauseCount} time${pauseCount === 1 ? '' : 's'} (continuity ${Math.round(continuityScore * 100)}%). Keep your eyes moving one beat ahead through slips without stopping.`;
  }
  if (orderErrorDetected) {
    return `${firstProblemDetail} Keep your eyes moving one note ahead in rhythm.`;
  }
  if (errorSet.has('wrong-octave')) {
    return `${firstProblemDetail || 'Check the octave register on the staff.'} Start on ${payload.startingNoteName} (${staffDesc}).`;
  }
  if (errorSet.has('rhythm-mismatch') || earlyCount > 0 || lateCount > 0) {
    const pulseTendency =
      earlyCount >= lateCount
        ? 'rushing slightly ahead of the beat'
        : 'landing slightly behind the beat';
    return `Most pitches matched ${payload.keyLabel}, with timing ${pulseTendency}. Count ${payload.timeSignature.join('/')} aloud before playing.`;
  }
  if (errorSet.has('missed-note')) {
    return `${missedCount || 1} note${missedCount === 1 ? '' : 's'} missed during bar ${firstProblemMeasure ?? 1}. Scan the rhythm first, then slow down in Wait Mode.`;
  }
  if (wrongPitchCount > 0) {
    return `${firstProblemDetail || 'Read the step vs. skip contour carefully.'} ${keyCue}`;
  }
  return `Good progress on ${payload.dimensionLabel} (${accuracyPct}%). ${keyCue}`;
}

function buildSightReadingDimensions(params: {
  payload: SightReadingAnswerPayload;
  practiceMode: GeneratedExercise['practiceMode'];
  effectiveCurriculumStage: number;
  pitchAccuracy: number;
  rhythmAccuracy: number;
  continuityScore: number;
  recoveredAfterErrorCount: number;
  missedCount: number;
  earlyCount: number;
  lateCount: number;
  usedHint: boolean;
  correct: boolean;
}): {
  dimensionResults: DimensionEvaluationResult[];
  repertoireProtocolInvalidation?: string;
} {
  const {
    payload,
    practiceMode,
    effectiveCurriculumStage,
    pitchAccuracy,
    rhythmAccuracy,
    continuityScore,
    recoveredAfterErrorCount,
    missedCount,
    earlyCount,
    lateCount,
    usedHint,
    correct,
  } = params;
  const recoveryRatio =
    missedCount + earlyCount + lateCount === 0
      ? 1
      : Math.min(1, recoveredAfterErrorCount / Math.max(1, missedCount + earlyCount + lateCount));
  const isStage6 = effectiveCurriculumStage === 6;
  const repertoireProtocolInvalidation =
    isStage6 && usedHint
      ? 'Hint was used during an unrehearsed repertoire transfer attempt.'
      : isStage6 && payload.unfamiliarityStatus === 'unfamiliarity-not-verified'
        ? 'Unfamiliarity not verified: user-supplied score lacks verified unseen exposure history.'
        : isStage6 &&
            payload.stimulusSourceCategory === 'unfamiliar-repertoire' &&
            payload.noveltyCheckPassed === false
          ? 'Excerpt failed unrehearsed novelty check against prior learner history.'
          : isStage6 &&
              payload.stimulusSourceCategory === 'unfamiliar-repertoire' &&
              payload.isFirstAttempt === false
            ? 'Subsequent repeat attempts are tracked for retention and do not overwrite first-attempt transfer.'
            : undefined;

  const dimensionResults: DimensionEvaluationResult[] = [
    {
      dimension: 'pitch-accuracy',
      label: 'Pitch Accuracy',
      passed: pitchAccuracy >= 0.8,
      score: pitchAccuracy,
      availability: 'directly-measurable',
      required: true,
    },
    {
      dimension: 'rhythm-accuracy',
      label: 'Rhythm Accuracy',
      passed:
        practiceMode === 'flow' || effectiveCurriculumStage >= 4 ? rhythmAccuracy >= 0.75 : true,
      ...(practiceMode === 'flow' || effectiveCurriculumStage >= 4 ? { score: rhythmAccuracy } : {}),
      availability:
        practiceMode === 'flow'
          ? 'directly-measurable'
          : effectiveCurriculumStage >= 4
            ? 'estimated'
            : 'unavailable',
      required: effectiveCurriculumStage >= 4,
    },
    {
      dimension: 'continuity',
      label: 'Pulse Continuity',
      passed: continuityScore >= 0.7,
      score: continuityScore,
      availability: 'estimated',
      required: effectiveCurriculumStage >= 5,
    },
    {
      dimension: 'slip-recovery',
      label: 'Missed-Note Recovery',
      passed: missedCount === 0 || recoveredAfterErrorCount > 0,
      score: Math.round(recoveryRatio * 100) / 100,
      availability:
        missedCount + earlyCount + lateCount > 0 ? 'estimated' : 'directly-measurable',
      required: effectiveCurriculumStage === 5,
    },
    ...(isStage6
      ? [
          {
            dimension: 'repertoire-transfer',
            label:
              payload.unfamiliarityStatus === 'unfamiliarity-not-verified'
                ? 'Unfamiliarity Not Verified'
                : 'Unrehearsed Repertoire Protocol',
            passed:
              payload.stimulusSourceCategory === 'unfamiliar-repertoire' &&
              payload.unfamiliarityStatus !== 'unfamiliarity-not-verified' &&
              payload.noveltyCheckPassed !== false &&
              payload.isFirstAttempt !== false &&
              !repertoireProtocolInvalidation &&
              correct,
            score:
              payload.stimulusSourceCategory === 'unfamiliar-repertoire' &&
              payload.unfamiliarityStatus !== 'unfamiliarity-not-verified' &&
              !repertoireProtocolInvalidation &&
              correct
                ? 1
                : 0,
            detail:
              payload.stimulusSourceCategory === 'unfamiliar-repertoire'
                ? (repertoireProtocolInvalidation ??
                  `${payload.repertoireSourceMeta?.sourceTitle ?? 'Unrehearsed repertoire'} first-attempt protocol verified.`)
                : 'Generated unfamiliar-pattern reading (not counted as repertoire transfer).',
            required: payload.stimulusSourceCategory === 'unfamiliar-repertoire',
          },
        ]
      : []),
  ];

  return { dimensionResults, repertoireProtocolInvalidation };
}

export function evaluateSightReadingPerformance(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak: number;
  durationSec: number;
  usedHint?: boolean;
  /** Optional raw chronological played MIDI sequence for explicit wrong-order checking */
  playedMidis?: readonly number[];
}): SightReadingEvaluationOutcome {
  const { exercise, attempts, maxStreak, durationSec, usedHint = false, playedMidis } = params;
  if (exercise.answerPayload.kind !== 'sight-reading') {
    throw new Error(`Expected sight-reading payload, received ${exercise.answerPayload.kind}.`);
  }
  if (!exercise.piece) {
    throw new Error('Cannot evaluate sight-reading performance without exercise.piece.');
  }

  const payload: SightReadingAnswerPayload = exercise.answerPayload;
  const noteById = buildSightReadingNoteLookup(payload);
  const analysis = analyzeSightReadingErrors({ payload, attempts, noteById, playedMidis });

  const attemptDenom = Math.max(1, attempts.length);
  const pitchErrorsTotal =
    analysis.wrongPitchCount + analysis.wrongOctaveCount + analysis.missedCount;
  const rawPitchAccuracy =
    attempts.length === 0 ? 0 : Math.max(0, Math.min(1, 1 - pitchErrorsTotal / attemptDenom));
  const pitchAccuracy =
    Math.round(
      (analysis.orderErrorDetected && playedMidis
        ? Math.min(rawPitchAccuracy, 0.65)
        : rawPitchAccuracy) * 100
    ) / 100;
  const rhythmAccuracy =
    attempts.length === 0
      ? 0
      : Math.round(
          Math.max(
            0,
            Math.min(
              1,
              1 - (analysis.earlyCount + analysis.lateCount + analysis.missedCount) / attemptDenom
            )
          ) * 100
        ) / 100;

  const continuity = computeSightReadingContinuity({
    payload,
    attempts,
    noteById,
    missedCount: analysis.missedCount,
    orderErrorDetected: analysis.orderErrorDetected,
    rhythmAccuracy,
  });

  const rawAccuracyPct = computeAccuracyPct(attempts, 0);
  const accuracyPct =
    analysis.orderErrorDetected && playedMidis ? Math.min(rawAccuracyPct, 65) : rawAccuracyPct;
  const accuracy = accuracyPct / 100;

  const sessionRecord = summarizeSession({
    piece: exercise.piece,
    mode: exercise.practiceMode,
    handFilter: exercise.constraints.hand,
    tempoBpm: payload.tempoBpm,
    attempts,
    maxStreak,
    durationSec,
    weakNotes: analysis.weakNotes,
  });

  const effectiveCurriculumStage = payload.curriculumStage ?? (payload.stage <= 4 ? payload.stage : 4);
  const continuityPassed = effectiveCurriculumStage >= 5 ? continuity.continuityScore >= 0.7 : true;
  const correct =
    accuracyPct >= 80 &&
    !analysis.errorSet.has('missed-note') &&
    !analysis.orderErrorDetected &&
    analysis.wrongPitchCount + analysis.wrongOctaveCount <= 1 &&
    continuityPassed;

  const feedback = buildSightReadingFeedback({
    payload,
    accuracyPct,
    errorSet: analysis.errorSet,
    continuityPassed,
    continuityScore: continuity.continuityScore,
    pauseCount: continuity.pauseCount,
    orderErrorDetected: analysis.orderErrorDetected,
    firstProblemDetail: analysis.firstProblemDetail,
    firstProblemMeasure: analysis.firstProblemMeasure,
    earlyCount: analysis.earlyCount,
    lateCount: analysis.lateCount,
    missedCount: analysis.missedCount,
    wrongPitchCount: analysis.wrongPitchCount,
  });

  const { dimensionResults, repertoireProtocolInvalidation } = buildSightReadingDimensions({
    payload,
    practiceMode: exercise.practiceMode,
    effectiveCurriculumStage,
    pitchAccuracy,
    rhythmAccuracy,
    continuityScore: continuity.continuityScore,
    recoveredAfterErrorCount: continuity.recoveredAfterErrorCount,
    missedCount: analysis.missedCount,
    earlyCount: analysis.earlyCount,
    lateCount: analysis.lateCount,
    usedHint,
    correct,
  });

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: attempts.length > 0 || (playedMidis !== undefined && playedMidis.length > 0),
    correct,
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(analysis.errorSet),
    feedback,
    sessionRecord,
    dimensionResults,
    ...(repertoireProtocolInvalidation
      ? { invalidationReason: repertoireProtocolInvalidation }
      : {}),
    pitchAccuracy,
    rhythmAccuracy,
    continuityScore: continuity.continuityScore,
    pauseCount: continuity.pauseCount,
    maxPauseMs: continuity.maxPauseMs,
    recoveredAfterErrorCount: continuity.recoveredAfterErrorCount,
    lookAheadScore: continuity.lookAheadScore,
  });
}
