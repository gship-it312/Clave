import {
  NoteAttempt,
  NoteEvent,
  NoteJudgment,
  Piece,
  PracticeHandFilter,
  PracticeMode,
  PracticeSessionRecord,
  PracticeStep,
  PracticeSustainTransition,
  SessionLifecycleState,
} from '../types/music';
import { getBeatsPerMeasure } from '../utils/musicTheory';
import { assessMusicalPerformance } from '../learning/performanceAssessment';

export const DEFAULT_DUPLICATE_EVENT_WINDOW_MS = 25;
export const DEFAULT_FLOW_HIT_WINDOW_MS = 320;
export const DEFAULT_PERFECT_WINDOW_MS = 65;

export function normalizeLoopRange(
  enabled: boolean,
  startBar: number,
  endBar: number,
  totalMeasures: number
): [number, number] | null {
  if (!enabled) return null;
  const maxBar = Math.max(1, totalMeasures);
  const a = Math.max(1, Math.min(maxBar, Math.round(startBar) || 1));
  const b = Math.max(1, Math.min(maxBar, Math.round(endBar) || maxBar));
  return [Math.min(a, b), Math.max(a, b)];
}

export function getSessionResetKey(params: {
  pieceId: string;
  mode: PracticeMode;
  handFilter: PracticeHandFilter;
  loopRange: [number, number] | null;
}): string {
  const loopPart = params.loopRange ? `${params.loopRange[0]}-${params.loopRange[1]}` : 'full';
  return `${params.pieceId}::${params.mode}::${params.handFilter}::${loopPart}`;
}

export function canAcceptAttempt(state: SessionLifecycleState): boolean {
  return state === 'ready' || state === 'playing';
}

export function transitionSessionState(
  current: SessionLifecycleState,
  event: 'RESET' | 'START' | 'COMPLETE' | 'NO_STEPS'
): SessionLifecycleState {
  if (event === 'NO_STEPS') return 'idle';
  if (event === 'RESET') return 'ready';
  if (event === 'START') {
    if (current === 'ready' || current === 'playing') return 'playing';
    return current;
  }
  if (event === 'COMPLETE') {
    if (current === 'ready' || current === 'playing') return 'completed';
    return current;
  }
  return current;
}

export function isNoteInPracticeScope(
  note: NoteEvent,
  handFilter: PracticeHandFilter,
  minBeat: number,
  maxBeat: number
): boolean {
  const inHand = handFilter === 'both' || note.hand === handFilter;
  const inRange = note.startBeat >= minBeat - 0.001 && note.startBeat < maxBeat - 0.001;
  return inHand && inRange;
}

export function isDuplicateNoteOnEvent(
  lastNoteOnByMidi: ReadonlyMap<number, number>,
  midi: number,
  timestampMs: number,
  windowMs = DEFAULT_DUPLICATE_EVENT_WINDOW_MS
): boolean {
  const prev = lastNoteOnByMidi.get(midi);
  if (prev === undefined) return false;
  const dt = timestampMs - prev;
  return dt >= 0 && dt <= windowMs;
}

export function computeAccuracyPct(
  attempts: ReadonlyArray<Pick<NoteAttempt, 'judgment'>>,
  emptyDefault = 0
): number {
  let perfect = 0;
  let early = 0;
  let late = 0;
  let miss = 0;

  for (const a of attempts) {
    if (a.judgment === 'perfect') perfect++;
    else if (a.judgment === 'early') early++;
    else if (a.judgment === 'late') late++;
    else if (a.judgment === 'miss') miss++;
  }

  const total = perfect + early + late + miss;
  if (total === 0) return emptyDefault;
  const weightedHits = perfect + (early + late) * 0.75;
  return Math.round((weightedHits / total) * 100);
}

export interface WaitStepEvaluationResult {
  outcome: 'matched' | 'already_satisfied' | 'wrong';
  newlySatisfiedNotes: NoteEvent[];
  newAttempts: NoteAttempt[];
  streakDelta: number;
  resetStreak: boolean;
  stepCompleted: boolean;
  targetNote: NoteEvent | null;
}

