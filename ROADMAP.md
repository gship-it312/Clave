# Clave Roadmap

This roadmap tracks execution order derived from `docs/CLAVE_Full_Audit_and_Roadmap_v3_EN_01255909.md`.

## Completed
- **Phase 0 — Baseline & Verification:** Reproducible build, typecheck, lint, unit/SSR, PWA precache, and headless Chromium offline verification green.
- **Phase 0.5 — Architecture Boundaries & Docs:** Root architecture/module/data/dependency/rules/state docs plus automated layer, deep-import, `localStorage`, and runtime-cycle regression checks.
- **Phase 0.6 — Incremental Large-File Refactoring:** Extracted pure helpers, UI subcomponents, validators, graph edges, catalog data, tracker normalizers, and partitioned curriculum data files behind stable facades with characterization tests and SHA-256 proofs.
- **Phase 1 — Practice UX (UX-01, UX-02, UX-03):** Optional instructional key highlights, Continuous Practice dock with shortcuts/MIDI mapping, and Flow count-in / first-correct-note start state machine.

## Next Up

### Phase 2 — Canonical Music Data Model (P1) — Core Foundation Implemented
- [x] Mapped `Piece`/`NoteEvent` consumers across importers, storage normalizers, engine, and composition intelligence.
- [x] Implemented versioned Universal Music Document v1 (`src/musicModel/`): movements, sections, measures, parts/voices, enharmonic spelling, tempo/meter/key/repeat maps, dynamics/hairpins/articulations/ties/slurs/lyrics, instrument/transposition metadata, separated display hints, and element provenance/confidence.
- [x] Added lossless bidirectional adapters, structural/semantic validator, rollback-safe migrator, semantic fingerprint (`umd1_*`), and unit tests verifying round-trips across all 17 built-in repertoire pieces and 61 lesson drills with zero `localStorage` schema breaking changes.
- [ ] Incrementally adopt `UniversalMusicDocument` in score importers/exporters (Phase 3), notation/instrument-profile renderers (Phase 4), and optional persisted document envelopes.
- **Exit criteria:** old and new documents open safely; one semantic piece renders consistently across views without notation choices altering musical pitch or scoring.

### Phase 3 — Formats, Import/Export & Library (P1) — Implemented
- [x] Audited MIDI, MusicXML/MXL, ABC, CSV/TSV, and JSON importers; fixed MIDI track-0 title retention bug and added canonical Universal Music Document v1 JSON import support.
- [x] Added structured import preview with loss/warning reports (`src/utils/importers/importReport.ts`) surfaced inside the Repertoire Library import dialog.
- [x] Added MusicXML 3.1, Standard MIDI (SMF Format 1), and Universal Music Document JSON exporters (`src/utils/exporters/`) plus Library export buttons (`XML`, `MIDI`, `CSV`, `JSON`) and binary download support.
- [x] Added round-trip tests (MusicXML, MIDI, UMD JSON) and unsafe `.mxl` path-traversal rejection tests (`tests/learning-phase3-formats.test.ts`).
- [x] Added persisted Library favorites, recently played order, tags, collections, content-fingerprint duplicate badges, and full backup/restore integration (`clave_library_metadata_v1`, `tests/learning-phase3-library.test.ts`). (PDF export deferred until print score layout stabilizes in Phase 4.)

### Phase 4 — Notation & Instrument Profiles (P1/P2) — Implemented
- [x] Separated internal pitch & enharmonic spelling from display conventions (`src/musicModel/notationConventions.ts`): English letters, localized names (`de`/`fr`/`es`/`it`/`pt`), fixed Do, movable Do, German B/H, scale degree, Nashville, and major/minor Roman numerals without mutating semantic pitch or fingerprint.
- [x] Added 13 instrument profiles (`src/musicModel/instrumentProfiles.ts`) covering playable ranges, written/sounding transposition, tuning, input modes, and fretted tablature position calculation.
- [x] Added read-only-first immutable incremental score editor (`src/musicModel/scoreEditor.ts`) with selection, copy/paste, delete, transpose, undo/redo, loop range, comments, and markers surfaced via the Repertoire Library `Score` inspector (`src/components/NotationScoreInspector.tsx`) saving edited copies safely.

### Phase 5 — Sample Manager and Instrument Creator (P1/P2) — Implemented
- [x] Added local Sample Manager (`src/audio/sampleBlobStore.ts`, `src/storage/sampleLibraryStore.ts`, `src/components/SampleManagerPanel.tsx`) with IndexedDB binary storage, audio validation, root-note detection, SHA-256 checksums, license/source attribution, rename, delete, categories, tags, favorites, preview, and backup integration (`clave_sample_library_v1`).
- [x] Added Instrument Creator & `PianoSynthEngine` routing for key ranges, velocity layers with crossfade gain, pan, transpose, fine-tune, loop points, ADSR envelopes, MIDI note-on/note-off, sustain pedal, and Practice playback (hydrating active custom instrument on boot).
- [x] Added safe `.clavepack` ZIP container export/import (`src/audio/clavePack.ts`) enforcing path-traversal rejection, script/executable blocking, archive/entry/count limits, MIME/magic-byte validation, and SHA-256 checksum verification (`tests/learning-phase5-samples.test.ts`).

