# Clave — Source Code Technical Audit

**Working report, updated as issues are discovered**  
**Updated:** December 20, 2026  
**Source:** `clave (35).zip`, extracted project directory `clave_audit`  
**Method:** Static review of code and tests. Build, typecheck, and full test runs have not yet been performed because `node_modules` is missing.

## Important clarification about MIDI and the pedal

The application owner confirmed that the MIDI keyboard and physical pedal have long been tested on real hardware and are working. Therefore, hardware functionality is not considered a defect. The finding below concerns outdated labeling in the UI/metadata, not the MIDI implementation.

## Summary

| ID | Priority | Area | Status |
|---|---|---|---|
| CL-001 | P2 | Deleting the active piece / persisting selection | Confirmed by code review |
| CL-002 | P2* | JSON backup does not include binary audio samples | Confirmed; risk depends on what the UI promises about backups |
| CL-003 | P2 | Replace import may leave orphaned blobs in IndexedDB | Confirmed by code review |
| CL-004 | P3 | UI still reports CC64 verification as pending | Confirmed; hardware testing has already been performed by the owner |
| CL-007 | P2 | Polyphonic evaluator reports 100% rhythmic independence with no data | Confirmed by review of the evaluator and UI |
| CL-009 | P1/P2 | `.clavepack` import does not limit total decompressed size | Confirmed by static review |
| CL-010 | P2 | `.clavepack` export may create colliding sample paths | Confirmed by static review |
| CL-011 | P2 | `.clavepack` import overwrites a local blob when the sample ID matches | Confirmed by static review |
| CL-012 | P2/P3 | `.clavepack` does not verify that all instrument-zone sample IDs exist in `mapping.samples` | Confirmed by static review |
| CL-013 | P2 | MIDI CC121 Reset All Controllers does not reset sustain state | Confirmed by review of the normalizer; test missing |
| CL-014 | P2 | Note Off from one input source stops a pitch still held by another source | Confirmed by static review; тест отсутствует |
| CL-015 | P2 | MIDI CC120/123 clear notes for the entire device, not just the specified channel | Confirmed by static review; тест отсутствует |
| CL-016 | P2 | MIDI sustain state is aggregated per device rather than per channel | Confirmed by static review; тест отсутствует |

\* P2 if JSON backup is understood to be a complete, portable backup of user instruments; otherwise P3/documentation.

---

## CL-001 — When the active user piece is deleted, the fallback is not saved to persistence

**Priority:** P2 — Medium  
**File:** `src/hooks/useAppPersistence.ts`, lines 202–210 (in the current project copy)

When a piece is deleted, React state is updated, and if the active piece is deleted, the first built-in piece is selected. However, this branch does not call `saveActivePieceId()`.

Normal piece selection in `selectActivePieceId()` saves the ID, and the ID is read from persistence again when the app loads. Therefore, after deleting the active user piece, storage may still contain the deleted piece's ID; after restart, the app will have to use the fallback.

**Recommendation:** Save the built-in fallback ID when switching, and add a test for “delete active piece → restart/restore state.”

---

## CL-002 — JSON backup saves the sample library catalog, but not audio blobs

**Priority:** P2 if a complete backup is promised; otherwise P3  
**Files:**
- `src/storage/backup.ts` — `exportProgressJson()`
- `src/storage/sampleLibraryStore.ts`
- `src/audio/sampleBlobStore.ts`

`exportProgressJson()` serializes the `sampleLibrary` state (sample and instrument lists and metadata), but the binary sample data is stored separately in IndexedDB (`clave_sample_blobs_v1`, object store `blobs`). The JSON export function does not export these blobs.

When JSON is imported in another browser/device, the user instrument library may be restored without the audio files. The separate `.clavepack` instrument export checks that each blob exists and is intended to transfer the instrument together with its audio.

**Recommendation:** Clearly explain in the UI that JSON backup does not include user audio files, or implement a single backup archive containing binary samples. Do not treat this as data loss in the current browser; it is a format portability limitation.

---

## CL-003 — Replace import clears sample-library metadata but not the separate blob store

**Priority:** P2 — orphaned data / unnecessary disk usage  
**Files:** `src/storage/backup.ts`, `src/audio/sampleBlobStore.ts`

In `importProgressJson(..., { mode: 'replace' })`, the `SAMPLE_LIBRARY_KEY` entry is replaced or removed, but the import does not call `clearAllSampleBlobs()` or synchronize the resulting sample ID set with the IndexedDB keys.

