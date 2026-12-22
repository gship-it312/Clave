const DB_NAME = 'clave_sample_blobs_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

// In-memory fallback used in non-browser/SSR/private-mode contexts without IndexedDB.
const memoryFallback = new Map<string, ArrayBuffer>();
const MAX_MEMORY_FALLBACK_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name ?? '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return /quota/i.test(`${name} ${message}`);
}

export function resetSampleBlobDbForTests(): void {
  dbPromise = null;
  memoryFallback.clear();
}

function getMemoryFallbackBytes(): number {
  let total = 0;
  for (const buf of memoryFallback.values()) {
    total += buf.byteLength;
  }
  return total;
}

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore close error
          }
          dbPromise = null;
        };
        if ('onclose' in db) {
          db.onclose = () => {
            dbPromise = null;
          };
        }
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function putSampleBlob(sampleId: string, bytes: ArrayBuffer | Uint8Array): Promise<void> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const buffer = copy.buffer;

  const db = await openBlobDb();
  if (!db) {
    const existingBytes = memoryFallback.get(sampleId)?.byteLength ?? 0;
    const projectedBytes = getMemoryFallbackBytes() - existingBytes + buffer.byteLength;
    if (projectedBytes > MAX_MEMORY_FALLBACK_BYTES) {
      const err = new Error(
        'In-memory sample storage limit exceeded (25 MB). Delete unused samples or enable IndexedDB.'
      );
      err.name = 'QuotaExceededError';
      throw err;
    }
    memoryFallback.set(sampleId, buffer);
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const fail = (rawErr: unknown) => {
      if (settled) return;
      settled = true;
      if (isQuotaExceededError(rawErr)) {
        const err = new Error(
          'Browser storage quota exceeded while saving audio sample. Free space or delete unused samples.'
        );
        err.name = 'QuotaExceededError';
        reject(err);
        return;
      }
      reject(rawErr instanceof Error ? rawErr : new Error('Failed to write sample blob.'));
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(buffer, sampleId);
      req.onerror = () => fail(req.error ?? tx.error ?? new Error('Failed to write sample blob.'));
      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      tx.onerror = () => fail(tx.error ?? new Error('Failed to write sample blob.'));
      tx.onabort = () => fail(tx.error ?? new Error('Sample blob write was aborted (possibly due to storage quota).'));
    } catch (err) {
      fail(err);
    }
  });
}

export async function getSampleBlob(sampleId: string): Promise<ArrayBuffer | null> {
  const db = await openBlobDb();
  if (!db) {
    const found = memoryFallback.get(sampleId);
    return found ? found.slice(0) : null;
  }

  return new Promise<ArrayBuffer | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(sampleId);
      req.onsuccess = () => {
        const value = req.result;
        if (value instanceof ArrayBuffer) resolve(value.slice(0));
        else if (value instanceof Uint8Array) resolve(value.slice().buffer);
        else resolve(null);
      };
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteSampleBlob(sampleId: string): Promise<void> {
  const db = await openBlobDb();
  if (!db) {
    memoryFallback.delete(sampleId);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(sampleId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listStoredSampleBlobIds(): Promise<string[]> {
  const db = await openBlobDb();
  if (!db) return Array.from(memoryFallback.keys());

  return new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result ?? []).map((k) => String(k)));
      req.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function syncSampleBlobsWithLibrary(
  retainedSampleIds: ReadonlySet<string> | readonly string[]
): Promise<string[]> {
  const keep =
    retainedSampleIds instanceof Set ? retainedSampleIds : new Set(retainedSampleIds);
  const storedIds = await listStoredSampleBlobIds();
  const removedIds: string[] = [];
  for (const id of storedIds) {
    if (!keep.has(id)) {
      await deleteSampleBlob(id);
      removedIds.push(id);
    }
  }
  return removedIds;
}

export async function clearAllSampleBlobs(): Promise<void> {
  memoryFallback.clear();
  const db = await openBlobDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
