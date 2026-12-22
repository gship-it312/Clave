import {
  DEFAULT_FLOW_HIT_WINDOW_MS,
  DEFAULT_PERFECT_WINDOW_MS,
  summarizeSession,
} from '../../../engine/practiceEngine';
import { createTimeline, getBeatAt, getMsPerBeat } from '../../../engine/timingEngine';
import { NoteAttempt, NoteJudgment } from '../../../types/music';
import { SkillErrorCategory } from '../../skillTypes';
import { GeneratedExercise, RhythmAnswerPayload } from '../exerciseTypes';
import { RHYTHM_SYMBOL_METADATA } from '../rhythmNotation';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface RhythmOnsetEvaluation {
  expectedBeat: number;
  matchedTapBeat: number | null;
  offsetMs: number;
  judgment: NoteJudgment;
}

export interface RhythmEvaluationOutcome extends ExerciseEvaluationOutcome {
  rhythmPatternMatched: boolean;
  perfectCount: number;
  earlyCount: number;
  lateCount: number;
  missedCount: number;
  extraTapCount: number;
  avgTimingOffsetMs: number;
  timingStability: number; // 0..1
  onsetJudgments: RhythmOnsetEvaluation[];
  measurementNote: string;
}

export interface RhythmPerformanceInput {
  /** Tap beats relative to beat 0 (first beat after count-in). */
  tapBeats?: ReadonlyArray<number>;
  /** Alternatively, raw timestamps in ms aligned against timelineStartMs and count-in. */
  tapTimestampsMs?: ReadonlyArray<number>;
  timelineStartMs?: number;
  countInBeats?: number;
  tempoBpm?: number;
  /** Optional configurable timing tolerances (defaults align with Practice Engine: 65ms / 320ms). */
  perfectWindowMs?: number;
  hitWindowMs?: number;
  usedHint?: boolean;
  durationSec?: number;
}

export function extractExpectedRhythmOnsets(payload: RhythmAnswerPayload): number[] {
  const expected: number[] = [];
  for (let i = 0; i < payload.onsetBeats.length; i++) {
    if (payload.isRestAt[i]) continue;
    if (payload.tiedFromPrevious?.[i]) continue;
    expected.push(payload.onsetBeats[i]);
  }
  return expected;
}

function resolveTapBeats(
  input: RhythmPerformanceInput,
  payload: RhythmAnswerPayload,
  tempoBpm: number
): number[] {
  if (input.tapBeats) {
    return [...input.tapBeats].filter(Number.isFinite).sort((a, b) => a - b);
  }
  if (input.tapTimestampsMs) {
    const startMs = input.timelineStartMs ?? 0;
    const countIn = input.countInBeats ?? payload.countInBeats ?? 0;
    const timeline = createTimeline(-countIn, tempoBpm, true, startMs);
    return input.tapTimestampsMs
      .filter(Number.isFinite)
      .map((ts) => getBeatAt(timeline, ts))
      .sort((a, b) => a - b);
  }
  return [];
}

interface McmfEdge {
  to: number;
  rev: number;
  cap: number;
  cost: number;
}

