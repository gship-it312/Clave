# Clave Module Inventory & Public APIs

Observed inventory across `src/` (230 TypeScript/CSS files inside subdirectories plus `src/App.tsx`, `src/main.tsx`, and `src/index.css`).

## Directory Summary

| Directory | Files | Lines | Primary Responsibility |
| --- | ---: | ---: | --- |
| `src/learning/` | 78 | 33,305 | Skill catalog, curriculum graph, mastery rules, review scheduler, exercise generators/validators/evaluators, navigation & Flow preferences |
| `src/components/` | 50 | 22,408 | React UI views, Academy catalog & lesson renderer, Practice workspace, Repertoire library, Piano/Staff/Roll/BeatSheet views, exercise runners |
| `src/data/` | 32 | 13,694 | Curriculum manifest (61 slots, 6 pathways), 61 lessons (partitioned), lesson extensions, repertoire (17 built-in pieces), sight-reading pool |
| `src/compositionIntelligence/` | 22 | 7,259 | Deterministic piece analysis pipeline, skill mapping registry, difficulty model, learner readiness, preparation plans, piece feedback |
| `src/storage/` | 14 | — | Storage keys, schema migration (`v3`), normalizers, progress/piece/learning/portfolio/library-metadata/sample-library/ui-accessibility stores, backup export/import, health/quarantine |
| `src/utils/` | 14 | 3,299 | Music theory, score importers (MIDI, MusicXML, MXL, ABC, CSV/TSV, JSON, custom), navigation history, diagnostics, download helper |
| `src/hooks/` | 6 | 2,664 | `usePracticeSession`, `usePracticePlayback`, `useAppPersistence`, `useAppInputRouting`, `useOnlineStatus`, `usePWAInstall` |
| `src/engine/` | 6 | 1,601 | `timingEngine`, `practiceEngine`, `practiceSessionEvaluation`, `practiceSessionHelpers`, `flowStart`, `inputTime` |
| `src/midi/` | 7 | 1,471 | `useWebMidi`, `midiEventNormalizer`, `activeNotesCore`/`Store`, `lastMessageCore`/`Store`, `appInputHelpers` |
| `src/audio/` | 5 | — | Sample-based Web Audio `PianoSynthEngine` (30 piano samples + custom multi-zone instruments with velocity crossfade, pan, loop, ADSR, sustain), sample validator, IndexedDB blob store, safe `.clavepack` archive import/export |
| `src/musicModel/` | 9 | — | Canonical Universal Music Document v1 types, enharmonic pitch spelling, bidirectional `Piece` adapters, validator, rollback-safe migrator, semantic fingerprint, notation display conventions, instrument profiles, read-only-first score editor |
| `src/omr/` | 6 | — | Separate pure local OMR subsystem: PNG/JPEG/TIFF/PDF inspector, contrast/denoise/deskew/bounds preprocessing, clean monophonic staff/barline/notehead recognizer, region re-recognition, manual corrections, MusicXML & `UniversalMusicDocument` provenance export |
| `src/i18n/` | 3 | — | Pure React-free i18n runtime with 10 initial locale catalogs (`en`, `ru`, `ro`, `uk`, `de`, `es`, `fr`, `it`, `pt`, `pl`), `Intl.PluralRules`/date/number formatting, and CJK/RTL-ready descriptors |
| `src/ml/` | 4 | — | Pure React-free local classical ML subsystem (`types`, `pipeline`, `models`, `index`): versioned feature pipeline, BKT, L2 logistic baseline gate, robust timing stats, deterministic K-Means, Beta-posterior difficulty selector, opt-in dataset export |
| `src/audioAnalysis/` | 4 | — | Pure React-free local DSP & ear-training subsystem (`types`, `dsp`, `earTraining`, `index`): noise calibration, YIN monophonic pitch/cents gated by signal quality, onset/tempo detection, DTW alignment, separate confidence scores, Skill ID-linked ear-training drills |
| `src/teacher/` | 4 | — | Pure React-free local Teacher Mode subsystem (`types`, `permissions`, `workspace`, `index`): least-privilege RBAC roles, groups, assignments, measure/note comments, visibility transparency, formula-safe CSV/JSON reports |
| `src/types/` | 1 | 117 | Core musical/session/MIDI TypeScript interfaces (`music.ts`) |
| `src/pwa/` | 1 | 31 | Service worker registration (`registerPwa.ts`) |
| Root (`src/*.ts*`, `src/*.css`) | 3 | 857 | `src/App.tsx` (772 LOC), `src/main.tsx` (26 LOC), `src/index.css` (59 LOC) |

## Public APIs for High-Change Areas

### Practice Session & Timing (`src/hooks/usePracticeSession.ts`, `src/engine/`)
- `usePracticeSession`: orchestrates active piece steps, Wait/Flow progression, timing feedback, loop ranges, hand filters, and session completion records.
- `src/engine/practiceEngine.ts`: `buildPracticeSteps` and pure step-grouping logic shared across Practice and Academy.
- `src/engine/flowStart.ts`: Flow count-in modes (`off`, `3s`, `measure`), armed/counting-in/running/paused/completed lifecycle state helpers.
- `src/engine/timingEngine.ts`: monotonic beat/tempo timeline and judgment windows (`-65ms` to `+65ms` perfect, `>320ms` miss).

