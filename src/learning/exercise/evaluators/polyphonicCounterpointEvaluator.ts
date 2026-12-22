import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { GeneratedExercise, PolyphonicCounterpointAnswerPayload } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface PolyphonicCounterpointEvaluationOutcome extends ExerciseEvaluationOutcome {
  upperVoiceAccuracy: number;
  lowerVoiceAccuracy: number;
  entranceTimingAccuracy: number;
  voiceContinuityScore: number;
  rhythmicIndependenceAssessed: boolean;
  rhythmicIndependenceScore: number | null;
  voiceOverlapOrCrossingCount: number;
}

export function evaluatePolyphonicCounterpointPerformance(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak?: number;
  durationSec?: number;
  usedHint?: boolean;
}): PolyphonicCounterpointEvaluationOutcome {
  const { exercise, attempts, maxStreak = 0, durationSec = 8, usedHint = false } = params;
  if (exercise.answerPayload.kind !== 'polyphonic-counterpoint') {
    throw new Error(`Expected polyphonic-counterpoint payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: PolyphonicCounterpointAnswerPayload = exercise.answerPayload;
  const [upperStream, lowerStream] = payload.voices;
  const upperIds = new Set(upperStream.notes.map((n) => n.id));
  const lowerIds = new Set(lowerStream.notes.map((n) => n.id));
  const minUpper = Math.min(...upperStream.notes.map((n) => n.midi));
  const maxLower = Math.max(...lowerStream.notes.map((n) => n.midi));

  const upperAttempts = attempts.filter((a) => upperIds.has(a.noteId.split('-err-')[0]));
  const lowerAttempts = attempts.filter((a) => lowerIds.has(a.noteId.split('-err-')[0]));

  const upperVoiceAccuracy =
    upperAttempts.length > 0 ? computeAccuracyPct(upperAttempts, 0) / 100 : 0;
  const lowerVoiceAccuracy =
    lowerAttempts.length > 0 ? computeAccuracyPct(lowerAttempts, 0) / 100 : 0;

  let voiceOverlapOrCrossingCount = 0;
  const errorSet = new Set<SkillErrorCategory>();
  const weakNotes: Record<number, number> = {};

  for (const a of attempts) {
    if (a.judgment === 'early') errorSet.add('early-onset');
    else if (a.judgment === 'late') errorSet.add('late-onset');
    else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      errorSet.add(a.playedMidi === null ? 'missed-note' : 'wrong-pitch');
    }
    if (a.playedMidi !== null) {
      const baseId = a.noteId.split('-err-')[0];
      if (upperIds.has(baseId) && a.playedMidi <= maxLower) {
        voiceOverlapOrCrossingCount++;
        errorSet.add('wrong-hand');
      }
      if (lowerIds.has(baseId) && a.playedMidi >= minUpper) {
        voiceOverlapOrCrossingCount++;
        errorSet.add('wrong-hand');
      }
    }
  }

  // Evaluate staggered entrance accuracy (first note of upper and lower stream)
  const firstUpperAttempt = upperAttempts[0];
  const firstLowerAttempt = lowerAttempts[0];
  const entranceHits = [firstUpperAttempt, firstLowerAttempt].filter(
    (a) => a && a.judgment === 'perfect'
  ).length;
  const entranceTimingAccuracy = Math.round((entranceHits / 2) * 100) / 100;

  // Independent onset accuracy (notes not sharing simultaneous beat across streams)
  const upperOnsets = new Set(upperStream.notes.map((n) => n.startBeat));
  const lowerOnsets = new Set(lowerStream.notes.map((n) => n.startBeat));
  const independentIds = new Set([
    ...upperStream.notes.filter((n) => !lowerOnsets.has(n.startBeat)).map((n) => n.id),
    ...lowerStream.notes.filter((n) => !upperOnsets.has(n.startBeat)).map((n) => n.id),
  ]);
  const indepAttempts = attempts.filter((a) => independentIds.has(a.noteId.split('-err-')[0]));
  const rhythmicIndependenceAssessed = independentIds.size > 0 && indepAttempts.length > 0;
  const rhythmicIndependenceScore = rhythmicIndependenceAssessed
    ? computeAccuracyPct(indepAttempts, 0) / 100
    : null;

  const missedNotesCount = attempts.filter((a) => a.judgment === 'miss' && a.playedMidi === null).length;
  const voiceContinuityScore =
    attempts.length > 0
      ? Math.round(Math.max(0, 1 - missedNotesCount / attempts.length) * 100) / 100
      : 0;

  const overallAccuracy = computeAccuracyPct(attempts, 0) / 100;
  const correct =
    overallAccuracy >= 0.8 &&
    upperVoiceAccuracy >= 0.75 &&
    lowerVoiceAccuracy >= 0.75 &&
    voiceOverlapOrCrossingCount === 0;

  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: exercise.practiceMode,
        handFilter: 'both',
        tempoBpm: payload.tempoBpm,
        attempts,
        maxStreak,
        durationSec,
        weakNotes,
      })
    : undefined;

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: attempts.length > 0,
    correct,
    accuracy: overallAccuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(errorSet),
    feedback: correct
      ? `Balanced two-voice ${payload.motionType} counterpoint (Upper ${Math.round(upperVoiceAccuracy * 100)}%, Lower ${Math.round(lowerVoiceAccuracy * 100)}%).`
      : voiceOverlapOrCrossingCount > 0
        ? `Detected ${voiceOverlapOrCrossingCount} hand/voice register crossing(s) — keep upper and lower voices separated.`
        : upperVoiceAccuracy < lowerVoiceAccuracy
          ? `Lower voice stayed steady; clarify the upper contrapuntal entrances and sustained values.`
          : `Upper voice held steady; keep the lower contrapuntal line independent on staggered beats.`,
    sessionRecord,
    upperVoiceAccuracy,
    lowerVoiceAccuracy,
    entranceTimingAccuracy,
    voiceContinuityScore,
    rhythmicIndependenceAssessed,
    rhythmicIndependenceScore,
    voiceOverlapOrCrossingCount,
  });
}