`sampleBlobStore.ts` contains separate functions `listStoredSampleBlobIds()` and `clearAllSampleBlobs()`, confirming that the binary store is independent of the catalog in localStorage.

**Impact:** After replace import, old binary files may remain in IndexedDB without corresponding catalog entries. This usually does not directly break the imported state, but it takes up space.

**Recommendation:** After a successful import, determine which sample IDs are in use and delete only unused blobs. Do not perform unconditional cleanup before the import/rollback is complete.

---

## CL-004 — The pedal UI retains the outdated status “Physical CC64 Verification Pending”

**Priority:** P3 — inaccurate status labeling / technical debt  
**Files:**
- `src/learning/exercise/generators/pedalingExerciseGenerator.ts`, lines 160–162
- `src/components/PedalingExerciseView.tsx`
- `tests/clave21-sustain-pedal.test.ts`

The generator contains `requiresPhysicalHardwareVerification: true` and a note that physical QA is required before mastery progression; the component displays `Physical CC64 Verification Pending`. The owner confirmed that the MIDI keyboard and physical pedal have already been tested and work.

This does not confirm measurement of half-pedal depth, acoustic resonance, or foot technique: binary CC64 alone does not provide such measurements. Therefore, confirmed CC64 hardware testing should be distinguished from capabilities the app does not measure.

**Recommendation:** Replace the status with wording such as `MIDI CC64 hardware tested; half-pedal depth and pedal technique are not measured`, and replace the broad hardware-verification flag with a more precise capability/measurement flag if it is used for gating.

---

## Areas reviewed with no confirmed defect at this stage

### MIDI and pedal

Reviewed `src/midi/useWebMidi.ts`, `src/midi/midiEventNormalizer.ts`, `src/midi/activeNotesCore.ts`, `src/learning/exercise/evaluators/pedalingEvaluator.ts` и тесты `clave20-midi-lifecycle.test.ts`, `clave21-sustain-pedal.test.ts`. The code includes cleanup of stuck notes/pedal state on disconnect, reset on device change, CC64 handling, duplicate-event filtering, and a recovery sweep. In light of the owner's confirmation, MIDI/pedal is not considered a problem area.

### Rhythm evaluator

Reviewed `src/learning/exercise/evaluators/rhythmEvaluator.ts` и `tests/learning-phase4-rhythm.test.ts`. Tests cover measure generation, rests, dotted values, ties, matching Piece notes to expected onsets, scoring accurate/early/late taps, and tied rhythms without extra taps. No reproducible defect has been confirmed in the current static review. Further testing of the matching algorithm with ambiguous tap/onset combinations and running the tests are required.

### Backup rollback

`src/storage/backup.ts` creates a snapshot of managed localStorage keys and attempts to restore them if a write fails. This is best-effort rollback; it does not cover the separate IndexedDB blob store.

## Limitations and next steps

- The report is based on static source review; functional defects require reproduction or testing.
- `npm run typecheck`, `npm run lint`, and unit/build/browser tests have not been run because dependencies are missing.
- Next areas to investigate: ambiguous rhythm-onset matching cases, note/sight-reading evaluators, backup replace/merge and user-sample consistency, followed by persistence and the audio lifecycle.

## CL-005 — In the two-hand evaluator, no attempts for a hand are treated as 100% accuracy

**Priority:** P2 — inaccurate progress metric  
**File:** `src/learning/exercise/evaluators/twoHandEvaluator.ts`, around lines 155–160

The calculation currently looks like this:

```ts
const rightHandAccuracy =
  stats.rightAttempts.length > 0 ? computeAccuracyPct(stats.rightAttempts, 100) / 100 : 1;
const leftHandAccuracy =
  stats.leftAttempts.length > 0 ? computeAccuracyPct(stats.leftAttempts, 100) / 100 : 1;
```

If the student plays none of the expected notes for one hand, its accuracy is set to `1` (100%). This does not mean successful performance; it means there is no data for that hand. For example, in a two-hand exercise where the user plays only the right hand, `leftHandAccuracy` may become 100% despite zero left-hand attempts.

The overall exercise score is still calculated from all `attempts`, but the individual `rightHandAccuracy` / `leftHandAccuracy` fields may be misleading if used in the UI, analytics, or skill tracking.

