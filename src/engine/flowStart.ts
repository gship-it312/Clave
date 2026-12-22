import {
  NoteAttempt,
  NoteEvent,
  PracticeHandFilter,
  PracticeStep,
} from '../types/music';
import { getBeatsPerMeasure } from '../utils/musicTheory';
import { clampTempoBpm } from './timingEngine';

export type FlowCountInMode = 'off' | '3s' | '1-measure';

export type FlowLifecyclePhase =
  | 'stopped'
  | 'armed'
  | 'counting-in'
  | 'running'
  | 'paused'
  | 'completed';

export interface FlowCountInTick {
  index: number;
  offsetMs: number;
  label: string;
  beatNumber: number;
  totalBeats: number;
  isDownbeat: boolean;
}

export interface FlowCountInSchedule {
  mode: FlowCountInMode;
  totalDurationMs: number;
  ticks: FlowCountInTick[];
}

export interface FlowCountInDisplayState {
  mode: FlowCountInMode;
  currentLabel: string;
  beatNumber: number;
  totalBeats: number;
  remainingMs: number;
  progress: number;
}

export type FlowTransitionEvent =
  | 'PRESS_PRIMARY'
  | 'CANCEL'
  | 'PAUSE'
  | 'RESUME'
  | 'COUNT_IN_DONE'
  | 'FIRST_CORRECT_NOTE'
  | 'COMPLETE'
  | 'PAUSE_VISIBILITY'
  | 'SEEK'
  | 'START_DEMO'
  | 'RESET';

export interface FlowTransitionOptions {
  countInMode: FlowCountInMode;
  startOnFirstCorrectNote: boolean;
  hasPausedProgress?: boolean;
}

export function normalizeFlowCountInMode(raw: unknown): FlowCountInMode | undefined {
  if (raw === 'off' || raw === '3s' || raw === '1-measure') {
    return raw;
  }
  return undefined;
}

/**
 * Defaults to a 3-second count-in on touch/coarse-pointer viewports so learners have time
 * to move both hands back to the keyboard, and 'off' on desktop mouse setups.
 */
export function resolveDefaultFlowCountInMode(): FlowCountInMode {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  ) {
    return '3s';
  }
  return 'off';
}

export function transitionFlowPhase(
  current: FlowLifecyclePhase,
  event: FlowTransitionEvent,
  options: FlowTransitionOptions
): FlowLifecyclePhase {
  const pausedOrStopped: FlowLifecyclePhase = options.hasPausedProgress ? 'paused' : 'stopped';

  if (event === 'RESET') {
    return 'stopped';
  }

  if (event === 'COMPLETE') {
    return current === 'running' ? 'completed' : current;
  }

  if (event === 'COUNT_IN_DONE') {
    return current === 'counting-in' ? 'running' : current;
  }

  if (event === 'FIRST_CORRECT_NOTE') {
    return current === 'armed' ? 'running' : current;
  }

  if (event === 'PAUSE_VISIBILITY' || event === 'SEEK' || event === 'START_DEMO') {
    if (current === 'running' || current === 'counting-in' || current === 'armed') {
      return pausedOrStopped;
    }
    return current;
  }

  if (event === 'CANCEL') {
    if (current === 'counting-in' || current === 'armed') {
      return pausedOrStopped;
    }
    return current;
  }

  if (event === 'PAUSE') {
    if (current === 'running') return 'paused';
    if (current === 'counting-in' || current === 'armed') return pausedOrStopped;
    return current;
  }

  if (event === 'PRESS_PRIMARY' || event === 'RESUME') {
    if (current === 'running') {
      return event === 'PRESS_PRIMARY' ? 'paused' : 'running';
    }
    if (current === 'counting-in' || current === 'armed') {
      return event === 'PRESS_PRIMARY' ? pausedOrStopped : current;
    }
    // stopped, paused, or completed (after caller resets progress)
    if (options.startOnFirstCorrectNote) {
      return 'armed';
    }
    if (options.countInMode !== 'off') {
      return 'counting-in';
    }
    return 'running';
  }

  return current;
}

