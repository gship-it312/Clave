import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { pianoSynth } from '../audio/pianoSynth';
import { getSampleBlob } from '../audio/sampleBlobStore';
import { loadSampleLibraryState } from '../storage/sampleLibraryStore';
import {
  ActiveNoteInputHandler,
  ActiveSustainInputHandler,
  NoteInputDispatchOptions,
  NoteInputSource,
  createActiveNoteInputRegistry,
  createActiveSustainInputRegistry,
} from '../learning/activeNoteInput';
import {
  PracticeCommandAction,
  createMidiCommandTrackerState,
  matchKeyboardCommand,
  matchMidiCommandMessage,
} from '../learning/practiceNavigation';
import {
  type PersistedLearningState,
  resolveMidiNavigationMapping,
  resolvePracticeShortcuts,
} from '../learning/skillTracker';
import {
  addActiveNote,
  clearActiveNoteSource,
  clearActiveNotes,
  releaseActiveNoteHold,
} from '../midi/activeNotesStore';
import {
  buildKeyboardSpaceSustainEvent,
  buildUiSustainEvent,
  isEditableKeyboardTarget,
  shouldDispatchPracticeCommand,
  shouldHandleSpaceSustainKey,
} from '../midi/appInputHelpers';
import { type SustainChangeEvent } from '../midi/midiEventNormalizer';
import { useWebMidi } from '../midi/useWebMidi';
import { midiFromKeyboardEvent } from '../utils/musicTheory';
import type { AppNavView, AppOnboardingMode } from '../utils/navigationHistory';

export interface UseAppInputRoutingOptions {
  view: AppNavView;
  practiceModeTab: 'adaptive' | 'repertoire';
  helpOpen: boolean;
  onboardingMode: AppOnboardingMode;
  learningStateRef: MutableRefObject<PersistedLearningState>;
}

export interface SustainDeliveryStats {
  deliveredCount: number;
  lastDeliveredAtMs: number | null;
  lastDeliveredSource: string | null;
}

