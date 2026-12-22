import { CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY } from './storageKeys';

/**
 * Reads an optional runtime localStorage override for the continuous practice
 * layout feature flag. Returns `null` when unset or when storage is unavailable.
 */
export function readContinuousPracticeFlagOverride(): boolean | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      const override = globalThis.localStorage.getItem(CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY);
      if (override === 'false' || override === '0' || override === 'off') {
        return false;
      }
      if (override === 'true' || override === '1' || override === 'on') {
        return true;
      }
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}