/**
 * Computes exact monotonic millisecond schedule for Tempo Flow count-in modes:
 * - 'off': immediate start (0 ms)
 * - '3s': 3 ticks spaced 1000 ms apart ("3", "2", "1"), 3000 ms total
 * - '1-measure': one full measure matching timeSignature & tempoBpm
 */
export function computeCountInSchedule(
  mode: FlowCountInMode,
  timeSignature: [number, number],
  tempoBpm: number
): FlowCountInSchedule {
  if (mode === 'off') {
    return {
      mode,
      totalDurationMs: 0,
      ticks: [],
    };
  }

  if (mode === '3s') {
    const ticks: FlowCountInTick[] = [
      { index: 0, offsetMs: 0, label: '3', beatNumber: 1, totalBeats: 3, isDownbeat: true },
      { index: 1, offsetMs: 1000, label: '2', beatNumber: 2, totalBeats: 3, isDownbeat: false },
      { index: 2, offsetMs: 2000, label: '1', beatNumber: 3, totalBeats: 3, isDownbeat: false },
    ];
    return {
      mode,
      totalDurationMs: 3000,
      ticks,
    };
  }

  const [rawNum, rawDen] = timeSignature;
  const num = Math.max(1, Math.round(rawNum || 4));
  const den = Math.max(1, Math.round(rawDen || 4));
  const safeTempo = clampTempoBpm(tempoBpm);
  const beatsPerMeasure = getBeatsPerMeasure([num, den]);
  const measureDurationMs = (beatsPerMeasure * 60000) / safeTempo;
  const tickIntervalMs = measureDurationMs / num;

  const ticks: FlowCountInTick[] = [];
  for (let i = 0; i < num; i++) {
    ticks.push({
      index: i,
      offsetMs: i * tickIntervalMs,
      label: String(num - i),
      beatNumber: i + 1,
      totalBeats: num,
      isDownbeat: i === 0,
    });
  }

  return {
    mode,
    totalDurationMs: measureDurationMs,
    ticks,
  };
}

export function sampleCountInProgress(
  schedule: FlowCountInSchedule,
  elapsedMs: number
): {
  completed: boolean;
  activeTick: FlowCountInTick | null;
  displayState: FlowCountInDisplayState | null;
} {
  if (schedule.mode === 'off' || schedule.totalDurationMs <= 0 || schedule.ticks.length === 0) {
    return { completed: true, activeTick: null, displayState: null };
  }

  const clampedElapsed = Math.max(0, elapsedMs);
  if (clampedElapsed >= schedule.totalDurationMs) {
    return { completed: true, activeTick: null, displayState: null };
  }

  let activeTick = schedule.ticks[0];
  for (let i = schedule.ticks.length - 1; i >= 0; i--) {
    if (clampedElapsed >= schedule.ticks[i].offsetMs - 0.001) {
      activeTick = schedule.ticks[i];
      break;
    }
  }

  const remainingMs = Math.max(0, Math.ceil(schedule.totalDurationMs - clampedElapsed));
  const progress = Math.max(0, Math.min(1, clampedElapsed / schedule.totalDurationMs));

  return {
    completed: false,
    activeTick,
    displayState: {
      mode: schedule.mode,
      currentLabel: activeTick.label,
      beatNumber: activeTick.beatNumber,
      totalBeats: activeTick.totalBeats,
      remainingMs,
      progress,
    },
  };
}

/**
 * Selects the target step when Flow enters 'armed' mode.
 * Steps are already pre-filtered to (handFilter, activeLoopRange).
 */
