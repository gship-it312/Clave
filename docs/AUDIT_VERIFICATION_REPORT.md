# Clave Audit Verification Report (Safari / iOS MIDI Compatibility Guidance)

**Generated:** `2026-12-22T20:10:25Z`  
**Raw logs directory:** `docs/audit-logs/`  
**Hardware note:** Hardware MIDI / CC64 sustain pedal verification was already completed externally on an earlier snapshot.

---

## 1. Summary of Changes Made in This Pass

Added a pure, SSR-safe browser detection helper (`src/midi/midiBrowserHint.ts`), rendered a calm Safari / iOS / unsupported-browser MIDI compatibility guidance card in `src/components/MidiSetupPanel.tsx` when `status === 'unsupported'` (preserving all behavior when `status !== 'unsupported'`), and added unit + SSR test coverage in `tests/learning-midi-browser-hint.test.ts`.

| File | Status | LOC (`wc -l`) | Summary of Change |
| --- | --- | --- | --- |
| `src/midi/midiBrowserHint.ts` | Added | `30` | Pure, SSR-safe `MidiUnsupportedPlatform` type and `detectMidiUnsupportedPlatform()` helper detecting `'ios-webkit'` (iPhone/iPad/iPod + iPadOS `MacIntel` touch mode), `'macos-safari'` (excluding Chrome/Chromium/Edg/OPR/Firefox/CriOS/FxiOS/EdgiOS), and `'other'`. |
| `src/components/MidiSetupPanel.tsx` | Modified | `612` | Renders the calm compatibility notice (`data-testid="midi-unsupported-hint"`) below the header when `status === 'unsupported'`, with guidance for `ios-webkit`, `macos-safari` (including `rel="noopener noreferrer" target="_blank"` link), and `other`. |
| `tests/learning-midi-browser-hint.test.ts` | Added | `96` | Unit tests covering SSR/Node default, iPhone/iPad/iPadOS desktop mode detection, macOS Safari detection, non-misclassification of macOS Chrome/Edge/Firefox/Opera, and `renderToStaticMarkup` SSR rendering for `status="unsupported"` and `status="idle"`. |

**Confirmed untouched in this pass:** `package.json`, `package-lock.json`, `vite.config.ts`, `public/_headers` (`font-src 'self'` and inline script SHA-256 hash intact), `android/`, `.github/workflows/ci.yml`, `src/index.css`, `src/midi/useWebMidi.ts`, `src/midi/midiEventNormalizer.ts`, all existing passing test assertions, and `.gitignore`.

---

## 2. Verification Pipeline Summary

| Step | Command | Status | Exit Code | Raw Log |
| --- | --- | --- | --- | --- |
| 1 | Environment check (`Node v22.24.0`, `npm 10.9.9`, no Java/Android SDK) | `PASS` | `0` | `docs/audit-logs/01-env.txt` |
| 2 | `npm ci` (initial) + `npm ci --dry-run` (after lockfile sync) | `PASS` | `0` | `docs/audit-logs/02-npm-ci.txt`, `17-ru-fonts-check.txt` |
| 3 | `npx playwright install --with-deps chromium` | `PASS` | `0` | `docs/audit-logs/03-playwright-install.txt` |
| 4a | `npm run typecheck` (`tsc --noEmit`) | `PASS` | `0` | `docs/audit-logs/04-typecheck.txt` |
| 4b | `npm run lint` (`eslint .`) | `PASS` | `0` | `docs/audit-logs/05-lint.txt` |
| 4c | `npm run test:unit` | `PASS` | `0` | `docs/audit-logs/06-test-unit.txt` |
| 4d | `npm run test:build` (`NODE_ENV=production vite build`) | `PASS` | `0` | `docs/audit-logs/07-test-build.txt` |
| 4e | `npm run test:browser` | `PASS` | `0` | `docs/audit-logs/08-test-browser.txt` |
| 5 | `npm audit --omit=dev` (previous pass; 0 vulnerabilities) | `PASS` | `0` | `docs/audit-logs/09-npm-audit.txt` |
| 5b | `npm audit fix` (previous pass, no `--force`; `cross-spawn` patched to `7.1.2`) | `PASS` (`0` prod / `9` upstream dev) | `0` prod / `1` dev | `docs/audit-logs/15-npm-audit-after-fix.txt` |
| 5c | Production React runtime check (previous pass; `0` `jsxDEV`, `bundleType:0`) | `PASS` | `0` | `docs/audit-logs/16-prod-runtime-check.txt` |
| 5d | Russian Cyrillic fonts & Workbox SW precache check (previous pass) | `PASS` | `0` | `docs/audit-logs/17-ru-fonts-check.txt` |
| 6 | Android Gradle build (`cap:sync` + `assembleDebug`) | `UNVERIFIED` | N/A | `docs/audit-logs/10-android.txt` |
| 7 | `git status` | `UNVERIFIED` (no `.git` directory) | `128` | `docs/audit-logs/11-git-status.txt` |

