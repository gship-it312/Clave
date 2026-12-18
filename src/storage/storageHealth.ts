import { recordLocalDiagnostic } from '../utils/localDiagnostics';
import {
  CURRENT_SCHEMA_VERSION,
  MANAGED_STORAGE_KEYS,
  QUARANTINE_KEY_REGEX,
  QUARANTINE_SUFFIX,
  VersionedCollection,
  isQuarantineStorageKey,
  isRecord,
  isValidSchemaVersionNumber,
} from './storageKeys';

export type StorageHealthState = 'ok' | 'write-failed' | 'unavailable';
export type StorageOperationKind = 'write' | 'remove' | 'quarantine';

export interface StorageFailedOperation {
  key: string;
  operation: StorageOperationKind;
  message: string;
}

export type StorageHealth = {
  state: StorageHealthState;
  failedKeys: readonly string[];
  failedOperations: readonly StorageFailedOperation[];
  lastError: string | null;
};

export type StorageWriteBlockedReason =
  | 'quarantine-failed'
  | 'future-schema'
  | 'read-error'
  | 'storage-unavailable'
  | 'write-error';

export interface StorageWriteResult {
  key: string;
  ok: boolean;
  blockedReason: StorageWriteBlockedReason | null;
  message: string | null;
}

const failedStorageKeys = new Set<string>();
const failedOperationsMap = new Map<string, StorageFailedOperation>();
let storageUnavailable = false;
let cachedStorageHealth: StorageHealth = Object.freeze({
  state: 'ok',
  failedKeys: Object.freeze([] as string[]),
  failedOperations: Object.freeze([] as StorageFailedOperation[]),
  lastError: null,
});
const storageHealthListeners = new Set<() => void>();
let lastStorageWriteResult: StorageWriteResult | null = null;

function syncStorageHealth(): void {
  const nextState: StorageHealthState =
    failedStorageKeys.size > 0 || failedOperationsMap.size > 0
      ? 'write-failed'
      : storageUnavailable
        ? 'unavailable'
        : 'ok';
  const nextKeys = Array.from(failedStorageKeys);
  const nextOps = Array.from(failedOperationsMap.values());
  const nextLastError = nextOps.length > 0 ? nextOps[nextOps.length - 1].message : null;
  const unchanged =
    cachedStorageHealth.state === nextState &&
    cachedStorageHealth.lastError === nextLastError &&
    cachedStorageHealth.failedKeys.length === nextKeys.length &&
    cachedStorageHealth.failedKeys.every((k, i) => k === nextKeys[i]) &&
    cachedStorageHealth.failedOperations.length === nextOps.length &&
    cachedStorageHealth.failedOperations.every(
      (op, i) =>
        op.key === nextOps[i].key &&
        op.operation === nextOps[i].operation &&
        op.message === nextOps[i].message
    );
  if (unchanged) return;

  cachedStorageHealth = Object.freeze({
    state: nextState,
    failedKeys: Object.freeze(nextKeys),
    failedOperations: Object.freeze(nextOps.map((op) => Object.freeze({ ...op }))),
    lastError: nextLastError,
  });
  for (const listener of storageHealthListeners) {
    listener();
  }
}

function defaultStorageErrorMessage(operation: StorageOperationKind, key: string): string {
  const label = key.replace(/^clave_/, '').replace(/_/g, ' ');
  if (operation === 'remove') {
    return `Unable to remove stored data (${label}) from browser storage.`;
  }
  if (operation === 'quarantine') {
    return `Unable to preserve unreadable stored data (${label}) in quarantine storage.`;
  }
  return `Unable to save stored data (${label}) to browser storage.`;
}

