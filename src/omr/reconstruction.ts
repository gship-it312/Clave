import { midiToPitchSpelling, pieceToMusicDocument, type UniversalMusicDocument } from '../musicModel';
import type { NoteEvent, Piece } from '../types/music';
import { exportPieceAsMusicXml } from '../utils/exporters';
import { clampKeyFifths, diatonicStepToPitch, getKeySignatureLabel } from './staffRecognizer';
import type { OmrAccidental, OmrBoundingBox, OmrClef, OmrRecognizedEvent } from './types';

function laneKey(ev: Pick<OmrRecognizedEvent, 'systemIndex' | 'staffId'>): string {
  return `${ev.systemIndex}::${ev.staffId}`;
}

/**
 * Recomputes beat alignment per (systemIndex, staffId) lane while preserving
 * simultaneous chord stacks (events sharing the same startBeat) and aligning
 * paired Grand Staff staves at each system's starting beat.
 */
function recomputeBeatOrder(events: OmrRecognizedEvent[]): OmrRecognizedEvent[] {
  if (events.length === 0) return [];

  const lanes = new Map<string, OmrRecognizedEvent[]>();
  const systemIds = new Set<number>();

  for (const ev of events) {
    systemIds.add(ev.systemIndex);
    const key = laneKey(ev);
    const list = lanes.get(key) ?? [];
    list.push(ev);
    lanes.set(key, list);
  }

  const orderedSystems = Array.from(systemIds).sort((a, b) => a - b);
  const updatedById = new Map<string, OmrRecognizedEvent>();
  let systemStartBeat = 0;

  for (const sysIdx of orderedSystems) {
    let maxSystemDuration = 0;

    for (const [, laneEvents] of lanes.entries()) {
      if (laneEvents.length === 0 || laneEvents[0].systemIndex !== sysIdx) continue;

      // Group by original startBeat (within epsilon) so chord notes stay stacked
      const byBeat = new Map<number, OmrRecognizedEvent[]>();
      for (const ev of laneEvents) {
        const beatKey = Math.round(ev.startBeat * 1000) / 1000;
        const group = byBeat.get(beatKey) ?? [];
        group.push(ev);
        byBeat.set(beatKey, group);
      }

      const sortedBeats = Array.from(byBeat.keys()).sort((a, b) => a - b);
      let cursor = 0;
      for (const bKey of sortedBeats) {
        const group = byBeat.get(bKey) ?? [];
        let maxDur = 0.25;
        for (const ev of group) {
          const dur = Math.max(0.25, ev.durationBeats);
          if (dur > maxDur) maxDur = dur;
          updatedById.set(ev.id, { ...ev, startBeat: systemStartBeat + cursor });
        }
        cursor += maxDur;
      }

      if (cursor > maxSystemDuration) maxSystemDuration = cursor;
    }

    systemStartBeat += maxSystemDuration;
  }

  return events
    .map((ev) => updatedById.get(ev.id) ?? ev)
    .sort((a, b) => {
      if (a.startBeat !== b.startBeat) return a.startBeat - b.startBeat;
      if (a.systemIndex !== b.systemIndex) return a.systemIndex - b.systemIndex;
      if (a.clef !== b.clef) return a.clef === 'treble' ? -1 : 1;
      return (a.midi ?? 0) - (b.midi ?? 0);
    });
}

/**
 * Recomputes pitch, spelling, and accidental for recognized (non-manually-edited) events
 * when the user changes the key signature in OmrImportModal, preserving manual edits intact.
 */
export function recomputeOmrEventsForKeySignature(
  events: readonly OmrRecognizedEvent[],
  keySignatureFifths: number
): OmrRecognizedEvent[] {
  const fifths = clampKeyFifths(keySignatureFifths);
  return events.map((ev) => {
    if (ev.source === 'manual' || ev.kind !== 'note' || ev.midi === null) {
      return ev;
    }
    const baseSpelling = ev.pitchSpelling ?? midiToPitchSpelling(ev.midi);
    const pitched = diatonicStepToPitch(baseSpelling.step, baseSpelling.octave, fifths);
    return {
      ...ev,
      midi: pitched.midi,
      pitchSpelling: pitched.pitchSpelling,
      accidental: pitched.accidental,
    };
  });
}

