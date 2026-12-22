# Clave Data Model & Storage Ownership

Current persisted schema version: `CURRENT_SCHEMA_VERSION = 3` (`src/storage/storageKeys.ts`).
Current backup format version: `CURRENT_BACKUP_VERSION = 3`.

## Core Musical Entities (`src/types/music.ts`)

### `Piece`
Represents a playable piece, scale, etude, lesson drill, or user-imported score.
- Identity/metadata: `id`, `title`, `composer`, `category` (`'scale' | 'etude' | 'composition' | 'custom'`), `difficulty` (`'Foundational' | 'Intermediate' | 'Advanced'`), `description`.
- Musical globals: `keySignature`, `sharpsOrFlats` (`-7..+7`), `timeSignature` (`[number, number]`), `defaultTempo`, optional `tempoSource` (`'event' | 'default'`), optional `defaultHand`, `totalBeats`.
- Content: `notes: NoteEvent[]`.

### `NoteEvent`
Flat beat-indexed note event (current pre-Phase-2 representation):
- `id`, `midi` (21–108), `startBeat` (0-indexed), `durationBeats`, `hand` (`'right' | 'left'`).
- Optional metadata: `finger` (1–5), `velocity`, `preferFlats`, `sourceTrackIndex`, `sourceTrackName`, `handAssignmentSource` (`'track-label' | 'track-average' | 'clef-voice' | 'pitch-fallback' | 'explicit' | 'user-override'`), `handAssignmentConfidence` (`'high' | 'medium' | 'low' | 'user'`).

### `PracticeStep`, `NoteAttempt`, `PracticeSessionRecord`
- `PracticeStep`: grouped chord/simultaneous onset (`index`, `startBeat`, `measure`, `notes`).
- `NoteAttempt`: per-note judgment (`'pending' | 'perfect' | 'early' | 'late' | 'miss'`), `timingOffsetMs`, `velocity`, `inputSource`.
- `PracticeSessionRecord`: completed session stats, `weakNotes` map, optional `inputSources`, capped `sustainTransitions` (`MAX_SESSION_SUSTAIN_TRANSITIONS = 64`), and optional `performanceReport`.

## Learning & Assessment Entities (`src/learning/`)

- `Lesson` / `NormalizedLesson` (`src/data/lessons.ts`): lesson metadata, concepts, `drillPiece`, optional pedagogical sections, `repertoireLinks`, and `assessmentPolicy`.
- `SkillDefinition` (`src/learning/skillTypes.ts`): catalog entry with `id`, `domain`, `prerequisites`, `supportedExerciseTypes`, `difficultyRange`, and `availableAtLaunch`.
- `SkillEvidence` (`src/learning/skillTypes.ts`): per-skill counters (`attempts`, `correctAttempts`, `recentAccuracy`, `timingStability`, `medianResponseMs`, `hintRate`, `errorCounts`, `estimatedStatus`, `confidence`, `evidenceDimensions`, transfer/quarantine counts, `dimensionAccuracy`, `evidenceCategoryCounts`, `independentCorrectCount`, `assistedAttemptCount`, `distinctItemCount`).
- `ExerciseAttemptSummary` (`src/learning/skillTrackerNormalization.ts`): normalized attempt record capped at `MAX_EXERCISE_ATTEMPTS = 300`, carrying optional evidence provenance (`evidenceCategory`, `sourceCategory`, `exposureStatus`, `assistanceLevel`, `transferEvidence`, `dimensionResults`, `quarantineReason`).
- `ReviewState`: spaced-review scheduling record (`skillId`, `dueAt`, `intervalDays`, `successfulReviews`, `recentFailures`, `lastReviewedAt`, `lastOutcome`).
- `PersistedLearningState`: `catalogVersion`, `skillEvidence`, `reviewStates`, `attemptSummaries`, `recentFingerprints`, and `preferences` (`dailyGoalMinutes`, `hintsEnabledByDefault`, `showInstructionalKeyHighlights`, `practiceLayoutMode`, `practiceShortcuts`, `midiNavigationMapping`, `flowCountInMode`, `flowStartOnFirstCorrectNote`).

## Composition Intelligence Entities (`src/compositionIntelligence/types/`)

- `CompositionFeatureExtractionResult`: immutable feature extraction output with `schemaVersion`, `analyzerVersion`, normalized context, 8 analyzer slices, `allEvidence`, `limitations`, and `overallConfidence`.
- `CompositionAnalysis`: overall/typical/peak difficulty scores & bands, multidimensional breakdown, `skillRequirements`, `catalogGaps`, `demandingPassages`, `handProvenance`, and `duplicateProvenance`.
- `PreparationPlan`: versioned study plan linked to piece fingerprint with ordered drill/repertoire steps and intensity limits.

## `localStorage` Key Ownership

All managed keys are centralized in `src/storage/storageKeys.ts` (`MANAGED_STORAGE_KEYS`):

