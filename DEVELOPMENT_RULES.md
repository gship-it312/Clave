# Clave Development Rules

These rules apply to every feature, bug fix, and refactor in this repository.

## 1. Architectural Boundaries
- Keep `src/types/`, `src/engine/`, `src/storage/`, `src/utils/`, `src/data/`, `src/learning/`, `src/compositionIntelligence/`, and `src/audio/` free of React and `src/components/` imports.
- Inside `src/midi/`, only `useWebMidi.ts`, `activeNotesStore.ts`, and `lastMessageStore.ts` may import React (`*Core.ts`, `midiEventNormalizer.ts`, and `appInputHelpers.ts` stay pure).
- Never deep-import internal validator submodules (`src/learning/exercise/validators/*`) outside `src/learning/exercise/exerciseValidator.ts`.
- Never introduce new runtime circular dependencies between modules. Use `import type` for type-only cross-references.
- Automated checks live in `tests/phase9-architecture.test.ts` and `tests/learning-architecture-boundaries.test.ts` (run automatically via `npm run test:unit`).

## 2. Storage & Data Safety
- Local-first only: never add required accounts, remote telemetry, or analytics.
- Access `localStorage` only through `src/storage/` (the sole existing exception is the feature-flag override helper in `src/learning/practiceNavigation.ts`).
- Register every persisted key in `src/storage/storageKeys.ts` (`MANAGED_STORAGE_KEYS`), with explicit bounds, normalizers, and backup/restore coverage.
- Never silently discard unreadable learner data; quarantine corrupt payloads under `<key>__corrupt` and leave rollback paths intact for quota failures.
- Bump `CURRENT_SCHEMA_VERSION` / `CURRENT_BACKUP_VERSION` and add backward-compatible migration tests whenever persisted shapes change.

## 3. Curriculum & Pedagogical Integrity
- Never mutate `Piece` or `NoteEvent` objects inside analyzers or UI views.
- Never change lesson IDs, skill IDs, curriculum ordering, or manifest slot codes without an explicit migration plan and updating the SHA-256 characterization tests in `tests/learning-*-characterization.test.ts`.
- Never let UI hint toggles (such as hiding keyboard target highlights) alter exercise scoring, evaluation rules, or skill evidence.
- Keep Flow/Wait evaluation driven by the monotonic timeline in `src/engine/timingEngine.ts` and explicit states in `src/engine/flowStart.ts`.

## 4. Incremental Refactoring Discipline (Phase 0.6)
- Write and pass characterization tests **before** moving behavior or splitting a module.
- Extract pure types/helpers first, then domain services, then UI subcomponents.
- Preserve public exports via facades/re-exports while callers remain stable.
- Avoid big-bang rewrites, mass renames, or mixing architecture refactors with behavior changes in one step.

## 5. Verification Commands
Run after non-trivial changes:
- `npm run typecheck` — TypeScript check (`tsc --noEmit`).
- `npm run lint` — ESLint check across the repository.
- `npm run test:unit` — unit, domain, SSR, and architecture boundary suites (currently 546+ tests across 128+ suites, 111 `*.test.ts` files).
- `npm run test:build` — clean production build + PWA manifest/precache verification (70 entries).
- `npm run test:browser` — headless Chromium smoke test including offline service worker reload (`offlineReload=200`).
- `npm run verify` — runs `typecheck`, `lint`, `test:unit`, `test:build`, and `test:browser` together.

Note: any new unit test you want executed by `npm run test:unit` must match one of the globs in `package.json` (for example `tests/learning-*.test.ts`).

## 6. Environment & Build Notes
- Preserve `DISABLE_HMR` handling in `vite.config.ts`.
- Avoid `window.alert` / `window.open`; use in-app banners/modals so iframe and Android Capacitor environments remain clean.
- Keep all fonts, piano samples, and assets self-hosted so offline PWA and Android builds work identically.

## 7. Localization (i18n) Discipline
- Every new or modified user-facing string (titles, buttons, hints, ARIA labels, empty states, error messages, modal text) must be added to `src/i18n/` (`types.ts` + all 10 active locale catalogs in `catalogs.ts`: `en`, `ru`, `ro`, `uk`, `de`, `es`, `fr`, `it`, `pt`, `pl`) in the **same change**.
- Never hardcode English prose directly in JSX/TSX components when updating UI.
- Keep UI language strictly independent from note-naming conventions (e.g., C/D/E vs Do/Re/Mi).
- Verify catalog parity across all 10 active locales via `tests/learning-phase7-i18n-a11y.test.ts`.