---

## 3. Unit Tests (`npm run test:unit`)

- **Exit code:** `0` (`docs/audit-logs/06-test-unit.txt`)
- **Counts:** `563` tests | `130` suites | `563` pass | `0` fail | `0` cancelled | `0` skipped | `0` todo
- **Duration:** `144171.340426 ms`
- **Confirmed key suites:**
  - `Phase 0.5: Automated architecture boundaries & dependency graph checks` (`learning-architecture-boundaries.test.ts` part 1) — `PASS` (`ok 40`)
  - `Web MIDI Browser Compatibility Hint & MidiSetupPanel SSR` (`learning-midi-browser-hint.test.ts`) — `PASS` (`ok 59`, `6/6` subtests)
  - `Phase 9: Architectural boundaries & shared music core` (`learning-architecture-boundaries.test.ts`) — `PASS` (`ok 143`, 0 runtime circular imports)

---

## 4. Production Build, Fonts & PWA (`npm run test:build`)

- **Command:** `NODE_ENV=production vite build` (`vite v8.3.8`, `1994 modules transformed`, built in `3.90s`, **0 warnings**)
- **Workbox precache:** `PWA v2.0.0`, mode `generateSW`, **`91 entries` (`4923.95 KiB`)**
- **Generated SW files:** `dist/sw.js`, `dist/workbox-9c191d2f.js`
- **Verification test:** `Phase 11 PWA manifest, service worker precache & sample bundle verification` — `1/1 pass`

### Exact Asset & Chunk Sizes

