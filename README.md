# Clave — Piano Practice Studio

[**Clave**](https://github.com/gship-it312/Clave) is an **open-source piano practice studio** and offline-first PWA built with React, Vite, TypeScript, Tailwind CSS, Web Audio, and Web MIDI. Learn piano with **USB MIDI** controllers, **real-time feedback**, **sight-reading**, **ear training**, and **MusicXML / MIDI / ABC import**, all with **local-first privacy**—requiring no account, backend, or cloud upload.

## Key Features

- **Interactive Keyboard, Grand Staff & Beat-Sheet Practice:** Synchronized on-screen keyboard, grand staff notation, and beat-sheet views with real-time timing/pitch feedback in **Flow** and **Wait** modes.
- **USB MIDI & Flexible Input Fallbacks:** Plug-and-play Web MIDI support (including CC64 sustain pedal), alongside QWERTY keyboard mapping, touch input, and local **Microphone Analysis** fallback.
- **Adaptive Curriculum & Skill Tracking:** Guided multi-stage lessons, mastery tracking across pitch/rhythm/technique/ear domains, spaced review queue, and a parametric **sight-reading** generator.
- **Multi-Format Import, Export & Draft OMR:** Import and export **MusicXML**, compressed **MXL**, **MIDI**, **ABC**, **CSV**, and **JSON** scores, plus a local draft **OMR** sheet-music scanner.
- **Local Sample Manager & Custom Instruments:** Ships with **30 bundled Salamander Grand Piano samples** and an offline Sample Manager / `.clavepack` instrument creator stored locally via IndexedDB.
- **10 Interface Languages:** Full localization across **English, Russian, Romanian, Ukrainian, German, Spanish, French, Italian, Portuguese, and Polish**.
- **100% Offline PWA & Android Shell:** Works offline via Workbox precaching or as a Capacitor **Android** shell, with strict local-only privacy and JSON backup/restore.

## Browser & MIDI Compatibility

| Browser / Platform | Core Studio, Audio & Touch / QWERTY | Web MIDI (`navigator.requestMIDIAccess`) | Offline PWA Support |
| --- | --- | --- | --- |
| **Chrome / Edge / Opera / Samsung Internet** | Supported | **Native Web MIDI** (HTTPS / `localhost`) | Supported (installable PWA) |
| **Firefox 108+** | Supported | **Native Web MIDI** (prompts for Site Permission Add-On) | Partial (Service Worker cache) |
| **macOS Safari 18.4+** | Supported | Not native; works with the optional third-party [Web MIDI for Safari](https://triglavmodular.hu/mods/safari-webmidi/) extension, or use Chrome / Edge / Firefox | Supported ("Add to Home Screen") |
| **iOS / iPadOS (Safari, Chrome, Firefox)** | Supported | WebKit has no Web MIDI; use **Web MIDI Browser** from the App Store, touch keys, or Microphone Analysis | Supported ("Add to Home Screen") |

## Architecture & Security Highlights

- **Local-first zero-backend design:** All progress, audio samples, and diagnostics remain strictly in browser `localStorage` and `IndexedDB` with zero telemetry or network tracking.
- **Strict Content Security Policy (CSP):** Enforces `default-src 'self'`, `frame-ancestors 'none'`, SHA-256 inline script hashing, and least-privilege `Permissions-Policy` (`midi=(self)`, `microphone=(self)`, `camera=()`, `geolocation=()`).
- **Hardened streaming ZIP & XML importers:** Bounded decompression, entry limits, and XML entity safeguards across `.mxl`, MusicXML, and `.clavepack` imports.
- **Comprehensive verification:** Backed by **563 passing unit tests** (musical invariants, security boundaries, SSR, and architecture checks) plus a real-Chromium **Playwright offline PWA smoke test**.

## Run Locally

Install exact locked dependencies and start the local development server:

```bash
npm ci
npm run dev
```

For browser verification, install Playwright's Chromium binary:

```bash
npx playwright install chromium
```

### Verification Commands

- TypeScript verification (`tsc --noEmit` with `strict` enabled):
  ```bash
  npm run typecheck
  ```
- ESLint verification (`typescript-eslint` recommended rules and `react-hooks/exhaustive-deps` enforced as `error`):
  ```bash
  npm run lint
  ```
- Unit, musical invariant, bidirectional capability matrix, and SSR smoke tests (no `dist/` required):
  ```bash
  npm run test:unit
  ```
- Clean production build and PWA manifest/precache bundle verification:
  ```bash
  npm run test:build
  ```
- Real Chromium browser runtime & mandatory offline PWA verification against fresh production `vite preview`:
  ```bash
  npm run test:browser
  ```
- Full aggregate verification pipeline (typecheck, lint, unit tests, build verification, and browser PWA verification):
  ```bash
  npm run verify
  ```

## Sustain Pedal (CC64) Manual Hardware Verification

Physical sustain pedal behavior depends on real USB MIDI hardware, polarity switches, and browser Web MIDI drivers and cannot be proven by software simulation alone.

- **Current verification status**: `PASS` (physical USB MIDI keyboard and CC64 sustain pedal have been verified on real hardware by the application owner; automated tests in `tests/clave21-sustain-pedal.test.ts` additionally verify simulated CC64 software edge cases — rapid toggling, disconnect-while-held, and mid-stream device switching — since no physical MIDI hardware is attached inside headless CI). Binary CC64 checks evaluate sustain transition timing around your threshold (`>= 64` down, `< 64` up) and do not measure continuous half-pedal depth, acoustic resonance, or foot technique.
- **Verification checklist**:
  1. Record **Browser + Version**, **Operating System**, **MIDI Keyboard Model**, **Sustain Pedal Model/Polarity**, and **Connection Path** (direct USB vs. hub/DIN adapter).
  2. Open **MIDI Setup** diagnostics and observe raw CC64 values across threshold boundary (default `>= 64` down, `< 64` up): press & release repeatedly, toggle rapidly, disconnect USB while pedal is depressed (must immediately release `sustainActive` and held notes), reconnect, and switch active MIDI input sources.
  3. Confirm pedal transitions update sustain state in standard repertoire Practice and Pedaling exercises, and verify QWERTY/touch fallback reports unavailable pedal input cleanly rather than failing.

| Browser / OS | MIDI Device | Pedal Model / Type | Connection Path | Observed CC64 Values | Result |
| --- | --- | --- | --- | --- | --- |
| Desktop Web MIDI (External owner QA) | Class-compliant USB MIDI keyboard | Standard CC64 sustain pedal | Direct USB MIDI | Binary CC64 threshold transitions (`< 64` up / `>= 64` down) | `PASS` |

## Data and Privacy

All practice sessions, lesson progress, adaptive skill states, custom imported pieces, composition analyses, preparation plans, creative portfolio artifacts, and preferences are stored strictly locally in your browser's `localStorage`. Nothing is uploaded, tracked, or sent to any server or third-party service.

- **Export backup**: Open **Metrics** and choose **Export JSON** to download (or share on Android) a complete JSON backup of your progress, custom pieces, composition analyses, preparation plans, onboarding state, and settings.
- **Import backup**: Open **Metrics**, choose an import mode, and select **Import JSON** to validate and apply atomically:
  - **Merge (existing settings win)** *(default)*: Combines incoming sessions, custom pieces, lessons, composition analyses, preparation plans, and portfolio items with your current device records. When a `theme` or `activePieceId` preference is already set on this device, **existing device preferences take precedence** over the backup's values.
  - **Replace all device data**: Performs a full overwrite with only the backup's contents after you confirm the summary dialog naming which local records will be replaced. You can trigger a one-click **Export Current Data First** safety download inside that confirmation dialog, and the selector automatically resets back to **Merge** after every import or cancellation.
- **Android backup exclusion**: The Capacitor Android shell sets `android:allowBackup="false"` with explicit extraction exclusions so local WebView progress is not uploaded automatically to OS cloud backups; use in-app **Export JSON** / **Import JSON** for intentional transfers.
- **Storage durability**: After your first completed practice session or lesson exercise, Clave requests persistent browser storage (`navigator.storage.persist()`) where supported and surfaces storage health warnings if browser quota is reached.

## Android Build Sync

Generated Capacitor web assets in `android/app/src/main/assets/public/` are excluded from source control. Before building or opening the Android project, sync web assets and build the debug APK (using Java 21):

```bash
npm run cap:sync
./android/gradlew -p android assembleDebug
```

## Production Headers

When hosting the production `dist/` bundle behind your web server or CDN (a Cloudflare/Netlify-compatible `_headers` file is included in `public/_headers`), configure these HTTP response headers:

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-AAIwKrgM4zXNBDMr9rTu6hM2rQOqsIByvj3T3d+iD84='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: midi=(self), microphone=(self), camera=(), geolocation=()
```

## Credits

- **Salamander Grand Piano V3 (Yamaha C5)** — recorded and authored by Alexander Holm, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- Sample distribution sourced from the Tone.js audio examples collection (`public/samples/piano/LICENSE.txt`).
