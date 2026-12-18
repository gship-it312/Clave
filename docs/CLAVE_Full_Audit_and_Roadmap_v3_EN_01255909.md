# CLAVE — Full Codebase Audit and Consolidated Development Roadmap

**Document version:** 3.0  
**Audit baseline:** `clave (31).zip`  
**Roadmap baseline:** supplied Clave Roadmap PDF, versions 1.0, 1.1 and 2.0  
**Prepared:** 17 December 2026  
**Target implementation environment:** Google AI Studio  
**Document language:** English

---

## 0. Executive Summary

Clave is an existing local-first piano-learning application, not a greenfield project. The supplied archive contains a substantial React/TypeScript application with a broad exercise and curriculum system, MIDI/touch/QWERTY input, practice modes, local persistence, repertoire, composition analysis, PWA support, and an Android shell built with Capacitor.

The correct strategy is **incremental stabilization and modular evolution**. Do not rebuild the application, replace its curriculum, or perform a big-bang rewrite. Preserve existing learner data, lesson identities, exercise IDs, persistence compatibility, and working user flows unless a narrowly scoped change explicitly requires otherwise.

This document consolidates:
1. A source-level static audit of the supplied archive.
2. The existing product and architecture roadmaps (v1.0–v2.0).
3. Three new owner-reported usability requirements:
   - Optional removal of piano-key highlights to strengthen sight-reading.
   - A mobile-first, low-interruption exercise-navigation experience.
   - A safer and more ergonomic Tempo Flow start experience, including a count-in and first-correct-note start option.
4. A Google AI Studio implementation protocol, task format, acceptance criteria, and verification requirements.

### Audit confidence and limitations

This is a **static source audit of the exact supplied ZIP**, not a successful execution of the application. The archive was extracted and its source tree, package configuration, README, tests, and embedded engineering documents were inspected. The current environment did not contain `node_modules`, and network access for installing dependencies was unavailable. Therefore, no fresh `npm run verify`, browser run, Android build, or physical MIDI-device test is claimed here.

The ZIP also contains historical audit and implementation reports from earlier project versions. They provide useful history, but they are not proof that the same findings remain open in this newer archive. The current source code and current tests are authoritative for the supplied baseline.

**Important distinction:** a feature being present in the repository, a test existing for it, and the feature being verified in a real browser/device are three different states. Keep those states separate in all future reports.

---

# PART I — CURRENT CODEBASE AUDIT

## 1. Project Identity and Technical Baseline

### 1.1 Product identity

The repository README identifies the product as **Clave — Piano Practice Studio**: a minimalist, local-first adaptive piano-learning application.

The supplied codebase uses:
- React 19
- TypeScript with strict compiler settings
- Vite 8
- Tailwind CSS 4
- Web Audio API for sound generation
- Web MIDI API for external MIDI input
- Capacitor 8 for Android packaging
- Vite PWA / Workbox for offline web-app behavior
- Browser-local persistence, including `localStorage`
- Playwright for browser verification
- Node's test runner and `tsx` for the test suite
- ESLint flat configuration with TypeScript and React Hooks rules

The package is named `clave`, version `0.1.0`, and uses ES modules.

### 1.2 Archive inventory

The supplied archive was extracted and inspected. The inventory observed in this snapshot is:

| Area | Observed inventory |
|---|---:|
| Files and directory entries in extracted archive | 401 |
| Files under `src/` | 190 |
| Test files under `tests/` | 79 |
| Lines across TypeScript test files | approximately 25,597 |
| TypeScript/TSX source files above 1,000 lines | 21 |
| Longest observed source file | `src/data/lessonExtensions.ts` — 2,134 lines |

The counts are a snapshot of this archive. They should be regenerated after any substantial code change.

### 1.3 Verification commands declared by the project

The project defines these scripts:

```bash
npm ci
npm run dev

npm run typecheck
npm run lint
npm run test:unit
npm run test:build
npm run test:browser
npm run test
npm run verify

npm run cap:sync
./android/gradlew -p android assembleDebug
```

`npm run verify` is intended to run typecheck, lint, and the aggregate test pipeline. The CI workflow separately runs typecheck, lint, unit tests, build/PWA verification, browser verification, and an Android Gradle build.

The repository README explicitly says that physical sustain-pedal verification is not covered by simulation and remains a manual hardware check.

---

## 2. What Exists in the Current Application

The following capabilities are supported by source structure and/or the current project documentation. This section describes observed implementation areas; it does not imply that every edge case or device combination has been independently runtime-verified in this audit.

### 2.1 Product surfaces and user workflows

| Area | Observed implementation |
|---|---|
| Application shell | `src/App.tsx`, routing/navigation state, lazy-loaded screens |
| Academy / lessons | `src/components/LessonsView.tsx`, `LessonSectionRenderer.tsx`, lesson data and curriculum graph |
| Practice | `PracticeWorkspace.tsx`, `AdaptivePracticeView.tsx`, `usePracticeSession.ts` |
| Review | `ReviewQueueView.tsx` and assessment/review logic |
| Skills and progress | `SkillMapView.tsx`, `MetricsDashboard.tsx`, skill tracking and mastery rules |
| Repertoire/library | `RepertoireLibrary.tsx`, repertoire data and importers |
| Exercise runtime | `ExerciseRunner.tsx`, specialized exercise views, generator and evaluator registries |
| Composition intelligence | `src/compositionIntelligence/` |
| Audio synthesis | `src/audio/pianoSynth.ts` |
| MIDI | `src/midi/`, `useWebMidi.ts`, event normalization and active-note stores |
| Persistence and backup | `src/storage/`, progress stores, normalizers, backup/import logic |
| Offline/PWA | `src/pwa/`, service-worker registration and Vite PWA configuration |
| Android | Capacitor configuration and `android/` project |
| Onboarding/help | `OnboardingFlow.tsx`, `HelpGuidePanel.tsx` |

### 2.2 Exercise and learning system

The repository contains a substantial set of exercise generators and evaluators, including:
- Note recognition and keyboard finding
- Scales and arpeggios
- Intervals and chords
- Chord progressions and seventh chords
- Rhythm and rhythm notation
- Grand-staff reading
- Sight-reading
- Melody imitation and melodic memory
- Two-hand coordination
- Pedaling
- Polyphonic counterpoint
- Creative tasks and blues/groove exercises

There is a curriculum graph, lesson metadata, skill catalog, skill capability matrix, progression logic, mastery rules, review scheduling, recommendations, and performance assessment.

**Preservation requirement:** do not replace this learning architecture merely to implement interface improvements. First trace the existing generator → exercise payload → renderer → evaluator → attempt summary → skill evidence flow. Reuse it where possible.

### 2.3 Input and practice engine

Observed input sources include:
- USB/Bluetooth MIDI where supported by the browser/device stack
- On-screen touch piano
- Mouse
- QWERTY input

The practice engine includes:
- Wait Mode
- Tempo Flow Mode
- Tempo controls
- Metronome state
- Hand filtering
- Loop ranges
- Playback/demo behavior
- Timing judgments and attempt records
- Visibility-change handling that pauses Flow when the document becomes hidden

`src/hooks/usePracticeSession.ts` is a central integration point for practice state and input evaluation. Treat changes there as high regression risk.

### 2.4 Storage, privacy, and offline behavior

The README states that practice sessions, lesson progress, adaptive skill state, imported pieces, analyses, preparation plans, creative portfolio artifacts, and preferences are stored locally in the browser. Backup export/import is provided through the Metrics area. Android automatic backup is disabled in the native manifest, with intentional in-app export/import used for transfers.

