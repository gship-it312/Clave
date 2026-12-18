import { midiToNoteName } from '../../../utils/musicTheory';
import { SkillErrorCategory } from '../../skillTypes';
import { GeneratedExercise, MelodyImitationAnswerPayload } from '../exerciseTypes';
import { getDiatonicScalePitchClasses } from '../generators/sightReadingExerciseGenerator';
import { attachOutcomeMetadata } from './evaluatorMetadata';
import {
  evaluateStageDBassMotion,
  evaluateStageDChordQuality,
  evaluateStageEHarmonicDictation,
  evaluateStageEMelodicDictation,
  evaluateWrittenTranscriptionChannel,
} from './melodyImitationStageDE';
import {
  evaluateStageGHarmonizationChoice,
  evaluateStageGHarmonizationKeyboard,
  evaluateStageGImprovisation,
} from './melodyImitationStageG';
import {
  MelodyImitationAnswerInput,
  MelodyImitationBaseContext,
  MelodyImitationEvaluationOutcome,
  buildMelodyImitationBaseContext,
} from './melodyImitationTypes';

export type {
  MelodyImitationAnswerInput,
  MelodyImitationEvaluationOutcome,
} from './melodyImitationTypes';

export interface MelodyPitchMatchResult {
  trimmedPlayed: number[];
  matchedCount: number;
  exactPitchAndOrder: boolean;
  classification: 'exact' | 'wrong-order' | 'wrong-octave' | 'mixed';
  pitchErrorCount: number;
  orderErrorCount: number;
  octaveErrorCount: number;
  firstMismatchIdx: number;
}

/**
 * Pure pitch-and-order comparison helper for keyboard melody imitation.
 * Separates exact match, same-multiset wrong order, pitch-class octave shift,
 * and mixed pitch/order errors so each concern is independently testable.
 */
export function evaluateMelodyImitationPitchMatch(
  expectedMidis: readonly number[],
  playedMidis: readonly number[]
): MelodyPitchMatchResult {
  const trimmedPlayed = playedMidis.slice(0, expectedMidis.length);
  const matchedCount = trimmedPlayed.filter((m, i) => m === expectedMidis[i]).length;
  const exactPitchAndOrder = matchedCount === expectedMidis.length;

  if (exactPitchAndOrder) {
    return {
      trimmedPlayed,
      matchedCount,
      exactPitchAndOrder: true,
      classification: 'exact',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      firstMismatchIdx: -1,
    };
  }

  const sortedExpected = [...expectedMidis].sort((a, b) => a - b);
  const sortedPlayed = [...trimmedPlayed].sort((a, b) => a - b);
  const exactSameMultiset = sortedExpected.every((m, idx) => m === sortedPlayed[idx]);

  if (exactSameMultiset) {
    return {
      trimmedPlayed,
      matchedCount,
      exactPitchAndOrder: false,
      classification: 'wrong-order',
      pitchErrorCount: 0,
      orderErrorCount: expectedMidis.length - matchedCount,
      octaveErrorCount: 0,
      firstMismatchIdx: trimmedPlayed.findIndex((m, i) => m !== expectedMidis[i]),
    };
  }

  const samePitchClassSequence = trimmedPlayed.every(
    (m, i) => ((m % 12) + 12) % 12 === ((expectedMidis[i] % 12) + 12) % 12
  );

  if (samePitchClassSequence) {
    return {
      trimmedPlayed,
      matchedCount,
      exactPitchAndOrder: false,
      classification: 'wrong-octave',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: expectedMidis.length - matchedCount,
      firstMismatchIdx: trimmedPlayed.findIndex((m, i) => m !== expectedMidis[i]),
    };
  }

  let pitchErrorCount = 0;
  let orderErrorCount = 0;
  const remainingExpected = [...expectedMidis];
  for (let i = 0; i < trimmedPlayed.length; i++) {
    const expIdx = remainingExpected.indexOf(trimmedPlayed[i]);
    if (expIdx !== -1) {
      remainingExpected.splice(expIdx, 1);
      if (trimmedPlayed[i] !== expectedMidis[i]) {
        orderErrorCount++;
      }
    } else {
      pitchErrorCount++;
    }
  }

  return {
    trimmedPlayed,
    matchedCount,
    exactPitchAndOrder: false,
    classification: 'mixed',
    pitchErrorCount,
    orderErrorCount,
    octaveErrorCount: 0,
    firstMismatchIdx: trimmedPlayed.findIndex((m, i) => m !== expectedMidis[i]),
  };
}

