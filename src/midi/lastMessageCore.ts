import { LastMidiMessage } from '../types/music';

let currentLastMessage: LastMidiMessage | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getLastMidiMessageSnapshot(): LastMidiMessage | null {
  return currentLastMessage;
}

export function subscribeLastMidiMessage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLastMidiMessage(message: LastMidiMessage | null): void {
  currentLastMessage = message;
  notify();
}
