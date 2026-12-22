import { NoteEvent, NoteJudgment, PracticeHandFilter, PracticeStep } from '../types/music';
import type { FlowLifecyclePhase } from './flowStart';
import { collectDueAccompanimentNotes } from './practiceSessionHelpers';
import { getBeatRangeForLoop } from './timingEngine';
import { describeIntervalError, midiToNoteName } from '../utils/musicTheory';

export type PracticeFeedbackTone = 'neutral' | 'success' | 'warn' | 'error';

export interface PracticeFeedbackUpdate {
  text: string;
  tone: PracticeFeedbackTone;
}

export function formatChordNoteNames(
  notes: ReadonlyArray<Pick<NoteEvent, 'midi'>>,
  preferFlats: boolean
): string {
  return notes.map((n) => midiToNoteName(n.midi, preferFlats)).join(' + ');
}

export function formatWaitIncompleteChordFeedback(
  step: PracticeStep,
  preferFlats: boolean
): PracticeFeedbackUpdate {
  return {
    text: `Press together: ${formatChordNoteNames(step.notes, preferFlats)}`,
    tone: 'warn',
  };
}

export function formatWaitAlreadySatisfiedFeedback(params: {
  step: PracticeStep;
  satisfiedNoteIds: ReadonlySet<string>;
  playedMidi: number;
  preferFlats: boolean;
}): PracticeFeedbackUpdate | null {
  const { step, satisfiedNoteIds, playedMidi, preferFlats } = params;
  const remaining = formatChordNoteNames(
    step.notes.filter((n) => !satisfiedNoteIds.has(n.id)),
    preferFlats
  );
  if (!remaining) return null;
  return {
    text: `Holding ${midiToNoteName(playedMidi, preferFlats)} · Press ${remaining}`,
    tone: 'neutral',
  };
}

export function formatWaitMatchFeedback(params: {
  step: PracticeStep;
  satisfiedNoteIds: ReadonlySet<string>;
  playedMidi: number;
  source: 'mouse' | 'touch' | 'midi' | 'qwerty';
  stepCompleted: boolean;
  isFinalStep: boolean;
  preferFlats: boolean;
}): PracticeFeedbackUpdate {
  const {
    step,
    satisfiedNoteIds,
    playedMidi,
    source,
    stepCompleted,
    isFinalStep,
    preferFlats,
  } = params;

  if (stepCompleted) {
    const chordLabel = formatChordNoteNames(step.notes, preferFlats);
    return {
      text: isFinalStep ? `Hit ${chordLabel} · Passage complete` : `Hit ${chordLabel}`,
      tone: 'success',
    };
  }

  const remaining = formatChordNoteNames(
    step.notes.filter((n) => !satisfiedNoteIds.has(n.id)),
    preferFlats
  );
  const playedName = midiToNoteName(playedMidi, preferFlats);
  return {
    text:
      source === 'mouse'
        ? `Clicked ${playedName} · Click remaining: ${remaining}`
        : `Hold ${playedName} + ${remaining} together`,
    tone: 'success',
  };
}

export function formatWaitMissFeedback(params: {
  playedMidi: number;
  targetNote?: Pick<NoteEvent, 'midi'> | null;
  preferFlats: boolean;
}): PracticeFeedbackUpdate | null {
  const { playedMidi, targetNote, preferFlats } = params;
  if (!targetNote) return null;
  return {
    text: describeIntervalError(playedMidi, targetNote.midi, preferFlats),
    tone: 'error',
  };
}

export function formatFlowArmedMissFeedback(params: {
  playedMidi: number;
  expectedNote: Pick<NoteEvent, 'midi'> | null;
  preferFlats: boolean;
}): PracticeFeedbackUpdate {
  const { playedMidi, expectedNote, preferFlats } = params;
  return {
    text: expectedNote
      ? describeIntervalError(playedMidi, expectedNote.midi, preferFlats)
      : 'Waiting to start — play the first expected note.',
    tone: 'error',
  };
}

export function formatFlowArmedStartFeedback(params: {
  matchedNotes: ReadonlyArray<Pick<NoteEvent, 'midi'>>;
  preferFlats: boolean;
}): PracticeFeedbackUpdate {
  const { matchedNotes, preferFlats } = params;
  return {
    text: `Started · Perfect ${formatChordNoteNames(matchedNotes, preferFlats)} (0 ms)`,
    tone: 'success',
  };
}