The PWA configuration includes a service worker and a precache allowlist. The Vite configuration contains explicit AI Studio-oriented HMR controls; preserve these unless there is a demonstrated technical reason to change them.

**Do not add a mandatory backend, account system, telemetry service, cloud sync, or remote dependency.** Any future optional remote feature must preserve a fully usable local-first core and require explicit user consent where personal learning/audio data is involved.

---

## 3. Architecture Assessment

### 3.1 Positive engineering characteristics

The supplied codebase already has several strong foundations:

1. **Strict TypeScript configuration.** `tsconfig.json` enables `strict`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, and `noUnusedParameters`.
2. **Real linting.** `eslint.config.js` configures ESLint, TypeScript rules, and React Hooks rules including exhaustive dependency checking.
3. **A substantial regression suite.** There are 79 test files in the supplied snapshot, covering learning, musical invariants, MIDI, storage, importers, PWA/browser behavior, and architecture-related concerns.
4. **Separated exercise generators and evaluators.** The exercise system is not one monolithic evaluator; evaluator modules exist under `src/learning/exercise/evaluators/`.
5. **Separated MIDI lifecycle concerns.** MIDI event normalization and active-note state are split into dedicated modules.
6. **Storage normalization and backup logic.** Persistence is not limited to arbitrary component state; there are dedicated stores and normalizers.
7. **Lazy-loaded application screens.** The app shell uses lazy imports for major views.
8. **CI coverage.** The workflow includes web checks and an Android build job.
9. **Existing AI Studio compatibility provisions.** `vite.config.ts` explicitly documents the `DISABLE_HMR` behavior for AI Studio sessions.

### 3.2 Architectural weaknesses and risks

The current architecture is materially more mature than a prototype, but it is not yet the fully separated modular architecture described by roadmap v2.0.

| Finding | Evidence in current snapshot | Risk | Recommendation |
|---|---|---|---|
| Large mixed-responsibility files remain | 21 TS/TSX files exceed 1,000 LOC | High change surface; difficult AI context management; regression risk | Refactor incrementally by responsibility, not by line count |
| App shell remains very large | `src/App.tsx` — 1,312 LOC | Navigation, application orchestration, input wiring, and feature composition may be coupled | Map responsibilities and extract one tested boundary at a time |
| Large UI modules | `LessonsView.tsx` — 1,942 LOC; `RepertoireLibrary.tsx` — 1,296 LOC; `AdaptivePracticeView.tsx` — 1,068 LOC | UI state, filtering, orchestration, and rendering can become hard to reason about | Extract hooks, subviews, and use cases only after characterization tests |
| Curriculum content is heavily data-file based | `lessonExtensions.ts`, `phase11NewLessons.ts`, `lessons.ts`, `curriculumManifest.ts`, and several `newLessonsPart*.ts` files are large | Content changes can create merge conflicts and increase AI context size | Split by stable curriculum domain/level while preserving IDs and ordering |
| Learning logic is broad and interconnected | `curriculumGraph.ts`, `exerciseValidator.ts`, `skillTracker.ts`, `skillCatalog.ts`, recommendation and assessment modules are large | A small change can affect progression, validation, evidence, and mastery | Document contracts and add boundary/invariant tests before restructuring |
| Domain/application/infrastructure boundaries are incomplete | Current tree groups by technical area and feature, but does not yet consistently enforce the v2.0 dependency direction | UI or feature code may accumulate orchestration and platform details | Adopt modular-monolith boundaries incrementally |
| Practice session hook is a high-coupling point | `usePracticeSession.ts` — 1,028 LOC | MIDI, session lifecycle, timing, Flow, demo, and evaluation changes can interact | Map internal responsibilities; extract pure timeline/session services behind stable tests |
| No confirmed Universal Music Document | Existing `Piece` and related types exist, but the roadmap's canonical multi-format model is not confirmed as implemented | Format conversion and notation growth may create model drift | Design a compatibility-first canonical model only after auditing current type consumers |
| No evidence of a complete OMR pipeline | No dedicated OMR feature directory or OMR engine is present in the inspected `src/` tree | PDF/scan recognition remains roadmap work | Keep OMR out of current stabilization scope |
| No evidence of a classical ML pipeline | Existing recommendations and mastery logic are present, but no dedicated model training/registry/inference pipeline is evident | Do not describe current rule-based adaptation as ML | Treat classical ML as a future data-dependent project |
| No dedicated Teacher Mode is evident | No teacher feature module or teacher workflow is present in the inspected source tree | Teacher collaboration/reporting remains future work | Defer until core data contracts and privacy model are stable |
| No dedicated Sample Manager / Instrument Creator is evident | Existing piano synthesis and bundled audio samples do not equal user sample mapping and instrument authoring | Roadmap v1.1 remains a product extension, not a confirmed feature | Implement only after sample licensing, storage, and audio-engine constraints are designed |

### 3.3 Large-file inventory

The following files were observed above 1,000 lines. LOC is a prioritization signal, not a mandate to split every file.

| File | LOC |
|---|---:|
| `src/data/lessonExtensions.ts` | 2,134 |
| `src/data/phase11NewLessons.ts` | 2,111 |
| `src/components/LessonsView.tsx` | 1,942 |
| `src/learning/curriculumGraph.ts` | 1,764 |
| `src/learning/exercise/exerciseValidator.ts` | 1,549 |
| `src/learning/exercise/generators/melodyImitationGenerator.ts` | 1,515 |
| `src/components/LessonSectionRenderer.tsx` | 1,424 |
| `src/learning/exercise/generators/twoHandCoordinationGenerator.ts` | 1,409 |
| `src/data/lessons.ts` | 1,378 |
| `src/learning/exercise/generators/sightReadingExerciseGenerator.ts` | 1,376 |
| `src/components/RepertoireLibrary.tsx` | 1,296 |
| `src/App.tsx` | 1,312 |
| `src/data/newLessonsPart1a.ts` | 1,171 |
| `src/data/newLessonsPart1b.ts` | 1,147 |
| `src/learning/exercise/exerciseTypes.ts` | 1,142 |
| `src/data/curriculumManifest.ts` | 1,090 |
| `src/components/AdaptivePracticeView.tsx` | 1,068 |
| `src/learning/skillTracker.ts` | 1,066 |
| `src/data/newLessonsPart3.ts` | 1,060 |
| `src/learning/skillCatalog.ts` | 1,038 |
| `src/hooks/usePracticeSession.ts` | 1,028 |

**Note:** the table is an inventory, not a claim that these files are all defective. Some large files are primarily curated content. Prioritize by change frequency, mixed responsibilities, dependency count, and regression risk.

### 3.4 Recommended refactoring order

1. `src/hooks/usePracticeSession.ts` — high-risk orchestration and timing boundary.
2. `src/App.tsx` — application composition and navigation boundary.
3. `src/components/AdaptivePracticeView.tsx` — practice setup, selection, and orchestration.
4. `src/components/LessonsView.tsx` and `LessonSectionRenderer.tsx` — separate curriculum navigation from section rendering.
5. `src/components/RepertoireLibrary.tsx` — isolate import, collection, search, and rendering responsibilities.
6. `src/learning/exercise/exerciseValidator.ts` and `exerciseTypes.ts` — domain contracts and validation.
7. `src/learning/curriculumGraph.ts`, `skillTracker.ts`, `skillCatalog.ts` — progression and evidence boundaries.
8. Large curriculum data files — split by stable curriculum partition only after proving IDs, ordering, and manifest references remain unchanged.

For every candidate, record:
- Exact path and LOC
- Exported symbols
- Responsibilities
- Consumers/importers
- Side effects and storage/network/device access
- Related tests
- Proposed target modules
- Migration sequence
- Behavioral-equivalence tests

