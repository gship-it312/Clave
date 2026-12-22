import type { NoteEvent } from '../types/music';
import type { StructuredRhythmEvent } from '../learning/exercise/musicalContracts';

export type TupleNote = [number, number, number, 'right' | 'left', number?, boolean?, number?];

export function makeNotes(prefix: string, tuples: TupleNote[]): NoteEvent[] {
  return tuples.map(([midi, startBeat, durationBeats, hand, finger, preferFlats, velocity], idx) => ({
    id: `${prefix}-${idx}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    finger,
    velocity: velocity ?? (hand === 'right' ? 88 : 76),
    ...(preferFlats !== undefined ? { preferFlats } : {}),
  }));
}

export function rhythmEv(
  beatInMeasure: number,
  symbol: StructuredRhythmEvent['symbol'],
  durationBeats: number,
  isRest = false,
  measureIndex = 0,
  beatsPerMeasure = 4
): StructuredRhythmEvent {
  const division = symbol.replace('-rest', '') as StructuredRhythmEvent['division'];
  return {
    onsetBeat: measureIndex * beatsPerMeasure + beatInMeasure,
    measureIndex,
    beatInMeasure,
    durationBeats,
    symbol,
    division,
    dotted: symbol.startsWith('dotted-'),
    tiedFromPrevious: false,
    tiedToNext: false,
    isRest,
  };
}
