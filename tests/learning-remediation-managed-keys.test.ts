import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as progressStore from '../src/storage/progressStore.ts';

describe('Phase 12 WP 12.7: Managed storage keys registry', () => {
  it('MANAGED_STORAGE_KEYS contains every exported *_KEY constant except SCHEMA_VERSION_KEY', () => {
    const exportedKeys = Object.entries(progressStore)
      .filter(([name, val]) => name.endsWith('_KEY') && name !== 'SCHEMA_VERSION_KEY' && typeof val === 'string')
      .map(([, val]) => val as string);

    assert.ok(exportedKeys.length >= 7);
    for (const key of exportedKeys) {
      assert.ok(
        (progressStore.MANAGED_STORAGE_KEYS as readonly string[]).includes(key),
        `MANAGED_STORAGE_KEYS is missing ${key}`
      );
    }
    assert.equal(
      (progressStore.MANAGED_STORAGE_KEYS as readonly string[]).includes(progressStore.SCHEMA_VERSION_KEY),
      false,
      'SCHEMA_VERSION_KEY should not be in MANAGED_STORAGE_KEYS'
    );
  });
});