export function matchExpectedRhythmOnsets(
  expectedOnsets: readonly number[],
  tapBeats: readonly number[],
  hitWindowBeats: number
): {
  matchedExp: Map<number, { tapIdx: number; signedBeatDiff: number }>;
  usedTaps: Set<number>;
} {
  const n = expectedOnsets.length;
  const m = tapBeats.length;
  const matchedExp = new Map<number, { tapIdx: number; signedBeatDiff: number }>();
  const usedTaps = new Set<number>();
  if (n === 0 || m === 0) return { matchedExp, usedTaps };

  const SRC = 0;
  const SNK = 1 + n + m;
  const numNodes = SNK + 1;
  const graph: McmfEdge[][] = Array.from({ length: numNodes }, () => []);

  const addEdge = (from: number, to: number, cap: number, cost: number): McmfEdge => {
    const fwd: McmfEdge = { to, rev: graph[to].length, cap, cost };
    const bwd: McmfEdge = { to: from, rev: graph[from].length, cap: 0, cost: -cost };
    graph[from].push(fwd);
    graph[to].push(bwd);
    return fwd;
  };

  for (let ei = 0; ei < n; ei++) {
    addEdge(SRC, 1 + ei, 1, 0);
  }
  for (let ti = 0; ti < m; ti++) {
    addEdge(1 + n + ti, SNK, 1, 0);
  }

  const candidateEdges: Array<{
    ei: number;
    ti: number;
    signedBeatDiff: number;
    edge: McmfEdge;
  }> = [];

  for (let ei = 0; ei < n; ei++) {
    for (let ti = 0; ti < m; ti++) {
      const signedBeatDiff = tapBeats[ti] - expectedOnsets[ei];
      const absBeatDiff = Math.abs(signedBeatDiff);
      if (absBeatDiff <= hitWindowBeats + 1e-9) {
        const scaledCost = Math.round(absBeatDiff * 1_000_000);
        const edge = addEdge(1 + ei, 1 + n + ti, 1, scaledCost);
        candidateEdges.push({ ei, ti, signedBeatDiff, edge });
      }
    }
  }

  // Successive Shortest Augmenting Path (SPFA): maximizes match count first, then minimizes sum of |offset|.
  const dist = new Array<number>(numNodes);
  const parentNode = new Array<number>(numNodes);
  const parentEdgeIdx = new Array<number>(numNodes);
  const inQueue = new Array<boolean>(numNodes);

  while (true) {
    dist.fill(Number.POSITIVE_INFINITY);
    parentNode.fill(-1);
    parentEdgeIdx.fill(-1);
    inQueue.fill(false);

    dist[SRC] = 0;
    const queue: number[] = [SRC];
    inQueue[SRC] = true;

    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      inQueue[u] = false;
      const edges = graph[u];
      for (let idx = 0; idx < edges.length; idx++) {
        const e = edges[idx];
        if (e.cap <= 0) continue;
        const nextDist = dist[u] + e.cost;
        if (nextDist < dist[e.to]) {
          dist[e.to] = nextDist;
          parentNode[e.to] = u;
          parentEdgeIdx[e.to] = idx;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = true;
          }
        }
      }
    }

    if (!Number.isFinite(dist[SNK])) break;

    let v = SNK;
    while (v !== SRC) {
      const u = parentNode[v];
      const e = graph[u][parentEdgeIdx[v]];
      e.cap -= 1;
      graph[v][e.rev].cap += 1;
      v = u;
    }
  }

  for (const item of candidateEdges) {
    if (item.edge.cap === 0) {
      matchedExp.set(item.ei, {
        tapIdx: item.ti,
        signedBeatDiff: item.signedBeatDiff,
      });
      usedTaps.add(item.ti);
    }
  }

  return { matchedExp, usedTaps };
}

function buildRhythmFeedback(params: {
  rhythmPatternMatched: boolean;
  earlyCount: number;
  lateCount: number;
  missedCount: number;
  extraTapCount: number;
  avgTimingOffsetMs: number;
  perfectWindowMs: number;
}): string {
  const {
    rhythmPatternMatched,
    earlyCount,
    lateCount,
    missedCount,
    extraTapCount,
    avgTimingOffsetMs,
    perfectWindowMs,
  } = params;
  if (rhythmPatternMatched && earlyCount === 0 && lateCount === 0) {
    return 'Steady pulse — every beat landed right on the mark.';
  }
  if (rhythmPatternMatched) {
    const tendency =
      avgTimingOffsetMs < -perfectWindowMs
        ? `tending early by ~${Math.abs(avgTimingOffsetMs)} ms`
        : avgTimingOffsetMs > perfectWindowMs
          ? `tending late by ~${avgTimingOffsetMs} ms`
          : 'with slight pulse drift';
    return `The rhythm pattern was right — try locking slightly tighter to the metronome (${tendency}).`;
  }
  if (extraTapCount > 0 && missedCount === 0) {
    return `Extra taps landed between beats or during rests (${extraTapCount} extra). Count the rests silently.`;
  }
  if (missedCount > 0 && extraTapCount === 0) {
    return `${missedCount} expected ${missedCount === 1 ? 'beat was' : 'beats were'} missed — listen to the count-in and count aloud.`;
  }
  return 'The rhythm pattern drifted from the notation — try clapping once slowly with the metronome.';
}