export function useAppInputRouting({
  view,
  practiceModeTab,
  helpOpen,
  onboardingMode,
  learningStateRef,
}: UseAppInputRoutingOptions) {
  const viewRef = useRef<AppNavView>(view);
  viewRef.current = view;
  const helpOpenRef = useRef<boolean>(helpOpen);
  helpOpenRef.current = helpOpen;
  const onboardingModeRef = useRef<AppOnboardingMode>(onboardingMode);
  onboardingModeRef.current = onboardingMode;

  const practiceCommandHandlerRef = useRef<((action: PracticeCommandAction) => void) | null>(null);
  const registerPracticeCommandHandler = useCallback(
    (handler: ((action: PracticeCommandAction) => void) | null) => {
      practiceCommandHandlerRef.current = handler;
    },
    []
  );
  const midiCommandTrackerRef = useRef(createMidiCommandTrackerState());

  const [sustainActive, setSustainActive] = useState<boolean>(false);
  const [sustainThreshold, setSustainThreshold] = useState<number>(64);
  const [sustainConsumerActive, setSustainConsumerActive] = useState<boolean>(false);
  const [sustainDeliveryStats, setSustainDeliveryStats] = useState<SustainDeliveryStats>({
    deliveredCount: 0,
    lastDeliveredAtMs: null,
    lastDeliveredSource: null,
  });

  const noteInputRegistryRef = useRef(createActiveNoteInputRegistry());
  const sustainInputRegistryRef = useRef(createActiveSustainInputRegistry());

  const registerPracticeNoteHandler = useCallback((fn: ActiveNoteInputHandler) => {
    noteInputRegistryRef.current.registerPracticeFallback(fn);
  }, []);

  const registerActiveNoteInput = useCallback(
    (handler: ActiveNoteInputHandler) => noteInputRegistryRef.current.registerActiveInput(handler),
    []
  );

  const registerSustainConsumer = useCallback(
    (handler: ActiveSustainInputHandler) => sustainInputRegistryRef.current.registerSustainConsumer(handler),
    []
  );

  useEffect(() => {
    return sustainInputRegistryRef.current.subscribeConsumerChange((active) => {
      setSustainConsumerActive(active);
    });
  }, []);

  const handleNoteOn = useCallback(
    (
      midiNote: number,
      velocity = 90,
      source: NoteInputSource = 'midi',
      options?: NoteInputDispatchOptions
    ) => {
      pianoSynth.noteOn(midiNote, velocity);
      addActiveNote(midiNote, source);
      if (options?.dispatchToActiveConsumer !== false) {
        noteInputRegistryRef.current.dispatch(midiNote, velocity, source, options?.eventTimeMs);
      }
    },
    []
  );

  const handleNoteOff = useCallback(
    (midiNote: number, source: NoteInputSource | 'default' = 'default') => {
      if (releaseActiveNoteHold(midiNote, source)) {
        pianoSynth.noteOff(midiNote);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      clearActiveNotes();
    };
  }, []);

  const handleSustainChange = useCallback(
    (active: boolean, event?: SustainChangeEvent) => {
      setSustainActive(active);
      pianoSynth.setSustain(active);
      const normalizedEvent: SustainChangeEvent = event ?? buildUiSustainEvent(active, sustainThreshold);
      const delivered = sustainInputRegistryRef.current.dispatch(normalizedEvent);
      if (delivered) {
        setSustainDeliveryStats((prev) => ({
          deliveredCount: prev.deliveredCount + 1,
          lastDeliveredAtMs: normalizedEvent.timestampMs,
          lastDeliveredSource: normalizedEvent.source,
        }));
      }
    },
    [sustainThreshold]
  );

  const handleMidiRawCommand = useCallback(
    (data: Uint8Array | number[], activeCount: number, timestampMs: number) => {
      if (
        !shouldDispatchPracticeCommand({
          view: viewRef.current,
          helpOpen: helpOpenRef.current,
          onboardingMode: onboardingModeRef.current,
          hasCommandHandler: Boolean(practiceCommandHandlerRef.current),
        })
      ) {
        return false;
      }
      const mapping = resolveMidiNavigationMapping(learningStateRef.current.preferences);
      const result = matchMidiCommandMessage(
        data,
        mapping,
        activeCount,
        midiCommandTrackerRef.current,
        timestampMs
      );
      if (result.action && practiceCommandHandlerRef.current) {
        practiceCommandHandlerRef.current(result.action);
      }
      return result.consumeMessage;
    },
    [learningStateRef]
  );

  const midi = useWebMidi({
    onNoteOn: (m, v, eventTimeMs) => handleNoteOn(m, v, 'midi', { eventTimeMs }),
    onNoteOff: (m) => handleNoteOff(m, 'midi'),
    onSustainChange: handleSustainChange,
    onMidiRawMessage: handleMidiRawCommand,
    sustainThreshold,
  });

  const handleChangeSustainThreshold = useCallback(
    (nextThreshold: number) => {
      setSustainThreshold(nextThreshold);
      midi.setSustainThreshold(nextThreshold);
    },
    [midi]
  );

  // Layout-independent QWERTY desktop keyboard listener (active when not typing or actuating interactive controls)
  useEffect(() => {
    const activeCodeToMidi = new Map<string, number>();
    let spaceHeld = false;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (isEditableKeyboardTarget(target)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        if (
          shouldHandleSpaceSustainKey({
            code: e.code,
            view,
            practiceModeTab,
            hasActiveSustainConsumer: sustainInputRegistryRef.current.hasActiveConsumer(),
            target,
          })
        ) {
          e.preventDefault();
          if (!spaceHeld) {
            spaceHeld = true;
            handleSustainChange(true, buildKeyboardSpaceSustainEvent(true, sustainThreshold, e.timeStamp));
          }
          return;
        }
        if (
          view === 'lessons' ||
          (view === 'practice' && practiceModeTab === 'repertoire') ||
          sustainInputRegistryRef.current.hasActiveConsumer()
        ) {
          return;
        }
      }

      if (
        shouldDispatchPracticeCommand({
          view,
          helpOpen,
          onboardingMode,
          hasCommandHandler: Boolean(practiceCommandHandlerRef.current),
        })
      ) {
        const shortcuts = resolvePracticeShortcuts(learningStateRef.current.preferences);
        const command = matchKeyboardCommand(e, shortcuts);
        if (command && practiceCommandHandlerRef.current) {
          e.preventDefault();
          practiceCommandHandlerRef.current(command);
          return;
        }
      }

      const mappedMidi = midiFromKeyboardEvent(e);
      if (mappedMidi !== undefined && !e.repeat && !activeCodeToMidi.has(e.code)) {
        activeCodeToMidi.set(e.code, mappedMidi);
        handleNoteOn(mappedMidi, 88, 'qwerty', { eventTimeMs: e.timeStamp });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (spaceHeld) {
          spaceHeld = false;
          handleSustainChange(false, buildKeyboardSpaceSustainEvent(false, sustainThreshold, e.timeStamp));
        }
        return;
      }
      const mappedMidi = activeCodeToMidi.get(e.code);
      if (mappedMidi !== undefined) {
        activeCodeToMidi.delete(e.code);
        handleNoteOff(mappedMidi, 'qwerty');
      }
    };

    const releaseAllQwerty = () => {
      if (spaceHeld) {
        spaceHeld = false;
        handleSustainChange(false, buildKeyboardSpaceSustainEvent(false, sustainThreshold));
      }
      for (const mappedMidi of activeCodeToMidi.values()) {
        handleNoteOff(mappedMidi, 'qwerty');
      }
      activeCodeToMidi.clear();
      for (const lingeringMidi of clearActiveNoteSource('qwerty')) {
        pianoSynth.noteOff(lingeringMidi);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAllQwerty();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAllQwerty);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAllQwerty);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    view,
    practiceModeTab,
    helpOpen,
    onboardingMode,
    handleNoteOn,
    handleNoteOff,
    handleSustainChange,
    sustainThreshold,
    learningStateRef,
  ]);

  // Preload piano sample bytes immediately, hydrate active custom instrument if any, and unlock AudioContext on earliest user gesture
  useEffect(() => {
    pianoSynth.preloadSampleBytes();
    const sampleLib = loadSampleLibraryState();
    if (sampleLib.activeInstrumentId) {
      const activeInst = sampleLib.instruments.find((i) => i.id === sampleLib.activeInstrumentId);
      if (activeInst) {
        pianoSynth.setCustomInstrument(activeInst, (id) => getSampleBlob(id));
      }
    }
    const warmUp = () => {
      pianoSynth.unlock();
    };
    window.addEventListener('pointerdown', warmUp, { once: true, capture: true, passive: true });
    window.addEventListener('keydown', warmUp, { once: true, capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', warmUp, { capture: true });
      window.removeEventListener('keydown', warmUp, { capture: true });
    };
  }, []);

  return {
    midi,
    sustainActive,
    sustainConsumerActive,
    sustainDeliveryStats,
    registerPracticeCommandHandler,
    registerPracticeNoteHandler,
    registerActiveNoteInput,
    registerSustainConsumer,
    handleNoteOn,
    handleNoteOff,
    handleSustainChange,
    handleChangeSustainThreshold,
  };
}