export function reportOperationResult(
  key: string,
  operation: StorageOperationKind,
  ok: boolean,
  message?: string
): void {
  const opKey = `${operation}:${key}`;
  if (ok) {
    storageUnavailable = false;
    failedOperationsMap.delete(opKey);
    if (operation === 'write' || operation === 'remove') {
      failedOperationsMap.delete(`write:${key}`);
      failedOperationsMap.delete(`remove:${key}`);
    }
    const stillHasFailureForKey = Array.from(failedOperationsMap.values()).some(
      (entry) => entry.key === key
    );
    if (!stillHasFailureForKey) {
      failedStorageKeys.delete(key);
    }
  } else {
    const resolvedMessage = message ?? defaultStorageErrorMessage(operation, key);
    failedStorageKeys.add(key);
    failedOperationsMap.set(opKey, {
      key,
      operation,
      message: resolvedMessage,
    });
    recordLocalDiagnostic({
      kind: 'storage',
      location: `storage.${operation}`,
      message: resolvedMessage,
    });
  }
  syncStorageHealth();
}

export function setLastStorageWriteResult(result: StorageWriteResult): void {
  lastStorageWriteResult = Object.freeze({ ...result });
}

export function getLastStorageWriteResult(): StorageWriteResult | null {
  return lastStorageWriteResult;
}

export function reportWriteResult(key: string, ok: boolean, message?: string): void {
  reportOperationResult(key, 'write', ok, message);
  if (ok) {
    setLastStorageWriteResult({
      key,
      ok: true,
      blockedReason: null,
      message: null,
    });
  } else {
    setLastStorageWriteResult({
      key,
      ok: false,
      blockedReason: 'write-error',
      message: message ?? defaultStorageErrorMessage('write', key),
    });
  }
}

export function reportBlockedWrite(
  key: string,
  reason: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>
): void {
  const label = key.replace(/^clave_/, '').replace(/_/g, ' ');
  const message =
    reason === 'future-schema'
      ? `Saving stored data (${label}) was blocked because it uses a newer schema version.`
      : reason === 'read-error'
        ? `Saving stored data (${label}) was blocked because existing storage could not be read safely.`
        : `Saving stored data (${label}) was blocked because existing unreadable data could not be preserved in quarantine.`;
  reportOperationResult(key, 'write', false, message);
  setLastStorageWriteResult({
    key,
    ok: false,
    blockedReason: reason,
    message,
  });
}

export function getStorageHealth(): StorageHealth {
  return cachedStorageHealth;
}

export function subscribeStorageHealth(listener: () => void): () => void {
  storageHealthListeners.add(listener);
  return () => {
    storageHealthListeners.delete(listener);
  };
}

export function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      if (!storageUnavailable) {
        storageUnavailable = true;
        syncStorageHealth();
      }
      return null;
    }
    const store = globalThis.localStorage;
    if (!store) {
      if (!storageUnavailable) {
        storageUnavailable = true;
        syncStorageHealth();
      }
      return null;
    }
    if (storageUnavailable) {
      storageUnavailable = false;
      syncStorageHealth();
    }
    return store;
  } catch (err) {
    if (!storageUnavailable) {
      storageUnavailable = true;
      syncStorageHealth();
      recordLocalDiagnostic({
        kind: 'storage',
        location: 'getSafeStorage',
        message: 'localStorage access blocked',
        error: err,
      });
    }
    return null;
  }
}

export type StoredCollectionStatus =
  | 'absent'
  | 'legacy-array'
  | 'versioned'
  | 'future-schema'
  | 'malformed-json'
  | 'invalid-structure'
  | 'read-error';

export interface ReadRawItemsResult {
  items: unknown[];
  wasLegacyArray: boolean;
  status: StoredCollectionStatus;
  futureSchemaVersion?: number;
  quarantineFailed?: boolean;
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
}