| Artifact | Size | Gzip |
| --- | --- | --- |
| `dist/manifest.webmanifest` | `0.60 kB` | — |
| `dist/index.html` | `3.53 kB` | `1.21 kB` |
| `dist/assets/index-Co4pRsCx.css` (includes inlined `plus-jakarta-sans-cyrillic-ext` & `manrope-cyrillic-ext` data URIs) | `109.13 kB` | `21.61 kB` |
| `dist/assets/ibm-plex-mono-cyrillic-400/500/600-normal.woff` | `7.20` / `7.20` / `7.26 kB` | — |
| `dist/assets/ibm-plex-mono-cyrillic-400/500/600-normal.woff2` | `8.35` / `8.46` / `9.35 kB` | — |
| `dist/assets/ibm-plex-mono-latin-ext-400/500/600-normal.woff` | `11.76` / `11.76` / `11.83 kB` | — |
| `dist/assets/ibm-plex-mono-latin-400/500/600-normal.woff` | `13.14` / `13.15` / `13.20 kB` | — |
| `dist/assets/ibm-plex-mono-latin-ext-400/500/600-normal.woff2` | `13.34` / `13.43` / `14.32 kB` | — |
| `dist/assets/ibm-plex-mono-latin-400/500/600-normal.woff2` | `14.70` / `14.88` / `15.62 kB` | — |
| `dist/assets/manrope-cyrillic-wght-normal-DfGDO6bq.woff2` | `14.35 kB` | — |
| `dist/assets/outfit-latin-ext-wght-normal-DdQaqQDo.woff2` | `14.80 kB` | — |
| `dist/assets/inter-cyrillic-wght-normal-2agz58b6.woff2` | `18.78 kB` | — |
| `dist/assets/plus-jakarta-sans-latin-ext-wght-normal-DmpS2jIq.woff2` | `21.72 kB` | — |
| `dist/assets/inter-cyrillic-ext-wght-normal-msQlbvh4.woff2` | `25.98 kB` | — |
| `dist/assets/plus-jakarta-sans-latin-wght-normal-eXO_dkmS.woff2` | `27.34 kB` | — |
| `dist/assets/outfit-latin-wght-normal-Bc-8i84L.woff2` | `32.29 kB` | — |
| `dist/assets/web-Dl6Pga7d.js` | `0.37 kB` | `0.25 kB` |
| `dist/assets/rolldown-runtime-WkwZ5CU-.js` | `0.59 kB` | `0.36 kB` |
| `dist/assets/storage-core-DCuvySfB.js` | `2.37 kB` | `0.93 kB` |
| `dist/assets/workbox-window.prod.es5-Bd17z0YL.js` | `5.65 kB` | `2.20 kB` |
| `dist/assets/ReviewQueueView-BlehTqY8.js` | `6.15 kB` | `1.92 kB` |
| `dist/assets/web-CMQpDy_d.js` | `8.44 kB` | `2.81 kB` |
| `dist/assets/SkillMapView-BHQ2cv_F.js` | `9.12 kB` | `2.32 kB` |
| `dist/assets/vendor-icons-klgY4n6W.js` | `16.69 kB` | `5.84 kB` |
| `dist/assets/learning-core-DPDI6lCU.js` | `27.57 kB` | `9.49 kB` |
| `dist/assets/composition-analyzers-BCkuvmdE.js` | `34.50 kB` | `10.49 kB` |
| `dist/assets/MetricsDashboard-DRo4jQLa.js` | `70.76 kB` | `16.40 kB` |
| `dist/assets/MidiSetupPanel-MGb0-wgp.js` | `75.95 kB` | `18.57 kB` |
| `dist/assets/LessonsView-DBwGqXNT.js` | `84.73 kB` | `16.44 kB` |
| `dist/assets/RepertoireLibrary-Bg2N7v5E.js` | `101.01 kB` | `26.95 kB` |
| `dist/assets/learning-exercises-DXBJEAv7.js` | `104.65 kB` | `27.38 kB` |
| `dist/assets/music-utils-CLLJgEmV.js` | `113.43 kB` | `33.12 kB` |
| `dist/assets/i18n-catalogs-B9hX1QDn.js` | `154.40 kB` | `47.12 kB` |
| `dist/assets/index-B3_e48te.js` | `184.81 kB` | `42.46 kB` |
| `dist/assets/vendor-react-CTym4sTV.js` | `218.74 kB` | `68.27 kB` |
| `dist/assets/learning-curriculum-T7DzVeXb.js` | `228.47 kB` | `59.19 kB` |
| `dist/assets/exercise-views-CNxcgYM4.js` | `285.84 kB` | `57.92 kB` |
| `dist/assets/composition-intel-DhVwu96k.js` | `331.94 kB` | `97.87 kB` |
| `dist/assets/data-repertoire-Buz7kCit.js` | `470.99 kB` | `125.45 kB` |

Every single JS chunk is strictly below `500 kB`.

---

## 5. Browser Runtime & Offline PWA (`npm run test:browser`)

- **Exit code:** `0` (`docs/audit-logs/08-test-browser.txt`)
- **Verbatim summary line:**
  ```text
  # [browser-smoke] Chromium 155.0.8059.12 verified http://127.0.0.1:42187 | sheets=1 | icons=3 | cachedSamples=30 | swActive=activated | swControlled=true | nativeSwSkipped=true | nocturneVerified=true | offlineReload=200 | offlineExternalSkipped=0 | onlineErrors=0 | sameOriginOfflineErrors=0
  ```

---