export function updateOmrEvent(
  events: readonly OmrRecognizedEvent[],
  eventId: string,
  patch: Partial<{
    midi: number | null;
    kind: 'note' | 'rest';
    durationBeats: number;
    clef: OmrClef;
    accidental: OmrAccidental;
    voice: 1 | 2;
    measure: number;
  }>,
  keySignatureFifths = 0
): OmrRecognizedEvent[] {
  const fifths = clampKeyFifths(keySignatureFifths);
  const updated = events.map((ev) => {
    if (ev.id !== eventId) return ev;
    const nextKind = patch.kind ?? ev.kind;
    let nextMidi = patch.midi !== undefined ? patch.midi : ev.midi;
    if (nextKind === 'rest') {
      nextMidi = null;
    } else if (nextMidi === null || !Number.isFinite(nextMidi)) {
      nextMidi = 60;
    } else {
      nextMidi = Math.max(21, Math.min(108, Math.round(nextMidi)));
    }
    const nextDuration =
      patch.durationBeats !== undefined && Number.isFinite(patch.durationBeats)
        ? Math.max(0.25, Math.min(16, patch.durationBeats))
        : ev.durationBeats;
    const nextMeasure =
      patch.measure !== undefined && Number.isFinite(patch.measure)
        ? Math.max(1, Math.round(patch.measure))
        : ev.measure;
    const nextAccidental = patch.accidental ?? ev.accidental;

    let nextSpelling: typeof ev.pitchSpelling;
    if (nextKind === 'rest' || nextMidi === null) {
      nextSpelling = null;
    } else if (patch.midi !== undefined) {
      nextSpelling = midiToPitchSpelling(nextMidi, {
        keyFifths: fifths,
        preferFlats: nextAccidental === 'flat' ? true : nextAccidental === 'sharp' ? false : undefined,
      });
    } else if (patch.accidental !== undefined && ev.pitchSpelling) {
      const remapped = diatonicStepToPitch(
        ev.pitchSpelling.step,
        ev.pitchSpelling.octave,
        fifths,
        patch.accidental === 'none' ? undefined : patch.accidental
      );
      nextSpelling = remapped.pitchSpelling;
      nextMidi = remapped.midi;
    } else {
      nextSpelling = midiToPitchSpelling(nextMidi, { keyFifths: fifths });
    }

    return {
      ...ev,
      kind: nextKind,
      midi: nextMidi,
      pitchSpelling: nextSpelling,
      durationBeats: nextDuration,
      clef: patch.clef ?? ev.clef,
      accidental: nextAccidental,
      voice: patch.voice ?? ev.voice,
      measure: nextMeasure,
      source: 'manual' as const,
      confidence: 1,
      warnings: [],
    };
  });
  return recomputeBeatOrder(updated);
}

export function deleteOmrEvent(events: readonly OmrRecognizedEvent[], eventId: string): OmrRecognizedEvent[] {
  return recomputeBeatOrder(events.filter((ev) => ev.id !== eventId));
}

