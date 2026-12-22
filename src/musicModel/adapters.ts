import type { NoteEvent, Piece, HandPart } from '../types/music';
import { getBeatsPerMeasure } from '../utils/musicTheory';
import { inferKeyMode, midiToPitchSpelling, pitchSpellingToMidi } from './pitchSpelling';
import {
  MUSIC_DOCUMENT_SCHEMA_VERSION,
  type ElementProvenance,
  type InstrumentProfileRef,
  type MusicMeasure,
  type MusicNoteEvent,
  type MusicPart,
  type MusicVoice,
  type ProvenanceOrigin,
  type TimeSignatureEvent,
  type UniversalMusicDocument,
} from './types';

export const DEFAULT_PIANO_PROFILE: InstrumentProfileRef = {
  profileId: 'piano-grand-88',
  name: 'Grand Piano',
  family: 'keyboard',
  transpositionSemitones: 0,
  midiRange: [21, 108],
  defaultClefs: ['treble', 'bass'],
};

const VALID_TIME_DENOMINATORS: ReadonlySet<number> = new Set([1, 2, 4, 8, 16, 32]);

function toValidDenominator(den: number): TimeSignatureEvent['denominator'] {
  return VALID_TIME_DENOMINATORS.has(den)
    ? (den as TimeSignatureEvent['denominator'])
    : 4;
}

function buildMeasures(
  totalBeats: number,
  timeSignature: [number, number]
): MusicMeasure[] {
  const beatsPerMeasure = Math.max(0.25, getBeatsPerMeasure(timeSignature));
  const measureCount = Math.max(1, Math.ceil(totalBeats / beatsPerMeasure - 1e-6));
  const measures: MusicMeasure[] = [];
  for (let i = 0; i < measureCount; i++) {
    const startBeat = Math.round(i * beatsPerMeasure * 1000) / 1000;
    const remaining = Math.max(0, totalBeats - startBeat);
    const durationBeats =
      i === measureCount - 1 && remaining > 0 && remaining < beatsPerMeasure - 1e-6
        ? Math.round(remaining * 1000) / 1000
        : Math.round(beatsPerMeasure * 1000) / 1000;
    measures.push({
      id: `m-${i + 1}`,
      index: i,
      number: i + 1,
      startBeat,
      durationBeats,
      timeSignature: [timeSignature[0], timeSignature[1]],
    });
  }
  return measures;
}

function findMeasureIndex(measures: readonly MusicMeasure[], beat: number): number {
  for (let i = measures.length - 1; i >= 0; i--) {
    if (beat >= measures[i].startBeat - 1e-6) {
      return measures[i].index;
    }
  }
  return 0;
}

function buildNoteProvenance(
  note: NoteEvent,
  origin: ProvenanceOrigin,
  sourceFormat: ElementProvenance['sourceFormat']
): ElementProvenance | undefined {
  const hasLegacyMetadata =
    note.sourceTrackIndex !== undefined ||
    note.sourceTrackName !== undefined ||
    note.handAssignmentSource !== undefined ||
    note.handAssignmentConfidence !== undefined;

  if (!hasLegacyMetadata && origin === 'legacy') {
    return undefined;
  }

  return {
    origin,
    sourceFormat,
    ...(note.sourceTrackIndex !== undefined ? { sourceTrackIndex: note.sourceTrackIndex } : {}),
    ...(note.sourceTrackName !== undefined ? { sourceTrackName: note.sourceTrackName } : {}),
    ...(note.handAssignmentSource !== undefined
      ? { handAssignmentSource: note.handAssignmentSource }
      : {}),
    ...(note.handAssignmentConfidence !== undefined
      ? {
          handAssignmentConfidence: note.handAssignmentConfidence,
          confidenceLevel: note.handAssignmentConfidence,
        }
      : {}),
  };
}

export interface PieceToDocumentOptions {
  origin?: ProvenanceOrigin;
  sourceFormat?: ElementProvenance['sourceFormat'];
  sourceRef?: string;
}

/**
 * Losslessly adapts a legacy `Piece` into a versioned `UniversalMusicDocument` (v1)
 * without mutating the input `Piece` or its `notes`.
 */
