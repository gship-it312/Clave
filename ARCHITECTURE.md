# Clave Architecture

Clave is a local-first piano-learning application built with React 19, TypeScript, Vite 8, Tailwind CSS 4, Web Audio/MIDI, PWA caching (`vite-plugin-pwa`), and a Capacitor 8 Android shell. All learner state, imported repertoire, practice history, composition analyses, and creative portfolios are stored locally on the device.

## Logical Layers

| Layer | Paths | Responsibility | Allowed Dependencies |
| --- | --- | --- | --- |
| Presentation & Shell | `src/App.tsx`, `src/main.tsx`, `src/components/` | Views, navigation, keyboard/staff/roll rendering, modals, onboarding, exercise runners | Hooks, domain modules, storage public APIs, engine, MIDI/audio adapters, utils, data |
| State & Orchestration Hooks | `src/hooks/` | Practice session lifecycle, playback clock binding, input routing, persistence synchronization, PWA install, online status | Engine, learning, storage, MIDI/audio adapters, types, utils |
| Learning & Curriculum Domain | `src/learning/` | Skill catalog, curriculum graph, mastery rules, spaced review, recommendations, playability, exercise generation & validation, creative evaluation, Flow/practice navigation | `src/types/`, `src/data/`, `src/engine/`, `src/utils/` (no React, no `src/components/`) |
| Composition Intelligence | `src/compositionIntelligence/` | Deterministic feature extraction, skill mapping, multidimensional difficulty scoring, readiness, preparation plans, piece practice feedback | `src/types/`, `src/learning/`, `src/storage/` (analysis/plan stores only), `src/utils/` (no React, no `src/components/`) |
| Practice & Timing Engine | `src/engine/` | Monotonic musical timeline, Wait/Flow evaluation, Flow count-in/first-note state machine, input timestamps, session helpers | `src/types/`, `src/utils/` (no React, no `src/components/`) |
| Music Data & Importers | `src/data/`, `src/utils/` | Curriculum manifests, lessons, repertoire, sight-reading pools, music theory helpers, MIDI/MusicXML/MXL/ABC/CSV/JSON importers | `src/types/`, `src/learning/` (type/contract imports) (no React, no `src/components/`) |
| Infrastructure & Storage Adapters | `src/storage/`, `src/audio/`, `src/midi/`, `src/pwa/` | Versioned `localStorage` persistence, backup/restore, corruption quarantine, sample-based Web Audio synth, Web MIDI normalization & stores, service worker registration | `src/types/`, `src/learning/` (normalizers/types), `src/utils/`, browser/Capacitor APIs (`useWebMidi.ts`, `activeNotesStore.ts`, and `lastMessageStore.ts` are the sole React bindings inside `src/midi/`) |
| Shared Contracts | `src/types/music.ts` | Core musical and session types (`Piece`, `NoteEvent`, `PracticeStep`, `PracticeSessionRecord`, MIDI message info) | Type-only imports |

## Dependency Direction Rules

1. **No UI in core layers.** `src/types/`, `src/engine/`, `src/storage/`, `src/utils/`, `src/data/`, `src/learning/`, `src/compositionIntelligence/`, and `src/audio/` must never import `react` or `src/components/`. Inside `src/midi/`, only `useWebMidi.ts`, `activeNotesStore.ts`, and `lastMessageStore.ts` may import `react`.
2. **Encapsulated internal validator submodules.** Only `src/learning/exercise/exerciseValidator.ts` may import from `src/learning/exercise/validators/*`.
3. **Centralized storage ownership.** Direct `localStorage` access is restricted to `src/storage/` (plus the single feature-flag helper in `src/learning/practiceNavigation.ts`). Application code uses store APIs exported from `src/storage/persistence.ts` or `src/storage/progressStore.ts`.
4. **No new runtime circular dependencies.** Automated boundary tests fail on any runtime cycle not listed in the known baseline below.

## Dependency Graph Status (Static Scan Baseline)

A static import scan of `src/` reports **0 runtime circular dependencies**, enforced automatically by `tests/learning-architecture-boundaries.test.ts`.

The two former cycles through `exerciseRegistry.ts` → `exerciseValidator.ts` → `validators/*` → `{sightReadingExerciseGenerator, grandStaffReadingGenerator}` were eliminated by extracting `computeExerciseId` and `computeExerciseFingerprint` into the pure leaf module `src/learning/exercise/exerciseIdentity.ts` (re-exported from `exerciseRegistry.ts` for backwards compatibility).

Type-only cycles (erased at compile time) remain between `src/types/music.ts` ↔ `src/learning/performanceAssessment.ts`, `src/learning/exercise/musicalContracts.ts` ↔ `exerciseTypes.ts`, and `src/data/lessons.ts` ↔ lesson partition modules (`import type { Lesson } from './lessons'`).

## Architecture Decision Records (ADRs)

### ADR-001: Local-First Storage with No Mandatory Backend
- **Decision:** Keep all learner state, imported scores, analyses, and backups in versioned `localStorage` collections with explicit schema migration, corruption quarantine (`__corrupt`), and JSON export/import.
- **Consequences:** Works completely offline on web PWA and Android Capacitor without accounts or servers; requires strict byte/item caps and quota rollback handling.

### ADR-002: Pure Domain & Engine Separation
- **Decision:** Keep music theory, practice timing, evaluation, learning mastery, curriculum graphs, importers, and composition analysis free of React and UI imports.
- **Consequences:** Enables fast Node-based unit/characterization testing (`node --import tsx --test`) across 96 test files without jsdom or browser overhead.

### ADR-003: Deterministic, Explainable Composition Intelligence
- **Decision:** Analyze pieces deterministically from immutable `Piece` objects (`src/compositionIntelligence/index.ts`), emitting explicit provenance, confidence, and limitation notices rather than guessing missing markings or fingerings.
- **Consequences:** Analysis never mutates source scores or misrepresents inferred hand assignments/tempos as ground truth.

### ADR-004: Explicit Practice Session & Flow State Machines
- **Decision:** Drive Flow start ergonomics (off / 3s / one-measure count-in, arm-on-first-correct-note) through explicit lifecycle states in `src/engine/flowStart.ts` and evaluate timing on a monotonic clock in `src/engine/timingEngine.ts`.
- **Consequences:** Pause/resume, hidden tabs, tempo edits, and MIDI/QWERTY/touch/mouse inputs stay consistent without double-recording attempts.

### ADR-005: Stable Curriculum Data Partitioning with Hash Proofs
- **Decision:** Partition oversized curriculum data files (`lessonExtensions.ts`, `phase11NewLessons.ts`, `lessons.ts`, `curriculumManifest.ts`, `newLessonsPart1a/1b/3.ts`) into balanced ordered modules recomposed behind the original entry points, verified by SHA-256 characterization tests.
- **Consequences:** Preserves every lesson ID, ordering, and manifest reference bit-for-bit while keeping individual modules maintainable.

### ADR-006: Versioned Pre-Canonical Bridge Before Phase 2
- **Decision:** Keep `Piece` and `NoteEvent` stable through Phases 0.5–1 and introduce a versioned Universal Music Document incrementally via adapters in Phase 2.
- **Consequences:** Zero forced migration or risk to saved user documents while preparing for richer notation, multi-part scores, and additional instrument profiles.
