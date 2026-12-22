export class MultiSourceNoteTracker {
  private heldSourcesByMidi = new Map<number, Set<string>>();
  private activeNotesSnapshot: Set<number> = new Set();

  public getSnapshot(): Set<number> {
    return this.activeNotesSnapshot;
  }

  public getSourceCount(midi: number): number {
    return this.heldSourcesByMidi.get(midi)?.size ?? 0;
  }

  public noteOn(
    midi: number,
    sourceKey = 'default'
  ): { becameVisible: boolean; shouldTriggerAudio: boolean; sourceCount: number } {
    let sources = this.heldSourcesByMidi.get(midi);
    const becameVisible = !sources || sources.size === 0;
    if (!sources) {
      sources = new Set<string>();
      this.heldSourcesByMidi.set(midi, sources);
    }
    sources.add(sourceKey);
    if (becameVisible) {
      const next = new Set(this.activeNotesSnapshot);
      next.add(midi);
      this.activeNotesSnapshot = next;
    }
    return {
      becameVisible,
      shouldTriggerAudio: true,
      sourceCount: sources.size,
    };
  }

  public noteOff(
    midi: number,
    sourceKey = 'default'
  ): { becameHidden: boolean; shouldStopAudio: boolean; sourceCount: number } {
    const sources = this.heldSourcesByMidi.get(midi);
    if (!sources || !sources.delete(sourceKey)) {
      return {
        becameHidden: false,
        shouldStopAudio: false,
        sourceCount: sources?.size ?? 0,
      };
    }
    if (sources.size === 0) {
      this.heldSourcesByMidi.delete(midi);
      const next = new Set(this.activeNotesSnapshot);
      next.delete(midi);
      this.activeNotesSnapshot = next;
      return {
        becameHidden: true,
        shouldStopAudio: true,
        sourceCount: 0,
      };
    }
    return {
      becameHidden: false,
      shouldStopAudio: false,
      sourceCount: sources.size,
    };
  }

  public clearSource(sourceKey: string): number[] {
    const releasedPitches: number[] = [];
    for (const [midi, sources] of Array.from(this.heldSourcesByMidi.entries())) {
      if (!sources.delete(sourceKey)) continue;
      if (sources.size === 0) {
        this.heldSourcesByMidi.delete(midi);
        releasedPitches.push(midi);
      }
    }
    if (releasedPitches.length > 0) {
      const next = new Set(this.activeNotesSnapshot);
      for (const midi of releasedPitches) {
        next.delete(midi);
      }
      this.activeNotesSnapshot = next;
    }
    return releasedPitches.sort((a, b) => a - b);
  }

  public clear(): number[] {
    if (this.heldSourcesByMidi.size === 0 && this.activeNotesSnapshot.size === 0) {
      return [];
    }
    const releasedPitches = Array.from(this.activeNotesSnapshot).sort((a, b) => a - b);
    this.heldSourcesByMidi.clear();
    this.activeNotesSnapshot = new Set();
    return releasedPitches;
  }
}

const defaultTracker = new MultiSourceNoteTracker();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getActiveNotesSnapshot(): Set<number> {
  return defaultTracker.getSnapshot();
}

export function subscribeActiveNotes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addActiveNote(midi: number, sourceKey = 'default'): void {
  const res = defaultTracker.noteOn(midi, sourceKey);
  if (res.becameVisible) {
    notify();
  }
}

export function releaseActiveNoteHold(midi: number, sourceKey = 'default'): boolean {
  const res = defaultTracker.noteOff(midi, sourceKey);
  if (res.becameHidden) {
    notify();
  }
  return res.shouldStopAudio;
}

export function removeActiveNote(midi: number, sourceKey = 'default'): void {
  releaseActiveNoteHold(midi, sourceKey);
}

export function clearActiveNoteSource(sourceKey: string): number[] {
  const released = defaultTracker.clearSource(sourceKey);
  if (released.length > 0) {
    notify();
  }
  return released;
}

export function clearActiveNotes(): void {
  const released = defaultTracker.clear();
  if (released.length > 0) {
    notify();
  }
}
