import {
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  NoteEvent,
  Piece,
} from '../../types/music';
import { midiToNoteName } from '../musicTheory';
import {
  FIFTHS_TO_MAJOR,
  FIFTHS_TO_MINOR,
  MAX_IMPORT_FILE_BYTES,
  clampTempo,
  finalizePiece,
  normalizeTimeSignature,
  roundBeat,
} from './shared';

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, false);
}

function readVlq(bytes: Uint8Array, posRef: { pos: number }, end: number): number | null {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (posRef.pos >= end) return null;
    const b = bytes[posRef.pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) return value;
  }
  return value;
}

const LEFT_TRACK_LABEL_REGEX = /\b(left|lh|bass)\b/;
const RIGHT_TRACK_LABEL_REGEX = /\b(right|rh|treble|melody)\b/;

export type TrackLabelHandClassification = 'left' | 'right' | 'ambiguous' | 'none';

export function classifyMidiTrackHandLabel(trackName: string): TrackLabelHandClassification {
  const lower = trackName.toLowerCase();
  const hasLeft = LEFT_TRACK_LABEL_REGEX.test(lower);
  const hasRight = RIGHT_TRACK_LABEL_REGEX.test(lower);
  if (hasLeft && hasRight) return 'ambiguous';
  if (hasLeft) return 'left';
  if (hasRight) return 'right';
  return 'none';
}

