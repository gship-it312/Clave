import { ensureMusicDocument, type MusicNoteEvent, type UniversalMusicDocument } from '../../musicModel';
import type { Piece } from '../../types/music';

const TICKS_PER_QUARTER = 480;

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function uint32Be(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function uint16Be(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff];
}

function asciiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes.push(code <= 0x7f ? code : 0x3f);
  }
  return bytes;
}

function makeTrackChunk(data: number[]): number[] {
  return [0x4d, 0x54, 0x72, 0x6b, ...uint32Be(data.length), ...data];
}

function metaEvent(deltaTicks: number, metaType: number, payload: number[]): number[] {
  return [...encodeVlq(deltaTicks), 0xff, metaType & 0xff, ...encodeVlq(payload.length), ...payload];
}

function encodeNoteTrack(
  trackName: string,
  channel: number,
  notes: readonly MusicNoteEvent[]
): number[] {
  interface RawEvent {
    tick: number;
    order: number; // note-off (0) before note-on (1) at same tick
    bytes: number[];
  }

  const events: RawEvent[] = [];
  for (const n of notes) {
    const midi = Math.max(0, Math.min(127, Math.round(n.soundingMidi)));
    const vel = Math.max(1, Math.min(127, Math.round(n.velocity ?? (n.hand === 'left' ? 78 : 88))));
    const startTick = Math.max(0, Math.round(n.onsetBeat * TICKS_PER_QUARTER));
    const endTick = startTick + Math.max(1, Math.round(n.durationBeats * TICKS_PER_QUARTER));

    events.push({ tick: startTick, order: 1, bytes: [0x90 | (channel & 0x0f), midi, vel] });
    events.push({ tick: endTick, order: 0, bytes: [0x80 | (channel & 0x0f), midi, 0] });
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const trackData: number[] = [...metaEvent(0, 0x03, asciiBytes(trackName))];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    trackData.push(...encodeVlq(delta), ...ev.bytes);
    prevTick = ev.tick;
  }
  trackData.push(...metaEvent(0, 0x2f, []));
  return trackData;
}

/**
 * Exports a `Piece` or `UniversalMusicDocument` as a Standard MIDI File (SMF Format 1)
 * with a dedicated meta track (title, tempo, time signature, key signature) and
 * clearly labeled Right Hand / Left Hand tracks for clean round-tripping.
 */
export function exportPieceAsMidi(input: Piece | UniversalMusicDocument): Uint8Array {
  const doc = ensureMusicDocument(input);
  const movement = doc.movements[0];
  if (!movement) {
    throw new Error('Cannot export MIDI for a document with no movements.');
  }

  const initialKey = movement.timeline.keySignatureEvents[0] ?? {
    fifths: 0,
    mode: 'major' as const,
  };
  const initialTime = movement.timeline.timeSignatureEvents[0] ?? {
    numerator: 4,
    denominator: 4,
  };

  // Build meta track
  const metaData: number[] = [...metaEvent(0, 0x03, asciiBytes(doc.metadata.title || 'Clave Score'))];

  const metaSchedule: Array<{ tick: number; type: number; payload: number[] }> = [];
  for (const ts of movement.timeline.timeSignatureEvents) {
    const denPower = Math.max(0, Math.round(Math.log2(Math.max(1, ts.denominator))));
    metaSchedule.push({
      tick: Math.max(0, Math.round(ts.atBeat * TICKS_PER_QUARTER)),
      type: 0x58,
      payload: [Math.max(1, Math.min(255, ts.numerator)), denPower, 24, 8],
    });
  }
  for (const ks of movement.timeline.keySignatureEvents) {
    const sf = Math.max(-7, Math.min(7, Math.round(ks.fifths)));
    const sfByte = sf < 0 ? 256 + sf : sf;
    const mi = ks.mode === 'minor' ? 1 : 0;
    metaSchedule.push({
      tick: Math.max(0, Math.round(ks.atBeat * TICKS_PER_QUARTER)),
      type: 0x59,
      payload: [sfByte, mi],
    });
  }
  const tempoEvents =
    movement.timeline.tempoEvents.length > 0
      ? movement.timeline.tempoEvents
      : [{ atBeat: 0, bpm: 84 }];
  for (const t of tempoEvents) {
    const usPerQuarter = Math.max(1, Math.round(60_000_000 / Math.max(20, Math.min(300, t.bpm))));
    metaSchedule.push({
      tick: Math.max(0, Math.round(t.atBeat * TICKS_PER_QUARTER)),
      type: 0x51,
      payload: [(usPerQuarter >>> 16) & 0xff, (usPerQuarter >>> 8) & 0xff, usPerQuarter & 0xff],
    });
  }
  // Ensure at least time/key events exist even on sparse docs
  if (movement.timeline.timeSignatureEvents.length === 0) {
    const denPower = Math.max(0, Math.round(Math.log2(Math.max(1, initialTime.denominator))));
    metaSchedule.push({ tick: 0, type: 0x58, payload: [initialTime.numerator, denPower, 24, 8] });
  }
  if (movement.timeline.keySignatureEvents.length === 0) {
    const sfByte = initialKey.fifths < 0 ? 256 + initialKey.fifths : initialKey.fifths;
    metaSchedule.push({ tick: 0, type: 0x59, payload: [sfByte, initialKey.mode === 'minor' ? 1 : 0] });
  }

  metaSchedule.sort((a, b) => a.tick - b.tick);
  let prevMetaTick = 0;
  for (const m of metaSchedule) {
    metaData.push(...metaEvent(Math.max(0, m.tick - prevMetaTick), m.type, m.payload));
    prevMetaTick = m.tick;
  }
  metaData.push(...metaEvent(0, 0x2f, []));

  const allNotes = movement.events.filter((e): e is MusicNoteEvent => e.kind === 'note');
  const rhNotes = allNotes.filter((n) => n.hand !== 'left');
  const lhNotes = allNotes.filter((n) => n.hand === 'left');

  const tracks: number[][] = [metaData];
  if (rhNotes.length > 0) {
    tracks.push(encodeNoteTrack('Right Hand', 0, rhNotes));
  }
  if (lhNotes.length > 0) {
    tracks.push(encodeNoteTrack('Left Hand', 1, lhNotes));
  }

  const header: number[] = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    ...uint32Be(6),
    ...uint16Be(1), // SMF Format 1
    ...uint16Be(tracks.length),
    ...uint16Be(TICKS_PER_QUARTER),
  ];

  const output = [...header, ...tracks.flatMap(makeTrackChunk)];
  return new Uint8Array(output);
}