export function evaluateWaitStepInput(params: {
  step: PracticeStep;
  playedMidi: number;
  activeHeldMidis: ReadonlySet<number>;
  satisfiedNoteIds: ReadonlySet<string>;
  recordedNoteIds: ReadonlySet<string>;
  timestampMs: number;
  attemptSeq: number;
  velocity?: number;
  inputSource?: 'midi' | 'qwerty' | 'touch' | 'mouse';
}): WaitStepEvaluationResult {
  const {
    step,
    playedMidi,
    activeHeldMidis,
    satisfiedNoteIds,
    recordedNoteIds,
    timestampMs,
    attemptSeq,
    velocity,
    inputSource,
  } = params;

  const directMatches = step.notes.filter(
    (n) => n.midi === playedMidi && !satisfiedNoteIds.has(n.id)
  );

  if (directMatches.length > 0) {
    const newlySatisfiedSet = new Map<string, NoteEvent>();
    for (const m of directMatches) {
      newlySatisfiedSet.set(m.id, m);
    }

    // Also include other distinct-pitch chord notes currently held down simultaneously
    if (step.notes.length > 1) {
      for (const n of step.notes) {
        if (
          !satisfiedNoteIds.has(n.id) &&
          !newlySatisfiedSet.has(n.id) &&
          n.midi !== playedMidi &&
          activeHeldMidis.has(n.midi)
        ) {
          newlySatisfiedSet.set(n.id, n);
        }
      }
    }

    const newlySatisfiedNotes = Array.from(newlySatisfiedSet.values());
    const newAttempts: NoteAttempt[] = [];
    let streakDelta = 0;

    for (const note of newlySatisfiedNotes) {
      if (!recordedNoteIds.has(note.id)) {
        newAttempts.push({
          noteId: note.id,
          expectedMidi: note.midi,
          playedMidi: note.midi,
          judgment: 'perfect',
          timingOffsetMs: 0,
          timestamp: timestampMs,
          ...(velocity !== undefined ? { velocity } : {}),
          ...(inputSource !== undefined ? { inputSource } : {}),
        });
        streakDelta += 1;
      }
    }

    const stepCompleted = step.notes.every(
      (n) => satisfiedNoteIds.has(n.id) || newlySatisfiedSet.has(n.id)
    );

    return {
      outcome: 'matched',
      newlySatisfiedNotes,
      newAttempts,
      streakDelta,
      resetStreak: false,
      stepCompleted,
      targetNote: directMatches[0],
    };
  }

  // Re-pressing or bouncing a pitch that belongs to the current chord and is already satisfied
  // should not penalize accuracy or break the user's streak.
  const alreadySatisfied = step.notes.some(
    (n) => n.midi === playedMidi && satisfiedNoteIds.has(n.id)
  );
  if (alreadySatisfied) {
    return {
      outcome: 'already_satisfied',
      newlySatisfiedNotes: [],
      newAttempts: [],
      streakDelta: 0,
      resetStreak: false,
      stepCompleted: false,
      targetNote: null,
    };
  }

  const target = step.notes.find((n) => !satisfiedNoteIds.has(n.id)) || step.notes[0] || null;
  const newAttempts: NoteAttempt[] = target
    ? [
        {
          noteId: `${target.id}-err-${timestampMs}-${attemptSeq}`,
          expectedMidi: target.midi,
          playedMidi,
          judgment: 'miss',
          timingOffsetMs: 0,
          timestamp: timestampMs,
          ...(velocity !== undefined ? { velocity } : {}),
          ...(inputSource !== undefined ? { inputSource } : {}),
        },
      ]
    : [];

  return {
    outcome: 'wrong',
    newlySatisfiedNotes: [],
    newAttempts,
    streakDelta: 0,
    resetStreak: true,
    stepCompleted: false,
    targetNote: target,
  };
}

export interface FlowInputEvaluationResult {
  outcome: 'hit' | 'wrong';
  targetNote: NoteEvent | null;
  judgment: NoteJudgment;
  offsetMs: number;
  attempt: NoteAttempt;
}