export function pieceToMusicDocument(
  piece: Piece,
  options?: PieceToDocumentOptions
): UniversalMusicDocument {
  const origin: ProvenanceOrigin = options?.origin ?? 'legacy';
  const sourceFormat: ElementProvenance['sourceFormat'] = options?.sourceFormat ?? 'piece-v0';
  const timeSignature: [number, number] = [piece.timeSignature[0], piece.timeSignature[1]];
  const maxEndBeat =
    piece.notes.length > 0
      ? Math.max(...piece.notes.map((n) => n.startBeat + n.durationBeats))
      : 0;
  const totalBeats = Math.max(piece.totalBeats, maxEndBeat);
  const measures = buildMeasures(totalBeats, timeSignature);

  const partId = 'part-piano';
  const rhVoice: MusicVoice = { id: 'voice-rh', partId, number: 1, label: 'Right Hand', hand: 'right' };
  const lhVoice: MusicVoice = { id: 'voice-lh', partId, number: 2, label: 'Left Hand', hand: 'left' };
  const part: MusicPart = {
    id: partId,
    name: DEFAULT_PIANO_PROFILE.name,
    shortName: 'Pno.',
    instrument: {
      ...DEFAULT_PIANO_PROFILE,
      midiRange: [...DEFAULT_PIANO_PROFILE.midiRange] as [number, number],
      defaultClefs: [...DEFAULT_PIANO_PROFILE.defaultClefs],
    },
    voices: [rhVoice, lhVoice],
  };

  const events: MusicNoteEvent[] = piece.notes.map((note) => {
    const voiceId = note.hand === 'left' ? lhVoice.id : rhVoice.id;
    const spelling = midiToPitchSpelling(note.midi, {
      keyFifths: piece.sharpsOrFlats,
      preferFlats: note.preferFlats,
    });
    const provenance = buildNoteProvenance(note, origin, sourceFormat);

    return {
      id: note.id,
      kind: 'note',
      partId,
      voiceId,
      measureIndex: findMeasureIndex(measures, note.startBeat),
      onsetBeat: note.startBeat,
      durationBeats: note.durationBeats,
      soundingMidi: note.midi,
      spelling,
      hand: note.hand,
      ...(note.finger !== undefined ? { finger: note.finger } : {}),
      ...(note.velocity !== undefined ? { velocity: note.velocity } : {}),
      ...(note.preferFlats !== undefined ? { preferFlats: note.preferFlats } : {}),
      ...(provenance ? { provenance } : {}),
    };
  });

  const lastMeasureIndex = measures[measures.length - 1]?.index ?? 0;

  return {
    schemaVersion: MUSIC_DOCUMENT_SCHEMA_VERSION,
    id: piece.id,
    metadata: {
      title: piece.title,
      composer: piece.composer,
      category: piece.category,
      difficulty: piece.difficulty,
      description: piece.description,
      ...(piece.defaultHand !== undefined ? { defaultHand: piece.defaultHand } : {}),
    },
    provenance: {
      origin,
      sourceFormat,
      ...(options?.sourceRef ? { sourceRef: options.sourceRef } : {}),
    },
    movements: [
      {
        id: 'mov-1',
        index: 0,
        title: piece.title,
        timeline: {
          totalBeats,
          tempoEvents: [
            {
              id: 'tempo-0',
              atBeat: 0,
              bpm: piece.defaultTempo,
              source: piece.tempoSource ?? 'default',
            },
          ],
          timeSignatureEvents: [
            {
              id: 'ts-0',
              atBeat: 0,
              numerator: timeSignature[0],
              denominator: toValidDenominator(timeSignature[1]),
            },
          ],
          keySignatureEvents: [
            {
              id: 'key-0',
              atBeat: 0,
              fifths: piece.sharpsOrFlats,
              mode: inferKeyMode(piece.keySignature),
              label: piece.keySignature,
            },
          ],
          repeatMarkers: [],
        },
        sections: [
          {
            id: 'sec-1',
            name: 'Main',
            startBeat: 0,
            endBeat: totalBeats,
            startMeasureIndex: 0,
            endMeasureIndex: lastMeasureIndex,
          },
        ],
        measures,
        parts: [part],
        events,
        directions: [],
        slurs: [],
      },
    ],
    legacyMeta: {
      sourceSchema: 'piece-v0',
      originalId: piece.id,
      originalKeySignature: piece.keySignature,
      originalSharpsOrFlats: piece.sharpsOrFlats,
      originalTimeSignature: timeSignature,
      originalDefaultTempo: piece.defaultTempo,
      ...(piece.tempoSource !== undefined ? { originalTempoSource: piece.tempoSource } : {}),
    },
  };
}

export interface DocumentToPieceOptions {
  /** Select a specific movement (defaults to the first movement). */
  movementId?: string;
  /** Filter notes to a specific part ID (defaults to all parts). */
  partId?: string;
}

/**
 * Projects a `UniversalMusicDocument` back to the legacy `Piece` contract so
 * existing renderers, practice engines, and analyzers continue working unchanged.
 * Always preserves sounding MIDI pitch regardless of enharmonic/display notation.
 */
