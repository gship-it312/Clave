# Clave — Piano Practice Studio

Minimalist, local-first adaptive piano learning application built with React, Vite, TypeScript, Tailwind CSS, Web Audio, Web MIDI, and offline PWA caching.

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

## Browser Support

| Feature | Chrome / Edge (Chromium) | Firefox | Safari (macOS & iOS) |
| --- | --- | --- | --- |
| Core studio, Web Audio & QWERTY / touch input | Supported | Supported | Supported |
| Web MIDI (`navigator.requestMIDIAccess`) | Supported (Chrome 43+ / Edge 79+, HTTPS) | Supported (Firefox 108+, permission prompt, HTTPS) | Not built-in natively — use Chrome/Edge/Firefox 108+ or Web MIDI for Safari extension (macOS); Web MIDI Browser, touch, or Microphone Analysis (iOS) |
| Offline PWA install & caching | Supported | Partial (cached offline via Service Worker) | Supported ("Add to Home Screen") |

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
