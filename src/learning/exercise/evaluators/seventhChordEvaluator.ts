import { computeAccuracyPct, summarizeSession } from '../../../engine/practiceEngine';
import { NoteAttempt } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import {
  GeneratedExercise,
  SeventhChordHarmonyAnswerPayload,
  SeventhChordTaskFocus,
} from '../exerciseTypes';
import { verifyIiViGuideToneResolution, verifySeventhShellVoicing } from '../harmonyTheory';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface SeventhChordEvaluationOutcome extends ExerciseEvaluationOutcome {
  taskFocus: SeventhChordTaskFocus;
  guideToneResolutionValid: boolean;
  shellVoicingValid: boolean;
}

function evaluateBuildSeventhMode(
  exercise: GeneratedExercise,
  payload: SeventhChordHarmonyAnswerPayload,
  playedMidis: readonly number[] | undefined,
  usedHint: boolean,
  responseMs: number | null
): SeventhChordEvaluationOutcome {
  const step = payload.chords[0];
  const played = Array.from(new Set(playedMidis ?? [])).sort((a, b) => a - b);
  const expected = [...payload.expectedMidis].sort((a, b) => a - b);
  if (played.length < expected.length) {
    return attachOutcomeMetadata(exercise, {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: false,
      correct: false,
      accuracy: Math.round((played.length / Math.max(1, expected.length)) * 100) / 100,
      usedHint,
      responseMs,
      errorCategories: ['incomplete-chord'],
      feedback: `Play all 4 tones of ${step.chordSymbol} (${played.length}/4 selected).`,
      taskFocus: 'construction',
      guideToneResolutionValid: false,
      shellVoicingValid: false,
    });
  }
  const exactMatch = played.length === expected.length && played.every((m, idx) => m === expected[idx]);
  const expectedPcs = new Set(expected.map((m) => ((m % 12) + 12) % 12));
  const playedPcs = new Set(played.map((m) => ((m % 12) + 12) % 12));
  const samePcs =
    expectedPcs.size === playedPcs.size && Array.from(expectedPcs).every((pc) => playedPcs.has(pc));
  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: exactMatch,
    correct: exactMatch,
    accuracy: exactMatch ? 1 : samePcs ? 0.5 : 0.25,
    usedHint,
    responseMs,
    errorCategories: exactMatch ? [] : [samePcs ? 'wrong-octave' : 'wrong-pitch'],
    feedback: exactMatch
      ? `Correct — built ${step.chordSymbol} (${step.noteNames.join('–')}).`
      : samePcs
        ? `Right pitch classes for ${step.chordSymbol}, adjust to exact written octave/inversion (${step.noteNames.join('–')}).`
        : `Expected ${step.chordSymbol} tones ${step.noteNames.join('–')}.`,
    taskFocus: 'construction',
    guideToneResolutionValid: false,
    shellVoicingValid: false,
  });
}