**Recommendation:** For zero attempts, return `0`, `null`/unavailable, or a separate `not-assessed` status. In learning contexts, distinguish “not assessed” from “performed perfectly.” Add a test where notes are expected for both hands but attempts exist for only one: the other hand's accuracy must not be 100%.

## CL-006 — Greedy rhythm-onset matching can miss a valid complete matching

**Priority:** P2 — rhythm performance may be scored incorrectly  
**File:** `src/learning/exercise/evaluators/rhythmEvaluator.ts`, function `matchExpectedRhythmOnsets()`

The algorithm builds all expected-onset ↔ tap pairs within the hit window, sorts them by absolute difference, and greedily selects the closest pairs if neither the expected onset nor the tap has been used. This greedy approach does not guarantee the maximum number of matches: the locally closest pair may consume a tap needed by another onset, leaving a valid onset unmatched.

**Corrected counterexample (the previous example in the report was incorrect):** expected onsets `[0, 0.1]` beat, taps `[0.1, 0.2]` beat, hit window `0.1` beat. Greedy first selects the exact pair `expected 0.1 ↔ tap 0.1` (error 0); then onset `0` can no longer use tap `0.1`, and tap `0.2` falls outside its window, resulting in one match. However, a valid complete matching exists: `expected 0 ↔ tap 0.1` и `expected 0.1 ↔ tap 0.2` (по 0.1 beat ошибки каждое). Thus, the algorithm can reduce the number of credited matches even when a matching with more pairs exists. The example is expressed in fractions of a beat; whether such a window is practically reachable depends on tempo and tolerance settings.

**Impact:** The evaluator may incorrectly record a missed onset and an extra tap, and `rhythmPatternMatched` may be false even though a valid one-to-one matching exists for all onsets and taps. This is especially relevant for closely spaced notes and a wide hit window.

**Recommendation:** Replace greedy matching with an algorithm that first maximizes the number of matches and then minimizes total absolute error (for example, dynamic programming over sorted onsets/taps or bipartite matching). Add a regression test using the arrays above and verifying two matches, zero missed onsets, and zero extra taps.

**Status:** The algorithmic defect is confirmed by static analysis; a runtime regression test has not yet been added/run.


## Audit continuation — December 20, 2026

### CL-006: Counterexample clarification

In the initial version of the report, the greedy-matching counterexample was described incorrectly: the algorithm could in fact find both pairs. The corrected example above tests a case where the greedy choice of an exact pair leaves the second note without an acceptable tap, although an alternative matching yields two valid pairs. The underlying algorithmic issue remains; the original example has been withdrawn.

### Sight-reading and note recognition — additional static review

Re-reviewed `src/learning/exercise/evaluators/sightReadingEvaluator.ts` и `src/learning/exercise/evaluators/noteRecognitionEvaluator.ts`. No new reproducible defect was confirmed in this session. The observed behaviors (continuity scoring based on timestamp gaps, wrong-order classification, and pitch class/octave distinction) require scenario testing and verification of how actual attempts are generated higher up the stack; without that, they are not being logged as bugs.

### Tool execution check

A retry of `npm ci --ignore-scripts --no-audit --no-fund` timed out. Therefore, typecheck, lint, unit tests, and build still have not been verified by execution. The static audit continues, but no conclusion about a successful build can be drawn.


## CL-007 — Polyphonic counterpoint reports 100% rhythmic independence when there are no independent onsets or no attempts for them

**Priority:** P2 — misleading learning metric  
**Files:**
- `src/learning/exercise/evaluators/polyphonicCounterpointEvaluator.ts` — calculation of `rhythmicIndependenceScore` around line 82
- `src/components/PolyphonicCounterpointExerciseView.tsx` — metric display around line 132

The evaluator collects `independentIds` from notes whose onsets do not coincide with onsets in another voice, then filters attempts by those IDs. If `indepAttempts.length === 0`, `rhythmicIndependenceScore` is set to `1` (100%).

This can occur if the exercise contains no independent onsets between the two voices, or if the relevant notes were not played/did not generate attempts. The UI displays this value as `Independence: 100%`, although the app has received no evidence of rhythmic independence. This differs from the overall exercise score, where no attempts do not become 100%.

**Recommendation:** Return `null`/`not-assessed` when independent activity is absent and display `N/A` or “not assessed.” If the outcome type requires a number, add a separate `rhythmicIndependenceAssessed` flag and do not display a percentage when it is false. Also add tests for a payload with no independent onsets and a scenario with no attempts for independent notes.

