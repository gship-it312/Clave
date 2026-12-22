import type {
  DifficultyLevel,
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  PieceCategory,
  PracticeHandFilter,
} from '../types/music';

export const MUSIC_DOCUMENT_SCHEMA_VERSION = 1 as const;

export type MusicDocumentSchemaVersion = typeof MUSIC_DOCUMENT_SCHEMA_VERSION;

export type DiatonicStep = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

/**
 * Semantic enharmonic pitch spelling separated from display notation conventions.
 * Sounding MIDI pitch is always derived via `alter` + `step` + `octave` (plus any
 * instrument transposition when written pitch differs from sounding pitch).
 */
export interface PitchSpelling {
  step: DiatonicStep;
  /** Chromatic alteration in semitones relative to natural step (-2 = double flat, +2 = double sharp). */
  alter: -2 | -1 | 0 | 1 | 2;
  /** Scientific pitch octave (Middle C = C4, MIDI 60). */
  octave: number;
}

export type ProvenanceOrigin =
  | 'legacy'
  | 'imported'
  | 'manual'
  | 'generated'
  | 'recognized';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'user';

export interface ElementProvenance {
  origin: ProvenanceOrigin;
  sourceFormat?: 'piece-v0' | 'midi' | 'musicxml' | 'mxl' | 'abc' | 'csv' | 'json' | 'sequence' | 'omr' | 'manual';
  sourceRef?: string;
  sourceTrackIndex?: number;
  sourceTrackName?: string;
  handAssignmentSource?: HandAssignmentSource;
  handAssignmentConfidence?: HandAssignmentConfidence;
  /** Normalized confidence score in [0, 1] for automatically inferred/recognized elements. */
  confidenceScore?: number;
  confidenceLevel?: ConfidenceLevel;
  notes?: string;
}

export interface InstrumentProfileRef {
  profileId: string;
  name: string;
  family: 'keyboard' | 'strings' | 'woodwind' | 'brass' | 'percussion' | 'voice' | 'fretted' | 'other';
  /** Semitones added to written pitch to obtain sounding (concert) pitch. Piano = 0. */
  transpositionSemitones: number;
  midiRange: [number, number];
  defaultClefs: Array<'treble' | 'bass' | 'alto' | 'tenor' | 'percussion' | 'tab'>;
  midiProgram?: number;
  midiChannel?: number;
}

export interface MusicDocumentMetadata {
  title: string;
  subtitle?: string;
  composer: string;
  arranger?: string;
  lyricist?: string;
  opus?: string;
  category: PieceCategory;
  difficulty: DifficultyLevel;
  description: string;
  tags?: string[];
  defaultHand?: PracticeHandFilter;
}

export interface KeySignatureEvent {
  id: string;
  atBeat: number;
  /** Circle of fifths offset: -7 (Cb/Abm) .. 0 (C/Am) .. +7 (C#/A#m). */
  fifths: number;
  mode: 'major' | 'minor' | 'modal' | 'atonal';
  label: string;
}

export interface TimeSignatureEvent {
  id: string;
  atBeat: number;
  numerator: number;
  denominator: 1 | 2 | 4 | 8 | 16 | 32;
}

export interface TempoEvent {
  id: string;
  atBeat: number;
  bpm: number;
  source: 'event' | 'default' | 'inferred' | 'manual';
  label?: string;
}

export type RepeatMarkerType =
  | 'start-repeat'
  | 'end-repeat'
  | 'volta'
  | 'segno'
  | 'coda'
  | 'dal-segno'
  | 'da-capo'
  | 'fine';

export interface RepeatMarker {
  id: string;
  type: RepeatMarkerType;
  atBeat: number;
  measureIndex: number;
  /** Optional ending numbers for volta brackets (e.g., [1], [2], [1, 2]). */
  voltaNumbers?: number[];
  /** Optional number of times to repeat (defaults to 2 passes for end-repeat). */
  repeatCount?: number;
  label?: string;
}

export interface TimelineMap {
  totalBeats: number;
  tempoEvents: TempoEvent[];
  timeSignatureEvents: TimeSignatureEvent[];
  keySignatureEvents: KeySignatureEvent[];
  repeatMarkers: RepeatMarker[];
}

export interface MusicMeasure {
  id: string;
  index: number; // 0-indexed within movement
  number: number; // 1-indexed display bar number (0 allowed for pickup/anacrusis)
  startBeat: number;
  durationBeats: number;
  timeSignature: [number, number];
  isPickup?: boolean;
}

export interface MusicSection {
  id: string;
  name: string;
  startBeat: number;
  endBeat: number;
  startMeasureIndex: number;
  endMeasureIndex: number;
  label?: string;
}

export interface MusicVoice {
  id: string;
  partId: string;
  number: number; // 1-indexed voice number within part
  label?: string;
  hand?: HandPart;
}

