import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_PIECES_KEY,
  COMPLETED_LESSONS_KEY,
  SESSIONS_KEY,
  getStorageHealth,
  markLessonCompleted,
  saveCustomPiece,
  saveSession,
  subscribeStorageHealth,
} from '../src/storage/progressStore.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  public throwOnSet = false;

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, String(value));
  }
}

function makeSampleSession(id = 'sess-1'): PracticeSessionRecord {
  return {
    id,
    pieceId: 'scale-c-major-1',
    pieceTitle: 'C Major Scale (1 Octave)',
    category: 'scale',
    mode: 'wait',
    handFilter: 'right',
    tempoBpm: 80,
    accuracyPct: 95,
    perfectCount: 14,
    earlyCount: 1,
    lateCount: 0,
    missCount: 1,
    avgTimingOffsetMs: -8,
    maxStreak: 12,
    durationSec: 45,
    completedAt: '2026-11-20T12:00:00.000Z',
    weakNotes: { 65: 1 },
  };
}

function makeSamplePiece(id = 'custom-1'): Piece {
  return {
    id,
    title: 'Test Etude',
    composer: 'Tester',
    category: 'custom',
    difficulty: 'Foundational',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 84,
    totalBeats: 4,
    notes: [
      { id: 'n1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', velocity: 88 },
      { id: 'n2', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', velocity: 88 },
    ],
    description: 'Unit test piece',
  };
}

let mockStorage: MockStorage;

beforeEach(() => {
  mockStorage = new MockStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('Phase 12 WP 12.1: Storage health reporting', () => {
  it('reports write-failed when writes throw QuotaExceededError, notifies once per state change, and recovers on later write', () => {
    const initial = getStorageHealth();
    assert.equal(initial.state, 'ok');
    assert.deepEqual(initial.failedKeys, []);
    // Referentially stable while unchanged
    assert.equal(getStorageHealth(), initial);

    let notifications = 0;
    const unsubscribe = subscribeStorageHealth(() => {
      notifications += 1;
    });

    try {
      mockStorage.throwOnSet = true;

      saveSession(makeSampleSession('s-fail-1'));
      const afterSessionFail = getStorageHealth();
      assert.equal(afterSessionFail.state, 'write-failed');
      assert.ok(afterSessionFail.failedKeys.includes(SESSIONS_KEY));
      assert.equal(notifications, 1);

      // Repeated failure on the same key must not fire listeners again
      saveSession(makeSampleSession('s-fail-2'));
      assert.equal(notifications, 1);
      assert.equal(getStorageHealth(), afterSessionFail);

      // Failing lesson completion and custom piece adds their keys (state change per new failed key)
      markLessonCompleted('lesson-middle-c');
      assert.ok(getStorageHealth().failedKeys.includes(COMPLETED_LESSONS_KEY));
      assert.equal(notifications, 2);

      saveCustomPiece(makeSamplePiece('piece-fail'));
      assert.ok(getStorageHealth().failedKeys.includes(CUSTOM_PIECES_KEY));
      assert.equal(notifications, 3);

      // Recovering individual keys clears them until all keys succeed -> ok
      mockStorage.throwOnSet = false;
      saveSession(makeSampleSession('s-ok'));
      assert.equal(getStorageHealth().state, 'write-failed');
      assert.equal(getStorageHealth().failedKeys.includes(SESSIONS_KEY), false);
      assert.equal(notifications, 4);

      markLessonCompleted('lesson-middle-c');
      assert.equal(getStorageHealth().failedKeys.includes(COMPLETED_LESSONS_KEY), false);
      assert.equal(notifications, 5);

      saveCustomPiece(makeSamplePiece('piece-ok'));
      const recovered = getStorageHealth();
      assert.equal(recovered.state, 'ok');
      assert.deepEqual(recovered.failedKeys, []);
      assert.equal(notifications, 6);
    } finally {
      unsubscribe();
    }
  });
});