export function findArmedTargetStep(params: {
  steps: ReadonlyArray<PracticeStep>;
  currentBeat: number;
  recordedNoteIds: ReadonlySet<string>;
}): PracticeStep | null {
  const { steps, currentBeat, recordedNoteIds } = params;
  if (steps.length === 0) return null;

  const candidate = steps.find(
    (step) =>
      step.startBeat >= currentBeat - 0.15 &&
      step.notes.some((n) => !recordedNoteIds.has(n.id))
  );
  if (candidate) return candidate;

  return steps.find((step) => step.notes.some((n) => !recordedNoteIds.has(n.id))) ?? null;
}

export interface ArmedFirstNoteEvaluation {
  matched: boolean;
  triggerBeat: number | null;
  matchedNotes: NoteEvent[];
  newAttempts: NoteAttempt[];
  expectedNote: NoteEvent | null;
}

/**
 * Evaluates a note-on event while Tempo Flow is in 'armed' phase.
 *
 * Timing rule (UX-03):
 * The first valid expected note acts as a zero-offset start trigger (0 ms offset,
 * judgment 'perfect') anchored to `targetStep.startBeat`, recorded strictly once in
 * `recordedNoteIds`. If `targetStep` is a simultaneous chord, any other distinct-pitch
 * notes in the chord currently held in `activeHeldMidis` are also recorded once with 0 ms;
 * remaining chord tones struck immediately afterward evaluate naturally against the running
 * timeline at `targetStep.startBeat`. Wrong notes NEVER start the timeline and do not record
 * pre-start miss penalties.
 */
export function evaluateArmedFirstNote(params: {
  targetStep: PracticeStep | null;
  playedMidi: number;
  activeHeldMidis: ReadonlySet<number>;
  recordedNoteIds: ReadonlySet<string>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  timestampMs: number;
  velocity?: number;
  inputSource: 'midi' | 'qwerty' | 'touch' | 'mouse';
}): ArmedFirstNoteEvaluation {
  const {
    targetStep,
    playedMidi,
    activeHeldMidis,
    recordedNoteIds,
    handFilter,
    minBeat,
    maxBeat,
    timestampMs,
    velocity,
    inputSource,
  } = params;

  if (!targetStep) {
    return {
      matched: false,
      triggerBeat: null,
      matchedNotes: [],
      newAttempts: [],
      expectedNote: null,
    };
  }

  const scopedUnrecorded = targetStep.notes.filter((n) => {
    const inHand = handFilter === 'both' || n.hand === handFilter;
    const inRange = n.startBeat >= minBeat - 0.001 && n.startBeat < maxBeat - 0.001;
    return inHand && inRange && !recordedNoteIds.has(n.id);
  });

  if (scopedUnrecorded.length === 0) {
    return {
      matched: false,
      triggerBeat: null,
      matchedNotes: [],
      newAttempts: [],
      expectedNote: null,
    };
  }

  const directMatches = scopedUnrecorded.filter((n) => n.midi === playedMidi);
  if (directMatches.length === 0) {
    return {
      matched: false,
      triggerBeat: null,
      matchedNotes: [],
      newAttempts: [],
      expectedNote: scopedUnrecorded[0],
    };
  }

  const matchedMap = new Map<string, NoteEvent>();
  for (const m of directMatches) {
    matchedMap.set(m.id, m);
  }

  if (scopedUnrecorded.length > 1) {
    for (const n of scopedUnrecorded) {
      if (!matchedMap.has(n.id) && n.midi !== playedMidi && activeHeldMidis.has(n.midi)) {
        matchedMap.set(n.id, n);
      }
    }
  }

  const matchedNotes = Array.from(matchedMap.values());
  const newAttempts: NoteAttempt[] = matchedNotes.map((note) => ({
    noteId: note.id,
    expectedMidi: note.midi,
    playedMidi: note.midi,
    judgment: 'perfect',
    timingOffsetMs: 0,
    timestamp: timestampMs,
    ...(velocity !== undefined ? { velocity } : {}),
    inputSource,
  }));

  return {
    matched: true,
    triggerBeat: targetStep.startBeat,
    matchedNotes,
    newAttempts,
    expectedNote: directMatches[0],
  };
}