## 6. Carried-Forward Context (Unchanged from Previous Passes)

- **`SampleManagerPanel.tsx` refactor:** Decomposed into `src/components/sampleManager/` (`SampleManagerPanel.tsx` `560` LOC, `SampleLibraryTab.tsx` `214`, `InstrumentCreatorTab.tsx` `404`).

- **`PracticeWorkspace.tsx` refactor:** Decomposed into `src/components/practiceWorkspace/` (`PracticeWorkspace.tsx` `727` LOC, `PracticeControlDeck.tsx` `373`, `KeyboardRangeToolbar.tsx` `159`, `PracticeCompletionCard.tsx` `140`). All 6 static source-inspection substrings preserved verbatim inside `PracticeWorkspace.tsx`.
- **`LessonsView.tsx` refactor:** Decomposed into `src/components/lessonsView/` (`LessonsView.tsx` `648` LOC, `LessonStageHeader.tsx` `95`, `LessonStageOneConcept.tsx` `518`, `LessonStageTwoDrill.tsx` `257`).
- **`sightReadingExerciseGenerator.ts` refactor:** Decomposed into `src/learning/exercise/generators/sightReading/` (`sightReadingExerciseGenerator.ts` `901` LOC, `sightReadingConstants.ts` `112`, `sightReadingStageRouting.ts` `250`, `sightReadingPhraseBuilder.ts` `149`).
- **`RepertoireLibrary.tsx` refactor:** Decomposed into `src/components/repertoireLibrary/` (`RepertoireLibrary.tsx` `782` LOC, `RepertoirePieceCard.tsx` `376`, `RepertoireImportModal.tsx` `467`, `RepertoireAnalysisDialog.tsx` `67`).
- **`twoHandCoordinationGenerator.ts` refactor:** Decomposed into `src/learning/exercise/generators/twoHandCoordination/` (`twoHandCoordinationGenerator.ts` `249` LOC, `keyHandPositions.ts` `425`, `patternRouting.ts` `214`, `stageEventBuilders.ts` `553`).
- **`melodyImitationGenerator.ts` refactor:** Decomposed into `src/learning/exercise/generators/melodyImitation/` (`melodyImitationGenerator.ts` `671` LOC, `auralStageRouting.ts` `103`, `auralStageBuilders.ts` `492`, `melodyImitationHelpers.ts` `294`).
- **`LessonSectionRenderer.tsx` refactor:** Decomposed into `src/components/lessonSection/` (`LessonSectionRenderer.tsx` `294` LOC, `lessonSectionConstants.ts` `38`, `KnowledgeCheckCard.tsx` `261`, `InteractiveActivityCard.tsx` `611`, `SummaryReflectionCard.tsx` `63`, `VisualAudioDemoSection.tsx` `225`).
- **Archive & XML security hardening:** Shared streaming ZIP helper (`src/utils/zipSafety.ts`), hardened `.mxl`, `.clavepack`, and `musicXmlImporter.ts`, and `tests/learning-security-hardening.test.ts` remain in place and passing.
- **Production dependency audit:** `0 vulnerabilities` (`docs/audit-logs/09-npm-audit.txt`). Full-tree `npm audit` after safe `npm audit fix` (no `--force`) remains `0` prod / `9` upstream dev (`docs/audit-logs/15-npm-audit-after-fix.txt`).
- **Build environment:** `package.json` enforces `NODE_ENV=production vite build` and `.github/workflows/ci.yml` sets `NODE_ENV: production` for `verify`, `browser`, and `android` jobs.
- **Self-hosted Russian (`ru`) Cyrillic fonts:** `@fontsource-variable/manrope` (`5.3.2`) and `@fontsource-variable/inter` (`5.3.2`) are scoped strictly to `:root:lang(ru)` in `src/index.css`; `:root` and all non-`ru` locales remain unchanged (`docs/audit-logs/17-ru-fonts-check.txt`).

---

## 7. Android Build Status

- **`UNVERIFIED (missing Java 21 / Android SDK)`** (`docs/audit-logs/10-android.txt`).
