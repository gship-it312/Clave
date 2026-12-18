import { useSyncExternalStore } from 'react';
import { LastMidiMessage } from '../types/music';
import {
  getLastMidiMessageSnapshot,
  setLastMidiMessage,
  subscribeLastMidiMessage,
} from './lastMessageCore';

export {
  getLastMidiMessageSnapshot,
  setLastMidiMessage,
  subscribeLastMidiMessage,
};

export function useLastMidiMessage(): LastMidiMessage | null {
  return useSyncExternalStore(
    subscribeLastMidiMessage,
    getLastMidiMessageSnapshot,
    getLastMidiMessageSnapshot
  );
}