**Status:** the metric calculation/presentation defect is confirmed by static code review; regression testing and runtime verification have not been performed.

### Additional review of mastery and stage progression

In the current review of `masteryRules.ts`, no straightforward path was found by which zero attempts immediately yield developing/consistent/fluent: these statuses have thresholds for attempts, accuracy, variety, sessions, and delayed review; with zero attempts, the status is `introduced` or `not-introduced`. `stageProgression.ts` also sets minimums for successful attempts and distinct sessions. This does not prove that all scenarios are correct; further review will examine the evidence composition and how evaluator summaries feed into the tracker.


## CL-009 — `.clavepack` import does not limit total decompressed size

**Priority:** P1/P2 — risk of memory exhaustion / client-side denial of service
**File:** `src/audio/clavePack.ts`, function `importClavePack()`
**Status:** confirmed by static review; no exploitability test was performed.

The import limits the original ZIP to 50 MB, the number of files to 128, and each decompressed entry to 10 MB. However, total uncompressed size is not limited. Under the current limits, an archive could contain up to 128 files of 10 MB each (theoretically up to 1.28 GB of decompressed data, including metadata), while the compressed file remains within 50 MB. `unzipSync()` decompresses the contents into memory before further validation of the manifest and sample payload.

**Impact:** A specially crafted `.clavepack` with a high compression ratio and many individually permitted entries may consume significant RAM, freeze the tab, or crash the browser/app on a mobile device. This is a local import of a user file, so it is a denial-of-service against the importing client itself, not remote server-side RCE.

**Recommendation:** In `filter`, sum `info.originalSize` and immediately reject the archive if the total decompressed size exceeds a reasonable limit (for example, 50–100 MB, aligned with expected user-instrument sizes). Also limit manifest/mapping size separately and, if possible, move to streaming or incremental ZIP processing. Add a test with many entries, each within the individual limit but exceeding the total allowed budget.

## `.clavepack` security review — additional observations

Archive path validation, blocked-extension checks, entry-size checks, SHA-256 checksum validation, and rejection of undeclared sample files are already implemented. These are useful protections; CL-009 concerns specifically the absence of a total decompressed-size limit and does not negate those checks.


## CL-010 — `.clavepack` export can generate colliding sample paths from distinct sample IDs

**Priority:** P2 — instrument export may create an archive that cannot be imported or maps samples incorrectly.
**File:** `src/audio/clavePack.ts`, `safeSampleFileName()` и `exportClavePack()` (around lines 43–85).

`safeSampleFileName()` replaces all ID characters outside `[A-Za-z0-9_-]` with `_` and then truncates the ID to 64 characters. The resulting filename is not checked for uniqueness. Meanwhile, sample IDs in `normalizeSampleRecord()` are accepted as arbitrary non-empty strings and only truncated to 80 characters.

For example, IDs `kick/one` and `kick_one` both become `kick_one.wav`. In `exportClavePack()`, the `files` object is indexed by this path, so the second file overwrites the first, while `manifest.files` still receives two records with the same `path` and different SHA-256 hashes/sizes. During import, both records are checked against the single blob at that path, and at least one checksum/size check will fail if the audio data differs. Thus, export can produce a `.clavepack` that the importer subsequently rejects.

**Recommendation:** формировать уникальное имя на основе безопасного ID плюс стабильный короткий hash исходного ID (или индекс/UUID), проверять коллизии до zip и добавить тест с IDs `kick/one` и `kick_one` with different audio bytes. It is also useful to validate uniqueness of `manifest.files[].path` during import and reject duplicate paths with an explicit error.

**Status:** the defect is confirmed by static review of the exporter, importer, and sample-record normalizer; no runtime regression test was run.


## CL-011 — `.clavepack` import overwrites an existing local sample blob when the imported sample ID collides

**Priority:** P2 — import may silently change the sound of existing user instruments.
**Files:** `src/audio/clavePack.ts`, `src/components/SampleManagerPanel.tsx` (handler `handleImportClavePack()`), `src/audio/sampleBlobStore.ts`.
**Status:** confirmed by static review; reproduction test was not run.

The importer accepts `sample.id` from `mapping.json` without generating a new ID or checking for a conflict with the local library. The import UI first writes all blobs using `putSampleBlob(sampleId, bytes)`, then updates metadata in a way that does not add sample records whose IDs already exist (`verified.samples.filter(...)`). In `sampleBlobStore`, writing under a sample ID key replaces the previously stored blob.