export function evaluateFlowNoteInput(params: {
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  judgments: Readonly<Record<string, NoteJudgment>>;
  recordedNoteIds: ReadonlySet<string>;
  playedMidi: number;
  nowBeat: number;
  tempoBpm: number;
  timestampMs: number;
  attemptSeq: number;
  windowMs?: number;
  perfectWindowMs?: number;
  velocity?: number;
  inputSource?: 'midi' | 'qwerty' | 'touch' | 'mouse';
}): FlowInputEvaluationResult {
  const {
    notes,
    handFilter,
    minBeat,
    maxBeat,
    judgments,
    recordedNoteIds,
    playedMidi,
    nowBeat,
    tempoBpm,
    timestampMs,
    attemptSeq,
    windowMs = DEFAULT_FLOW_HIT_WINDOW_MS,
    perfectWindowMs = DEFAULT_PERFECT_WINDOW_MS,
    velocity,
    inputSource,
  } = params;

  const msPerBeat = 60000 / Math.max(1, tempoBpm);
  const windowBeats = windowMs / msPerBeat;

  const candidates = notes.filter(
    (n) =>
      isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
      n.midi === playedMidi &&
      !judgments[n.id] &&
      !recordedNoteIds.has(n.id) &&
      Math.abs(n.startBeat - nowBeat) <= windowBeats
  );

  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      const da = Math.abs(a.startBeat - nowBeat);
      const db = Math.abs(b.startBeat - nowBeat);
      if (Math.abs(da - db) > 1e-6) return da - db;
      return a.startBeat - b.startBeat;
    });

    const target = candidates[0];
    const offsetMs = Math.round((nowBeat - target.startBeat) * msPerBeat);
    let judgment: NoteJudgment = 'perfect';
    if (offsetMs < -perfectWindowMs) judgment = 'early';
    else if (offsetMs > perfectWindowMs) judgment = 'late';

    return {
      outcome: 'hit',
      targetNote: target,
      judgment,
      offsetMs,
      attempt: {
        noteId: target.id,
        expectedMidi: target.midi,
        playedMidi,
        judgment,
        timingOffsetMs: offsetMs,
        timestamp: timestampMs,
        ...(velocity !== undefined ? { velocity } : {}),
        ...(inputSource !== undefined ? { inputSource } : {}),
      },
    };
  }

  const nearbyExpected = notes
    .filter(
      (n) =>
        isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
        !judgments[n.id] &&
        !recordedNoteIds.has(n.id) &&
        Math.abs(n.startBeat - nowBeat) <= windowBeats
    )
    .sort((a, b) => Math.abs(a.startBeat - nowBeat) - Math.abs(b.startBeat - nowBeat))[0];

  return {
    outcome: 'wrong',
    targetNote: null,
    judgment: 'miss',
    offsetMs: 0,
    attempt: {
      noteId: `flow-err-${playedMidi}-${timestampMs}-${attemptSeq}`,
      expectedMidi: nearbyExpected ? nearbyExpected.midi : playedMidi,
      playedMidi,
      judgment: 'miss',
      timingOffsetMs: 0,
      timestamp: timestampMs,
      ...(velocity !== undefined ? { velocity } : {}),
      ...(inputSource !== undefined ? { inputSource } : {}),
    },
  };
}

export function collectMissedFlowNotes(params: {
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  nowBeat: number;
  tempoBpm: number;
  judgments: Readonly<Record<string, NoteJudgment>>;
  recordedNoteIds: ReadonlySet<string>;
  timestampMs: number;
  windowMs?: number;
}): { missedNotes: NoteEvent[]; missAttempts: NoteAttempt[] } {
  const {
    notes,
    handFilter,
    minBeat,
    maxBeat,
    nowBeat,
    tempoBpm,
    judgments,
    recordedNoteIds,
    timestampMs,
    windowMs = DEFAULT_FLOW_HIT_WINDOW_MS,
  } = params;

  const msPerBeat = 60000 / Math.max(1, tempoBpm);
  const missThresholdBeat = nowBeat - windowMs / msPerBeat;

  const missedNotes: NoteEvent[] = [];
  const missAttempts: NoteAttempt[] = [];

  for (const n of notes) {
    if (
      isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
      n.startBeat < missThresholdBeat &&
      !judgments[n.id] &&
      !recordedNoteIds.has(n.id)
    ) {
      missedNotes.push(n);
      missAttempts.push({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: null,
        judgment: 'miss',
        timingOffsetMs: 0,
        timestamp: timestampMs,
      });
    }
  }

  return { missedNotes, missAttempts };
}

/**
 * Computes the beat at which a Flow Mode session may finish without cutting off
 * the final in-scope note's valid late hit window at fast tempos.
 */
export function getFlowCompletionBeat(params: {
  lastNoteStartBeat: number | null;
  maxBeat: number;
  tempoBpm: number;
  windowMs?: number;
}): number {
  const {
    lastNoteStartBeat,
    maxBeat,
    tempoBpm,
    windowMs = DEFAULT_FLOW_HIT_WINDOW_MS,
  } = params;
  const baseline = maxBeat + 0.5;
  if (lastNoteStartBeat === null || !Number.isFinite(lastNoteStartBeat)) {
    return baseline;
  }
  const msPerBeat = 60000 / Math.max(1, tempoBpm);
  const lastWindowEndBeat = lastNoteStartBeat + windowMs / msPerBeat + 0.05;
  return Math.max(baseline, lastWindowEndBeat);
}

