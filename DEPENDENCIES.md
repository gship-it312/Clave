# Clave Dependencies

Derived directly from `package.json` (`clave@0.1.0`, ESM `"type": "module"`).

## Runtime Dependencies

| Package | Version | Role | Notes |
| --- | --- | --- | --- |
| `react` | `^19.0.1` | UI framework | Used in `src/components/`, `src/hooks/`, `src/App.tsx`, `src/main.tsx`, and the three React bindings in `src/midi/` (`useWebMidi.ts`, `activeNotesStore.ts`, `lastMessageStore.ts`) only |
| `react-dom` | `^19.0.1` | DOM rendering & SSR smoke tests | Also used by `node:test` SSR characterization tests via `react-dom/server` |
| `vite` | `^8.3.0` | Dev server & production bundler | Configured in `vite.config.ts` (note: port 3000, `DISABLE_HMR` support preserved) |
| `@vitejs/plugin-react` | `^6.1.1` | React transform for Vite | Build-time plugin |
| `@tailwindcss/vite` | `^4.3.3` | Tailwind CSS 4 integration | Imported via `@import "tailwindcss";` in `src/index.css` |
| `lucide-react` | `^0.546.0` | Icon set | Tree-shaken ES imports |
| `fflate` | `0.8.3` | ZIP inflation for compressed MusicXML (`.mxl`) | Lightweight, zero-dependency, offline-safe (`src/utils/mxlReader.ts`) |
| `@capacitor/core` | `^8.7.1` | Native bridge runtime | Used only when running inside Capacitor Android shell |
| `@capacitor/android` | `^8.7.1` | Android platform shell | Project in `android/` (requires Java 21 for Gradle builds) |
| `@capacitor/filesystem` | `^8.1.6` | Native file access for backups/exports on Android | Paired with web download fallback |
| `@capacitor/share` | `^8.0.3` | Native share sheet on Android | Used for backup/export sharing |
| `@fontsource-variable/outfit` | `5.3.0` | Self-hosted display variable font | Bundled into PWA precache for 100% offline typography |
| `@fontsource-variable/plus-jakarta-sans` | `5.3.0` | Self-hosted body variable font | Bundled into PWA precache |
| `@fontsource/ibm-plex-mono` | `5.3.0` | Self-hosted monospace font | Bundled into PWA precache |

## Development & Verification Dependencies

| Package | Version | Role |
| --- | --- | --- |
| `typescript` (`npm:@typescript/typescript6`) | `^6.0.2` | Primary TypeScript compiler used by `npm run typecheck` (`tsc --noEmit`) |
| `@typescript/native` (`npm:typescript`) | `^7.0.2` | Native TS tooling package present in `devDependencies` |
| `tsx` | `^4.21.0` | TypeScript loader for `node --import tsx --test` |
| `eslint` | `^10.17.0` | Linter (`npm run lint`) |
| `@eslint/js` | `^10.0.1` | Base ESLint rules |
| `typescript-eslint` | `^8.75.0` | TypeScript ESLint parser and rules |
| `eslint-plugin-react-hooks` | `^7.1.1` | React hooks dependency/rules checks |
| `globals` | `^17.15.0` | Standard browser/node globals for ESLint |
| `tailwindcss` | `^4.3.3` | Utility CSS engine |
| `vite-plugin-pwa` | `^2.0.0` | Workbox service worker (`generateSW`) and web manifest (64 precached entries) |
| `playwright` | `^1.65.1` | Headless Chromium verification (`npm run test:browser`) |
| `@capacitor/cli` | `^8.7.1` | `npm run cap:sync` Android asset synchronization |
| `@types/node` | `^22.14.0` | Node.js type definitions |
| `@types/react` / `@types/react-dom` | `^19.3.0` | React 19 type definitions |

## Offline & Privacy Guarantees

- Zero runtime CDN font or analytics dependencies — all fonts, audio samples (30 piano MP3s), and assets are self-hosted and precached by Workbox (`dist/sw.js`).
- No backend API server or cloud database dependencies; all persistence is device-local.
- Avoid adding new runtime packages unless strictly needed for a roadmap phase (e.g., evaluate parser quality, bundle size, and license before adding any MEI/MSCZ/Guitar Pro/OMR library).
