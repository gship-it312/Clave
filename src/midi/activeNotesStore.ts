import { useSyncExternalStore } from 'react';
import {
  addActiveNote,
  clearActiveNotes,
  getActiveNotesSnapshot,
  removeActiveNote,
  subscribeActiveNotes,
} from './activeNotesCore';

export {
  addActiveNote,
  clearActiveNotes,
  getActiveNotesSnapshot,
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