### Curriculum & Learning (`src/learning/`)
- `curriculumGraph.ts` (587 LOC) + `curriculumEdges.ts` (1,180 LOC): `CURRICULUM_EDGES`, `CURRICULUM_PATHWAYS`, `validateCurriculumGraph`, `getLessonGraphContext`, `filterLessonsByDomain`/`Level`/`Pathway`, `getCurriculumOverviewStats`, `getRecommendedNextLessons`.
- `skillCatalog.ts` (428 LOC) + `skillCatalogData.ts` (630 LOC): `SKILL_CATALOG`, `SKILL_CATALOG_VERSION`, `SKILL_STATUS_LABELS`, `SKILL_DOMAIN_LABELS`, `LESSON_SKILL_MAPPINGS`, lookup helpers, `validateSkillCatalog`, `createEmptySkillEvidence`, `normalizeSkillEvidence`, `sanitizeSkillEvidenceMap`.
- `skillTracker.ts` (516 LOC) + `skillTrackerNormalization.ts` (686 LOC): `aggregateSkillEvidence`, `syncLessonIntroductions`, `recordExerciseAttempt`, `refreshAllSkillStatuses`, `isQuarantinedAttempt`, plus re-exported preference resolvers, attempt classifiers, and state normalizers.
- `exercise/exerciseValidator.ts` (274 LOC) + `exercise/validators/*`: `validateGeneratorConfig`, `validateGeneratedExercise`. Internal validator submodules (`foundationValidators`, `readingValidators`, `harmonyAndCreativeValidators`) are private to `exerciseValidator.ts`.
- `lessonsCatalogHelpers.ts`: pure filtering, recommendation, keyboard-accepting section selection, and card hint helpers for `LessonsCatalogBrowser.tsx`.
- `adaptivePracticeHelpers.ts`: pure adaptive session summary/plan helpers for `AdaptivePracticeView.tsx`.
- `practiceNavigation.ts`: Continuous Practice feature flag, layout mode, keyboard shortcuts, and MIDI navigation command mappings.

### Curriculum & Repertoire Data (`src/data/`)
- `lessons.ts` (246 LOC): exports `LESSONS_CURRICULUM` (61 lessons), `LESSON_TRACKS` (6 tracks), `getNormalizedLesson`, and `Lesson`/`NormalizedLesson` types. Recomposes `legacyLessonsPart{1,2}.ts`, `phase11NewLessons.ts` (`Part{1,2,3}.ts`), and `redesignNewLessons.ts` (`newLessonsPart{1a,1b,2a,2b,3}.ts`).
- `curriculumManifest.ts` (152 LOC): exports `CURRICULUM_PATHWAYS`, `CURRICULUM_MANIFEST`, `MANIFEST_BY_LESSON_ID`, `MANIFEST_BY_SLOT_CODE`. Recomposes `curriculumManifestLevels1To6.ts` and `curriculumManifestLevels7To12.ts`.
- `lessonExtensions.ts` (10 LOC): exports `LESSON_PEDAGOGICAL_EXTENSIONS` (20 lessons). Recomposes `lessonExtensionsPart{1,2,3}.ts`.
- `repertoire.ts`: exports `BUILTIN_REPERTOIRE` (17 built-in pieces/scales/etudes).

### Composition Intelligence (`src/compositionIntelligence/index.ts`)
- Single public barrel exporting `extractCompositionFeatures`, `analyzeFromExtractedFeatures`, `analyzeComposition`, individual analyzers (`pitch`, `rhythm`, `harmony`, `texture`, `technique`, `structure`, `performanceMetadata`, `passage`), `mapFeaturesToSkillRequirements`, `estimateDifficultyProfile`, validators, `assessLearnerReadiness`, preparation plan actions, `derivePiecePracticeSkillFeedback`, and all types (`./types`).

### Storage (`src/storage/`)
- `storageKeys.ts`: canonical `localStorage` keys, `MANAGED_STORAGE_KEYS`, `CURRENT_SCHEMA_VERSION` (`3`), `CURRENT_BACKUP_VERSION` (`3`), item/byte limits, quarantine helpers.
- `persistence.ts` & `progressStore.ts` & `collectionsStore.ts`: facade exports over `stores/practiceAndPiecesStore.ts` and `stores/learningAndPortfolioStore.ts`.
- `backup.ts`: versioned backup export/import, validation, deduplication, and atomic rollback on quota errors.
- `storageHealth.ts`: safe storage probe, corruption detection, and `__corrupt` quarantine tracking.

### Score Importers (`src/utils/scoreImporters.ts` & `src/utils/importers/`)
- Unified entry point dispatching Format 0/1 Standard MIDI (`.mid`/`.midi`), MusicXML (`.xml`/`.musicxml`), compressed MXL (`.mxl` via `fflate`), ABC notation, CSV/TSV beat sheets, Clave JSON, and custom sequences with size/range validation.
- `src/utils/repertoireLibraryHelpers.ts`: pure filtering, stats aggregation, duplicate resolution, and hand-assignment provenance helpers for `RepertoireLibrary.tsx`.

## Remaining Large Files (>1,000 LOC)

After Phase 0.6 refactoring, the largest remaining modules are:
- `src/learning/exercise/generators/melodyImitationGenerator.ts` (1,515 LOC)
- `src/components/LessonSectionRenderer.tsx` (1,471 LOC)
- `src/learning/exercise/generators/twoHandCoordinationGenerator.ts` (1,409 LOC)
- `src/learning/exercise/generators/sightReadingExerciseGenerator.ts` (1,376 LOC)
- `src/components/LessonsView.tsx` (1,236 LOC)
- `src/components/PracticeWorkspace.tsx` (1,198 LOC)
- `src/learning/curriculumEdges.ts` (1,180 LOC — pure static edge data)
- `src/learning/exercise/exerciseTypes.ts` (1,142 LOC — pure type contracts)
- `src/components/RepertoireLibrary.tsx` (1,049 LOC)
- `src/hooks/usePracticeSession.ts` (1,005 LOC)