export function parseMidiFile(buffer: ArrayBuffer, fallbackTitle = 'MIDI Import'): Piece {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('MIDI file exceeds the 5 MB limit or is unreadable.');
  }

  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14) {
    throw new Error('File is too small to be a valid MIDI file.');
  }

  const headerId = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (headerId !== 'MThd') {
    throw new Error('Invalid MIDI header (expected MThd).');
  }

  const headerLen = readUint32(view, 4);
  if (headerLen < 6 || 8 + headerLen > bytes.length) {
    throw new Error('Corrupt or truncated MIDI header length.');
  }

  const smfFormat = readUint16(view, 8);
  if (smfFormat === 2) {
    throw new Error('MIDI Format 2 (independent sequential patterns) is not supported; export as Format 0 or 1.');
  }

  const numTracks = readUint16(view, 10);
  const division = readUint16(view, 12);

  if (numTracks === 0 || numTracks > 512) {
    throw new Error('Invalid MIDI track count.');
  }
  if ((division & 0x8000) !== 0) {
    throw new Error('SMPTE timecode MIDI files are not supported; use PPQN MIDI files.');
  }
  if (division === 0) {
    throw new Error('Invalid MIDI PPQN timing division (0).');
  }
  const ppqn = division;

  let offset = 8 + headerLen;
  let title = fallbackTitle;
  let titleFromMeta = false;

  const tempoEvents: Array<{ tick: number; bpm: number }> = [];
  const timeSigEvents: Array<{ tick: number; timeSig: [number, number] }> = [];
  const keySigEvents: Array<{ tick: number; sf: number; mi: number }> = [];

  interface RawMidiNote {
    trackIdx: number;
    trackName: string;
    channel: number;
    midi: number;
    startBeat: number;
    durationBeats: number;
    velocity: number;
  }

  const rawNotes: RawMidiNote[] = [];
  let mtrkCount = 0;

  for (let t = 0; t < numTracks && offset + 8 <= bytes.length; t++) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkLen = readUint32(view, offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = Math.min(bytes.length, chunkStart + chunkLen);
    offset = chunkEnd;

    if (chunkId !== 'MTrk') continue;
    mtrkCount += 1;

    const posRef = { pos: chunkStart };
    let tick = 0;
    let runningStatus = 0;
    let trackName = '';
    const activeNotes = new Map<string, Array<{ tick: number; velocity: number }>>();

    while (posRef.pos < chunkEnd) {
      const delta = readVlq(bytes, posRef, chunkEnd);
      if (delta === null || posRef.pos >= chunkEnd) break;
      tick += delta;

      let statusByte = bytes[posRef.pos];
      if (statusByte < 0x80) {
        if (runningStatus === 0) break;
        statusByte = runningStatus;
      } else {
        posRef.pos++;
        if (statusByte < 0xf0) {
          runningStatus = statusByte;
        }
      }

      if (statusByte === 0xff) {
        if (posRef.pos >= chunkEnd) break;
        const metaType = bytes[posRef.pos++];
        const metaLen = readVlq(bytes, posRef, chunkEnd);
        if (metaLen === null) break;
        const dataStart = posRef.pos;
        const dataEnd = Math.min(chunkEnd, dataStart + metaLen);
        posRef.pos = dataEnd;

        if (metaType === 0x03 && dataEnd > dataStart) {
          const text = new TextDecoder().decode(bytes.slice(dataStart, dataEnd)).trim();
          if (text) {
            trackName = text;
            if (!titleFromMeta && t <= 1) {
              title = text;
              titleFromMeta = true;
            }
          }
        } else if (metaType === 0x51 && dataEnd - dataStart === 3) {
          const usPerQuarter =
            (bytes[dataStart] << 16) | (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
          if (usPerQuarter > 0) {
            tempoEvents.push({ tick, bpm: clampTempo(60_000_000 / usPerQuarter) });
          }
        } else if (metaType === 0x58 && dataEnd - dataStart >= 2) {
          const num = bytes[dataStart];
          const denPower = bytes[dataStart + 1];
          const den = denPower <= 5 ? Math.pow(2, denPower) : 4;
          if (num > 0 && den > 0) {
            timeSigEvents.push({ tick, timeSig: normalizeTimeSignature(num, den) });
          }
        } else if (metaType === 0x59 && dataEnd - dataStart >= 2) {
          const sfRaw = bytes[dataStart];
          const sf = sfRaw > 127 ? sfRaw - 256 : sfRaw;
          const mi = bytes[dataStart + 1];
          if (sf >= -7 && sf <= 7) {
            keySigEvents.push({ tick, sf, mi });
          }
        } else if (metaType === 0x2f) {
          break;
        }
      } else if (statusByte === 0xf0 || statusByte === 0xf7) {
        runningStatus = 0;
        const syxLen = readVlq(bytes, posRef, chunkEnd);
        if (syxLen === null) break;
        posRef.pos = Math.min(chunkEnd, posRef.pos + syxLen);
      } else if (statusByte >= 0xf1) {
        runningStatus = 0;
      } else {
        const cmd = statusByte & 0xf0;
        const ch = statusByte & 0x0f;
        const hasTwoDataBytes = cmd !== 0xc0 && cmd !== 0xd0;
        const bytesNeeded = hasTwoDataBytes ? 2 : 1;
        if (posRef.pos + bytesNeeded > chunkEnd) break;

        const d1 = bytes[posRef.pos++];
        const d2 = hasTwoDataBytes ? bytes[posRef.pos++] : 0;

        // Ignore percussion channel 10 (index 9)
        if (ch === 9) continue;

        if (cmd === 0x90 && d2 > 0) {
          const key = `${ch}:${d1}`;
          const list = activeNotes.get(key) ?? [];
          list.push({ tick, velocity: d2 });
          activeNotes.set(key, list);
        } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
          const key = `${ch}:${d1}`;
          const list = activeNotes.get(key);
          const started = list?.shift();
          if (started) {
            const durTicks = Math.max(ppqn / 16, tick - started.tick);
            rawNotes.push({
              trackIdx: t,
              trackName,
              channel: ch,
              midi: d1,
              startBeat: roundBeat(started.tick / ppqn),
              durationBeats: Math.max(0.0625, roundBeat(durTicks / ppqn)),
              velocity: started.velocity,
            });
          }
        }
      }
    }

    // Close any unclosed hanging notes cleanly
    activeNotes.forEach((list, key) => {
      const [chStr, midiStr] = key.split(':');
      const ch = parseInt(chStr, 10);
      const midi = parseInt(midiStr, 10);
      for (const started of list) {
        rawNotes.push({
          trackIdx: t,
          trackName,
          channel: ch,
          midi,
          startBeat: roundBeat(started.tick / ppqn),
          durationBeats: 0.5,
          velocity: started.velocity,
        });
      }
    });
  }

  if (mtrkCount === 0) {
    throw new Error('No MIDI track chunks (MTrk) were found in this file.');
  }

  tempoEvents.sort((a, b) => a.tick - b.tick);
  timeSigEvents.sort((a, b) => a.tick - b.tick);
  keySigEvents.sort((a, b) => a.tick - b.tick);

  const tempoBpm = tempoEvents[0]?.bpm ?? 90;
  const timeSignature: [number, number] = timeSigEvents[0]?.timeSig ?? [4, 4];
  const initialKey = keySigEvents[0];
  const sharpsOrFlats = initialKey?.sf ?? 0;
  const keySignature = initialKey
    ? ((initialKey.mi === 1 ? FIFTHS_TO_MINOR[initialKey.sf] : FIFTHS_TO_MAJOR[initialKey.sf]) ?? 'C Major')
    : 'C Major';

  const trackStats = new Map<number, { sum: number; count: number; name: string }>();
  for (const rn of rawNotes) {
    const prev = trackStats.get(rn.trackIdx);
    if (!prev) {
      trackStats.set(rn.trackIdx, { sum: rn.midi, count: 1, name: rn.trackName });
    } else {
      prev.sum += rn.midi;
      prev.count += 1;
    }
  }
  const populatedTracks = [...trackStats.entries()];
  const trackHandMap = new Map<
    number,
    {
      hand: HandPart;
      source: 'track-label' | 'track-average';
      confidence: HandAssignmentConfidence;
    }
  >();

  const trackLabelMap = new Map<number, TrackLabelHandClassification>();
  for (const [idx, info] of populatedTracks) {
    const classification = classifyMidiTrackHandLabel(info.name);
    trackLabelMap.set(idx, classification);
    if (classification === 'left' || classification === 'right') {
      trackHandMap.set(idx, {
        hand: classification,
        source: 'track-label',
        confidence: 'high',
      });
    }
  }

  if (populatedTracks.length === 2) {
    const [a, b] = populatedTracks;
    const labelA = trackLabelMap.get(a[0]) ?? 'none';
    const labelB = trackLabelMap.get(b[0]) ?? 'none';
    const avgA = a[1].sum / a[1].count;
    const avgB = b[1].sum / b[1].count;

    if (labelA !== 'ambiguous' && labelB !== 'ambiguous') {
      if (labelA === 'none' && labelB === 'none') {
        if (Math.abs(avgA - avgB) >= 5) {
          trackHandMap.set(a[0], {
            hand: avgA >= avgB ? 'right' : 'left',
            source: 'track-average',
            confidence: 'medium',
          });
          trackHandMap.set(b[0], {
            hand: avgA >= avgB ? 'left' : 'right',
            source: 'track-average',
            confidence: 'medium',
          });
        }
      } else if (labelA !== 'none' && labelB === 'none') {
        if (labelA === 'left' && avgB - avgA >= 5) {
          trackHandMap.set(b[0], {
            hand: 'right',
            source: 'track-average',
            confidence: 'medium',
          });
        } else if (labelA === 'right' && avgA - avgB >= 5) {
          trackHandMap.set(b[0], {
            hand: 'left',
            source: 'track-average',
            confidence: 'medium',
          });
        }
      } else if (labelB !== 'none' && labelA === 'none') {
        if (labelB === 'left' && avgA - avgB >= 5) {
          trackHandMap.set(a[0], {
            hand: 'right',
            source: 'track-average',
            confidence: 'medium',
          });
        } else if (labelB === 'right' && avgB - avgA >= 5) {
          trackHandMap.set(a[0], {
            hand: 'left',
            source: 'track-average',
            confidence: 'medium',
          });
        }
      }
    }
  }

  const notes: NoteEvent[] = rawNotes.map((rn, idx) => {
    const trackAssignment = trackHandMap.get(rn.trackIdx);
    const hand: HandPart = trackAssignment
      ? trackAssignment.hand
      : rn.midi >= 60
        ? 'right'
        : 'left';
    const handAssignmentSource: HandAssignmentSource = trackAssignment
      ? trackAssignment.source
      : 'pitch-fallback';
    const handAssignmentConfidence: HandAssignmentConfidence = trackAssignment
      ? trackAssignment.confidence
      : 'low';

    return {
      id: `midi-${idx}`,
      midi: rn.midi,
      startBeat: rn.startBeat,
      durationBeats: rn.durationBeats,
      hand,
      velocity: rn.velocity,
      sourceTrackIndex: rn.trackIdx,
      ...(rn.trackName ? { sourceTrackName: rn.trackName } : {}),
      handAssignmentSource,
      handAssignmentConfidence,
    };
  });

  const tempoSource: 'event' | 'default' = tempoEvents.length > 0 ? 'event' : 'default';
  const tempoNote = tempoEvents.length > 1 ? `, ${tempoEvents.length} tempo events` : '';

  return finalizePiece({
    idPrefix: 'midi',
    title,
    composer: 'Standard MIDI Import',
    keySignature,
    sharpsOrFlats,
    timeSignature,
    defaultTempo: tempoBpm,
    tempoSource,
    notes,
    description: `Imported from Standard MIDI file (${populatedTracks.length} track${populatedTracks.length === 1 ? '' : 's'}${tempoNote}).`,
  });
}