export function addOmrEvent(
  events: readonly OmrRecognizedEvent[],
  params?: {
    midi?: number;
    clef?: OmrClef;
    durationBeats?: number;
    measure?: number;
    startBeat?: number;
    keySignatureFifths?: number;
  }
): OmrRecognizedEvent[] {
  const fifths = clampKeyFifths(params?.keySignatureFifths);
  const last = events[events.length - 1];
  const midi = Math.max(21, Math.min(108, Math.round(params?.midi ?? 60)));
  const startBeat =
    params?.startBeat !== undefined
      ? params.startBeat
      : last
        ? last.startBeat + Math.max(0.25, last.durationBeats)
        : 0;
  const created: OmrRecognizedEvent = {
    id: `omr_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'note',
    pageIndex: 0,
    staffId: last?.staffId ?? 'staff_1',
    systemIndex: last?.systemIndex ?? 0,
    measure: params?.measure ?? last?.measure ?? 1,
    voice: params?.clef === 'bass' ? 2 : 1,
    clef: params?.clef ?? last?.clef ?? 'treble',
    startBeat,
    durationBeats: params?.durationBeats ?? 1,
    midi,
    pitchSpelling: midiToPitchSpelling(midi, { keyFifths: fifths }),
    accidental: 'none',
    confidence: 1,
    bbox: last?.bbox ?? { x: 0, y: 0, width: 12, height: 12, normX: 0, normY: 0, normWidth: 0.02, normHeight: 0.05 },
    source: 'manual',
    warnings: [],
  };
  return recomputeBeatOrder([...events, created]);
}

export function mergeReRecognizedRegion(
  existing: readonly OmrRecognizedEvent[],
  regionEvents: readonly OmrRecognizedEvent[],
  region: Pick<OmrBoundingBox, 'normX' | 'normY' | 'normWidth' | 'normHeight'>
): OmrRecognizedEvent[] {
  const rx0 = region.normX;
  const rx1 = region.normX + region.normWidth;
  const ry0 = region.normY;
  const ry1 = region.normY + region.normHeight;

  const kept = existing.filter((ev) => {
    const cx = ev.bbox.normX + ev.bbox.normWidth / 2;
    const cy = ev.bbox.normY + ev.bbox.normHeight / 2;
    return cx < rx0 || cx > rx1 || cy < ry0 || cy > ry1;
  });

  const combined = [...kept, ...regionEvents].sort((a, b) => {
    if (a.systemIndex !== b.systemIndex) return a.systemIndex - b.systemIndex;
    if (a.staffId !== b.staffId) return a.staffId.localeCompare(b.staffId);
    return a.bbox.normX - b.bbox.normX;
  });
  return recomputeBeatOrder(combined);
}

export interface OmrExportMeta {
  id?: string;
  title: string;
  composer?: string;
  tempo?: number;
  keySignatureFifths?: number;
}

export function omrEventsToPiece(
  events: readonly OmrRecognizedEvent[],
  meta: OmrExportMeta
): Piece {
  const keyFifths = clampKeyFifths(meta.keySignatureFifths);
  const notes: NoteEvent[] = [];
  let maxEndBeat = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const dur = Math.max(0.25, ev.durationBeats);
    const start = Math.max(0, ev.startBeat);
    if (start + dur > maxEndBeat) maxEndBeat = start + dur;

    if (ev.kind === 'note' && ev.midi !== null) {
      const preferFlats =
        ev.accidental === 'flat'
          ? true
          : ev.accidental === 'sharp'
            ? false
            : keyFifths < 0;
      notes.push({
        id: ev.id || `omr_n_${i}`,
        midi: Math.max(21, Math.min(108, Math.round(ev.midi))),
        startBeat: start,
        durationBeats: dur,
        hand: ev.clef === 'bass' ? 'left' : 'right',
        velocity: 84,
        preferFlats,
        handAssignmentSource: ev.source === 'manual' ? 'user-override' : 'clef-voice',
        handAssignmentConfidence: ev.confidence >= 0.8 ? 'high' : ev.confidence >= 0.6 ? 'medium' : 'low',
      });
    }
  }

  return {
    id: meta.id ?? `omr_${Date.now()}`,
    title: meta.title.trim() || 'Scanned Score (OMR)',
    composer: meta.composer?.trim() || 'Recognized via local OMR',
    category: 'custom',
    difficulty: 'Intermediate',
    description: 'Converted locally from a score scan via Clave OMR draft scanner. Verify pitches and rhythms against the original page.',
    keySignature: getKeySignatureLabel(keyFifths),
    sharpsOrFlats: keyFifths,
    timeSignature: [4, 4],
    defaultTempo: meta.tempo ?? 100,
    tempoSource: 'default',
    totalBeats: Math.max(4, maxEndBeat),
    notes,
  };
}

export function omrEventsToMusicDocument(
  events: readonly OmrRecognizedEvent[],
  meta: OmrExportMeta
): UniversalMusicDocument {
  const piece = omrEventsToPiece(events, meta);
  const doc = pieceToMusicDocument(piece);
  const eventById = new Map(events.map((e) => [e.id, e]));

  return {
    ...doc,
    movements: doc.movements.map((mov) => ({
      ...mov,
      events: mov.events.map((ev) => {
        const src = eventById.get(ev.id);
        if (!src) return ev;
        const level = src.confidence >= 0.8 ? 'high' : src.confidence >= 0.6 ? 'medium' : 'low';
        return {
          ...ev,
          ...(src.pitchSpelling ? { spelling: src.pitchSpelling } : {}),
          provenance: {
            origin: src.source === 'manual' ? 'manual' : 'recognized',
            sourceFormat: src.source === 'manual' ? 'manual' : 'omr',
            sourceRef: `page:${src.pageIndex + 1} bbox:${src.bbox.x},${src.bbox.y},${src.bbox.width},${src.bbox.height}`,
            confidenceScore: src.confidence,
            confidenceLevel: level,
          },
        };
      }),
    })),
  };
}

export function omrEventsToMusicXml(
  events: readonly OmrRecognizedEvent[],
  meta: OmrExportMeta
): string {
  return exportPieceAsMusicXml(omrEventsToMusicDocument(events, meta));
}