If an imported `.clavepack` contains a sample ID already present in the local library, the binary file under that ID will be replaced, but the local sample record will remain unchanged. Any existing instrument whose zone references that ID may start playing the newly imported audio; the name, hash, and other metadata of the local sample may no longer match the actual blob. This also creates a risk from a deliberately crafted archive, since the ID is controlled by the file contents.

**Recommendation:** During import, either generate new unique sample IDs and rewrite references in instrument zones, or detect conflicts and require explicit confirmation/a safe merge strategy. Validate sample record ↔ blob consistency and add a test ensuring that importing a pack with an ID that already has a local blob does not silently change the sound of an existing instrument.


---

## CL-012 — `.clavepack` import does not validate instrument-zone → sample references

**Priority:** P2 for an imported instrument that is added successfully but does not work fully; P3 as a format-validation defect.  
**File:** `src/audio/clavePack.ts`, handling of `mapping.instrument` and `mapping.samples` в `importClavePack()`; `src/storage/sampleLibraryStore.ts`, `normalizeSampleZone()`.  
**Status:** confirmed by static review; reproduction test was not run.

The importer checks that `mapping.samples` is an array and that each listed sample has an audio file at the computed path. However, it does not verify that each instrument zone's `sampleId` (`mapping.instrument.zones[].sampleId`) is present among the imported `mapping.samples`. `normalizeSampleZone()` also only checks that `sampleId` is a non-empty string, without comparing it against the sample library.

Consequently, an archive with valid files and a manifest but a zone referencing a missing sample ID may pass import and show a success message. That zone will not be able to obtain an audio blob when loading the sample and will effectively be silent. Similarly, zones may reference a sample ID that exists only in the local library but is not included in the pack: behavior will depend on the device's state, and the instrument transfer will be incomplete.

**Recommendation:** Before completing import, build a set of IDs from `mapping.samples` and reject the archive if any zone references a missing ID. Add a test for a dangling `sampleId` and verify that the imported instrument is self-contained.


## CL-013 — MIDI CC121 Reset All Controllers does not reset sustain

**Priority:** P2 — sustain may remain stuck until manual reset or MIDI device disconnect.
**File:** `src/midi/midiEventNormalizer.ts`, `parseMidiMessage()` и `MidiInputTracker.handleMessage()`.
**Status:** confirmed by static review; automated testing and device verification have not been performed.

The parser recognizes CC64 (sustain) and CC120/CC123 (All Sound Off / All Notes Off), but ignores other Control Change messages. In particular, MIDI CC121 — Reset All Controllers — is not handled. If a device or MIDI sequence sends CC121, the tracker does not clear `sustainByDevice` or send `onSustainChange(false)`. If sustain was active beforehand, the app's internal state remains active until a CC64 value below the threshold arrives or a system disconnect/reset occurs.

**Recommendation:** Add CC121 handling that resets controller state for the relevant channel/device and emits the correct aggregated sustain-up event; add a test for CC64 down → CC121 → sustain inactive. Keep in mind that the current sustain map is keyed by device, not channel, so resetting one channel must be reconciled with the existing state model.


## CL-014 — Note Off from one source may prematurely stop a note held by another source

**Priority:** P2 — held notes may be cut off when MIDI and QWERTY/Touch are used simultaneously.
**Files:** `src/hooks/useAppInputRouting.ts`, `src/audio/pianoSynth.ts`, `src/midi/activeNotesCore.ts`.
**Status:** confirmed by static review; interactive testing was not run.

`handleNoteOn()` sends each event directly to `pianoSynth.noteOn(midi)` and adds the pitch to the shared `activeNotes` set. In the synth, `voices` is keyed by MIDI pitch: a new `noteOn` for the same pitch forcibly stops the previous voice (`forceStopVoice`). Active holds are not tracked separately by source. Any `handleNoteOff(midi)` calls `pianoSynth.noteOff(midi)` and removes the pitch from the shared set, even if that pitch is still held by another input.

**Scenario:** The user holds a note on the MIDI keyboard, then presses the same note on QWERTY (or vice versa). The second Note On replaces the voice, and releasing either key sends Note Off and ends the current voice despite the other key still being held. The UI may also stop showing the note as active.