export function evaluateSeventhChordAnswer(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId?: string;
    playedMidis?: readonly number[];
    playedBarsMidis?: ReadonlyArray<readonly number[]>;
    attempts?: NoteAttempt[];
    maxStreak?: number;
    durationSec?: number;
    responseMs?: number;
    usedHint?: boolean;
  }
): SeventhChordEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'seventh-chord-harmony') {
    throw new Error(`Expected seventh-chord-harmony payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: SeventhChordHarmonyAnswerPayload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  if (payload.mode === 'identify-seventh') {
    const isCorrect =
      Boolean(payload.expectedChoiceId) && input.selectedChoiceId === payload.expectedChoiceId;
    const step = payload.chords[0];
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
        ? `Correct — ${step.chordSymbol} uses ${step.noteNames.join('–')}.`
        : `Check the 3rd and 7th above ${step.rootLabel}: this voicing is ${step.chordSymbol}.`,
      taskFocus: payload.taskFocus,
      guideToneResolutionValid: false,
      shellVoicingValid: false,
    });
  }

  if (payload.mode === 'build-shell') {
    const step = payload.chords[0];
    const played = Array.from(new Set(input.playedMidis ?? [])).sort((a, b) => a - b);
    const shellCheck = verifySeventhShellVoicing({
      playedMidis: played,
      rootPc: step.rootPc,
      quality: step.quality,
      requireBassRoot: true,
    });
    const isCorrect = shellCheck.valid && played.length >= 3;
    const errCats: SkillErrorCategory[] = [];
    if (!shellCheck.valid) {
      errCats.push(played.length < 3 ? 'incomplete-chord' : 'wrong-pitch');
    }
    return attachOutcomeMetadata(exercise, {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: isCorrect,
      correct: isCorrect,
      accuracy: isCorrect
        ? 1
        : Math.round(((played.length > 0 ? 3 - shellCheck.missingRoles.length : 0) / 3) * 100) /
          100,
      usedHint,
      responseMs,
      errorCategories: errCats,
      feedback: isCorrect
        ? `Clean ${step.chordSymbol} shell voicing (bass root + 3rd & 7th guide tones).`
        : `Missing ${shellCheck.missingRoles.join(', ')} for ${step.chordSymbol} shell voicing.`,
      taskFocus: 'analysis',
      guideToneResolutionValid: false,
      shellVoicingValid: isCorrect,
    });
  }

  if (payload.mode === 'build-seventh') {
    return evaluateBuildSeventhMode(exercise, payload, input.playedMidis, usedHint, responseMs);
  }

  if (input.playedBarsMidis && input.playedBarsMidis.length === 3) {
    const shellsOk = payload.chords.every((step, i) =>
      verifySeventhShellVoicing({
        playedMidis: input.playedBarsMidis![i] ?? [],
        rootPc: step.rootPc,
        quality: step.quality,
        requireBassRoot: true,
      }).valid
    );
    const rhGuides = input.playedBarsMidis.map((bar) =>
      [...bar].filter((m) => m >= 55).sort((a, b) => a - b).slice(0, 2)
    );
    const guideResolutionValid =
      shellsOk &&
      rhGuides.every((g) => g.length === 2) &&
      verifyIiViGuideToneResolution({
        iiGuideMidis: [rhGuides[0][0], rhGuides[0][1]],
        vGuideMidis: [rhGuides[1][0], rhGuides[1][1]],
        iGuideMidis: [rhGuides[2][0], rhGuides[2][1]],
      }).valid;

    return attachOutcomeMetadata(exercise, {
      exerciseId: exercise.id,
      targetSkillIds: exercise.targetSkillIds,
      supportingSkillIds: exercise.supportingSkillIds,
      completed: true,
      correct: guideResolutionValid,
      accuracy: guideResolutionValid ? 1 : shellsOk ? 0.65 : 0.3,
      usedHint,
      responseMs,
      errorCategories: guideResolutionValid ? [] : shellsOk ? ['wrong-octave'] : ['wrong-pitch'],
      feedback: guideResolutionValid
        ? `Clean ii–V–I guide-tone resolution across ${payload.chords.map((c) => c.chordSymbol).join(' → ')}.`
        : shellsOk
          ? `Shell tones were right, but resolve the 7th down smoothly by step rather than jumping octaves.`
          : `Check each chord's bass root and 3rd/7th guide tones across ${payload.chords.map((c) => c.chordSymbol).join(' → ')}.`,
      taskFocus: 'performance',
      guideToneResolutionValid: guideResolutionValid,
      shellVoicingValid: shellsOk,
    });
  }

  const attempts = input.attempts ?? [];
  const accuracyPct = computeAccuracyPct(attempts, 0);
  const accuracy = accuracyPct / 100;
  const correct = accuracy >= 0.8 && !attempts.some((a) => a.judgment === 'miss' && a.playedMidi === null);
  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: exercise.practiceMode,
        handFilter: payload.hand,
        tempoBpm: payload.tempoBpm,
        attempts,
        maxStreak: input.maxStreak ?? 0,
        durationSec: input.durationSec ?? 8,
        weakNotes: {},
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
    errorCategories: correct ? [] : ['wrong-pitch'],
    feedback: correct
      ? `Smooth ii–V–I guide-tone resolution across ${payload.chords.map((c) => c.chordSymbol).join(' → ')}.`
      : `Trace the descending 7th → 3rd guide tones across ${payload.chords.map((c) => c.chordSymbol).join(' → ')}.`,
    sessionRecord,
    taskFocus: 'performance',
    guideToneResolutionValid: correct,
    shellVoicingValid: correct,
  });
}
