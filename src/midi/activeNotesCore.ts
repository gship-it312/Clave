let currentActiveNotes: Set<number> = new Set();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getActiveNotesSnapshot(): Set<number> {
  return currentActiveNotes;
}

export function subscribeActiveNotes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addActiveNote(midi: number): void {
  if (currentActiveNotes.has(midi)) return;
  const next = new Set(currentActiveNotes);
  next.add(midi);
  currentActiveNotes = next;
  notify();
}

export function removeActiveNote(midi: number): void {
  if (!currentActiveNotes.has(midi)) return;
  const next = new Set(currentActiveNotes);
  next.delete(midi);
  currentActiveNotes = next;
  notify();
}

export function clearActiveNotes(): void {
  if (currentActiveNotes.size === 0) return;
  currentActiveNotes = new Set();
  notify();
}