export interface MusicPart {
  id: string;
  name: string;
  shortName?: string;
  instrument: InstrumentProfileRef;
  voices: MusicVoice[];
  provenance?: ElementProvenance;
}

export type ArticulationType =
  | 'staccato'
  | 'staccatissimo'
  | 'tenuto'
  | 'accent'
  | 'marcato'
  | 'fermata'
  | 'trill'
  | 'mordent'
  | 'turn'
  | 'grace'
  | 'arpeggiate'
  | 'pedal-down'
  | 'pedal-up';

export interface NoteTie {
  start?: boolean;
  stop?: boolean;
}

export interface LyricSyllable {
  text: string;
  syllabic?: 'single' | 'begin' | 'middle' | 'end';
  verse?: number;
}

export interface MusicNoteEvent {
  id: string;
  kind: 'note';
  partId: string;
  voiceId: string;
  measureIndex: number;
  /** 0-indexed quarter-note beat from start of movement. */
  onsetBeat: number;
  durationBeats: number;
  /** Canonical sounding MIDI pitch (0–127; standard piano practice uses 21–108). */
  soundingMidi: number;
  /** Semantic pitch spelling separated from display conventions. */
  spelling: PitchSpelling;
  /** Optional written MIDI pitch when part uses a transposing instrument. */
  writtenMidi?: number;
  /** Legacy piano hand assignment retained for keyboard practice compatibility. */
  hand?: HandPart;
  finger?: number;
  velocity?: number;
  /** Optional legacy spelling hint preserved for lossless Piece round-trips. */
  preferFlats?: boolean;
  articulations?: ArticulationType[];
  tie?: NoteTie;
  slurIds?: string[];
  lyric?: LyricSyllable;
  provenance?: ElementProvenance;
}

export interface MusicRestEvent {
  id: string;
  kind: 'rest';
  partId: string;
  voiceId: string;
  measureIndex: number;
  onsetBeat: number;
  durationBeats: number;
  hand?: HandPart;
  provenance?: ElementProvenance;
}

export type DynamicMark =
  | 'ppp'
  | 'pp'
  | 'p'
  | 'mp'
  | 'mf'
  | 'f'
  | 'ff'
  | 'fff'
  | 'sfz'
  | 'fp';

export interface DynamicDirection {
  id: string;
  kind: 'dynamic';
  atBeat: number;
  partId?: string;
  voiceId?: string;
  mark: DynamicMark;
  provenance?: ElementProvenance;
}

export interface HairpinDirection {
  id: string;
  kind: 'hairpin';
  startBeat: number;
  endBeat: number;
  partId?: string;
  type: 'crescendo' | 'diminuendo';
  provenance?: ElementProvenance;
}

export interface TextDirection {
  id: string;
  kind: 'text';
  atBeat: number;
  partId?: string;
  text: string;
  placement?: 'above' | 'below';
  role?: 'expression' | 'tempo' | 'rehearsal' | 'pedal' | 'instruction';
  provenance?: ElementProvenance;
}

export interface SlurSpan {
  id: string;
  partId: string;
  voiceId?: string;
  startNoteId: string;
  endNoteId: string;
  provenance?: ElementProvenance;
}

export type MusicDirection = DynamicDirection | HairpinDirection | TextDirection;

export interface MusicMovement {
  id: string;
  index: number;
  title: string;
  timeline: TimelineMap;
  sections: MusicSection[];
  measures: MusicMeasure[];
  parts: MusicPart[];
  events: Array<MusicNoteEvent | MusicRestEvent>;
  directions: MusicDirection[];
  slurs: SlurSpan[];
}

/**
 * Display/engraving hints strictly separated from semantic musical data.
 * Changing any field here must never alter sounding pitch or semantic fingerprint.
 */
export type NoteLabelConvention =
  | 'letter'
  | 'solfege-fixed'
  | 'solfege-movable'
  | 'german'
  | 'degree'
  | 'nashville'
  | 'roman';

export interface NotationDisplayHints {
  noteLabelConvention?: NoteLabelConvention;
  locale?: string;
  preferredClefByPart?: Record<string, 'treble' | 'bass' | 'alto' | 'tenor' | 'grand'>;
  showFingerings?: boolean;
  showLyrics?: boolean;
  showDynamics?: boolean;
}

export interface UniversalMusicDocument {
  schemaVersion: MusicDocumentSchemaVersion;
  id: string;
  metadata: MusicDocumentMetadata;
  provenance: ElementProvenance;
  movements: MusicMovement[];
  notationHints?: NotationDisplayHints;
  /** Optional raw snapshot or metadata from legacy Piece conversion for rollback safety. */
  legacyMeta?: {
    sourceSchema: 'piece-v0';
    originalId: string;
    originalKeySignature: string;
    originalSharpsOrFlats: number;
    originalTimeSignature: [number, number];
    originalDefaultTempo: number;
    originalTempoSource?: 'event' | 'default';
  };
}
