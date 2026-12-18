import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { ArpeggioPatternAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface ArpeggioPatternEvaluationOutcome extends ExerciseEvaluationOutcome {
  patternOrderAccuracy: number;
  chordToneMembershipAccuracy: number;
  evennessScore: number;
  handAssignmentScore: number;
  ergonomicDisclosure: string;
}

export function evaluateArpeggioPatternPerformance(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak?: number;
  durationSec?: number;
  usedHint?: boolean;
  interOnsetMs?: readonly number[];
}): ArpeggioPatternEvaluationOutcome {
  const { exercise, attempts, maxStreak = 0, durationSec = 8, usedHint = false, interOnsetMs } = params;
  if (exercise.answerPayload.kind !== 'arpeggio-pattern') {
    throw new Error(`Expected arpeggio-pattern payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: ArpeggioPatternAnswerPayload = exercise.answerPayload;
  const errorSet = new Set<SkillErrorCategory>();
  const weakNotes: Record<number, number> = {};

  let timingDriftCount = 0;
  let pitchMatchCount = 0;
  let chordToneMatchCount = 0;
  let handSeparationOk = 0;
  const expectedPcs = new Set(payload.expectedMidis.map((m) => ((m % 12) + 12) % 12));

  for (const a of attempts) {
    if (a.judgment === 'perfect') {
      pitchMatchCount++;
      chordToneMatchCount++;
      handSeparationOk++;
    } else if (a.judgment === 'early' || a.judgment === 'late') {
      timingDriftCount++;
      pitchMatchCount++;
      chordToneMatchCount++;
      handSeparationOk++;
      errorSet.add(a.judgment === 'early' ? 'early-onset' : 'late-onset');
    } else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      if (a.playedMidi === null) {
        errorSet.add('missed-note');
      } else {
        const playedPc = ((a.playedMidi % 12) + 12) % 12;
        if (expectedPcs.has(playedPc)) {
          chordToneMatchCount++;
          errorSet.add('wrong-order');
        } else {
          errorSet.add('wrong-pitch');
        }
        if ((a.expectedMidi < 60 && a.playedMidi < 60) || (a.expectedMidi >= 60 && a.playedMidi >= 60)) {
          handSeparationOk++;
        } else {
          errorSet.add('wrong-hand');
        }
      }
    }
  }

  let evennessScore = attempts.length > 0 ? Math.max(0, 1 - timingDriftCount / attempts.length) : 0;
  if (interOnsetMs && interOnsetMs.length >= 2) {
    const mean = interOnsetMs.reduce((s, v) => s + v, 0) / interOnsetMs.length;
    const maxDev = Math.max(...interOnsetMs.map((v) => Math.abs(v - mean)));
    const ioiStability = mean > 0 ? Math.max(0, Math.min(1, 1 - maxDev / mean)) : 0;
    evennessScore = Math.round(((evennessScore + ioiStability) / 2) * 100) / 100;
    if (evennessScore < 0.7) {
      errorSet.add('rhythm-mismatch');
    }
  } else {
    evennessScore = Math.round(evennessScore * 100) / 100;
  }

  const denom = Math.max(1, attempts.length);
  const patternOrderAccuracy = Math.round((pitchMatchCount / denom) * 100) / 100;
  const chordToneMembershipAccuracy = Math.round((chordToneMatchCount / denom) * 100) / 100;
  const handAssignmentScore = Math.round((handSeparationOk / denom) * 100) / 100;

  const accuracyPct = computeAccuracyPct(attempts, 0);
  const accuracy = accuracyPct / 100;
  const correct = accuracy >= 0.8 && evennessScore >= 0.7 && !errorSet.has('missed-note');

  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: exercise.practiceMode,
        handFilter: payload.hand,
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
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(errorSet),
    feedback: correct
      ? `Steady ${payload.patternType.replace(/-/g, ' ')} execution (${Math.round(evennessScore * 100)}% evenness).`
      : errorSet.has('wrong-order')
        ? `Check the broken-chord pattern order (e.g. Alberti low–high–middle–high).`
        : evennessScore < 0.7
          ? `Keep each broken-chord note evenly spaced in time without rushing the top note.`
          : `Trace the chord tones carefully across each bar before accelerating.`,
    sessionRecord,
    patternOrderAccuracy,
    chordToneMembershipAccuracy,
    evennessScore,
    handAssignmentScore,
    ergonomicDisclosure: payload.ergonomicDisclosure,
  });
}