Never split files mechanically just to reduce LOC.

---

## 4. Specific UX Audit and Owner-Reported Issues

The three issues below are now formal product requirements. The source inspection found relevant implementation points, but the full end-to-end behavior must still be reproduced in the running app before implementation.

### UX-01 — Optional keyboard highlights and sight-reading difficulty

**Owner observation:** beginner exercises sometimes highlight the target notes on the on-screen piano keyboard. This helps users locate notes, but can train key-finding by visual cue rather than reading the staff. The owner wants an optional way to disable highlights, or a harder exercise variant without them, if that capability does not already exist.

**Source evidence:**
- `src/components/PianoKeyboard.tsx` derives target-key visual styling from `targetMidiNotes`.
- Target keys receive a visual highlight and may display a note label even when ordinary key labels are disabled.
- `src/learning/exercise/generators/noteRecognitionGenerator.ts` includes a “key-to-name” variant whose instructions explicitly refer to a highlighted piano key.
- `src/learning/curriculumTypes.ts` includes lesson visual metadata such as `highlightMidis`.
- Several exercise views pass target MIDI sets into `PianoKeyboard`.

**Audit conclusion:** the current UI clearly supports target-key highlighting. The inspected code does not establish a single global, user-configurable “hide instructional target highlights” preference. Existing per-exercise behavior and label toggles must be traced before adding a new setting. Do not assume that turning off note labels disables target coloring; those are separate visual signals.

**Required design — highlighting is an optional aid, never a mandatory interface requirement:**
- Add a persistent preference, for example `showInstructionalKeyHighlights`, that lets each learner choose whether instructional target-key highlights are visible.
- The learner must be able to turn highlights off globally and override the setting for an individual exercise. The choice must not be blocked or silently re-enabled by a lesson, exercise type, or difficulty level.
- Do not require users to use a fully highlighted keyboard to complete any exercise. No exercise may make target-key highlighting the only way to understand or complete the task.
- Provide clear, easily accessible choices such as:
  - **Highlights on:** show optional instructional target-key cues.
  - **Highlights off:** hide pre-answer target-key cues.
  - **Per-exercise choice:** let the learner override the global preference for the current exercise.
- A named difficulty preset such as **Sight-reading challenge** may be offered as a convenience, but it must not replace the direct on/off control or force the learner into a particular visual mode.
- For existing users, preserve their current visual preference where it can be determined; otherwise expose the choice clearly and do not treat highlighting as a required part of the exercise.
- Distinguish instructional target cues from live input feedback:
  - Keep active-key feedback.
  - Keep wrong-note feedback.
  - Keep focus/selection feedback needed for accessibility.
  - Hide only the pre-answer instructional target cue when the learner selects the challenge mode.
- Do not remove the staff notation or alter the expected answer.
- Ensure note-name labels and key highlights are independently configurable.
- Make the chosen mode visible to the learner and preserve it across sessions if appropriate.
- For lesson-authored visual hints, allow a lesson to specify whether a hint is pedagogically required, optional, or suppressed in challenge mode.

**Acceptance criteria:**
1. The learner can turn instructional target-key highlights on or off at any time.
2. No exercise requires target-key highlights to be enabled; all exercises remain completable with them hidden.
3. The selected preference is respected across lesson-authored content and exercise types; content cannot silently force highlights back on.
4. Correct/incorrect input feedback still works independently of instructional highlights.
4. MIDI, QWERTY, touch, and mouse evaluation are unchanged.
5. The setting survives reload and backup export/import if it is stored as a user preference.
6. Tests cover both white and black keys, note labels on/off, target hints on/off, and active/wrong states.
7. Existing lesson IDs, exercise IDs, expected answers, and mastery evidence remain unchanged.

### UX-02 — Mobile-first continuous practice and exercise navigation

**Owner observation:** on a tablet or phone, moving between exercises can require removing both hands from the piano, reaching for the screen, scrolling to find controls, and scrolling again. This is disruptive when repeating many exercises.

**Source evidence:**
- `PracticeWorkspace.tsx` renders its control deck in the normal document flow.
- The Flow start/pause control, mode switch, hand filter, and related controls are located in the practice workspace rather than implemented as a dedicated persistent mobile practice dock.
- The repository contains `onNextExercise` callbacks in some specialized exercise views, but that does not establish a consistent next/previous interaction across every exercise type.
- The app has responsive Tailwind classes and touch input support, but responsive styling alone does not guarantee a low-interruption practice workflow.

**Audit conclusion:** mobile/touch support exists, but the supplied code does not establish a unified, persistent, low-scroll exercise-navigation system. The owner-reported workflow is a valid usability issue to reproduce and address.

**Required design:**
- Create a **Continuous Practice Mode** optimized for phones and tablets.
- Keep the active exercise, progress, and essential controls reachable without repeatedly scrolling the page.
- Provide a compact, safe-area-aware sticky bottom dock or equivalent persistent control surface. It must not cover the keyboard, notation, focused controls, or system navigation areas.
- Provide large touch targets and clear states for:
  - Previous exercise
  - Next exercise
  - Repeat current exercise
  - Pause/resume where relevant
  - Optional skip/continue after completion
- When an exercise is completed, make the next action immediately available in the same visual region. Do not force the user to scroll to a distant button.
- Preserve a conventional/classic layout as a selectable option during rollout. Add a feature flag or layout preference so the previous design can be restored without reverting code.
- On desktop, retain a compact conventional control layout unless usability testing supports a different design.
- Respect reduced-motion preferences and avoid aggressive automatic scrolling.
- Maintain keyboard and screen-reader access.

**Hands-free / low-interruption navigation:**
- Add configurable keyboard shortcuts for next, previous, repeat, and pause/resume. Do not steal shortcuts while the user is typing in a text field or interacting with an editable control.
- Add optional MIDI command mapping for supported MIDI messages (for example, configurable CC or note commands). Do not hard-code a musical note that could conflict with normal playing.
- Voice navigation may be explored as an optional enhancement only after the touch and MIDI/keyboard paths are stable. It must be opt-in, clearly indicate microphone use, work only when supported, and have a non-voice fallback. Do not make microphone access a requirement.
- Avoid accidental exercise advancement while a note is being played. Require an explicit command, a deliberate control action, or a well-defined completion state.

**Acceptance criteria:**
1. A user can complete and advance through a sequence of at least 10 short exercises on a phone/tablet without page-level scrolling to find the next action.
2. The piano keyboard remains fully usable and is not obscured by the persistent dock.
3. The dock respects iOS/Android safe-area insets and portrait/landscape layouts.
4. Classic layout remains selectable and functional.
5. Previous/next/repeat actions work across all exercise families that support sequencing.
6. Keyboard and MIDI commands are configurable, discoverable, and do not interfere with ordinary note input.
7. No loss or duplication of attempts occurs when advancing, repeating, or switching layout.
8. Browser tests cover narrow viewport sizes and touch interaction; manual device QA covers at least one phone and one tablet.

### UX-03 — Tempo Flow start ergonomics

**Owner observation:** when using Tempo Flow, the start control may be above the visual timeline. On a tablet, the user must scroll to the control, tap Start Flow, and then return hands to the keyboard while the timeline begins immediately. The user wants either a three-second countdown or a way to start Flow by playing the first correct note.

