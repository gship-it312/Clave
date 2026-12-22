import { useCallback, useEffect, useRef, useState } from 'react';
import { MidiDeviceInfo } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import { recordLocalDiagnostic } from '../utils/localDiagnostics';
import { setLastMidiMessage } from './lastMessageStore';
import {
  ActiveHeldNoteDetail,
  DEFAULT_STALE_NOTE_TIMEOUT_MS,
  MidiDiagnosticSnapshot,
  MidiInputTracker,
  NormalizedMidiLogEntry,
  ReleasedMidiState,
  SustainChangeEvent,
  SustainDiagnostics,
  clampSustainThreshold,
  getNormalizedInputTimestampMs,
} from './midiEventNormalizer';

export type MidiStatus = 'unsupported' | 'idle' | 'requesting' | 'connected' | 'ready-no-device' | 'denied';

interface UseWebMidiOptions {
  onNoteOn: (midi: number, velocity: number, eventTimeMs?: number) => void;
  onNoteOff: (midi: number) => void;
  onSustainChange?: (active: boolean, event?: SustainChangeEvent) => void;
  onMidiRawMessage?: (
    data: Uint8Array | number[],
    activeNoteCount: number,
    timestampMs: number
  ) => boolean;
  sustainThreshold?: number;
}

function formatMidiPermissionError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'SecurityError') {
      return 'Web MIDI is blocked by browser security policy or requires HTTPS.';
    }
    if (err.name === 'NotAllowedError') {
      return 'MIDI permission was declined. Enable MIDI access in browser site settings.';
    }
    if (err.message) return err.message;
  }
  return 'MIDI permission was declined. Enable MIDI access in browser site settings.';
}

const getEventTimestampMs = getNormalizedInputTimestampMs;

