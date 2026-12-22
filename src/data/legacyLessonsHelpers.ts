import type { NoteEvent } from '../types/music';

export type TupleNote = [number, number, number, 'right' | 'left', number?, boolean?];

export function makeNotes(prefix: string, tuples: TupleNote[]): NoteEvent[] {
  return tuples.map(([midi, startBeat, durationBeats, hand, finger, preferFlats], idx) => ({
    id: `${prefix}-${idx}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    finger,
    velocity: hand === 'right' ? 88 : 78,
    ...(preferFlats !== undefined ? { preferFlats } : {}),
  }));
}