**Source evidence:**
- `src/components/PracticeWorkspace.tsx` renders the `Start Flow` / `Pause Flow` control in the practice control deck.
- `src/hooks/usePracticeSession.ts` owns Flow timeline state and input evaluation.
- The Flow animation loop starts/resumes the timeline using `performance.now()` and `requestAnimationFrame`.
- The inspected start path does not show a pre-roll/count-in state before the timeline begins.
- The inspected note-evaluation path ignores Tempo Flow note evaluation when `isPlayingFlow` is false. This means first-note-to-start behavior requires an explicit arming state and must not be implemented by simply removing that guard.

**Audit conclusion:** the requested count-in and first-correct-note start behavior are not established by the inspected code. The current start path is an immediate start, so this is a concrete UX enhancement.

**Required design — provide both start methods:**

**A. Count-in start**
- Add a configurable count-in: off, 3 seconds, or one measure (where meter/tempo make a measure-based count-in meaningful).
- Default to a short count-in on touch devices, subject to product testing.
- Show a large, readable countdown near the score/timeline and keyboard.
- Provide audible metronome count-in only when metronome/audio is enabled and the browser audio context is ready.
- Do not advance the musical playhead or score timing before the count-in completes.
- Allow cancellation and pause safely.
- Prevent double-starts and stale timers when the piece, mode, loop range, or session changes.

**B. First-correct-note start**
- Add an optional “Start when I play the first correct note” setting.
- When armed, keep the timeline stopped and listen for the first expected note within the active hand/loop scope.
- A wrong note must not start the timeline.
- The first correct note must be recorded exactly once and aligned to the first expected event. Define whether it is treated as an on-time trigger event or as a zero-offset start event; document and test the chosen rule.
- The system must not require a touch-screen button after arming.
- Show a clear “Ready — play the first note” state.
- Support MIDI, touch, QWERTY, and mouse input consistently.

**Acceptance criteria:**
1. Count-in visibly completes before the score timeline advances.
2. A user has enough time to place both hands before the first musical event.
3. First-correct-note mode starts only on a valid expected note; wrong notes do not start it.
4. The trigger note is neither dropped nor counted twice.
5. Loop ranges, hand filters, tempo changes, pause/resume, and session reset remain correct.
6. Hiding the browser tab during count-in or Flow cancels/pauses safely.
7. Automated tests cover state transitions and timing; manual testing covers a real tablet and external MIDI keyboard.

---

## 5. Product Capabilities: Implemented, Partial, and Future

Use the following as the initial status matrix. “Observed” means source evidence exists; it does not mean every edge case has been runtime verified.

| Capability | Initial status | Notes |
|---|---|---|
| Core React/TypeScript app | Observed | Existing app; preserve |
| Academy and lesson catalogue | Observed | Extensive lesson data and renderer |
| Exercise generators/evaluators | Observed | Multiple families and dedicated modules |
| Adaptive skill tracking/review | Observed | Rule-based learning and mastery infrastructure |
| Practice workspace | Observed | Wait and Tempo Flow modes |
| MIDI input | Observed | Browser/device support varies |
| Touch and QWERTY input | Observed | Existing input paths |
| Piano keyboard target highlights | Observed | Optional visual aid must have a reliable global and per-exercise off switch; no exercise may require it |
| Persistent mobile exercise dock | Not confirmed | Add as UX-02 |
| Global configurable shortcut/MIDI navigation | Not confirmed | Add as UX-02 |
| Tempo Flow count-in | Not confirmed | Add as UX-03 |
| First-correct-note Flow start | Not confirmed | Add as UX-03 |
| Local persistence and backup | Observed | Existing storage/backup modules |
| Offline PWA | Observed in configuration/tests | Fresh runtime verification required |
| Android Capacitor shell | Observed | Gradle build/device verification required |
| MIDI and MusicXML/MXL/ABC import | Observed in source | Verify format coverage and loss reporting |
| Universal Music Document | Not confirmed | Roadmap architecture target |
| PDF/scan OMR | Not confirmed | Future independent subsystem |
| Advanced notation systems | Partial / future | Existing notation features need capability audit |
| Multi-instrument profiles | Partial / future | Current product is piano-focused |
| User Sample Manager | Not confirmed | Future v1.1 extension |
| Instrument Creator / key mapping | Not confirmed | Future v1.1 extension |
| Clave Pack | Not confirmed | Future v1.1 extension |
| Classical ML model pipeline | Not confirmed | Do not confuse rule-based adaptation with ML |
| Audio performance analysis from microphone | Not confirmed | Current piano synthesis is not microphone analysis |
| Teacher Mode | Not confirmed | Future product scope |
| Mandatory backend/cloud account | Not present / prohibited | Keep local-first |

---

# PART II — CONSOLIDATED PRODUCT AND ARCHITECTURE ROADMAP

## 6. Non-Negotiable Product and Engineering Principles

1. **Extend the existing application.** No greenfield rewrite.
2. **Preserve learning continuity.** Do not casually change lesson IDs, exercise IDs, skill IDs, mastery rules, progression semantics, or persisted data shapes.
3. **Local-first by default.** Core practice, lessons, library, and user data must work without a mandatory backend or account.
4. **Deterministic first.** Prefer exact MIDI values, deterministic musical rules, and DSP over ML where they provide reliable answers.
5. **Classical ML only if justified.** No LLM, chatbot, or generative AI feature is part of the Clave product roadmap. AI Studio is a development environment, not a runtime dependency.
6. **Separate learning cues from assessment.** A visual hint must never silently change the expected answer or the assessment standard.
7. **Learner control over visual hints.** Keyboard target highlights are optional assistance, not a mandatory interface or prerequisite. Learners can disable them globally or per exercise, and exercises must remain fully usable without them.
8. **Mobile practice continuity.** Reduce the need to take hands off the instrument for routine navigation.
8. **Progressive disclosure.** Keep the default interface simple; advanced controls appear when requested.
9. **Small, reviewable changes.** One coherent task/PR at a time, with tests and rollback path.
10. **Evidence-based completion.** Never mark work complete solely because code was added or a test file exists.
11. **No silent data loss.** Preserve backward compatibility and provide safe migrations.
12. **No unapproved infrastructure expansion.** No required server, cloud database, analytics upload, or microphone capture.

---

## 7. Target Architecture

Clave should evolve toward a **modular monolith**, not microservices. Feature modules should have explicit responsibilities and public contracts while remaining in one application.

### 7.1 Logical layers

| Layer | Responsibility | Must not contain |
|---|---|---|
| App / Presentation | Routing, screens, layout, UI state, accessible interaction | Musical algorithms, direct persistence internals, format parsing |
| Application | Use cases and orchestration: start practice, evaluate attempt, import/export, advance exercise | React rendering details or browser-specific implementations |
| Domain | Music entities, exercise contracts, assessment rules, skill semantics | React, DOM, Capacitor, browser storage APIs |
| Infrastructure / Adapters | MIDI, audio, filesystem, IndexedDB/localStorage, parsers, platform APIs | Product policy and curriculum decisions |
| Feature modules | Academy, Practice, Review, Skills, Library, notation, import/export, etc. | Deep imports into another feature's internals |
| Shared | Small generic UI primitives and truly generic utilities | Business-logic dumping ground |

Dependency direction:

```text
Presentation -> Application -> Domain
Infrastructure -> implements interfaces defined inward
Feature modules -> public contracts / use cases / typed events
```

### 7.2 Suggested target repository shape

This is a target map, not an instruction to create empty directories or move everything immediately.