export function useWebMidi({
  onNoteOn,
  onNoteOff,
  onSustainChange,
  onMidiRawMessage,
  sustainThreshold = 64,
}: UseWebMidiOptions) {
  const initialThreshold = clampSustainThreshold(sustainThreshold);
  const [status, setStatus] = useState<MidiStatus>(() =>
    typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'idle' : 'unsupported'
  );
  const [devices, setDevices] = useState<MidiDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>('all');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const midiAccessRef = useRef<MIDIAccess | null>(null);
  const attachedInputsRef = useRef<Map<string, MIDIInput>>(new Map());
  const trackerRef = useRef<MidiInputTracker>(new MidiInputTracker(initialThreshold));
  const [sustainThresholdState, setSustainThresholdState] = useState<number>(initialThreshold);
  const [sustainDiagnostics, setSustainDiagnostics] = useState<SustainDiagnostics>(() =>
    trackerRef.current.getSustainDiagnostics()
  );
  const [activeNoteCount, setActiveNoteCount] = useState<number>(0);
  const [activeNotesDetail, setActiveNotesDetail] = useState<ActiveHeldNoteDetail[]>([]);
  const [recentNormalizedEvents, setRecentNormalizedEvents] = useState<NormalizedMidiLogEntry[]>([]);

  const mountedRef = useRef<boolean>(true);
  const onNoteOnRef = useRef(onNoteOn);
  const onNoteOffRef = useRef(onNoteOff);
  const onSustainRef = useRef(onSustainChange);
  const onMidiRawMessageRef = useRef(onMidiRawMessage);
  const selectedIdRef = useRef(selectedDeviceId);
  const statusRef = useRef<MidiStatus>(status);
  statusRef.current = status;

  useEffect(() => {
    onNoteOnRef.current = onNoteOn;
  }, [onNoteOn]);

  useEffect(() => {
    onNoteOffRef.current = onNoteOff;
  }, [onNoteOff]);

  useEffect(() => {
    onSustainRef.current = onSustainChange;
  }, [onSustainChange]);

  useEffect(() => {
    onMidiRawMessageRef.current = onMidiRawMessage;
  }, [onMidiRawMessage]);

  const syncTrackerTelemetry = useCallback(() => {
    if (!mountedRef.current) return;
    setSustainDiagnostics(trackerRef.current.getSustainDiagnostics());
    setActiveNoteCount(trackerRef.current.getActiveNoteCount());
    setActiveNotesDetail(trackerRef.current.getActiveNotesDetail());
    setRecentNormalizedEvents(trackerRef.current.getRecentNormalizedEvents(40));
  }, []);

  const flushReleasedState = useCallback(
    (released: ReleasedMidiState) => {
      for (const midi of released.noteOffs) {
        onNoteOffRef.current(midi);
      }
      if (released.sustainChange !== null) {
        onSustainRef.current?.(released.sustainChange, released.sustainEvent ?? undefined);
      }
      syncTrackerTelemetry();
    },
    [syncTrackerTelemetry]
  );

  const setSustainThreshold = useCallback(
    (nextThreshold: number) => {
      const clamped = clampSustainThreshold(nextThreshold);
      setSustainThresholdState(clamped);
      const released = trackerRef.current.setSustainThreshold(clamped, getEventTimestampMs());
      flushReleasedState(released);
    },
    [flushReleasedState]
  );

  useEffect(() => {
    const clamped = clampSustainThreshold(sustainThreshold);
    if (clamped !== trackerRef.current.getSustainThreshold()) {
      setSustainThreshold(clamped);
    }
  }, [sustainThreshold, setSustainThreshold]);

  const releaseStuckPedal = useCallback(() => {
    flushReleasedState(trackerRef.current.releaseAll(getEventTimestampMs(), 'system-release'));
  }, [flushReleasedState]);

  const releaseSessionInput = useCallback(
    (reason: 'session-end' | 'source-switch' = 'session-end') => {
      flushReleasedState(
        trackerRef.current.releaseAll(
          getEventTimestampMs(),
          reason === 'source-switch' ? 'system-source-switch' : 'system-session-end'
        )
      );
    },
    [flushReleasedState]
  );

  const clearDiagnosticEvents = useCallback(() => {
    trackerRef.current.clearRecentNormalizedEvents();
    syncTrackerTelemetry();
  }, [syncTrackerTelemetry]);

  const buildDiagnosticSnapshot = useCallback((): MidiDiagnosticSnapshot => {
    return trackerRef.current.buildDiagnosticSnapshot({
      status: statusRef.current,
      selectedDeviceId: selectedIdRef.current,
    });
  }, []);

  const setSelectedDeviceId = useCallback(
    (nextId: string) => {
      selectedIdRef.current = nextId;
      setSelectedDeviceIdState(nextId);
      const connectedIds = new Set(Array.from(attachedInputsRef.current.keys()));
      flushReleasedState(
        trackerRef.current.syncConnectedDevices(
          connectedIds,
          nextId,
          getEventTimestampMs(),
          'system-source-switch'
        )
      );
    },
    [flushReleasedState]
  );

  const detachAllInputs = useCallback(() => {
    for (const input of attachedInputsRef.current.values()) {
      input.onmidimessage = null;
    }
    attachedInputsRef.current.clear();
    if (midiAccessRef.current) {
      midiAccessRef.current.onstatechange = null;
    }
    flushReleasedState(trackerRef.current.releaseAll(getEventTimestampMs(), 'system-disconnect'));
  }, [flushReleasedState]);

  const handleMidiMessage = useCallback(
    (deviceId: string, event: MIDIMessageEvent) => {
      const normalizedTimestampMs = getEventTimestampMs(event.timeStamp);
      const selectedId = selectedIdRef.current;
      const deviceAllowed = selectedId === 'all' || selectedId === deviceId;
      if (deviceAllowed && event.data && onMidiRawMessageRef.current) {
        const consumed = onMidiRawMessageRef.current(
          event.data,
          trackerRef.current.getActiveNoteCount(),
          normalizedTimestampMs
        );
        if (consumed) {
          return;
        }
      }
      const dispatch = trackerRef.current.handleMessage(
        deviceId,
        event.data,
        selectedId,
        normalizedTimestampMs
      );
      if (!dispatch.accepted || !dispatch.event) {
        syncTrackerTelemetry();
        return;
      }

      if (dispatch.noteOn) {
        onNoteOnRef.current(
          dispatch.noteOn.midi,
          dispatch.noteOn.velocity,
          normalizedTimestampMs
        );
        setLastMidiMessage({
          noteName: midiToNoteName(dispatch.noteOn.midi),
          midi: dispatch.noteOn.midi,
          velocity: dispatch.noteOn.velocity,
          type: 'noteon',
          timestamp: Date.now(),
        });
        syncTrackerTelemetry();
        return;
      }

      if (dispatch.event.type === 'noteoff') {
        for (const midi of dispatch.noteOffs) {
          onNoteOffRef.current(midi);
        }
        setLastMidiMessage({
          noteName: midiToNoteName(dispatch.event.midi),
          midi: dispatch.event.midi,
          velocity: 0,
          type: 'noteoff',
          timestamp: Date.now(),
        });
        syncTrackerTelemetry();
        return;
      }

      if (dispatch.event.type === 'cc64') {
        if (dispatch.sustainChange !== null) {
          onSustainRef.current?.(dispatch.sustainChange, dispatch.sustainEvent ?? undefined);
        }
        setLastMidiMessage({
          noteName: dispatch.event.active ? 'Pedal Down' : 'Pedal Up',
          midi: 64,
          velocity: dispatch.event.value,
          type: 'cc',
          timestamp: Date.now(),
        });
        syncTrackerTelemetry();
        return;
      }

      if (dispatch.event.type === 'allnotesoff') {
        for (const midi of dispatch.noteOffs) {
          onNoteOffRef.current(midi);
        }
        syncTrackerTelemetry();
        return;
      }

      if (dispatch.event.type === 'resetcontrollers') {
        if (dispatch.sustainChange !== null) {
          onSustainRef.current?.(dispatch.sustainChange, dispatch.sustainEvent ?? undefined);
        }
        syncTrackerTelemetry();
      }
    },
    [syncTrackerTelemetry]
  );

  // Stale held-note recovery sweep: prevents missed hardware Note Off from leaving keys stuck permanently
  useEffect(() => {
    if (activeNoteCount === 0) return;
    const timer = window.setInterval(() => {
      const released = trackerRef.current.recoverStaleNotes(
        getEventTimestampMs(),
        DEFAULT_STALE_NOTE_TIMEOUT_MS
      );
      if (released.noteOffs.length > 0) {
        flushReleasedState(released);
      }
    }, 2500);
    return () => {
      window.clearInterval(timer);
    };
  }, [activeNoteCount, flushReleasedState]);

  const syncInputs = useCallback(
    (access: MIDIAccess) => {
      if (!mountedRef.current) return;

      const nextDevices: MidiDeviceInfo[] = [];
      const connectedIds = new Set<string>();

      access.inputs.forEach((input) => {
        if (input.state !== 'connected') {
          input.onmidimessage = null;
          return;
        }
        connectedIds.add(input.id);
        nextDevices.push({
          id: input.id,
          name: input.name || 'USB MIDI Keyboard',
          manufacturer: input.manufacturer || 'Generic MIDI',
          state: input.state,
        });
        attachedInputsRef.current.set(input.id, input);
        input.onmidimessage = (evt) => handleMidiMessage(input.id, evt);
      });

      // Detach listeners from inputs that disappeared or disconnected
      for (const [prevId, prevInput] of attachedInputsRef.current.entries()) {
        if (!connectedIds.has(prevId)) {
          prevInput.onmidimessage = null;
          attachedInputsRef.current.delete(prevId);
        }
      }

      // Fall back to 'all' if the previously selected device disconnected
      let effectiveSelectedId = selectedIdRef.current;
      if (effectiveSelectedId !== 'all' && !connectedIds.has(effectiveSelectedId)) {
        effectiveSelectedId = 'all';
        selectedIdRef.current = 'all';
        setSelectedDeviceIdState('all');
      }

      // Release any stuck notes or CC64 sustain held by disconnected or excluded devices
      flushReleasedState(
        trackerRef.current.syncConnectedDevices(
          connectedIds,
          effectiveSelectedId,
          getEventTimestampMs(),
          'system-disconnect'
        )
      );

      setDevices(nextDevices);
      setStatus(nextDevices.length > 0 ? 'connected' : 'ready-no-device');
    },
    [handleMidiMessage, flushReleasedState]
  );

  const connectMidi = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      setStatus('unsupported');
      setErrorMessage('Web MIDI is available in Chrome, Edge, Opera, and Android browsers over HTTPS.');
      return;
    }

    setStatus('requesting');
    setErrorMessage(null);
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      if (!mountedRef.current) return;

      // Clear prior access listeners cleanly before attaching so reconnects never duplicate handlers
      if (midiAccessRef.current && midiAccessRef.current !== access) {
        midiAccessRef.current.onstatechange = null;
      }
      for (const input of attachedInputsRef.current.values()) {
        input.onmidimessage = null;
      }
      attachedInputsRef.current.clear();

      midiAccessRef.current = access;
      syncInputs(access);
      access.onstatechange = () => {
        syncInputs(access);
      };
    } catch (err) {
      if (!mountedRef.current) return;
      detachAllInputs();
      const msg = formatMidiPermissionError(err);
      recordLocalDiagnostic({
        kind: 'midi',
        location: 'useWebMidi.connectMidi',
        message: msg,
        error: err,
      });
      setDevices([]);
      setStatus('denied');
      setErrorMessage(msg);
    }
  }, [syncInputs, detachAllInputs]);

  // Auto-attempt passive connection if permission was previously granted
  useEffect(() => {
    mountedRef.current = true;
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) return;
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'midi' as PermissionName })
        .then((res) => {
          if (mountedRef.current && res.state === 'granted') {
            void connectMidi();
          }
        })
        .catch(() => {
          // Some browsers do not support querying midi permission
        });
    }
    return () => {
      mountedRef.current = false;
      detachAllInputs();
    };
  }, [connectMidi, detachAllInputs]);

  return {
    status,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    errorMessage,
    connectMidi,
    sustainThreshold: sustainThresholdState,
    setSustainThreshold,
    sustainDiagnostics,
    activeNoteCount,
    activeNotesDetail,
    recentNormalizedEvents,
    releaseStuckPedal,
    releaseSessionInput,
    clearDiagnosticEvents,
    buildDiagnosticSnapshot,
  };
}