export function unwrapStoredCollection(parsed: unknown): {
  items: unknown[] | null;
  futureSchemaVersion?: number;
  status: 'legacy-array' | 'versioned' | 'future-schema' | 'invalid-structure';
} {
  if (Array.isArray(parsed)) {
    return { items: parsed, status: 'legacy-array' };
  }
  if (!isRecord(parsed)) {
    return { items: null, status: 'invalid-structure' };
  }
  if (parsed.schemaVersion !== undefined) {
    if (!isValidSchemaVersionNumber(parsed.schemaVersion)) {
      return { items: null, status: 'invalid-structure' };
    }
    if (parsed.schemaVersion > CURRENT_SCHEMA_VERSION) {
      return {
        items: null,
        futureSchemaVersion: parsed.schemaVersion,
        status: 'future-schema',
      };
    }
  }
  if (!Array.isArray(parsed.items)) {
    return { items: null, status: 'invalid-structure' };
  }
  return { items: parsed.items, status: 'versioned' };
}

export function quarantineRaw(
  storage: Storage,
  key: string,
  raw: string
): { ok: boolean; quarantineKey: string | null } {
  if (raw === '') return { ok: true, quarantineKey: null };
  const baseKey = `${key}${QUARANTINE_SUFFIX}`;
  try {
    for (let slot = 1; slot <= 50; slot++) {
      const candidateKey = slot === 1 ? baseKey : `${baseKey}_${slot}`;
      const existing = storage.getItem(candidateKey);
      if (existing === raw) {
        reportOperationResult(key, 'quarantine', true);
        return { ok: true, quarantineKey: candidateKey };
      }
      if (existing === null) {
        storage.setItem(candidateKey, raw);
        const persisted = storage.getItem(candidateKey);
        if (persisted !== raw) {
          reportOperationResult(
            key,
            'quarantine',
            false,
            'Unable to verify quarantined backup entry in browser storage.'
          );
          return { ok: false, quarantineKey: null };
        }
        reportOperationResult(key, 'quarantine', true);
        return { ok: true, quarantineKey: candidateKey };
      }
    }
    reportOperationResult(
      key,
      'quarantine',
      false,
      'Quarantine limit reached; unable to preserve additional unreadable payload.'
    );
    return { ok: false, quarantineKey: null };
  } catch {
    reportOperationResult(
      key,
      'quarantine',
      false,
      'Browser storage failed while preserving unreadable data in quarantine.'
    );
    return { ok: false, quarantineKey: null };
  }
}

export function listQuarantinedKeys(): string[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  const found = new Set<string>();
  try {
    for (const key of MANAGED_STORAGE_KEYS) {
      const corruptKey = `${key}${QUARANTINE_SUFFIX}`;
      if (storage.getItem(corruptKey) !== null) {
        found.add(corruptKey);
      }
    }
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith('clave_') && isQuarantineStorageKey(k)) {
        found.add(k);
      }
    }
  } catch (err) {
    recordLocalDiagnostic({
      kind: 'storage',
      location: 'listQuarantinedKeys',
      message: 'Failed enumerating quarantined keys',
      error: err,
    });
  }
  return Array.from(found);
}

export function exportQuarantinedJson(): string {
  const storage = getSafeStorage();
  const payload: Record<string, string> = {};
  if (!storage) return JSON.stringify(payload, null, 2);
  for (const key of listQuarantinedKeys()) {
    try {
      const raw = storage.getItem(key);
      if (raw !== null) {
        payload[key] = raw;
      }
    } catch (err) {
      recordLocalDiagnostic({
        kind: 'storage',
        location: 'exportQuarantinedJson',
        message: `Failed reading quarantined key ${key}`,
        error: err,
      });
    }
  }
  return JSON.stringify(payload, null, 2);
}

