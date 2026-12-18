export type PersistentStorageStatus = 'persisted' | 'best-effort' | 'unsupported';

export interface StorageEstimate {
  usageBytes: number;
  quotaBytes: number;
}

export async function requestPersistentStorage(): Promise<PersistentStorageStatus> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return 'unsupported';
    }
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return 'persisted';
    }
    const granted = await navigator.storage.persist();
    return granted ? 'persisted' : 'best-effort';
  } catch {
    return 'unsupported';
  }
}

export async function getPersistentStorageStatus(): Promise<PersistentStorageStatus> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
      return 'unsupported';
    }
    const persisted = await navigator.storage.persisted();
    return persisted ? 'persisted' : 'best-effort';
  } catch {
    return 'unsupported';
  }
}

export async function getStorageEstimate(): Promise<StorageEstimate | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return null;
    }
    const estimate = await navigator.storage.estimate();
    if (typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') {
      return null;
    }
    return {
      usageBytes: estimate.usage,
      quotaBytes: estimate.quota,
    };
  } catch {
    return null;
  }
}