export function buildPracticeSteps(
  piece: Piece,
  handFilter: PracticeHandFilter,
  loopRange: [number, number] | null
): PracticeStep[] {
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const minBeat = loopRange ? (loopRange[0] - 1) * beatsPerMeasure : 0;
  const maxBeat = loopRange ? loopRange[1] * beatsPerMeasure : piece.totalBeats;

  const filtered = piece.notes.filter((n) =>
    isNoteInPracticeScope(n, handFilter, minBeat, maxBeat)
  );

  const byBeat = new Map<number, NoteEvent[]>();
  for (const n of filtered) {
    const quantized = Math.round(n.startBeat * 1000) / 1000;
    const list = byBeat.get(quantized) || [];
    list.push(n);
    byBeat.set(quantized, list);
  }

  const sortedBeats = Array.from(byBeat.keys()).sort((a, b) => a - b);
  return sortedBeats.map((beat, index) => ({
    index,
    startBeat: beat,
    measure: Math.floor(beat / beatsPerMeasure) + 1,
    notes: byBeat.get(beat)!.sort((a, b) => a.midi - b.midi),
  }));
}

export function getTotalMeasures(piece: Piece): number {
  const bpm = getBeatsPerMeasure(piece.timeSignature);
  return Math.max(1, Math.ceil(piece.totalBeats / bpm));
}

export function summarizeSession(params: {
  piece: Piece;
  mode: PracticeMode;
  handFilter: PracticeHandFilter;
  tempoBpm: number;
  attempts: NoteAttempt[];
  maxStreak: number;
  durationSec: number;
  weakNotes: Record<number, number>;
  loopRange?: [number, number] | null;
  sustainTransitions?: PracticeSustainTransition[];
}): PracticeSessionRecord {
  const {
    piece,
    mode,
    handFilter,
    tempoBpm,
    attempts,
    maxStreak,
    durationSec,
    weakNotes,
    loopRange = null,
    sustainTransitions,
  } = params;

  let perfectCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let missCount = 0;
  let offsetSum = 0;
  let timedCount = 0;
  const sourceSet = new Set<'midi' | 'qwerty' | 'touch' | 'mouse'>();

  for (const a of attempts) {
    if (a.inputSource) {
      sourceSet.add(a.inputSource);
    }
    if (a.judgment === 'perfect') {
      perfectCount++;
      offsetSum += a.timingOffsetMs;
      timedCount++;
    } else if (a.judgment === 'early') {
      earlyCount++;
      offsetSum += a.timingOffsetMs;
      timedCount++;
    } else if (a.judgment === 'late') {
      lateCount++;
      offsetSum += a.timingOffsetMs;
      timedCount++;
    } else if (a.judgment === 'miss') {
      missCount++;
    }
  }

  const accuracyPct = computeAccuracyPct(attempts, 0);
  const avgTimingOffsetMs = timedCount > 0 ? Math.round(offsetSum / timedCount) : 0;
  const boundedSustain =
    sustainTransitions && sustainTransitions.length > 0
      ? sustainTransitions.slice(-120)
      : undefined;

  const hasProvisionalHands = piece.notes.some(
    (n) => n.handAssignmentSource === 'pitch-fallback' || n.handAssignmentConfidence === 'low'
  );

  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const minBeat = loopRange ? (loopRange[0] - 1) * beatsPerMeasure : 0;
  const maxBeat = loopRange ? loopRange[1] * beatsPerMeasure : piece.totalBeats;
  const filteredExpected =
    handFilter !== 'both' || loopRange !== null
      ? piece.notes.filter((n) => isNoteInPracticeScope(n, handFilter, minBeat, maxBeat))
      : piece.notes;
  const expectedNotes = filteredExpected.length > 0 ? filteredExpected : piece.notes;

  const performanceReport = assessMusicalPerformance({
    expectedNotes,
    attempts,
    tempoBpm,
    timeSignature: piece.timeSignature,
    practiceMode: mode,
    piece,
    inputSources: sourceSet.size > 0 ? Array.from(sourceSet) : undefined,
    sustainEvents: boundedSustain,
    handAssignmentReliable:
      handFilter === 'both' &&
      !hasProvisionalHands &&
      expectedNotes.some((n) => n.hand === 'right') &&
      expectedNotes.some((n) => n.hand === 'left'),
  });

  return {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    pieceId: piece.id,
    pieceTitle: piece.title,
    category: piece.category,
    mode,
    handFilter,
    tempoBpm,
    accuracyPct,
    perfectCount,
    earlyCount,
    lateCount,
    missCount,
    avgTimingOffsetMs,
    maxStreak,
    durationSec: Math.max(1, Math.round(durationSec)),
    completedAt: new Date().toISOString(),
    weakNotes,
    ...(sourceSet.size > 0 ? { inputSources: Array.from(sourceSet) } : {}),
    ...(boundedSustain
      ? {
          sustainEventCount: sustainTransitions!.length,
          sustainTransitions: boundedSustain,
        }
      : {}),
    performanceReport,
  };
}
