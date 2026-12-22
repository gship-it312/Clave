export {
  MUSIC_DOCUMENT_SCHEMA_VERSION,
  type ArticulationType,
  type ConfidenceLevel,
  type DiatonicStep,
  type DynamicDirection,
  type DynamicMark,
  type ElementProvenance,
  type HairpinDirection,
  type InstrumentProfileRef,
  type KeySignatureEvent,
  type LyricSyllable,
  type MusicDirection,
  type MusicDocumentMetadata,
  type MusicDocumentSchemaVersion,
  type MusicMeasure,
  type MusicMovement,
  type MusicNoteEvent,
  type MusicPart,
  type MusicRestEvent,
  type MusicSection,
  type MusicVoice,
  type NotationDisplayHints,
  type NoteLabelConvention,
  type NoteTie,
  type PitchSpelling,
  type ProvenanceOrigin,
  type RepeatMarker,
  type RepeatMarkerType,
  type SlurSpan,
  type TempoEvent,
  type TextDirection,
  type TimeSignatureEvent,
  type TimelineMap,
  type UniversalMusicDocument,
} from './types';

export {
  areEnharmonicallyEquivalent,
  formatPitchSpelling,
  inferKeyMode,
  midiToPitchSpelling,
  pitchSpellingToMidi,
} from './pitchSpelling';

export {
  NOTE_LABEL_CONVENTION_OPTIONS,
  formatMidiForConvention,
  formatPitchForConvention,
  parseKeyTonic,
  type FormatPitchOptions,
  type SupportedNotationLocale,
} from './notationConventions';

export {
  INSTRUMENT_PROFILES,
  getInstrumentProfile,
  getPlayableTabPositions,
  isMidiInInstrumentRange,
  soundingToWrittenMidi,
  writtenToSoundingMidi,
  type InstrumentInputMode,
  type InstrumentNotationMode,
  type InstrumentProfile,
  type TabPosition,
} from './instrumentProfiles';

export {
  addScoreComment,
  addScoreMarker,
  copySelectedEvents,
  createScoreEditorState,
  deleteSelectedEvents,
  pasteEventsAtBeat,
  redoScoreEdit,
  removeScoreComment,
  removeScoreMarker,
  selectScoreEvents,
  setEditorLoopRange,
  setEditorReadOnly,
  transposeSelectedEvents,
  undoScoreEdit,
  type ScoreComment,
  type ScoreEditorState,
  type ScoreLoopRange,
  type ScoreMarker,
} from './scoreEditor';

export {
  DEFAULT_PIANO_PROFILE,
  ensureMusicDocument,
  isUniversalMusicDocument,
  musicDocumentToPiece,
  pieceToMusicDocument,
  type DocumentToPieceOptions,
  type PieceToDocumentOptions,
} from './adapters';

export {
  migrateMusicDocument,
  validateMusicDocument,
  type MusicDocumentMigrationResult,
  type MusicDocumentValidationIssue,
  type MusicDocumentValidationResult,
} from './validator';

export { computeMusicDocumentFingerprint } from './fingerprint';