```text
src/
  app/                    # bootstrap, routing, composition root
  core/                   # cross-cutting contracts, events, settings
  domain/
    music/
    exercises/
    assessment/
    learning/
  modules/
    academy/
    practice/
    review/
    skills/
    library/
    sample-manager/
    instrument-creator/
    notation/
    music-import/
    music-export/
    omr/
    audio-analysis/
    machine-learning/
    teacher-mode/
  infrastructure/
    storage/
    midi/
    audio/
    filesystem/
    parsers/
    platform/
  shared/                 # small generic UI primitives and utilities
docs/
  ARCHITECTURE.md
  MODULES.md
  DATA_MODEL.md
  DEPENDENCIES.md
  DEVELOPMENT_RULES.md
  CURRENT_STATE.md
  ROADMAP.md
  decisions/
```

Only introduce a module when a real functional boundary and an implementable use case exist.

---

## 8. Prioritized Roadmap

### Phase 0 — Reproducible baseline and audit closure (P0)

**Goal:** establish the exact state of the supplied source before changing behavior.

Tasks:
- Install dependencies using the committed lockfile (`npm ci`).
- Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:build`, and `npm run test:browser`.
- Record exact versions, exit codes, failing tests, browser console errors, build output, and PWA precache result.
- Build the Android project using the repository's Java 21 instructions.
- Reproduce the three owner-reported UX issues on phone/tablet viewports.
- Record screen dimensions, orientation, browser/device, input method, and exact interaction sequence.
- Generate a fresh file inventory and LOC report.
- Identify circular dependencies, deep imports, duplicate logic, TODO/FIXME markers, and untested critical flows.
- Create `docs/CURRENT_STATE.md` with observed statuses: implemented, partial, missing, broken, unverified.

**Exit criteria:**
- Baseline verification report exists.
- All failures are classified as pre-existing, environment-specific, or newly introduced.
- No new implementation begins while critical baseline failures are untriaged.

### Phase 0.5 — Architecture boundaries and documentation (P0)

Tasks:
- Document current module boundaries and dependency graph.
- Define public APIs for high-change feature areas.
- Define storage ownership and domain contracts.
- Add architecture decision records for significant choices.
- Add automated checks against circular dependencies and prohibited deep imports where feasible.
- Create/update:
  - `ARCHITECTURE.md`
  - `MODULES.md`
  - `DATA_MODEL.md`
  - `DEPENDENCIES.md`
  - `DEVELOPMENT_RULES.md`
  - `CURRENT_STATE.md`
  - `ROADMAP.md`

**Exit criteria:** module ownership and dependency rules are documented and testable; no mass file moves are required to pass this phase.

### Phase 0.6 — Safe refactoring of high-risk large files (P0/P1)

Tasks:
- Start with the high-coupling practice session hook and app shell.
- Extract pure functions/types first, then application services/use cases, then UI subcomponents.
- Keep compatibility facades while consumers migrate.
- Add characterization tests before moving behavior.
- Refactor curriculum data by stable content partitions only after checking manifest references and IDs.
- Keep each change small enough to review and revert independently.

**Prohibited approaches:**
- One giant refactoring change.
- Mass renaming.
- Mechanical splitting by line count.
- Simultaneous architecture, data-model, and behavior changes.
- Deleting old code before all consumers and tests have migrated.

**Exit criteria:** behavior is equivalent unless a deliberate behavior change is specified; typecheck, lint, relevant tests, and build pass.

### Phase 1 — Practice UX and pedagogical control improvements (P0/P1)

This phase brings the owner's three immediate usability requests forward rather than leaving them behind broad platform expansion.

#### Work package 1A — Instructional keyboard-hint control (UX-01)

Implement:
- A persistent, user-controlled on/off preference for instructional target-key highlights.
- A visible per-exercise override, as well as a global setting.
- Ensure no lesson or exercise can force highlights on or require them for completion.
- Optional presentation presets may be provided, but the direct on/off control remains available.
- Separate controls for target highlights and note-name labels.
- Preserve active-key, wrong-note, and accessibility focus feedback independently of instructional highlights.
- Hiding pre-answer hints must not change exercise evaluation or scoring.

Tests:
- PianoKeyboard rendering states.
- Note recognition and staff-to-key tasks.
- Scales and beginner exercises that currently pass target MIDI sets.
- Preference persistence and backup round-trip.
- Regression tests proving identical scoring and skill evidence.

#### Work package 1B — Continuous Practice Mode (UX-02)

Implement:
- Mobile-first persistent practice dock.
- Previous / Next / Repeat / Pause controls where applicable.
- Completion state with immediate next action.
- Safe-area and viewport-aware positioning.
- Classic layout preference and feature flag.
- Configurable keyboard shortcuts.
- Configurable MIDI command mapping.
- Optional voice navigation only as a later, opt-in enhancement.

Tests:
- 320–430 px phone widths, common tablet widths, portrait and landscape.
- Touch target sizing and keyboard visibility.
- Ten-exercise continuous flow without page-level scrolling to locate controls.
- No duplicate/missing attempt records during advance/repeat.
- Keyboard and MIDI shortcut collision tests.

#### Work package 1C — Tempo Flow count-in and first-note start (UX-03)

Implement:
- Count-in configuration: off / 3 seconds / one measure.
- Visible countdown and optional metronome count-in.
- “Armed — play the first correct note” mode.
- Explicit Flow lifecycle state machine: stopped, armed, counting-in, running, paused, completed.
- Correct handling of reset, loop changes, hand filters, visibility changes, and piece changes.

Tests:
- State transition tests.
- Fake-clock timing tests.
- First-correct-note alignment and no-double-record tests.
- Wrong-note does not start Flow.
- Pause/resume and hidden-tab behavior.
- MIDI, touch, QWERTY, and mouse parity.

**Exit criteria for Phase 1:** all three owner-reported issues have reproducible acceptance tests and pass browser/device QA without changing learning scores or losing existing user data.

### Phase 2 — Canonical music data model (P1)

Design a versioned Universal Music Document only after mapping existing `Piece`, `Note`, lesson, exercise, and import/export consumers.

Target concepts:
- Work / piece
- Movements and sections
- Measures, voices, parts, and events
- Pitch, duration, onset, tempo, meter, key signature
- Dynamics, articulation, lyrics, text directions
- Instrument and transposition metadata
- Notation representation separated from semantic musical events
- Stable IDs and schema version
- Provenance: imported, manually entered, generated, or recognized
- Confidence/uncertainty for automatically recognized elements

Migration rules:
- Add adapters from existing models.
- Preserve old saved documents.
- Migrate incrementally and atomically.
- Keep rollback or recovery for failed migrations.
- Do not force all existing features to adopt the new model in one release.

**Exit criteria:** old and new documents open safely; one semantic piece can be rendered in supported views without notation changes altering musical meaning.

### Phase 3 — Formats, import/export, and Library (P1)

Prioritize existing formats before adding many new ones.

Tasks:
- Audit MIDI support: tempo maps, time signatures, tracks, channels, programs, sustain, velocity, PPQ, and repeated sections.
- Audit MusicXML/MXL support: parts, transposing instruments, tuplets, ties, slurs, dynamics, articulations, lyrics, and voices.
- Audit ABC support: headers, voices, ornaments, key signatures, and repeats.
- Audit CSV/JSON import behavior and safety.
- Add explicit import preview and loss/warning report.
- Reject oversized, malformed, or unsafe archives.
- Add round-trip fixtures and property-based tests where practical.
- Improve Library collections, tags, favorites, recent items, filters, duplicate/version handling, backup, and restore.
- Add MEI only after a clear use case and parser/licensing review.
- Investigate MSCX/MSCZ and Guitar Pro formats only after evaluating parser quality and licenses.

Potential exports:
- MusicXML/MXL
- MIDI
- CSV/JSON analytics
- PDF after score layout/print stability
- Audio only after synth, quality, and licensing decisions

**Exit criteria:** users can understand what was imported, what could not be preserved, and safely export supported data.

### Phase 4 — Notation and instrument profiles (P1/P2)

Tasks:
- Separate internal pitch and enharmonic spelling from displayed note names.
- Support letter names, localized note names, fixed Do, movable Do, and German B/H conventions.
- Consider Nashville Number System and Roman numeral analysis.
- Add guitar/bass tablature only with instrument-aware models.
- Create instrument profiles with range, transposition, tuning, strings/keys, input mode, and notation.
- Extend from piano/MIDI keyboard only when the data model and rendering model support it.
- Add score editing incrementally: select, copy, paste, delete, undo/redo, transpose, loop, comments, and markers.
- Keep read-only score viewing as the default.

**Exit criteria:** notation selection changes representation, not semantic pitch or performance evaluation.

### Phase 5 — Sample Manager and Instrument Creator (P1/P2)

This extends the existing roadmap v1.1. It is not confirmed as implemented in the supplied source.

Features:
- Local Sample Manager: import, preview, rename, delete, validate, and organize user samples.
- Instrument Creator: map samples to notes/ranges, root note, key range, gain, pan, transpose, loop points, and ADSR.
- Velocity layers with configurable thresholds and optional crossfade.
- Local Sample Library with categories, tags, favorites, and backup/restore.
- MIDI note-on/note-off and sustain integration with the practice engine.
- Sample package format such as `.clavepack` (ZIP container) with `manifest.json`, `samples/`, `mapping.json`, license metadata, version, and checksums.

Security:
- Validate archive size, file count, paths, media types, and checksums.
- Prevent path traversal and extraction outside app storage.
- Never execute scripts or code from a sample package.
- Preserve original files until import verification succeeds.
- Retain license/source information; do not assume user-imported audio is redistributable.

Infrastructure:
- Import and use files locally without a server.
- Optional static HTTPS package index may be considered later, but must not become a dependency.
- No account, server-side database, or mandatory sync.

### Phase 6 — OMR for PDF and image scores (P2)

A separate subsystem, not a small importer patch.

Pipeline:
- Accept PDF, PNG, JPEG, TIFF.
- Inspect page count, resolution, orientation, and image quality.
- Distinguish text/vector PDFs from scanned-image PDFs.
- Deskew, denoise, normalize contrast, detect page boundaries.
- Detect staves, clefs, barlines, systems, notes, rests, accidentals, dots, ties, slurs, dynamics, meter, and tempo.
- Reconstruct voices, measures, durations, pitch, and tonal context.
- Convert into the canonical music model and MusicXML.
- Benchmark candidate engines and licenses.

Correction UI is mandatory:
- Original page beside recognized notation.
- Confidence display.
- Manual correction of note, duration, clef, accidental, voice, and barline.
- Playback of recognized fragments.
- Re-recognition of a selected region.
- Link recognized events to original page coordinates.

Start with clean, monophonic scans and simple piano notation. Do not promise perfect recognition of arbitrary PDFs.

### Phase 7 — Internationalization and accessibility (P1/P2, continuous)

Tasks:
- Move UI strings into locale catalogs.
- Support plural rules, date/number formatting, and fallback.
- Initial locales: en, ru, ro, uk, de, es, fr, it, pt, pl.
- Prepare architecture for zh, ja, ko, and RTL languages.
- Localize import errors, help, prompts, and accessibility labels.
- Keep UI language independent from note naming and notation system.
- Target WCAG 2.2 AA.
- Keyboard navigation, visible focus, semantic labels, screen-reader support, scalable notation/UI, high contrast, and non-color-only feedback.
- Provide visual/audio/tactile alternatives where practical.

### Phase 8 — Classical ML (P2/P3; only after sufficient data)

Strict boundary:
- Classical statistical and machine-learning models only.
- No LLMs, chatbots, or generative AI in the product.
- ML does not replace MIDI facts, deterministic rules, or DSP.

First build a trustworthy data pipeline:
- Define attempt schema and expected/actual events.
- Extract features at note, measure, attempt, and skill levels.
- Label pitch, rhythm, timing, missed/extra note, duration, sequence, coordination, and uncertainty.
- Create human annotation and agreement checks.
- Version features, datasets, and models.
- Split train/test by users and time to prevent leakage.
- Keep data local by default; sharing must be explicit opt-in.

Candidate models:
- Bayesian Knowledge Tracing / logistic regression for skill mastery.
- Rules + Random Forest / Gradient Boosting for error classification.
- Logistic Regression / Random Forest / CatBoost for success prediction.
- Bayesian optimization for adaptive difficulty; contextual bandits only after sufficient action/outcome logs.
- Regression and robust statistics for rhythmic stability.
- K-Means/GMM/hierarchical clustering for exploratory learning patterns.

Rules:
- Never use ML to guess a MIDI note or velocity already provided exactly by the input device.
- Compare every model with a simple baseline.
- Deploy only with measurable improvement.
- Expose confidence and deterministic fallback behavior.
- Evaluate macro-F1, precision/recall, calibration, ROC-AUC/PR-AUC, Brier score, and user-level generalization.

### Phase 9 — Audio analysis and ear training (P2/P3)

Separate DSP from ML:
- Microphone/device calibration and noise assessment.
- Onset and tempo detection for suitable monophonic/simple signals.
- Pitch estimation and cents deviation only where signal quality supports it.
- Score-performance alignment (e.g. DTW) where validated.
- Duration, pulse stability, dynamics, and evenness.
- Separate confidence for pitch, rhythm, phrasing, and overall stability.
- Mark unreliable regions caused by noise, polyphony, or weak input.
- Start with monophonic instruments and simple rhythm tasks. Polyphonic piano audio is a separate research challenge.

Learning extensions:
- Ear training: intervals, chords, modes, functions, progressions.
- Rhythm and melodic dictation.
- Sight-reading with configurable range, rhythm, clefs, and speed.
- Harmony and cadence work.
- Multi-clef and transposing-instrument reading.
- Hand coordination and polyphonic reading.
- Personal practice plans linked to stable Skill IDs.

### Phase 10 — Teacher Mode (P3)

Future scope:
- Teacher workspace, groups, assignments, goals, deadlines, and comments.
- Progress and attempt history by skill.
- Comments attached to measure/note.
- Student/group report export.
- Explicit roles and minimum access rights.
- Transparent visibility of what the teacher can see.
- No mandatory cloud sync for basic practice.

### Phase 11 — Performance, QA, release, and platform support (P0 continuous)

Tasks:
- Profile large-score and keyboard rendering.
- Lazy-load heavy documents and virtualize where useful.
- Test phone, tablet, desktop, and orientation changes.
- Verify PWA offline cache, local documents, restore, and conflict handling.
- MIDI setup wizard and diagnostics.
- Maintain real and synthetic import fixtures.
- Test long translations, RTL, screen readers, and keyboard navigation.
- Test with beginners, experienced musicians, teachers, and assistive-technology users.
- Use feature flags for OMR, audio analysis, ML recommendations, Teacher Mode, and redesigned practice UI.
- Document format limitations, licenses, privacy, backup, and restore.

---

## 9. Release Sequence and Priorities

| Release | Priority | Scope | Exit condition |
|---|---|---|---|
| R0 — Baseline | P0 | Reproducible audit, test/build/browser/Android baseline | Known current state and classified failures |
| R0.5 — Boundaries | P0 | Architecture docs, module contracts, dependency rules | Boundaries documented and enforceable |
| R0.6 — Refactor | P0/P1 | Incremental extraction of high-risk files | Behavior preserved; verification green |
| R1 — Practice UX | P0/P1 | Highlight modes, mobile continuous practice, Flow start improvements | Owner-reported pain points resolved and device-tested |
| R2 — Core Data | P1 | Canonical music model, schema versioning, adapters | Existing data remains compatible |
| R3 — Library & Formats | P1 | Import/export, preview, loss reporting, collections | Safe exchange of supported music data |
| R4 — Access & Notation | P1/P2 | i18n, accessibility, notation and instrument profiles | Core flows accessible and localized |
| R5 — Samples | P1/P2 | Sample Manager, Instrument Creator, Clave Pack | Local sample workflow works without server |
| R6 — OMR | P2 | PDF/image MVP, confidence, correction | Scans produce editable, reviewable notation |
| R7 — Classical ML | P2/P3 | Data pipeline, BKT, error classifier, prediction | Models outperform baseline on held-out users |
| R8 — Audio & Learning | P2/P3 | DSP, alignment, ear training, dictation | Reliable in explicitly limited scenarios |
| R9 — Teacher & Scale | P3 | Teacher Mode, collaboration, optimization | Pilot workflows validated |

Do not start expensive future phases while P0 stability or Phase 1 practice UX is failing.

---

## 10. Cross-Cutting Quality Requirements

### 10.1 Testing

Required test layers:
- Unit tests for musical pitch, duration, meter, key signature, transposition, and timeline math.
- Golden fixtures for every supported import/export format.
- Property-based and round-trip tests for parsers/serializers where practical.
- E2E: open material → practice → review → progress → backup/export.
- MIDI lifecycle and latency regression tests.
- Audio/notation synchronization tests.
- Mobile viewport and touch-navigation tests.
- Accessibility, locale, RTL, keyboard, and screen-reader tests.
- Storage migration, quota, backup, and rollback tests.
- Feature-flag on/off tests for major optional subsystems.

### 10.2 Privacy and security

- Local-first by default.
- No silent upload of practice, audio, or learning data.
- Explicit opt-in for any dataset contribution.
- Minimize stored personal data.
- Provide user-controlled export and deletion.
- Validate all imported archives and file paths.
- Do not execute imported content.
- Retain license/source metadata for audio samples.
- Keep app functional when optional remote catalogs are unavailable.

### 10.3 Observability

- Log import/playback errors without logging private document contents by default.
- Track performance metrics by app version.
- Capture browser/device class for reproducible bug reports where consent and privacy policy allow.
- Ensure optional subsystems can be disabled without breaking basic practice.

### 10.4 Success metrics

| Area | Metrics |
|---|---|
| Reliability | Crash-free sessions, import errors, recovery success, regressions |
| Practice | Time to start, completed sessions, repeat practice, MIDI latency |
| Mobile UX | Exercise advances without page scroll, accidental taps, time hands-off-keyboard |
| Sight-reading | Performance with hints disabled, transfer to unfamiliar material |
| Learning | Accuracy, rhythmic stability, retention, transfer |
| OMR | Symbol-level accuracy, correction rate, correction time |
| ML | Macro-F1, Brier score, calibration, lift over baseline, new-user stability |
| Accessibility | Keyboard/screen-reader task success, contrast, localization errors |
| Product | Return to practice, Library usage, successful import |

Do not optimize learning solely for the percentage of correct notes. Account for difficulty, tempo, quality of execution, and retention over time.

---

# PART III — GOOGLE AI STUDIO IMPLEMENTATION HANDOFF

## 11. How to Use This Document in Google AI Studio

This file is designed to be attached or pasted into a Google AI Studio coding session alongside the **current source ZIP/repository**.

The AI coding agent must treat:
- The source repository as the authority for current implementation.
- This roadmap as the product intent, target architecture, and acceptance criteria.
- Existing tests and persisted data contracts as constraints.
- Historical reports inside `docs/` as context only, unless verified against the current source.

Do not ask the agent to implement every phase in one response. Use this document as the master plan and execute one work package at a time.

### 11.1 Initial instruction to the AI coding agent

Use the following instruction as the opening task when starting a new AI Studio session:

> You are working on the existing Clave Piano Practice Studio repository. Read this roadmap fully before making changes. The supplied repository is the source of truth for current behavior; this roadmap defines intended product direction and acceptance criteria.
>
> Do not rebuild the application, replace the curriculum, rewrite the learning architecture, or perform a big-bang refactor. Preserve existing lesson IDs, exercise IDs, skill IDs, learner history, storage compatibility, and working user flows.
>
> Begin with a read-only repository audit. Confirm the actual package scripts, architecture, relevant source files, tests, and current behavior. Identify whether the requested feature already exists fully, partially, or not at all. Do not duplicate existing functionality.
>
> Do not edit files until you have reported the proposed minimal change set, affected modules, risks, test plan, and acceptance criteria. Then implement only the explicitly selected work package. Do not expand the task into unrelated cleanup.
>
> Before and after the change, run the relevant tests. Run `npm run verify` when the environment supports it. If a command cannot run, report the exact command, reason, and unverified scope; never claim it passed.
>
> Keep the app local-first. Do not add a required backend, account, cloud database, telemetry upload, LLM, chatbot, or generative AI runtime feature.
>
> After implementation, report changed files, behavior changes, storage/schema impact, tests and actual results, manual QA still required, known risks, and documentation updated.

### 11.2 Context loading strategy

Do not ask the coding agent to reason about the entire repository for every task. Use three context levels:

**Level 1 — Project brief**
- This roadmap
- `README.md`
- `docs/CURRENT_STATE.md`
- `docs/ARCHITECTURE.md`
- `package.json`
- `tsconfig.json`
- `vite.config.ts`

**Level 2 — Module brief**
- Relevant module README/contract
- Public entry points
- Direct dependencies
- Relevant domain types
- Relevant tests

**Level 3 — Task context**
- Exact task
- Minimum required files
- Acceptance criteria
- Explicitly out-of-scope areas
- Verification commands

The agent should inspect imports and consumers before editing a file. It must not infer module boundaries from filenames alone.

---

## 12. Standard Work Package Template

Use this template for each implementation task:

```markdown
# Task: [Short, specific title]