| Key | Owner Store | Purpose | Cap / Limit |
| --- | --- | --- | --- |
| `clave_practice_sessions_v1` | `practiceAndPiecesStore.ts` | Practice session history | 200 sessions, 2 MB serialized, 25 detailed recent sessions |
| `clave_custom_pieces_v1` | `practiceAndPiecesStore.ts` | User-imported / custom `Piece` items | 100 pieces |
| `clave_completed_lessons_v1` | `practiceAndPiecesStore.ts` | Completed lesson IDs | Bounded by curriculum |
| `clave_lesson_progress_v1` | `learningAndPortfolioStore.ts` | Knowledge checks, activities, reflections, drill accuracy, creative checks | Bounded by curriculum |
| `clave_learning_state_v1` | `learningAndPortfolioStore.ts` | `PersistedLearningState` | 300 attempts |
| `clave_creative_portfolio_v1` | `learningAndPortfolioStore.ts` | Saved creative task artifacts | 100 artifacts |
| `clave_repertoire_exposure_v1` | `learningAndPortfolioStore.ts` | Seen/rehearsed repertoire exposure tracking | 300 records |
| `clave_composition_analyses_v1` | `compositionIntelligence/storage/analysisStore.ts` | Cached piece analyses | Keyed by piece/fingerprint |
| `clave_preparation_plans_v1` | `compositionIntelligence/storage/preparationPlanStore.ts` | Saved preparation plans | Keyed by piece ID |
| `clave_library_metadata_v1` | `src/storage/libraryMetadataStore.ts` | Library favorites, recent pieces, tags, and collections | 30 recents, 40 collections, 8 tags/piece |
| `clave_sample_library_v1` | `src/storage/sampleLibraryStore.ts` | Local sample metadata, custom instruments, zones, active instrument ID (audio blobs live in IndexedDB `clave_sample_blobs_v1`) | 256 samples, 64 instruments, 128 zones/inst |
| `clave_ui_accessibility_v1` | `src/storage/uiPreferencesStore.ts` | UI locale, text scale (`100/112/125%`), high contrast, non-color symbols, tactile feedback | Scalar object |
| `clave_theme` | `practiceAndPiecesStore.ts` | `'light' | 'dark'` UI preference | Scalar |
| `clave_active_piece` | `practiceAndPiecesStore.ts` | Last selected piece ID | Scalar |
| `clave_onboarding_dismissed_v1` | `practiceAndPiecesStore.ts` | Onboarding dismissal flag | Scalar |
| `clave_storage_schema_version` | `practiceAndPiecesStore.ts` | Current schema version integer (`3`) | Scalar (unmanaged metadata) |
| `clave_flag_continuous_practice` | `src/learning/practiceNavigation.ts` | Optional local feature-flag override for Continuous Practice | Scalar (not in backup) |

Corrupt payloads are quarantined under `<key>__corrupt` or `<key>__corrupt_<n>` (`isQuarantineStorageKey`) rather than silently overwritten. Backup text import is capped at `MAX_BACKUP_TEXT_LENGTH = 5 MB`.

## Canonical Universal Music Document v1 (`src/musicModel/`)

Introduced in Phase 2 as a compatibility-first, versioned semantic music model (`MUSIC_DOCUMENT_SCHEMA_VERSION = 1`) that runs alongside legacy `Piece` / `NoteEvent` without altering existing `localStorage` schemas (`CURRENT_SCHEMA_VERSION = 3`).

- `src/musicModel/types.ts`: `UniversalMusicDocument`, `MusicMovement`, `MusicSection`, `MusicMeasure`, `MusicPart`, `MusicVoice`, `InstrumentProfileRef`, `TimelineMap` (tempo/meter/key/repeat maps including voltas, D.S./D.C., codas, fine), `MusicNoteEvent` / `MusicRestEvent` (with semantic `PitchSpelling`, `soundingMidi`, optional `writtenMidi` for transposing instruments, articulations, ties, slurs, lyrics), `MusicDirection` (dynamics, hairpins, text directions), `SlurSpan`, `NotationDisplayHints` (strictly separated from semantic data), `ElementProvenance` (`legacy | imported | manual | generated | recognized` + confidence score/level).
- `src/musicModel/pitchSpelling.ts`: `pitchSpellingToMidi`, `midiToPitchSpelling`, `formatPitchSpelling`, `areEnharmonicallyEquivalent`, `inferKeyMode`.
- `src/musicModel/adapters.ts`: lossless bidirectional adapters `pieceToMusicDocument`, `musicDocumentToPiece` (optional `movementId`/`partId` projection), `isUniversalMusicDocument`, `ensureMusicDocument`.
- `src/musicModel/validator.ts`: `validateMusicDocument` (structural & semantic integrity) and rollback-safe `migrateMusicDocument` (accepts v1 documents or legacy `Piece` payloads and preserves `originalSnapshot` on failure).
- `src/musicModel/fingerprint.ts`: `computeMusicDocumentFingerprint` (`umd1_*` semantic hash intentionally independent of display-only `notationHints` and enharmonic label preferences).
- `src/musicModel/index.ts`: public barrel facade.

Legacy `Piece` / `NoteEvent` remain the active runtime contract for storage, renderers, practice engine, and composition analyzers while Phase 2–4 consumers adopt `UniversalMusicDocument` incrementally.