/**
 * Compares inter-onset timing ratios against expected beat durations for phrases
 * with rhythmic variation. Returns the number of intervals exceeding the 2.2x tolerance ratio.
 */
export function evaluateMelodyImitationRhythmMatch(
  expectedDurationsBeats: readonly number[],
  playedIntervalsMs: readonly number[] | undefined,
  expectedNoteCount: number,
  hasRhythmVariation: boolean
): { rhythmErrorCount: number } {
  if (
    !hasRhythmVariation ||
    !playedIntervalsMs ||
    playedIntervalsMs.length < expectedNoteCount - 1
  ) {
    return { rhythmErrorCount: 0 };
  }

  const expDurs = expectedDurationsBeats.slice(0, expectedNoteCount - 1);
  const totalExp = expDurs.reduce((s, d) => s + d, 0);
  const playedInts = playedIntervalsMs
    .slice(0, expectedNoteCount - 1)
    .map((ms) => Math.max(40, ms));
  const totalPlayed = playedInts.reduce((s, d) => s + d, 0);

  if (totalExp <= 0 || totalPlayed <= 0) {
    return { rhythmErrorCount: 0 };
  }

  let rhythmErrorCount = 0;
  for (let i = 0; i < expDurs.length; i++) {
    const expRatio = expDurs[i] / totalExp;
    const playedRatio = playedInts[i] / totalPlayed;
    const ratioFactor =
      Math.max(expRatio, playedRatio) / Math.max(0.01, Math.min(expRatio, playedRatio));
    if (ratioFactor > 2.2) {
      rhythmErrorCount++;
    }
  }

  return { rhythmErrorCount };
}

export function evaluateMelodyImitationChoiceAnswer(
  payload: MelodyImitationAnswerPayload,
  selectedChoiceId: string | undefined,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const selectedId = selectedChoiceId ?? '';
  if (!selectedId) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0,
      errorCategories: ['unsupported-input'],
      feedback: 'Listen to the phrase and choose the matching note sequence.',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
    };
  }

  const isCorrect =
    Boolean(payload.expectedChoiceId) && selectedId === payload.expectedChoiceId;
  const chosen = payload.choices?.find((c) => c.id === selectedId);
  const expectedChoice = payload.choices?.find((c) => c.id === payload.expectedChoiceId);

  if (isCorrect) {
    return {
      ...base,
      completed: true,
      correct: true,
      accuracy: 1,
      errorCategories: [],
      feedback: `Correct — the phrase was ${expectedChoice?.label ?? payload.notes.map((n) => n.noteName).join(' – ')} (${expectedChoice?.contourSummary ?? ''}).`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: payload.expectedMidis.length,
    };
  }

  const isOrderDistractor = chosen?.distractorKind === 'wrong-order';
  return {
    ...base,
    completed: false,
    correct: false,
    accuracy: 0,
    errorCategories: [isOrderDistractor ? 'wrong-order' : 'wrong-pitch'],
    feedback: isOrderDistractor
      ? `Those are the right pitches, just in the wrong order (${chosen?.label}). Listen again for the direction: ${expectedChoice?.contourSummary ?? ''}.`
      : `That choice was ${chosen?.label ?? selectedId}. Listen for the starting note ${payload.anchorNoteName} and trace each step (${expectedChoice?.contourSummary ?? ''}).`,
    pitchErrorCount: isOrderDistractor ? 0 : 1,
    orderErrorCount: isOrderDistractor ? 1 : 0,
    octaveErrorCount: 0,
    rhythmErrorCount: 0,
    matchedCount: 0,
  };
}