## Objective
[One observable user or engineering outcome.]

## Current-state investigation
1. Inspect the relevant implementation and tests.
2. Confirm whether the capability already exists.
3. Trace the complete data/control flow.
4. List exact file paths and relevant exported symbols.
5. Reproduce the issue or demonstrate the gap.

## Scope
### In scope
- [Explicit items]

### Out of scope
- [Explicit exclusions]
- No unrelated refactoring.
- No broad redesign unless this task explicitly requires it.

## Constraints
- Preserve lesson, exercise, and skill IDs.
- Preserve persisted data compatibility.
- Preserve MIDI/touch/QWERTY behavior.
- Keep local-first operation.
- Do not introduce mandatory backend services.
- Follow the existing React/TypeScript/Vite/Capacitor stack.
- Preserve AI Studio HMR behavior in `vite.config.ts`.

## Implementation plan
1. [Small step]
2. [Small step]
3. [Small step]

## Acceptance criteria
- [Observable criterion]
- [Regression criterion]
- [Accessibility criterion where relevant]

## Tests
- Unit:
- Integration:
- Browser:
- Device/manual:

## Verification
Run the relevant checks and report actual output:
- `npm run typecheck`
- `npm run lint`
- `npm run test:unit`
- `npm run test:build`
- `npm run test:browser`
- `npm run verify` when feasible

