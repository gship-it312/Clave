import type { SustainChangeEvent } from '../midi/midiEventNormalizer';

export type NoteInputSource = 'mouse' | 'touch' | 'midi' | 'qwerty';

export type ActiveNoteInputHandler = (
  midi: number,
  velocity: number,
  source: NoteInputSource,
  eventTimeMs?: number
) => void;

export type ActiveSustainInputHandler = (event: SustainChangeEvent) => void;

export interface ActiveSustainInputRegistry {
  registerSustainConsumer: (handler: ActiveSustainInputHandler) => () => void;
  dispatch: (event: SustainChangeEvent) => boolean;
  hasActiveConsumer: () => boolean;
  getConsumerCount: () => number;
  subscribeConsumerChange: (listener: (hasActiveConsumer: boolean) => void) => () => void;
  clearAll: () => void;
}

export interface NoteInputDispatchOptions {
  /**
   * Defaults to true. Free-play / non-assessed preview keyboards pass false
   * so exploring audio does not submit an answer to a mounted lesson check.
   */
  dispatchToActiveConsumer?: boolean;
  /**
   * High-resolution hardware event timestamp (`event.timeStamp`) when available.
   */
  eventTimeMs?: number;
}

export interface ActiveNoteInputRegistry {
  registerActiveInput: (handler: ActiveNoteInputHandler) => () => void;
  registerPracticeFallback: (handler: ActiveNoteInputHandler | null) => void;
  dispatch: (
    midi: number,
    velocity: number,
    source: NoteInputSource,
    eventTimeMs?: number
  ) => 'active' | 'practice' | 'none';
  hasActiveConsumer: () => boolean;
  clearAll: () => void;
}

/**
 * Single-consumer note-input coordinator at the App/workspace boundary.
 * Ensures an active lesson interaction owns note-on input exclusively while mounted
 * and accepting input, cleans up deterministically via token-checked unregister(),
 * and preserves PracticeWorkspace routing whenever no lesson interaction is listening.
 */
export function createActiveNoteInputRegistry(): ActiveNoteInputRegistry {
  let activeSlot: { token: symbol; handler: ActiveNoteInputHandler } | null = null;
  let practiceFallback: ActiveNoteInputHandler | null = null;

  return {
    registerActiveInput(handler: ActiveNoteInputHandler): () => void {
      const token = Symbol('active-note-input');
      activeSlot = { token, handler };
      return () => {
        if (activeSlot?.token === token) {
          activeSlot = null;
        }
      };
    },

    registerPracticeFallback(handler: ActiveNoteInputHandler | null): void {
      practiceFallback = handler;
    },

    dispatch(
      midi: number,
      velocity: number,
      source: NoteInputSource,
      eventTimeMs?: number
    ): 'active' | 'practice' | 'none' {
      if (!Number.isFinite(midi)) return 'none';
      if (activeSlot) {
        activeSlot.handler(midi, velocity, source, eventTimeMs);
        return 'active';
      }
      if (practiceFallback) {
        practiceFallback(midi, velocity, source, eventTimeMs);
        return 'practice';
      }
      return 'none';
    },

    hasActiveConsumer(): boolean {
      return activeSlot !== null;
    },

    clearAll(): void {
      activeSlot = null;
      practiceFallback = null;
    },
  };
}

/**
 * Single-consumer sustain-pedal (CC64 + Space/UI fallback) coordinator.
 * Keeps sustain transitions normalized across Web MIDI hardware, Spacebar, and UI pedal toggles.
 */
export function createActiveSustainInputRegistry(): ActiveSustainInputRegistry {
  let activeSlot: { token: symbol; handler: ActiveSustainInputHandler } | null = null;
  let seqCounter = 0;
  const listeners = new Set<(hasActiveConsumer: boolean) => void>();

  const notifyListeners = () => {
    const active = activeSlot !== null;
    for (const listener of listeners) {
      listener(active);
    }
  };

  return {
    registerSustainConsumer(handler: ActiveSustainInputHandler): () => void {
      const token = Symbol('active-sustain-input');
      activeSlot = { token, handler };
      notifyListeners();
      return () => {
        if (activeSlot?.token === token) {
          activeSlot = null;
          notifyListeners();
        }
      };
    },

    dispatch(event: SustainChangeEvent): boolean {
      seqCounter += 1;
      const orderedEvent: SustainChangeEvent =
        event.eventSeq !== undefined && event.eventSeq >= seqCounter
          ? ((seqCounter = event.eventSeq), event)
          : { ...event, eventSeq: seqCounter };
      if (!activeSlot) return false;
      activeSlot.handler(orderedEvent);
      return true;
    },

    hasActiveConsumer(): boolean {
      return activeSlot !== null;
    },

    getConsumerCount(): number {
      return activeSlot ? 1 : 0;
    },

    subscribeConsumerChange(listener: (hasActiveConsumer: boolean) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    clearAll(): void {
      const hadConsumer = activeSlot !== null;
      activeSlot = null;
      if (hadConsumer) {
        notifyListeners();
      }
    },
  };
}

/**
 * Shared pure evaluation helper for lesson `keyboard-pick` knowledge checks
 * so physical MIDI, QWERTY, and on-screen keyboard clicks share exact evaluation logic.
 */
export function evaluateLessonKeyboardPick(params: {
  midi: number;
  targetMidi?: number;
  acceptAnyOctave?: boolean;
}): { hasTarget: boolean; isMatch: boolean } {
  const { midi, targetMidi, acceptAnyOctave } = params;
  if (targetMidi === undefined) {
    return { hasTarget: false, isMatch: false };
  }
  const isMatch = acceptAnyOctave
    ? ((midi % 12) + 12) % 12 === ((targetMidi % 12) + 12) % 12
    : midi === targetMidi;
  return { hasTarget: true, isMatch };
}

/**
 * Shared pure state-transition helper for lesson interactive activities
 * (`identify`, `construct`, `create`) across physical MIDI, QWERTY, and virtual keys.
 */
export function applyLessonActivityNoteInput(params: {
  mode: 'identify' | 'construct' | 'create';
  currentMidis: readonly number[];
  playedMidi: number;
  maxCreateNotes?: number;
  targetMidis?: readonly number[];
  requireExactOctave?: boolean;
}): {
  nextMidis: number[];
  matchedTargets: boolean;
} {
  const {
    mode,
    currentMidis,
    playedMidi,
    maxCreateNotes = 8,
    targetMidis,
    requireExactOctave,
  } = params;

  if (mode === 'create') {
    const nextMidis = [...currentMidis, playedMidi].slice(-(maxCreateNotes + 2));
    return { nextMidis, matchedTargets: false };
  }

  const nextMidis = currentMidis.includes(playedMidi)
    ? currentMidis.filter((m) => m !== playedMidi)
    : [...currentMidis, playedMidi];

  if (!targetMidis || targetMidis.length === 0) {
    return { nextMidis, matchedTargets: false };
  }

  const matchedTargets = requireExactOctave
    ? targetMidis.length === nextMidis.length && targetMidis.every((t) => nextMidis.includes(t))
    : new Set(targetMidis.map((t) => ((t % 12) + 12) % 12)).size ===
        new Set(nextMidis.map((m) => ((m % 12) + 12) % 12)).size &&
      targetMidis.every((t) =>
        nextMidis.some((m) => ((m % 12) + 12) % 12 === ((t % 12) + 12) % 12)
      );

  return { nextMidis, matchedTargets };
}
