import { recordLocalDiagnostic } from './localDiagnostics';

export const CHUNK_RELOAD_GUARD_KEY = 'clave_chunk_reload_once_v1';

export interface ChunkRetryDeps {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  reload?: () => void;
  now?: () => number;
}

const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : String(err);
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|dynamically imported module/i.test(
    `${name} ${message}`
  );
}

function getSessionStorageSafe(
  override?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (override !== undefined) return override;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return null;
}

export async function loadWithChunkRetry<T>(
  importer: () => Promise<T>,
  deps: ChunkRetryDeps = {}
): Promise<T> {
  const storage = getSessionStorageSafe(deps.storage);
  const now = deps.now ?? (() => Date.now());
  try {
    const mod = await importer();
    try {
      storage?.removeItem(CHUNK_RELOAD_GUARD_KEY);
    } catch {
      // Ignore storage cleanup failures
    }
    return mod;
  } catch (err) {
    if (isChunkLoadError(err)) {
      recordLocalDiagnostic({
        kind: 'chunk',
        location: 'loadWithChunkRetry',
        message: 'Dynamic module chunk failed to load',
        error: err,
      });

      const currentMs = now();
      let alreadyReloadedRecently = false;
      try {
        const prevRaw = storage?.getItem(CHUNK_RELOAD_GUARD_KEY);
        const prevMs = prevRaw ? Number(prevRaw) : NaN;
        if (Number.isFinite(prevMs) && currentMs - prevMs < RELOAD_COOLDOWN_MS) {
          alreadyReloadedRecently = true;
        } else {
          storage?.setItem(CHUNK_RELOAD_GUARD_KEY, String(currentMs));
        }
      } catch {
        // If sessionStorage is unavailable, avoid triggering an unguarded reload loop
        alreadyReloadedRecently = true;
      }

      if (!alreadyReloadedRecently) {
        const reload =
          deps.reload ??
          (typeof window !== 'undefined' && typeof window.location?.reload === 'function'
            ? () => window.location.reload()
            : undefined);
        if (reload) {
          reload();
          // Keep promise pending briefly while browser navigates so ErrorBoundary doesn't flash mid-reload
          return await new Promise<T>(() => {});
        }
      }
    }
    throw err;
  }
}