## Final report
- Changed files:
- Behavior changed:
- Data/schema impact:
- Tests executed and results:
- Tests not executable and why:
- Manual QA still required:
- Risks / follow-up:
- Documentation updated:
```

---

## 13. Recommended First AI Studio Tasks

Implement in this order. Do not combine them into one oversized task.

### Task 1 — Reproduce and specify the three UX issues (read-only)

Ask the agent to:
- Trace the current keyboard target-highlight flow from exercise payload to `PianoKeyboard`.
- Trace exercise completion and next/previous navigation for each exercise family.
- Trace the Flow start state machine from the UI button through `usePracticeSession`.
- Identify all relevant tests.
- Reproduce each issue at phone/tablet viewport sizes if browser tools are available.
- Return a minimal technical design and test plan.

No code changes in Task 1.

### Task 2 — Implement instructional highlight preferences

Use UX-01 requirements and acceptance criteria above. Keep the change focused on visual hint policy and settings. Do not change exercise answers or mastery scoring.

### Task 3 — Implement mobile Continuous Practice Mode

Use UX-02 requirements. Add a feature flag or persisted layout preference so the classic layout remains available. Implement touch navigation first; add keyboard and MIDI mappings with collision safeguards. Voice navigation is not part of this task.

### Task 4 — Implement Tempo Flow count-in and first-note start

Use UX-03 requirements. Treat Flow as an explicit state machine. Do not patch around the existing `isPlayingFlow` guard without designing how the arming state captures and records the first valid note.

### Task 5 — Refactor high-risk modules incrementally

Begin with `usePracticeSession.ts` only after its behavior is protected by tests. One extraction per task. Preserve its public hook contract until all consumers are migrated.

---

## 14. Required Engineering Rules for AI-Generated Changes

1. **Inspect before editing.** Read the complete relevant functions and their consumers.
2. **No speculative rewrites.** Make the smallest coherent change.
3. **No hidden behavior changes.** Explicitly list any change to scoring, progression, storage, timing, or navigation.
4. **No ID churn.** Preserve lesson/exercise/skill identifiers unless a migration is explicitly approved.
5. **No schema breakage.** Add versioned migrations and backward-compatibility tests for persisted data changes.
6. **No test weakening.** Do not delete, skip, loosen, or rewrite a failing test merely to make a task pass. Investigate the mismatch.
7. **No false verification claims.** Distinguish tests run from tests added and tests not run.
8. **No uncontrolled dependency additions.** Explain why a new package is necessary and assess bundle size, license, maintenance, and platform compatibility.
9. **No deep imports across feature boundaries.** Use documented public APIs.
10. **No circular dependencies.**
11. **No business logic in JSX when a domain/application function is appropriate.**
12. **No browser/device assumptions.** Feature-detect Web MIDI, audio, storage, and platform capabilities.
13. **No microphone permission unless explicitly required by a selected feature.**
14. **No remote dependency for core practice.**
15. **No unrelated formatting churn.**
16. **Update docs and tests with behavior changes.**
17. **Preserve accessibility.** Labels, focus, keyboard navigation, contrast, reduced motion, and screen-reader announcements must be considered.
18. **Keep the AI Studio environment stable.** Do not remove or casually alter `DISABLE_HMR` handling in `vite.config.ts`.

---

## 15. Definition of Done

A task is complete only when all applicable conditions are met:

- The requested behavior is implemented and manually understandable.
- Existing behavior is preserved except for explicitly approved changes.
- Relevant unit/integration/browser tests are added or updated.
- Typecheck, lint, relevant tests, and production build pass where executable.
- Any unavailable verification is clearly identified.
- No new circular dependency or prohibited deep import is introduced.
- Storage migrations are backward compatible and tested.
- Accessibility and responsive behavior are checked.
- Feature flags or rollback paths exist for high-risk UX changes.
- `CURRENT_STATE.md`, module documentation, changelog, or ADRs are updated as appropriate.
- The final report lists exact changed files and actual test results.

### Progress metrics

Measure architectural and product progress by:
- Critical user-flow regression rate
- Number of modules with documented public contracts
- Circular dependency count
- Prohibited deep-import count
- Critical-path test coverage
- Number of mixed-responsibility modules
- Time required to understand/change a module
- Mobile exercise-advance success without scrolling
- Time between Flow start action and first playable event
- Sight-reading performance with instructional hints disabled

Do not use “number of lines removed” as a success metric.

---

# PART IV — AUDIT CONCLUSIONS AND OPEN QUESTIONS

## 16. Highest-Priority Findings

| Priority | Finding | Required action |
|---|---|---|
| P0 | Fresh verification has not been executed against this exact archive in this audit environment | Run the complete verification pipeline in AI Studio/local environment |
| P0 | Practice session orchestration is a high-risk central dependency | Add/confirm characterization tests before modifying Flow behavior |
| P1 | Target keyboard highlights are present, but a unified pedagogical opt-out is not confirmed | Implement Guided/Standard/Sight-reading Challenge hint policy |
| P1 | Mobile practice controls are not established as a persistent continuous-practice workflow | Implement dock, next/previous/repeat, and classic-layout rollback |
| P1 | Tempo Flow starts immediately from a control; no count-in/first-note arming was found | Implement count-in and first-correct-note start state machine |
| P1 | Large files and mixed responsibilities remain | Refactor incrementally with compatibility facades |
| P1 | Existing architecture is not yet fully aligned with the modular-monolith target | Document and enforce boundaries over time |
| P2 | Canonical Universal Music Document is not confirmed | Design compatibility-first data model |
| P2 | PDF/scan OMR is not confirmed | Separate OMR pipeline with confidence and correction UI |
| P2 | Sample Manager/Instrument Creator/Clave Pack are not confirmed | Add after audio-engine, licensing, and storage design |
| P2/P3 | Classical ML pipeline is not confirmed | Build only after high-quality labeled data exists |
| P3 | Teacher Mode is not confirmed | Defer until core data/privacy contracts mature |

## 17. Items Requiring Runtime or Human Verification

Static source review cannot conclusively answer the following:

- Does every current lesson and exercise render correctly at phone and tablet sizes?
- Which exact exercise families currently expose a Next action, and which do not?
- Does any existing settings surface already partially persist a keyboard-hint preference outside the inspected call paths?
- Does Tempo Flow behave identically across touch, QWERTY, and physical MIDI under real device timing?
- Is the current PWA cache reliable after a clean install and offline reload on supported browsers?
- Does the Android Capacitor build install and behave correctly on a physical Android device?
- Does a physical sustain pedal work with the tested keyboard, polarity, browser, and OS?
- Are all import formats robust against malformed and unusual real-world files?
- Are there runtime accessibility issues not detectable from JSX and automated tests?

Record each as **unverified** until directly tested.

## 18. Final Architectural Recommendation

Continue Clave as a **local-first modular monolith**. Stabilize the current implementation, protect existing learning behavior, and improve the actual practice experience before expanding into expensive platform capabilities.

The immediate sequence should be:

1. Establish a fresh, reproducible verification baseline.
2. Implement the three owner-requested practice UX improvements with regression coverage.
3. Refactor high-risk files in small, behavior-preserving steps.
4. Define stable domain and module contracts.
5. Introduce the canonical music model and strengthen formats/library.
6. Add notation, instrument profiles, samples, and OMR in separate stages.
7. Consider classical ML only after trustworthy data and baselines exist.
8. Add audio analysis and Teacher Mode only when their reliability, privacy, and product value are demonstrated.

**The first implementation target is Phase 1 — Practice UX and pedagogical control improvements.** It addresses concrete friction in the current product, has identifiable source entry points, can be tested without introducing backend infrastructure, and should produce immediate value for daily practice.

---

**End of document — Clave Full Audit and Consolidated Roadmap v3.0**