export interface HandAssignmentTrackSummary {
  trackKey: string;
  trackIndex: number | undefined;
  trackName: string;
  noteCount: number;
  rightCount: number;
  leftCount: number;
  minMidi: number;
  maxMidi: number;
  sources: HandAssignmentSource[];
  hasProvisional: boolean;
}

export interface HandAssignmentSummary {
  totalNotes: number;
  trackLabelCount: number;
  trackAverageCount: number;
  clefVoiceCount: number;
  explicitCount: number;
  pitchFallbackCount: number;
  userOverrideCount: number;
  legacyUnspecifiedCount: number;
  hasProvisionalAssignments: boolean;
  needsReview: boolean;
  tracks: HandAssignmentTrackSummary[];
}

export function summarizeHandAssignment(
  pieceOrNotes: Piece | readonly NoteEvent[]
): HandAssignmentSummary {
  const notes = Array.isArray(pieceOrNotes)
    ? (pieceOrNotes as readonly NoteEvent[])
    : (pieceOrNotes as Piece).notes;

  let trackLabelCount = 0;
  let trackAverageCount = 0;
  let clefVoiceCount = 0;
  let explicitCount = 0;
  let pitchFallbackCount = 0;
  let userOverrideCount = 0;
  let legacyUnspecifiedCount = 0;

  const trackBuckets = new Map<
    string,
    {
      trackIndex: number | undefined;
      trackName: string;
      noteCount: number;
      rightCount: number;
      leftCount: number;
      minMidi: number;
      maxMidi: number;
      sources: Set<HandAssignmentSource>;
      hasProvisional: boolean;
    }
  >();

  for (const note of notes) {
    const src = note.handAssignmentSource;
    if (src === 'track-label') trackLabelCount++;
    else if (src === 'track-average') trackAverageCount++;
    else if (src === 'clef-voice') clefVoiceCount++;
    else if (src === 'explicit') explicitCount++;
    else if (src === 'pitch-fallback') pitchFallbackCount++;
    else if (src === 'user-override') userOverrideCount++;
    else legacyUnspecifiedCount++;

    const isProvisional =
      src === 'pitch-fallback' || note.handAssignmentConfidence === 'low';

    const tIdx = note.sourceTrackIndex;
    const tName =
      note.sourceTrackName?.trim() ||
      (tIdx !== undefined ? `Track ${tIdx + 1}` : 'Single / Unassigned Track');
    const trackKey = tIdx !== undefined ? `track-${tIdx}` : 'unassigned';
    const existing = trackBuckets.get(trackKey);
    if (!existing) {
      const sources = new Set<HandAssignmentSource>();
      if (src) sources.add(src);
      trackBuckets.set(trackKey, {
        trackIndex: tIdx,
        trackName: tName,
        noteCount: 1,
        rightCount: note.hand === 'right' ? 1 : 0,
        leftCount: note.hand === 'left' ? 1 : 0,
        minMidi: note.midi,
        maxMidi: note.midi,
        sources,
        hasProvisional: isProvisional,
      });
    } else {
      existing.noteCount++;
      if (note.hand === 'right') existing.rightCount++;
      else existing.leftCount++;
      existing.minMidi = Math.min(existing.minMidi, note.midi);
      existing.maxMidi = Math.max(existing.maxMidi, note.midi);
      if (src) existing.sources.add(src);
      if (isProvisional) existing.hasProvisional = true;
    }
  }

  const tracks: HandAssignmentTrackSummary[] = Array.from(trackBuckets.entries())
    .sort((a, b) => (a[1].trackIndex ?? 9999) - (b[1].trackIndex ?? 9999))
    .map(([trackKey, bucket]) => ({
      trackKey,
      trackIndex: bucket.trackIndex,
      trackName: bucket.trackName,
      noteCount: bucket.noteCount,
      rightCount: bucket.rightCount,
      leftCount: bucket.leftCount,
      minMidi: bucket.minMidi,
      maxMidi: bucket.maxMidi,
      sources: Array.from(bucket.sources),
      hasProvisional: bucket.hasProvisional,
    }));

  const hasProvisionalAssignments =
    pitchFallbackCount > 0 ||
    notes.some((n) => n.handAssignmentConfidence === 'low');

  return {
    totalNotes: notes.length,
    trackLabelCount,
    trackAverageCount,
    clefVoiceCount,
    explicitCount,
    pitchFallbackCount,
    userOverrideCount,
    legacyUnspecifiedCount,
    hasProvisionalAssignments,
    needsReview: hasProvisionalAssignments,
    tracks,
  };
}