export function evaluateRhythmPerformance(
  exercise: GeneratedExercise,
  input: RhythmPerformanceInput
): RhythmEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'rhythm') {
    throw new Error(`Expected rhythm payload, received ${exercise.answerPayload.kind}.`);
  }

  const payload = exercise.answerPayload;
  const tempoBpm = input.tempoBpm ?? payload.tempoBpm ?? exercise.constraints.tempoBpm;
  const msPerBeat = getMsPerBeat(tempoBpm);
  const perfectWindowMs = Math.max(10, input.perfectWindowMs ?? DEFAULT_PERFECT_WINDOW_MS);
  const hitWindowMs = Math.max(perfectWindowMs, input.hitWindowMs ?? DEFAULT_FLOW_HIT_WINDOW_MS);
  const hitWindowBeats = hitWindowMs / msPerBeat;
  const usedHint = Boolean(input.usedHint);

  const tapBeats = resolveTapBeats(input, payload, tempoBpm);
  const expectedOnsets = extractExpectedRhythmOnsets(payload);
  const { matchedExp, usedTaps } = matchExpectedRhythmOnsets(expectedOnsets, tapBeats, hitWindowBeats);

  let perfectCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let missedCount = 0;
  let signedOffsetSum = 0;
  let absOffsetSum = 0;
  let matchedCount = 0;

  const onsetJudgments: RhythmOnsetEvaluation[] = [];
  const attempts: NoteAttempt[] = [];
  const pieceNotes = exercise.piece?.notes ?? [];

  for (let ei = 0; ei < expectedOnsets.length; ei++) {
    const expBeat = expectedOnsets[ei];
    const match = matchedExp.get(ei);
    const matchingPieceNote = pieceNotes[ei];

    if (!match) {
      missedCount++;
      onsetJudgments.push({ expectedBeat: expBeat, matchedTapBeat: null, offsetMs: 0, judgment: 'miss' });
      attempts.push({
        noteId: matchingPieceNote?.id ?? `${exercise.id}-r${ei}`,
        expectedMidi: matchingPieceNote?.midi ?? 60,
        playedMidi: null,
        judgment: 'miss',
        timingOffsetMs: 0,
        timestamp: ei,
      });
      continue;
    }

    const offsetMs = Math.round(match.signedBeatDiff * msPerBeat);
    let judgment: NoteJudgment = 'perfect';
    if (offsetMs < -perfectWindowMs) {
      judgment = 'early';
      earlyCount++;
    } else if (offsetMs > perfectWindowMs) {
      judgment = 'late';
      lateCount++;
    } else {
      perfectCount++;
    }

    matchedCount++;
    signedOffsetSum += offsetMs;
    absOffsetSum += Math.abs(offsetMs);

    onsetJudgments.push({ expectedBeat: expBeat, matchedTapBeat: tapBeats[match.tapIdx], offsetMs, judgment });
    attempts.push({
      noteId: matchingPieceNote?.id ?? `${exercise.id}-r${ei}`,
      expectedMidi: matchingPieceNote?.midi ?? 60,
      playedMidi: matchingPieceNote?.midi ?? 60,
      judgment,
      timingOffsetMs: offsetMs,
      timestamp: ei,
    });
  }

  const extraTapCount = Math.max(0, tapBeats.length - usedTaps.size);
  const avgTimingOffsetMs = matchedCount > 0 ? Math.round(signedOffsetSum / matchedCount) : 0;
  const meanAbsOffsetMs = matchedCount > 0 ? absOffsetSum / matchedCount : hitWindowMs;
  const timingStability =
    matchedCount === 0
      ? 0
      : Math.max(0, Math.min(1, Math.round((1 - meanAbsOffsetMs / hitWindowMs) * 100) / 100));

  const rawHitScore = perfectCount + (earlyCount + lateCount) * 0.75;
  const denom = Math.max(1, expectedOnsets.length + extraTapCount);
  const accuracy = Math.max(0, Math.min(1, Math.round((rawHitScore / denom) * 100) / 100));

  const rhythmPatternMatched = missedCount === 0 && extraTapCount === 0 && expectedOnsets.length > 0;
  const errorSet = new Set<SkillErrorCategory>();
  if (!rhythmPatternMatched) {
    errorSet.add('rhythm-mismatch');
    if (missedCount > 0) errorSet.add('missed-note');
    if (extraTapCount > 0) errorSet.add('extra-note');
  } else {
    if (earlyCount > 0 && earlyCount >= lateCount) errorSet.add('early-onset');
    if (lateCount > 0 && lateCount >= earlyCount) errorSet.add('late-onset');
  }

  const sessionRecord = exercise.piece
    ? summarizeSession({
        piece: exercise.piece,
        mode: 'flow',
        handFilter: exercise.constraints.hand,
        tempoBpm,
        attempts,
        maxStreak: perfectCount,
        durationSec: input.durationSec ?? Math.max(1, Math.round((payload.totalBeats * msPerBeat) / 1000)),
        weakNotes: {},
      })
    : undefined;

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: expectedOnsets.length > 0 && (matchedCount > 0 || tapBeats.length > 0),
    correct: rhythmPatternMatched && accuracy >= 0.75,
    accuracy,
    usedHint,
    responseMs: null,
    errorCategories: Array.from(errorSet),
    feedback: buildRhythmFeedback({
      rhythmPatternMatched,
      earlyCount,
      lateCount,
      missedCount,
      extraTapCount,
      avgTimingOffsetMs,
      perfectWindowMs,
    }),
    sessionRecord,
    rhythmPatternMatched,
    perfectCount,
    earlyCount,
    lateCount,
    missedCount,
    extraTapCount,
    avgTimingOffsetMs,
    timingStability,
    onsetJudgments,
    measurementNote:
      'Timing accuracy measures onset placement against the metronome pulse, not full musical phrasing or dynamics.',
  });
}

