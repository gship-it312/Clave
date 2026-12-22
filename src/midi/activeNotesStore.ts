import { useSyncExternalStore } from 'react';
import {
  MultiSourceNoteTracker,
  addActiveNote,
  clearActiveNoteSource,
  clearActiveNotes,
  getActiveNotesSnapshot,
  releaseActiveNoteHold,
  removeActiveNote,
  subscribeActiveNotes,
} from './activeNotesCore';

export {
  MultiSourceNoteTracker,
  addActiveNote,
  clearActiveNoteSource,
  clearActiveNotes,
  getActiveNotesSnapshot,
  releaseActiveNoteHold,
  removeActiveNote,
  subscribeActiveNotes,
};

export function useActiveMidiNotes(): Set<number> {
  return useSyncExternalStore(
    subscribeActiveNotes,
    getActiveNotesSnapshot,
    getActiveNotesSnapshot
  );
}