### Phase 6 — OMR for PDF and image scores (P2) — Implemented
- [x] Built separate pure local OMR subsystem (`src/omr/`): PNG/JPEG/TIFF/PDF binary inspector (distinguishing vector/text vs scanned-image PDFs), contrast/denoise/Otsu/skew/bounds preprocessing, clean monophonic 5-line staff/barline/notehead recognizer (treble & bass clefs with page-coordinate links), region re-recognition, and honest engine/license benchmark catalog.
- [x] Added mandatory side-by-side Correction UI (`src/components/OmrImportModal.tsx`) launched from **Library → Scan / OMR**: original page overlay with clickable bounding boxes, per-event confidence, manual edits (pitch, duration, rest/note, accidental, voice, measure), fragment playback, region re-recognition, MusicXML 3.1 export, and `UniversalMusicDocument` v1 conversion with `source: 'recognized'` provenance (`tests/learning-phase6-omr.test.ts`).

### Phase 7 — Internationalization and Accessibility (P1/P2) — Implemented
- [x] Added pure React-free `src/i18n/` subsystem with 10 complete locale catalogs (`en`, `ru`, `ro`, `uk`, `de`, `es`, `fr`, `it`, `pt`, `pl`), fallback resolution, `Intl.PluralRules` (including Slavic 1/2–4/5+ rules), `Intl.DateTimeFormat`, `Intl.NumberFormat`, and RTL/CJK metadata (`zh`, `ja`, `ko`, `ar`, `he`).
- [x] Kept UI language strictly independent from musical note-naming conventions (`src/musicModel/notationConventions.ts`).
- [x] Added persisted WCAG 2.2 AA **Display** modal (`src/components/DisplaySettingsPopover.tsx`, `clave_ui_accessibility_v1`): scalable UI/notation text (`100%`, `112%`, `125%`), high-contrast mode with reinforced focus rings, non-color feedback symbols (`✓`, `◀`, `▶`, `×`), tactile vibration cues, and localized navigation/accessibility labels (`tests/learning-phase7-i18n-a11y.test.ts`).

### Phase 8 — Classical ML (P2/P3) — Implemented
- [x] Built pure React-free local `src/ml/` subsystem with versioned dataset/feature/model schemas (`ML_DATASET_SCHEMA_VERSION = 1`, `ML_FEATURE_SCHEMA_VERSION = 1`, `ML_MODEL_VERSION = 1`), zero LLMs/generative AI/cloud uploads, and deterministic rules kept authoritative.
- [x] Added leakage-free chronological dataset builder (`buildAttemptDataset`), canonical error-label mapping, Cohen's kappa inter-rater agreement, user-and-time train/test splitting, and explicit opt-in JSON export gate (`exportOptInDatasetJson`).
- [x] Added Bayesian Knowledge Tracing (`summarizeBktBySkill`), L2 logistic regression vs constant-prior baseline promotion gate (`ML_MIN_ATTEMPTS_FOR_EVALUATION = 20`), Brier/ROC-AUC/PR-AUC/Macro-F1/calibration metrics, outlier-resistant timing stats (median, MAD, IQR, trimmed mean, OLS drift slope), deterministic K-Means clustering, and Beta-posterior adaptive difficulty recommendation (`tests/learning-phase8-ml.test.ts`).
- [x] Surfaced local analytics & opt-in export inside `MetricsDashboard` via `StatisticalAnalyticsSection`.

### Phase 9 — Audio Analysis (DSP) & Ear Training (P2/P3) — Implemented
- [x] Built separate pure React-free local `src/audioAnalysis/` subsystem (`types`, `dsp`, `earTraining`, `index`), strictly separated from `src/ml/`, with zero cloud audio upload.
- [x] Added noise-floor calibration (`calibrateNoiseFloor`), YIN monophonic pitch estimation with parabolic interpolation and strict RMS/SNR/clarity gating (`estimateMonophonicPitch`), polyphony/weak/noise/silence quality classification, energy-flux onset/tempo detection (`detectOnsetsAndTempo`), DTW score-performance alignment (`alignScoreDtw`), and separate pitch/rhythm/phrasing/stability confidence reporting (`analyzeMonophonicPerformance`).
- [x] Added deterministic ear-training & dictation generator/evaluator (`interval`, `chord`, `mode`, `cadence`, `rhythm-dictation`, `melodic-dictation`) linked to stable Skill IDs plus optional monophonic mic pitch matching (`evaluateMicPitchMatch`).
- [x] Surfaced live local tuner, calibration, confidence breakdown, and ear-training lab via `src/components/MicrophoneAnalysisPanel.tsx` in `MidiSetupPanel` (`tests/learning-phase9-audio-analysis.test.ts`).

### Phase 10 — Teacher Mode (P3) — Implemented
- [x] Built pure React-free local `src/teacher/` subsystem (`types`, `permissions`, `workspace`, `index`) and `clave_teacher_workspace_v1` store with zero mandatory cloud sync for basic practice.
- [x] Added least-privilege RBAC roles (`owner`, `teacher`, `assistant`, `student`, `observer`), groups, students, assignments/goals/deadlines, and comments attached to specific piece measures/notes.
- [x] Added transparent visibility toggles controlling exactly what a teacher can see (skill summaries, attempts, timing stats, session totals, comments) enforced inside student/group reports.
- [x] Added formula-safe CSV and JSON report exports surfaced inside `MetricsDashboard` via `src/components/TeacherModePanel.tsx` (`tests/learning-phase10-teacher.test.ts`).