export function evaluateRhythmIdentification(
  exercise: GeneratedExercise,
  input: {
    selectedChoiceId: string;
    responseMs?: number;
    usedHint?: boolean;
  }
): ExerciseEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'rhythm') {
    throw new Error(`Expected rhythm payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload = exercise.answerPayload;
  const usedHint = Boolean(input.usedHint);
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  const isCorrect =
    Boolean(payload.expectedChoiceId) && input.selectedChoiceId === payload.expectedChoiceId;
  const meterLabel = payload.timeSignature.join('/');
  const expectedChoice = payload.choices?.find((c) => c.id === payload.expectedChoiceId);
  const variant = payload.identifyVariant ?? 'match-pattern';

  let feedback: string;
  if (variant === 'complete-measure' && payload.missingEventIndex !== undefined && payload.events) {
    const missingEv = payload.events[payload.missingEventIndex];
    const meta = RHYTHM_SYMBOL_METADATA[missingEv.symbol];
    const otherSum =
      Math.round((payload.beatsPerMeasure - missingEv.durationBeats) * 1000) / 1000;
    feedback = isCorrect
      ? `Correct — ${meta.label} (${meta.beats} ${meta.beats === 1 ? 'beat' : 'beats'}) completes the ${payload.beatsPerMeasure}-beat ${meterLabel} measure alongside the ${otherSum} beats already shown.`
      : `Measure ${missingEv.measureIndex + 1} needs ${payload.beatsPerMeasure} beats total in ${meterLabel} time, and ${otherSum} beats are already filled — so ${meta.beats} ${meta.beats === 1 ? 'beat is' : 'beats are'} missing (${meta.label}).`;
  } else if (
    variant === 'identify-symbol' &&
    payload.highlightedEventIndex !== undefined &&
    payload.events
  ) {
    const targetEv = payload.events[payload.highlightedEventIndex];
    const meta = RHYTHM_SYMBOL_METADATA[targetEv.symbol];
    feedback = isCorrect
      ? `Correct — that symbol is a ${meta.label} (${meta.beats} ${meta.beats === 1 ? 'beat' : 'beats'}).`
      : `Look closely at the highlighted notation: ${meta.accessibleText}.`;
  } else if (variant === 'count-beats') {
    feedback = isCorrect
      ? `Correct — ${expectedChoice?.label ?? `${payload.beatsPerMeasure} beats`} matches the ${meterLabel} beat sum.`
      : `Add every note and rest value inside each ${meterLabel} bar — the total is ${expectedChoice?.label ?? `${payload.beatsPerMeasure} beats`}.`;
  } else {
    feedback = isCorrect
      ? `That matched the written rhythm (${payload.notationText}).`
      : `That pattern was different from the target rhythm. Count the beats per bar (${meterLabel}) and try again.`;
  }

  return {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed: isCorrect,
    correct: isCorrect,
    accuracy: isCorrect ? 1 : 0,
    usedHint,
    responseMs,
    errorCategories: isCorrect ? [] : ['rhythm-mismatch'],
    feedback,
  };
}