**Recommendation:** Track holds by source + pitch (and, for MIDI, by device/channel), and dispatch Note On to the synth when the aggregate reference count transitions 0→1 and Note Off when it transitions 1→0. Define a separate retrigger policy for repeated presses of the same note by one source. Add a regression test for overlapping MIDI and QWERTY holds of the same pitch.


## CL-015 — MIDI CC120/123 reset held notes on all device channels instead of only the target channel

**Priority:** P2 — with multi-channel MIDI, one channel may unexpectedly silence notes played on other channels of the same device.
**File:** `src/midi/midiEventNormalizer.ts`, `MidiInputTracker.handleMessage()` (`allnotesoff` branch) и `releaseDevice()`.
**Status:** confirmed by static review; MIDI testing was not run.

The parser normalizes CC120 (All Sound Off) and CC123 (All Notes Off) into an `allnotesoff` event while preserving the MIDI channel number. However, the event handler calls `releaseDevice(deviceId, false, ...)`, and this function removes all held notes for the device from `heldByDevice` without filtering by channel. Therefore, a command sent on one channel releases holds on the other channels of the same MIDI device.

**Scenario:** One note is held on Channel 1 and another on Channel 2 of the same device; CC123 arrives on Channel 1. Expected channel-scoped behavior is to reset Channel 1 notes, but the current implementation may also send Note Off for the Channel 2 note.

**Recommendation:** Pass `event.channel` to the release operation and remove only held entries for that channel; then send synth Note Off only for pitches no longer held on other channels/devices. Verify CC120 and CC123 semantics separately, along with multi-channel and same-pitch-overlap tests.


## CL-016 — MIDI sustain state is stored per device, losing individual channel state

**Priority:** P2 — with multi-channel MIDI, sustain may be released prematurely or remain active on the wrong channel.
**File:** `src/midi/midiEventNormalizer.ts`, `sustainByDevice`, `lastRawSustainByDevice` и ветка `event.type === 'cc64'` в `MidiInputTracker.handleMessage()`.
**Status:** confirmed by static review; MIDI testing was not run.

MIDI CC64 is a channel voice controller, but the app stores sustain state in a `Map<string, boolean>` keyed only by `deviceId`. Raw values are also stored per device (`lastRawSustainByDevice`), so a value from one channel overwrites the previous value from another channel. In CC64 handling, `prevDeviceSustain` is read for the entire device, and CC64 off removes the single device-level flag.

**Scenario:** On one MIDI device, CC64 down arrives on Channel 1, followed by CC64 down on Channel 2. When Channel 1 sends CC64 off, the device-level entry is removed — the app reports global sustain off even though Channel 2 is still holding the pedal. Conversely, CC64 off on a channel that was not holding the pedal may reset another channel's state because the channel is not part of the state key.

**Recommendation:** Store sustain controller state by `deviceId + channel`, aggregate activity as needed for the shared synth, and correctly recalculate the aggregate on channel-scoped CC64, CC121, and device disconnect. Add tests for two channels on one device: both down → release one → sustain remains active; and down on one channel → off on another does not reset the original channel.

## CL-017 — MIDI Note Off on another channel may release a hold on the original channel

**Priority:** P2 — an incorrect/late Note Off on one channel may prematurely stop a note on another channel.
**File:** `src/midi/midiEventNormalizer.ts`, ветка `event.type === 'noteoff'` в `MidiInputTracker.handleMessage()`.
**Status:** confirmed by static review; MIDI regression testing was not run.

The handler first attempts to remove the exact entry `${event.channel}:${event.midi}`. If it is not found, it performs a fallback search across all holds for the device: it looks for an entry with the same pitch and removes it if `isPitchHeldOnDeviceElsewhere()` finds no match on other channels. Thus, the absence of an exact hold on the event's channel does not guarantee that the event will be ignored: the fallback may remove an entry from another channel.

**Scenario:** C4 is held on Channel 1 of a device; Note Off C4 arrives on Channel 2, where C4 was not held. The fallback finds C4 on Channel 1, removes it, and may issue synth Note Off. As a result, the Channel 1 note is cut off by an event from Channel 2.

**Recommendation:** Remove cross-channel pitch fallback for ordinary MIDI Note Off, or restrict it to a strictly documented legacy mode/separate setting. Note Off without a matching `deviceId + channel + midi` should be logged as unmatched and should not change held state. Add a test: Note On C4 ch1 → Note Off C4 ch2 — ch1 remains held; then Note Off ch1 correctly releases the note.
