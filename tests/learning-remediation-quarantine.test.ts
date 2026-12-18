import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEARNING_STATE_KEY,
  SESSIONS_KEY,
  discardQuarantine,
  exportProgressJson,
  listQuarantinedKeys,
  loadLearningState,
  loadSessions,
  saveLearningState,
  saveSession,
} from '../src/storage/progressStore.ts';
import { createEmptyLearningState } from '../src/learning/skillTracker.ts';
import type { PracticeSessionRecord } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();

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

describe('Phase 12 WP 12.3: Quarantine unreadable stored data', () => {
  it('quarantines unreadable sessions JSON on load/save while keeping the first corrupt copy', () => {
    const rawCorrupt = '{bad';
    mockStorage.setItem(SESSIONS_KEY, rawCorrupt);

    assert.deepEqual(loadSessions(), []);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), rawCorrupt);

    // Saving a valid session preserves the quarantine copy
    const saved = saveSession(makeSampleSession('valid-after-corrupt'));
    assert.equal(saved.length, 1);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), rawCorrupt);
    assert.ok(listQuarantinedKeys().includes(`${SESSIONS_KEY}__corrupt`));

    // Quarantine keys are excluded from exportProgressJson()
    const exported = JSON.parse(exportProgressJson()) as Record<string, unknown>;
    assert.equal(`${SESSIONS_KEY}__corrupt` in exported, false);

    discardQuarantine();
    assert.deepEqual(listQuarantinedKeys(), []);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), null);
  });

  it('quarantines unreadable learning-state JSON and preserves valid data without quarantine keys', () => {
    const rawCorruptLearning = '{bad-learning';
    mockStorage.setItem(LEARNING_STATE_KEY, rawCorruptLearning);

    const loaded = loadLearningState();
    assert.deepEqual(loaded.attemptSummaries, []);
    assert.equal(mockStorage.getItem(`${LEARNING_STATE_KEY}__corrupt`), rawCorruptLearning);

    const nextState = createEmptyLearningState();
    assert.equal(saveLearningState(nextState), true);
    assert.equal(mockStorage.getItem(`${LEARNING_STATE_KEY}__corrupt`), rawCorruptLearning);

    discardQuarantine();
    mockStorage.clear();

    // Valid data must never create any quarantine key
    saveSession(makeSampleSession('clean-sess'));
    saveLearningState(createEmptyLearningState());
    assert.deepEqual(listQuarantinedKeys(), []);
  });
});
