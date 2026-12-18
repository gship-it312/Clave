import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { ChordProgressionAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { countCommonToneRetention } from '../harmonyTheory';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface ChordProgressionEvaluationOutcome extends ExerciseEvaluationOutcome {
  channel: 'identification' | 'performance';
  matchedBarsCount: number;
  totalBarsCount: number;
  alternativeVoicingAccepted: boolean;
  commonToneRetainedTransitions: number;
}

function evaluateChordProgressionBars(
  exercise: GeneratedExercise,
  payload: ChordProgressionAnswerPayload,
  playedBarsMidis: ReadonlyArray<readonly number[]>,
  usedHint: boolean,
  responseMs: number | null
): ChordProgressionEvaluationOutcome {
  let matchedBarsCount = 0;
  let alternativeVoicingAccepted = false;
  let commonToneRetainedTransitions = 0;
  const errorSet = new Set<SkillErrorCategory>();
  let prevRhVoicing: number[] | null = null;
  let firstProblem = '';

  for (let b = 0; b < payload.steps.length; b++) {
    const step = payload.steps[b];
    const played = [...(playedBarsMidis[b] ?? [])].sort((a, c) => a - c);
    if (played.length === 0) {
      errorSet.add('incomplete-chord');
      if (!firstProblem) firstProblem = `Bar ${b + 1} (${step.chordSymbol}): missing chord.`;
      continue;
    }

    const lowest = played[0];
    const expectedBassPc = ((step.bassMidi % 12) + 12) % 12;
    const bassOk = ((lowest % 12) + 12) % 12 === expectedBassPc && lowest < 60;
    const rhPlayed = played.filter((m) => m >= 55);
    const rhPcs = new Set(rhPlayed.map((m) => ((m % 12) + 12) % 12));
    const allExpectedPcsPresent = step.chordPitchClasses.every((pc) => rhPcs.has(pc));
    const noForeignPcs = Array.from(rhPcs).every((pc) => step.chordPitchClasses.includes(pc));

    const exactRhMatch =
      rhPlayed.length === step.rhMidis.length &&
      rhPlayed.every((m, idx) => m === step.rhMidis[idx]);

    if (bassOk && allExpectedPcsPresent && noForeignPcs) {
      if (exactRhMatch) {
        matchedBarsCount++;
      } else if (!payload.requireExactVoicing) {
        matchedBarsCount++;
        alternativeVoicingAccepted = true;
      } else {
        errorSet.add('wrong-octave');
        if (!firstProblem) firstProblem = `Bar ${b + 1} (${step.chordSymbol}): exact voicing required.`;
      }
      if (
        prevRhVoicing &&
        countCommonToneRetention(prevRhVoicing, rhPlayed) >= Math.min(1, step.commonTonesFromPrev)
      ) {
        commonToneRetainedTransitions++;
      }
      prevRhVoicing = rhPlayed;
    } else {
      if (!bassOk) errorSet.add('wrong-hand');
      if (!allExpectedPcsPresent) errorSet.add('incomplete-chord');
      if (!noForeignPcs) errorSet.add('wrong-pitch');
      if (!firstProblem) {
        firstProblem = `Bar ${b + 1} (${step.chordSymbol}): check bass root ${step.bassNoteName} and RH tones ${step.rhNoteNames.join('–')}.`;
      }
    }
  }

  const accuracy = Math.round((matchedBarsCount / Math.max(1, payload.steps.length)) * 100) / 100;
  const correct = matchedBarsCount === payload.steps.length;

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: true,
    correct,
    accuracy,
    usedHint,
    responseMs,
    errorCategories: Array.from(errorSet),
    feedback: correct
      ? alternativeVoicingAccepted
        ? `Clean ${payload.progressionFormula} progression in ${payload.keyLabel} with valid voice-led alternative chord voicings.`
        : `Clean ${payload.progressionFormula} progression in ${payload.keyLabel} with steady common-tone retention.`
      : firstProblem || `Matched ${matchedBarsCount} of ${payload.steps.length} chords cleanly.`,
    channel: 'performance',
    matchedBarsCount,
    totalBarsCount: payload.steps.length,
    alternativeVoicingAccepted,
    commonToneRetainedTransitions,
  });
}

export function evaluateChordProgressionAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedBarsMidis?: ReadonlyArray<readonly number[]>;
    attempts?: NoteAttempt[];
    maxStreak?: number;
    durationSec?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): ChordProgressionEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'chord-progression') {
    throw new Error(`Expected chord-progression payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: ChordProgressionAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  if (payload.mode === 'identify-progression') {
    const selectedId = input.selectedChoiceId ?? '';
    const isCorrect = Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;
    return attachOutcomeMetadata(exercise, {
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
        ? `Correct — ${payload.steps.map((s) => `${s.romanNumeral} (${s.chordSymbol})`).join(' → ')} in ${payload.keyLabel}.`
        : `Read each bar’s bass root and treble triad: this progression is ${payload.progressionFormula} (${payload.steps.map((s) => s.chordSymbol).join(' → ')}).`,
      channel: 'identification',
      matchedBarsCount: isCorrect ? payload.bars : 0,
      totalBarsCount: payload.bars,
      alternativeVoicingAccepted: false,
      commonToneRetainedTransitions: 0,
    });
  }

  if (input.playedBarsMidis && input.playedBarsMidis.length > 0) {
    return evaluateChordProgressionBars(
      exercise,
      payload,
      input.playedBarsMidis,
      usedHint,
      responseMs
    );
  }

  // PracticeWorkspace NoteAttempt[] path
  const attempts = input.attempts ?? [];
  const errorSet = new Set<SkillErrorCategory>();
  const weakNotes: Record<number, number> = {};
  for (const a of attempts) {
    if (a.judgment === 'early') errorSet.add('early-onset');
    else if (a.judgment === 'late') errorSet.add('late-onset');
    else if (a.judgment === 'miss') {
      weakNotes[a.expectedMidi] = (weakNotes[a.expectedMidi] ?? 0) + 1;
      errorSet.add(a.playedMidi === null ? 'missed-note' : 'wrong-pitch');
    }
  }
  const accuracyPct = computeAccuracyPct(attempts, 0);
  const accuracy = accuracyPct / 100;
  const correct = accuracyPct >= 80 && !errorSet.has('missed-note');
  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: exercise.practiceMode,
        handFilter: exercise.constraints.hand,
        tempoBpm: payload.tempoBpm,
        attempts,
        maxStreak: input.maxStreak ?? 0,
        durationSec: input.durationSec ?? 8,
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
    responseMs,
    errorCategories: Array.from(errorSet),
    feedback: correct
      ? `Clean ${payload.progressionFormula} voice leading across ${payload.keyLabel}.`
      : `Keep left-hand roots anchored and retain shared tones between ${payload.steps.map((s) => s.chordSymbol).join(' → ')}.`,
    sessionRecord,
    channel: 'performance',
    matchedBarsCount: correct ? payload.steps.length : Math.floor(accuracy * payload.steps.length),
    totalBarsCount: payload.steps.length,
    alternativeVoicingAccepted: false,
    commonToneRetainedTransitions: correct ? payload.steps.length - 1 : 0,
  });
}