export function formatFlowRunningHitFeedback(params: {
  judgment: NoteJudgment;
  offsetMs: number;
  playedMidi: number;
  preferFlats: boolean;
}): PracticeFeedbackUpdate {
  const { judgment, offsetMs, playedMidi, preferFlats } = params;
  const offsetLabel = offsetMs >= 0 ? `+${offsetMs}` : `${offsetMs}`;
  const noteName = midiToNoteName(playedMidi, preferFlats);
  if (judgment === 'perfect') {
    return {
      text: `Perfect ${noteName} (${offsetLabel} ms)`,
      tone: 'success',
    };
  }
  return {
    text: `${judgment === 'early' ? 'Early' : 'Late'} ${noteName} (${offsetLabel} ms)`,
    tone: 'warn',
  };
}

export function formatFlowRunningMissFeedback(params: {
  playedMidi: number;
  expectedMidi: number;
  preferFlats: boolean;
}): PracticeFeedbackUpdate {
  const { playedMidi, expectedMidi, preferFlats } = params;
  return {
    text:
      expectedMidi !== playedMidi
        ? describeIntervalError(playedMidi, expectedMidi, preferFlats)
        : `Extra note ${midiToNoteName(playedMidi, preferFlats)}`,
    tone: 'error',
  };
}

export function resolveFlowToggleFeedback(params: {
  currentPhase: FlowLifecyclePhase;
  nextPhase: FlowLifecyclePhase;
}): PracticeFeedbackUpdate | null {
  const { currentPhase, nextPhase } = params;
  if (currentPhase === 'counting-in' && nextPhase !== 'counting-in') {
    return { text: 'Count-in cancelled.', tone: 'neutral' };
  }
  if (currentPhase === 'armed' && nextPhase !== 'armed') {
    return { text: 'Flow arm cancelled.', tone: 'neutral' };
  }
  if (nextPhase === 'armed') {
    return {
      text: 'Armed — play the first correct note to start Tempo Flow.',
      tone: 'neutral',
    };
  }
  if (nextPhase === 'counting-in') {
    return {
      text: 'Count-in active — get your hands ready on the keys.',
      tone: 'neutral',
    };
  }
  if (nextPhase === 'paused') {
    return { text: 'Tempo Flow paused.', tone: 'neutral' };
  }
  return null;
}

export function hasFlowSessionProgress(params: {
  timeSignature: [number, number];
  totalBeats: number;
  activeLoopRange: [number, number] | null;
  attemptsCount: number;
  beat: number;
  reset?: boolean;
}): boolean {
  const { timeSignature, totalBeats, activeLoopRange, attemptsCount, beat, reset } = params;
  if (reset) return false;
  const { minBeat } = getBeatRangeForLoop(timeSignature, totalBeats, activeLoopRange);
  return attemptsCount > 0 || beat > minBeat + 0.01;
}

export function dispatchAccompanimentPlayback(params: {
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  startBeatFloor?: number;
  maxStartBeat: number;
  startBeatCeilingInclusive?: boolean;
  alreadyPlayedIds: Set<string>;
  velocity: number;
  msPerBeat: number;
  durationCapMs: number;
  noteOn: (midi: number, velocity: number) => void;
  noteOff: (midi: number) => void;
  scheduleTimeout: (fn: () => void, delayMs: number) => void;
}): NoteEvent[] {
  const {
    notes,
    handFilter,
    minBeat,
    maxBeat,
    startBeatFloor,
    maxStartBeat,
    startBeatCeilingInclusive,
    alreadyPlayedIds,
    velocity,
    msPerBeat,
    durationCapMs,
    noteOn,
    noteOff,
    scheduleTimeout,
  } = params;

  const dueAccomp = collectDueAccompanimentNotes({
    notes,
    handFilter,
    minBeat,
    maxBeat,
    startBeatFloor,
    maxStartBeat,
    startBeatCeilingInclusive,
    alreadyPlayedIds,
  });

  for (const n of dueAccomp) {
    alreadyPlayedIds.add(n.id);
    noteOn(n.midi, velocity);
    scheduleTimeout(
      () => noteOff(n.midi),
      Math.min(durationCapMs, n.durationBeats * msPerBeat * 0.9)
    );
  }

  return dueAccomp;
}
