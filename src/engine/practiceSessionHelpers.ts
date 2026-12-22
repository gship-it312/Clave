import {
  NoteEvent,
  NoteJudgment,
  PracticeHandFilter,
  PracticeMode,
  PracticeStep,
  SessionLifecycleState,
} from '../types/music';
import type { FlowLifecyclePhase } from './flowStart';
import { isNoteInPracticeScope } from './practiceEngine';

export interface KeyboardWindowConfig {
  octaveSpan: 2 | 3 | 4;
  baseOctave: number;
}

export function resolveInitialKeyboardWindow(viewportWidth?: number): KeyboardWindowConfig {
  if (typeof viewportWidth !== 'number' || !Number.isFinite(viewportWidth)) {
    return { octaveSpan: 4, baseOctave: 3 };
  }
  const octaveSpan: 2 | 3 | 4 =
    viewportWidth < 640 ? 2 : viewportWidth < 1024 ? 3 : 4;
  const baseOctave = viewportWidth < 640 ? 4 : 3;
  return { octaveSpan, baseOctave };
}

export function fitKeyboardWindowToTargets(params: {
  targetMidiNotes: ReadonlySet<number>;
  baseOctave: number;
  octaveSpan: 2 | 3 | 4;
}): { nextOctaveSpan: 2 | 3 | 4; nextBaseOctave: number } | null {
  const { targetMidiNotes, baseOctave, octaveSpan } = params;
  if (targetMidiNotes.size === 0) return null;

  const startMidi = (baseOctave + 1) * 12;
  const endMidi = Math.min(108, startMidi + octaveSpan * 12);

  let minTarget = Infinity;
  let maxTarget = -Infinity;
  for (const midi of targetMidiNotes) {
    if (midi < minTarget) minTarget = midi;
    if (midi > maxTarget) maxTarget = midi;
  }

  if (minTarget >= startMidi && maxTarget <= endMidi) {
    return null;
  }

  const neededSpanOctaves = Math.ceil((maxTarget - minTarget + 1) / 12);
  const candidateSpan: 2 | 3 | 4 =
    neededSpanOctaves >= 4 ? 4 : neededSpanOctaves === 3 ? 3 : octaveSpan;
  const nextOctaveSpan = candidateSpan > octaveSpan ? candidateSpan : octaveSpan;
  const nextBaseOctave = Math.max(1, Math.min(5, Math.floor(minTarget / 12) - 1));

  return { nextOctaveSpan, nextBaseOctave };
}

export function computeTargetMidiNotes(params: {
  practiceMode: PracticeMode;
  flowPhase: FlowLifecyclePhase;
  steps: ReadonlyArray<PracticeStep>;
  currentStepIdx: number;
  satisfiedNoteIds: ReadonlySet<string>;
  armedTargetStep: PracticeStep | null;
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  currentBeat: number;
  judgments: Readonly<Record<string, NoteJudgment>>;
}): Set<number> {
  const {
    practiceMode,
    flowPhase,
    steps,
    currentStepIdx,
    satisfiedNoteIds,
    armedTargetStep,
    notes,
    handFilter,
    minBeat,
    maxBeat,
    currentBeat,
    judgments,
  } = params;

  const set = new Set<number>();
  if (practiceMode === 'wait') {
    const step = steps[currentStepIdx];
    if (step) {
      for (const n of step.notes) {
        if (!satisfiedNoteIds.has(n.id)) set.add(n.midi);
      }
    }
    return set;
  }

  if (flowPhase === 'armed') {
    if (armedTargetStep) {
      for (const n of armedTargetStep.notes) {
        set.add(n.midi);
      }
    }
    return set;
  }

  for (const n of notes) {
    if (
      isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
      Math.abs(n.startBeat - currentBeat) < 0.35 &&
      !judgments[n.id]
    ) {
      set.add(n.midi);
    }
  }
  return set;
}

export function shouldResetWaitChordHold(params: {
  step: PracticeStep | undefined;
  satisfiedNoteIds: ReadonlySet<string>;
  heldNotes: ReadonlySet<number>;
  chordPressTimes: ReadonlyMap<string, number>;
  nowMs: number;
  graceWindowMs?: number;
}): boolean {
  const {
    step,
    satisfiedNoteIds,
    heldNotes,
    chordPressTimes,
    nowMs,
    graceWindowMs = 280,
  } = params;

  if (!step || step.notes.length <= 1) return false;
  if (satisfiedNoteIds.size === 0 || satisfiedNoteIds.size >= step.notes.length) {
    return false;
  }

  const stillValid = Array.from(satisfiedNoteIds).some((nid) => {
    const noteObj = step.notes.find((n) => n.id === nid);
    if (!noteObj) return false;
    const pressedAt = chordPressTimes.get(nid) || 0;
    return heldNotes.has(noteObj.midi) || nowMs - pressedAt <= graceWindowMs;
  });

  return !stillValid;
}

export function collectDueAccompanimentNotes(params: {
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  startBeatFloor?: number;
  maxStartBeat: number;
  startBeatCeilingInclusive?: boolean;
  alreadyPlayedIds: ReadonlySet<string>;
}): NoteEvent[] {
  const {
    notes,
    handFilter,
    minBeat,
    maxBeat,
    startBeatFloor = minBeat - 0.001,
    maxStartBeat,
    startBeatCeilingInclusive = true,
    alreadyPlayedIds,
  } = params;

  if (handFilter === 'both') return [];

  const upperBound = Math.min(maxBeat - 0.001, maxStartBeat);
  const due: NoteEvent[] = [];

  for (const n of notes) {
    if (n.hand === handFilter || alreadyPlayedIds.has(n.id)) continue;
    if (n.startBeat < startBeatFloor) continue;
    if (n.startBeat >= maxBeat - 0.001) continue;
    const meetsCeiling = startBeatCeilingInclusive
      ? n.startBeat <= upperBound
      : n.startBeat < maxStartBeat;
    if (meetsCeiling) {
      due.push(n);
    }
  }

  return due;
}

export function collectDueDemoNotes(params: {
  notes: ReadonlyArray<NoteEvent>;
  handFilter: PracticeHandFilter;
  minBeat: number;
  maxBeat: number;
  currentBeat: number;
  alreadyTriggeredIds: ReadonlySet<string>;
}): NoteEvent[] {
  const { notes, handFilter, minBeat, maxBeat, currentBeat, alreadyTriggeredIds } = params;
  const due: NoteEvent[] = [];

  for (const n of notes) {
    if (
      isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
      n.startBeat <= currentBeat &&
      !alreadyTriggeredIds.has(n.id)
    ) {
      due.push(n);
    }
  }

  return due;
}

export function getInitialSessionFeedback(params: {
  lifecycle: SessionLifecycleState;
  practiceMode: PracticeMode;
  flowStartOnFirstNote: boolean;
}): string {
  const { lifecycle, practiceMode, flowStartOnFirstNote } = params;
  if (lifecycle === 'idle') {
    return 'No notes match the active hand or loop filter.';
  }
  if (practiceMode === 'wait') {
    return 'Wait Mode active — play the highlighted note(s) at your own pace.';
  }
  return flowStartOnFirstNote
    ? 'Press Arm Flow, then play the first correct note to start.'
    : 'Press Start Flow to begin tempo-synced practice.';
}