export function reassignNoteHand(
  notes: readonly NoteEvent[],
  noteIds: ReadonlySet<string> | string,
  targetHand: HandPart
): NoteEvent[] {
  const idSet = typeof noteIds === 'string' ? new Set([noteIds]) : noteIds;
  return notes.map((note) =>
    idSet.has(note.id)
      ? {
          ...note,
          hand: targetHand,
          handAssignmentSource: 'user-override',
          handAssignmentConfidence: 'user',
        }
      : note
  );
}

export function reassignTrackHand(
  notes: readonly NoteEvent[],
  trackIndex: number | undefined,
  targetHand: HandPart
): NoteEvent[] {
  return notes.map((note) =>
    note.sourceTrackIndex === trackIndex
      ? {
          ...note,
          hand: targetHand,
          handAssignmentSource: 'user-override',
          handAssignmentConfidence: 'user',
        }
      : note
  );
}

export function confirmProvisionalHandAssignments(
  notes: readonly NoteEvent[]
): NoteEvent[] {
  return notes.map((note) =>
    note.handAssignmentSource === 'pitch-fallback' || note.handAssignmentConfidence === 'low'
      ? {
          ...note,
          handAssignmentSource: 'user-override',
          handAssignmentConfidence: 'user',
        }
      : note
  );
}