export function musicDocumentToPiece(
  doc: UniversalMusicDocument,
  options?: DocumentToPieceOptions
): Piece {
  const movement =
    (options?.movementId
      ? doc.movements.find((m) => m.id === options.movementId)
      : undefined) ?? doc.movements[0];

  if (!movement) {
    throw new Error(`UniversalMusicDocument "${doc.id}" has no movements to project to Piece.`);
  }

  const voiceHandById = new Map<string, HandPart>();
  const partById = new Map<string, MusicPart>();
  for (const part of movement.parts) {
    partById.set(part.id, part);
    for (const voice of part.voices) {
      if (voice.hand) {
        voiceHandById.set(voice.id, voice.hand);
      }
    }
  }

  const notes: NoteEvent[] = [];
  for (const event of movement.events) {
    if (event.kind !== 'note') continue;
    if (options?.partId && event.partId !== options.partId) continue;

    const part = partById.get(event.partId);
    const transposition = part?.instrument.transpositionSemitones ?? 0;
    const soundingMidi = Number.isFinite(event.soundingMidi)
      ? Math.round(event.soundingMidi)
      : pitchSpellingToMidi(event.spelling, transposition);

    const hand: HandPart =
      event.hand ?? voiceHandById.get(event.voiceId) ?? (soundingMidi >= 60 ? 'right' : 'left');

    const prov = event.provenance;
    const note: NoteEvent = {
      id: event.id,
      midi: soundingMidi,
      startBeat: event.onsetBeat,
      durationBeats: event.durationBeats,
      hand,
      ...(event.finger !== undefined ? { finger: event.finger } : {}),
      ...(event.velocity !== undefined ? { velocity: event.velocity } : {}),
      ...(event.preferFlats !== undefined ? { preferFlats: event.preferFlats } : {}),
      ...(prov?.sourceTrackIndex !== undefined ? { sourceTrackIndex: prov.sourceTrackIndex } : {}),
      ...(prov?.sourceTrackName !== undefined ? { sourceTrackName: prov.sourceTrackName } : {}),
      ...(prov?.handAssignmentSource !== undefined
        ? { handAssignmentSource: prov.handAssignmentSource }
        : {}),
      ...(prov?.handAssignmentConfidence !== undefined
        ? { handAssignmentConfidence: prov.handAssignmentConfidence }
        : {}),
    };
    notes.push(note);
  }

  const initialTempo = movement.timeline.tempoEvents[0];
  const initialTimeSig = movement.timeline.timeSignatureEvents[0];
  const initialKey = movement.timeline.keySignatureEvents[0];

  const timeSignature: [number, number] = initialTimeSig
    ? [initialTimeSig.numerator, initialTimeSig.denominator]
    : doc.legacyMeta?.originalTimeSignature
      ? [doc.legacyMeta.originalTimeSignature[0], doc.legacyMeta.originalTimeSignature[1]]
      : [4, 4];

  const defaultTempo = initialTempo?.bpm ?? doc.legacyMeta?.originalDefaultTempo ?? 84;
  const tempoSource: 'event' | 'default' | undefined =
    doc.legacyMeta?.sourceSchema === 'piece-v0' &&
    initialTempo?.bpm === doc.legacyMeta.originalDefaultTempo &&
    initialTempo?.source === (doc.legacyMeta.originalTempoSource ?? 'default')
      ? doc.legacyMeta.originalTempoSource
      : initialTempo?.source === 'event' || initialTempo?.source === 'default'
        ? initialTempo.source
        : doc.legacyMeta?.originalTempoSource;

  const keySignature = initialKey?.label ?? doc.legacyMeta?.originalKeySignature ?? 'C Major';
  const sharpsOrFlats = initialKey?.fifths ?? doc.legacyMeta?.originalSharpsOrFlats ?? 0;

  return {
    id: doc.legacyMeta?.originalId ?? doc.id,
    title: doc.metadata.title,
    composer: doc.metadata.composer,
    category: doc.metadata.category,
    difficulty: doc.metadata.difficulty,
    keySignature,
    sharpsOrFlats,
    timeSignature,
    defaultTempo,
    ...(tempoSource !== undefined ? { tempoSource } : {}),
    ...(doc.metadata.defaultHand !== undefined ? { defaultHand: doc.metadata.defaultHand } : {}),
    totalBeats: movement.timeline.totalBeats,
    notes,
    description: doc.metadata.description,
  };
}

/**
 * Type guard distinguishing a versioned `UniversalMusicDocument` from a legacy `Piece`.
 */
export function isUniversalMusicDocument(value: unknown): value is UniversalMusicDocument {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).schemaVersion === MUSIC_DOCUMENT_SCHEMA_VERSION &&
    Array.isArray((value as Record<string, unknown>).movements)
  );
}

/**
 * Accepts either a legacy `Piece` or a v1 `UniversalMusicDocument` and returns
 * a `UniversalMusicDocument` without mutating the input.
 */
export function ensureMusicDocument(
  input: Piece | UniversalMusicDocument,
  options?: PieceToDocumentOptions
): UniversalMusicDocument {
  if (isUniversalMusicDocument(input)) {
    return input;
  }
  return pieceToMusicDocument(input, options);
}