function tryEvaluateStageGKeyboardContinuation(
  payload: MelodyImitationAnswerPayload,
  playedMidis: readonly number[],
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome | null {
  if (payload.auralStage !== 'G' || playedMidis.length < 4) {
    return null;
  }

  const scalePcs = getDiatonicScalePitchClasses(payload.keyId);
  const tonicPc = Array.from(scalePcs)[0] ?? 0;
  const dominantPc = (tonicPc + 7) % 12;
  const lastPc = ((playedMidis[playedMidis.length - 1] % 12) + 12) % 12;
  const allDiatonic = playedMidis.every((m) => scalePcs.has(((m % 12) + 12) % 12));
  const smoothVoiceLeading = playedMidis.every(
    (m, idx) => idx === 0 || Math.abs(m - playedMidis[idx - 1]) <= 12
  );

  if (
    allDiatonic &&
    smoothVoiceLeading &&
    new Set(playedMidis).size >= 2 &&
    (lastPc === tonicPc || lastPc === dominantPc)
  ) {
    const playedNames = playedMidis
      .map((m) => midiToNoteName(m, payload.preferFlats))
      .join(' – ');
    return {
      ...base,
      completed: true,
      correct: true,
      accuracy: 1,
      errorCategories: [],
      feedback: `Musical by-ear resolution accepted in ${payload.keyLabel}: ${playedNames}.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: playedMidis.length,
      creativeResolutionAccepted: true,
    };
  }

  return null;
}

function evaluateMelodyImitationKeyboardAnswer(
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput,
  base: MelodyImitationBaseContext
): MelodyImitationEvaluationOutcome {
  const playedMidis = input.playedMidis ?? [];
  const expectedMidis = payload.expectedMidis;

  if (playedMidis.length < expectedMidis.length) {
    const stageGShort = tryEvaluateStageGKeyboardContinuation(payload, playedMidis, base);
    if (stageGShort) return stageGShort;

    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((playedMidis.length / Math.max(1, expectedMidis.length)) * 100) / 100,
      errorCategories: ['missed-note'],
      feedback: `Played ${playedMidis.length} of ${expectedMidis.length} notes — keep going (starts on ${payload.anchorNoteName}).`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: playedMidis.filter((m, i) => m === expectedMidis[i]).length,
    };
  }

  const pitchResult = evaluateMelodyImitationPitchMatch(expectedMidis, playedMidis);
  const { rhythmErrorCount } = pitchResult.exactPitchAndOrder
    ? evaluateMelodyImitationRhythmMatch(
        payload.expectedDurationsBeats,
        input.playedIntervalsMs,
        expectedMidis.length,
        payload.hasRhythmVariation
      )
    : { rhythmErrorCount: 0 };

  if (pitchResult.exactPitchAndOrder && rhythmErrorCount === 0) {
    const phraseNames = payload.notes.map((n) => n.noteName).join(' – ');
    return {
      ...base,
      completed: true,
      correct: true,
      accuracy: 1,
      errorCategories: [],
      feedback: `Exact recall — you reproduced ${phraseNames}${
        payload.memoryDelayMs > 0 ? ' cleanly after the memory pause' : ''
      }.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: pitchResult.matchedCount,
    };
  }

  if (pitchResult.exactPitchAndOrder && rhythmErrorCount > 0) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0.75,
      errorCategories: ['rhythm-mismatch'],
      feedback: `All pitches and order were right! Check the rhythmic timing between shorter and longer notes (${payload.expectedDurationsBeats.join('–')} beats).`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount,
      matchedCount: pitchResult.matchedCount,
    };
  }

  const stageGContinuation = tryEvaluateStageGKeyboardContinuation(payload, playedMidis, base);
  if (stageGContinuation) return stageGContinuation;

  if (pitchResult.classification === 'wrong-order') {
    const playedNames = pitchResult.trimmedPlayed
      .map((m) => midiToNoteName(m, payload.preferFlats))
      .join(' – ');
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((pitchResult.matchedCount / expectedMidis.length) * 100) / 100,
      errorCategories: ['wrong-order'],
      feedback: `Right notes, wrong order — you played ${playedNames}. Listen again for which note moves first from ${payload.anchorNoteName}.`,
      pitchErrorCount: 0,
      orderErrorCount: pitchResult.orderErrorCount,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: pitchResult.matchedCount,
    };
  }

  if (pitchResult.classification === 'wrong-octave') {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: Math.round((pitchResult.matchedCount / expectedMidis.length) * 100) / 100,
      errorCategories: ['wrong-octave'],
      feedback: `Right melodic contour and note names, wrong octave — keep your ${payload.hand} hand anchored on ${payload.anchorNoteName}.`,
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: pitchResult.octaveErrorCount,
      rhythmErrorCount: 0,
      matchedCount: pitchResult.matchedCount,
    };
  }

  const errorSet = new Set<SkillErrorCategory>();
  if (pitchResult.pitchErrorCount > 0) errorSet.add('wrong-pitch');
  if (pitchResult.orderErrorCount >= 2) errorSet.add('wrong-order');
  const playedAtErr = midiToNoteName(
    pitchResult.trimmedPlayed[pitchResult.firstMismatchIdx],
    payload.preferFlats
  );
  const expectedAtErr = payload.notes[pitchResult.firstMismatchIdx].noteName;

  return {
    ...base,
    completed: false,
    correct: false,
    accuracy: Math.round((pitchResult.matchedCount / expectedMidis.length) * 100) / 100,
    errorCategories: Array.from(errorSet),
    feedback: `Note ${pitchResult.firstMismatchIdx + 1}: you played ${playedAtErr} instead of ${expectedAtErr}. Listen to the phrase again from ${payload.anchorNoteName}.`,
    pitchErrorCount: pitchResult.pitchErrorCount,
    orderErrorCount: pitchResult.orderErrorCount,
    octaveErrorCount: pitchResult.octaveErrorCount,
    rhythmErrorCount: 0,
    matchedCount: pitchResult.matchedCount,
  };
}