export interface MidiDuplicateCluster {
  midi: number;
  noteName: string;
  hand: HandPart;
  noteIds: string[];
  startBeats: number[];
  durationsBeats: number[];
  trackLabels: string[];
  reason: string;
}

export function detectMidiDuplicateNotes(
  notes: readonly NoteEvent[],
  beatThreshold = 0.08
): MidiDuplicateCluster[] {
  const sorted = [...notes].sort(
    (a, b) => a.midi - b.midi || a.startBeat - b.startBeat || b.durationBeats - a.durationBeats
  );
  const clusters: MidiDuplicateCluster[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const clusterNotes: NoteEvent[] = [curr];
    let j = i + 1;
    while (
      j < sorted.length &&
      sorted[j].midi === curr.midi &&
      sorted[j].startBeat - curr.startBeat <= beatThreshold
    ) {
      clusterNotes.push(sorted[j]);
      j++;
    }
    if (clusterNotes.length > 1) {
      const trackLabels = Array.from(
        new Set(
          clusterNotes.map((n) =>
            n.sourceTrackName?.trim()
              ? n.sourceTrackName.trim()
              : n.sourceTrackIndex !== undefined
                ? `Track ${n.sourceTrackIndex + 1}`
                : `${n.hand === 'left' ? 'Left' : 'Right'} hand`
          )
        )
      );
      const distinctTracks = new Set(
        clusterNotes.map((n) => n.sourceTrackIndex ?? n.hand)
      ).size;
      const startSpread =
        Math.max(...clusterNotes.map((n) => n.startBeat)) -
        Math.min(...clusterNotes.map((n) => n.startBeat));
      const reason =
        distinctTracks > 1
          ? `Repeated pitch across multiple tracks/hands within ${beatThreshold} beats`
          : startSpread <= 0.001
            ? 'Identical pitch and onset within the same track'
            : `Near-simultaneous pitch retrigger (spread ${roundBeat(startSpread)} beats <= ${beatThreshold})`;

      clusters.push({
        midi: curr.midi,
        noteName: midiToNoteName(curr.midi),
        hand: curr.hand,
        noteIds: clusterNotes.map((n) => n.id),
        startBeats: clusterNotes.map((n) => n.startBeat),
        durationsBeats: clusterNotes.map((n) => n.durationBeats),
        trackLabels,
        reason,
      });
    }
    i = j - 1;
  }

  return clusters;
}

export function removeDuplicateMidiNotes(
  notes: readonly NoteEvent[],
  beatThreshold = 0.08
): NoteEvent[] {
  const clusters = detectMidiDuplicateNotes(notes, beatThreshold);
  if (clusters.length === 0) return [...notes];

  const dropIds = new Set<string>();
  const byId = new Map(notes.map((n) => [n.id, n]));

  for (const cluster of clusters) {
    const members = cluster.noteIds
      .map((id) => byId.get(id))
      .filter((n): n is NoteEvent => Boolean(n))
      .sort((a, b) => b.durationBeats - a.durationBeats || a.startBeat - b.startBeat);
    for (let i = 1; i < members.length; i++) {
      dropIds.add(members[i].id);
    }
  }

  return notes.filter((n) => !dropIds.has(n.id));
}