export function removeManagedStorageKey(
  storage: Storage | null,
  key: string,
  errorMessage: string
): boolean {
  if (!storage) {
    reportOperationResult(key, 'remove', false, errorMessage);
    return false;
  }
  try {
    if (storage.getItem(key) === null) {
      reportOperationResult(key, 'remove', true);
      return true;
    }
  } catch {
    reportOperationResult(key, 'remove', false, errorMessage);
    return false;
  }

  let threw = false;
  try {
    storage.removeItem(key);
  } catch {
    threw = true;
  }

  let stillPresent: boolean;
  try {
    stillPresent = storage.getItem(key) !== null;
  } catch {
    stillPresent = true;
  }

  if (threw || stillPresent) {
    reportOperationResult(key, 'remove', false, errorMessage);
    return false;
  }

  reportOperationResult(key, 'remove', true);
  return true;
}

export function discardQuarantine(): boolean {
  const storage = getSafeStorage();
  if (!storage) {
    reportOperationResult('clave_quarantine', 'remove', false, 'Browser storage is unavailable.');
    return false;
  }
  const keys = listQuarantinedKeys();
  let allOk = true;
  for (const key of keys) {
    const ok = removeManagedStorageKey(
      storage,
      key,
      'Unable to remove quarantined backup entry from browser storage.'
    );
    const sourceKey = key.replace(QUARANTINE_KEY_REGEX, '');
    if (ok) {
      reportOperationResult(sourceKey, 'quarantine', true);
    } else {
      allOk = false;
    }
  }
  if (allOk) {
    for (const op of Array.from(failedOperationsMap.values())) {
      if (op.operation === 'quarantine') {
        reportOperationResult(op.key, 'quarantine', true);
      }
    }
  }
  return allOk;
}

export function readRawItems(storage: Storage, key: string): ReadRawItemsResult {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch (err) {
    recordLocalDiagnostic({
      kind: 'storage',
      location: `readRawItems:${key}`,
      message: 'Failed reading storage item',
      error: err,
    });
    return {
      items: [],
      wasLegacyArray: false,
      status: 'read-error',
      safeToModify: false,
      blockedReason: 'read-error',
    };
  }
  if (raw === null) {
    return { items: [], wasLegacyArray: false, status: 'absent', safeToModify: true };
  }
  if (raw.trim() === '') {
    const q = quarantineRaw(storage, key, raw);
    return {
      items: [],
      wasLegacyArray: false,
      status: 'malformed-json',
      quarantineFailed: !q.ok,
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    recordLocalDiagnostic({
      kind: 'storage',
      location: `readRawItems:${key}`,
      message: 'Quarantining malformed JSON payload',
      error: err,
    });
    const q = quarantineRaw(storage, key, raw);
    return {
      items: [],
      wasLegacyArray: false,
      status: 'malformed-json',
      quarantineFailed: !q.ok,
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }

  const unwrapped = unwrapStoredCollection(parsed);
  if (unwrapped.status === 'future-schema') {
    return {
      items: [],
      wasLegacyArray: false,
      status: 'future-schema',
      futureSchemaVersion: unwrapped.futureSchemaVersion,
      safeToModify: false,
      blockedReason: 'future-schema',
    };
  }
  if (!unwrapped.items) {
    const q = quarantineRaw(storage, key, raw);
    return {
      items: [],
      wasLegacyArray: false,
      status: 'invalid-structure',
      quarantineFailed: !q.ok,
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  return {
    items: unwrapped.items,
    wasLegacyArray: unwrapped.status === 'legacy-array',
    status: unwrapped.status,
    safeToModify: true,
  };
}

export function wrapVersioned<T>(items: T[]): VersionedCollection<T> {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    items,
  };
}

export function writeVersionedCollection<T>(storage: Storage, key: string, items: T[]): boolean {
  const existingState = readRawItems(storage, key);
  if (!existingState.safeToModify) {
    return false;
  }
  try {
    storage.setItem(key, JSON.stringify(wrapVersioned(items)));
    return true;
  } catch (err) {
    recordLocalDiagnostic({
      kind: 'storage',
      location: `writeVersionedCollection:${key}`,
      message: 'Failed writing versioned collection',
      error: err,
    });
    return false;
  }
}