export function evaluateMelodyImitationAnswer(
  exercise: GeneratedExercise,
  input: MelodyImitationAnswerInput
): MelodyImitationEvaluationOutcome {
  return attachOutcomeMetadata(exercise, evaluateMelodyImitationAnswerCore(exercise, input));
}

function evaluateMelodyImitationAnswerCore(
  exercise: GeneratedExercise,
  input: MelodyImitationAnswerInput
): MelodyImitationEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'melody-imitation') {
    throw new Error(
      `Expected melody-imitation payload, received ${exercise.answerPayload.kind}.`
    );
  }

  const payload: MelodyImitationAnswerPayload = exercise.answerPayload;
  const base = buildMelodyImitationBaseContext(exercise, payload, input);

  if (
    payload.stageDTask &&
    (input.selectedOptionId !== undefined ||
      input.playedChordMidis !== undefined ||
      (payload.taskMode === 'chord-quality-recognition' &&
        (input.selectedChoiceId !== undefined ||
          (input.playedMidis && input.playedMidis.length > 0 && !input.transcribedPitchNames))) ||
      (payload.taskMode === 'bass-motion-recognition' &&
        (input.selectedChoiceId !== undefined ||
          (input.playedMidis && input.playedMidis.length > 0 && !input.transcribedPitchNames))))
  ) {
    return payload.stageDTask.subFamily === 'chord-quality'
      ? evaluateStageDChordQuality(payload, input, base)
      : evaluateStageDBassMotion(payload, input, base);
  }

  if (payload.stageEDictation?.subFamily === 'melodic-dictation' && input.transcribedEvents) {
    return evaluateStageEMelodicDictation(payload, input, base);
  }

  if (payload.stageEDictation?.subFamily === 'harmonic-dictation' && input.harmonicAnswers) {
    return evaluateStageEHarmonicDictation(payload, input, base);
  }

  if (
    payload.stageGCreative?.subFamily === 'harmonize-by-ear' &&
    (input.selectedHarmonizationId !== undefined || input.harmonizationChordsPlayed !== undefined)
  ) {
    return input.selectedHarmonizationId !== undefined
      ? evaluateStageGHarmonizationChoice(payload, input.selectedHarmonizationId, base)
      : evaluateStageGHarmonizationKeyboard(payload, input.harmonizationChordsPlayed ?? [], base);
  }

  if (
    payload.stageGCreative?.subFamily === 'improvise-by-ear' &&
    payload.stageGCreative.improvisationConstraints &&
    input.playedMidis &&
    !input.transcribedPitchNames &&
    !input.selectedChoiceId
  ) {
    return evaluateStageGImprovisation(payload, input.playedMidis, base);
  }

  if (input.transcribedPitchNames && input.transcribedPitchNames.length > 0) {
    return evaluateWrittenTranscriptionChannel(payload, input.transcribedPitchNames, base);
  }

  if (
    payload.taskMode === 'harmonic-dictation' ||
    (payload.taskMode === 'melodic-dictation' &&
      (payload.mode === 'identify-notation' || input.selectedChoiceId !== undefined))
  ) {
    return {
      ...base,
      completed: false,
      correct: false,
      accuracy: 0,
      errorCategories: ['unsupported-input'],
      feedback:
        payload.taskMode === 'melodic-dictation'
          ? 'Melodic dictation requires constructing pitches and durations rather than choosing a prewritten melody.'
          : 'Harmonic dictation requires constructing bass notes, roots, qualities, or Roman numerals.',
      pitchErrorCount: 0,
      orderErrorCount: 0,
      octaveErrorCount: 0,
      rhythmErrorCount: 0,
      matchedCount: 0,
      invalidationReason:
        'Multiple-choice prewritten answers are disallowed for constructed dictation tasks.',
    };
  }

  if (payload.mode === 'identify-notation') {
    return evaluateMelodyImitationChoiceAnswer(payload, input.selectedChoiceId, base);
  }

  return evaluateMelodyImitationKeyboardAnswer(payload, input, base);
}
