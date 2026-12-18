import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { BluesGrooveAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface BluesGrooveEvaluationOutcome extends ExerciseEvaluationOutcome {
  blueNoteUsed: boolean;
  blueNoteAccuracy: number;
  targetToneResolved: boolean;
  pulseStability: number;
  shuffleSubdivisionScore: number;
  lhOstinatoSteadiness: number;
  creativePhraseAccepted: boolean;
}

export function evaluateBluesGroovePerformance(params: {
  exercise: GeneratedExercise;
  attempts: NoteAttempt[];
  maxStreak?: number;
  durationSec?: number;
  usedHint?: boolean;
  /** Optional raw RH phrase midis + inter-onset pairs [longMs, shortMs] for multi-solution/swing scoring */
  playedRhMidis?: readonly number[];
  swingPairRatios?: readonly number[];
}): BluesGrooveEvaluationOutcome {
  const { exercise, attempts, maxStreak = 0, durationSec = 8, usedHint = false, playedRhMidis, swingPairRatios } = params;
  if (exercise.answerPayload.kind !== 'blues-groove') {
    throw new Error(`Expected blues-groove payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: BluesGrooveAnswerPayload = exercise.answerPayload;
  const errorSet = new Set<SkillErrorCategory>();
  const scaleSet = new Set(payload.scalePitchClasses);
  const targetSet = new Set(payload.targetResolutionPitchClasses);

  // 1. Evaluate LH ostinato steadiness
  const lhIds = new Set(payload.leftHandNotes.map((n) => n.id));
  const lhAttempts = attempts.filter((a) => lhIds.has(a.noteId.split('-err-')[0]));
  const lhOstinatoSteadiness =
    lhAttempts.length > 0 ? computeAccuracyPct(lhAttempts, 100) / 100 : payload.mode === 'shuffle-groove' ? 0 : 1;

  // 2. Evaluate RH blues scale & creative phrasing if raw midis supplied
  const rhIds = new Set(payload.rightHandNotes.map((n) => n.id));
  const rhAttempts = attempts.filter((a) => rhIds.has(a.noteId.split('-err-')[0]));
  const effectiveRhMidis =
    playedRhMidis && playedRhMidis.length > 0
      ? playedRhMidis
      : rhAttempts.map((a) => a.playedMidi).filter((m): m is number => m !== null);

  const blueNoteUsed = effectiveRhMidis.some(
    (m) => ((m % 12) + 12) % 12 === payload.blueNotePitchClass
  );
  const blueNoteAttempts = rhAttempts.filter(
    (a) => ((a.expectedMidi % 12) + 12) % 12 === payload.blueNotePitchClass
  );
  const blueNoteAccuracy =
    blueNoteAttempts.length > 0
      ? blueNoteAttempts.filter((a) => a.judgment !== 'miss').length / blueNoteAttempts.length
      : blueNoteUsed
        ? 1
        : 0;

  const lastRhMidi = effectiveRhMidis[effectiveRhMidis.length - 1];
  const targetToneResolved =
    lastRhMidi !== undefined && targetSet.has(((lastRhMidi % 12) + 12) % 12);

  const inScaleRatio =
    effectiveRhMidis.length > 0
      ? effectiveRhMidis.filter((m) => scaleSet.has(((m % 12) + 12) % 12)).length / effectiveRhMidis.length
      : 0;
  const creativePhraseAccepted =
    payload.allowCreativePhrasing &&
    Boolean(playedRhMidis && playedRhMidis.length >= 4) &&
    inScaleRatio === 1 &&
    blueNoteUsed &&
    targetToneResolved;

  // 3. Evaluate shuffle swing ratio window & pulse stability
  let shuffleSubdivisionScore = 1;
  if (swingPairRatios && swingPairRatios.length > 0) {
    const [minRatio, maxRatio] = payload.swingRatioWindow;
    const withinWindow = swingPairRatios.filter((r) => r >= minRatio && r <= maxRatio).length;
    shuffleSubdivisionScore = Math.round((withinWindow / swingPairRatios.length) * 100) / 100;
    if (shuffleSubdivisionScore < 0.7) {
      errorSet.add('rhythm-mismatch');
    }
  }

  let timingErrors = 0;
  for (const a of attempts) {
    if (a.judgment === 'early') {
      timingErrors++;
      errorSet.add('early-onset');
    } else if (a.judgment === 'late') {
      timingErrors++;
      errorSet.add('late-onset');
    } else if (a.judgment === 'miss') {
      errorSet.add(a.playedMidi === null ? 'missed-note' : 'wrong-pitch');
    }
  }
  const pulseStability =
    attempts.length > 0
      ? Math.round(Math.max(0, 1 - timingErrors / attempts.length) * 100) / 100
      : shuffleSubdivisionScore;

  const rawAccuracy =
    creativePhraseAccepted
      ? (payload.mode === 'shuffle-groove' ? lhOstinatoSteadiness * 0.4 + 0.6 : 1)
      : attempts.length > 0
        ? computeAccuracyPct(attempts, 0) / 100
        : 0;
  const accuracy = Math.max(0, Math.min(1, Math.round(rawAccuracy * 100) / 100));

  if (!blueNoteUsed) errorSet.add('wrong-pitch');
  const correct =
    accuracy >= 0.78 &&
    blueNoteUsed &&
    targetToneResolved &&
    shuffleSubdivisionScore >= 0.7 &&
    (payload.mode !== 'shuffle-groove' || lhOstinatoSteadiness >= 0.75);

  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: exercise.practiceMode,
        handFilter: payload.hand,
        tempoBpm: payload.tempoBpm,
        attempts,
        maxStreak,
        durationSec,
        weakNotes: {},
      })
    : undefined;

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: attempts.length > 0 || (playedRhMidis !== undefined && playedRhMidis.length > 0),
    correct,
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(errorSet),
    feedback: correct
      ? creativePhraseAccepted
        ? `Expressive ${payload.keyLabel} phrase accepted with authentic blue-note resolution and swing feel.`
        : `Tight ${payload.keyLabel} swing groove — blue note and ${payload.mode === 'shuffle-groove' ? 'LH 5th/6th ostinato ' : ''}resolved cleanly.`
      : shuffleSubdivisionScore < 0.7
        ? `Swung pairs sounded too straight or uneven — aim for long–short triplet feel (${payload.swingRatioWindow[0]}:1–${payload.swingRatioWindow[1]}:1).`
        : !blueNoteUsed
          ? `Include the signature blue note and resolve clearly to a chord tone.`
          : `Steady the ${payload.mode === 'shuffle-groove' ? 'left-hand 5th/6th shuffle shell' : 'blues scale phrasing'} and resolve cleanly on beat 4.`,
    sessionRecord,
    blueNoteUsed,
    blueNoteAccuracy,
    targetToneResolved,
    pulseStability,
    shuffleSubdivisionScore,
    lhOstinatoSteadiness,
    creativePhraseAccepted,
  });
}
