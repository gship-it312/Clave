import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_PIECE_KEY,
  COMPLETED_LESSONS_KEY,
  CURRENT_BACKUP_VERSION,
  CURRENT_SCHEMA_VERSION,
  CUSTOM_PIECES_KEY,
  SESSIONS_KEY,
  THEME_KEY,
  clearAllSessions,
  deleteCustomPiece,
  exportProgressJson,
  getStorageSchemaVersion,
  importProgressJson,
  loadActivePieceId,
  loadCompletedLessons,
  loadCustomPieces,
  loadSessions,
  loadThemePreference,
  markLessonCompleted,
  migrateStorage,
  saveActivePieceId,
  saveCustomPiece,
  saveSession,
  saveThemePreference,
} from '../src/storage/progressStore.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  public maxBytes: number | null = null;

  get length(): number {
    return this.store.size;
  }

  private totalBytesWith(key: string, nextVal: string): number {
    let total = 0;
    for (const [k, v] of this.store.entries()) {
      if (k !== key) total += k.length + v.length;
    }
    return total + key.length + nextVal.length;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    const str = String(value);
    if (this.maxBytes !== null && this.totalBytesWith(key, str) > this.maxBytes) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, str);
  }
}

function makeSampleSession(overrides: Partial<PracticeSessionRecord> = {}): PracticeSessionRecord {
  return {
    id: 'sess-1',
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
    ...overrides,
  };
}

function makeSamplePiece(overrides: Partial<Piece> = {}): Piece {
  return {
    id: 'custom-1',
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
    ...overrides,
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

describe('Phase 8: Schema migrations & runtime storage validation', () => {
  it('migrates legacy v1 plain arrays to v2 schema while preserving valid data and preferences', () => {
    const validSession = makeSampleSession({ id: 'legacy-s1' });
    const corruptSession = { id: 'bad-s', pieceId: 'x', accuracyPct: 'not-a-number' };
    const validPiece = makeSamplePiece({ id: 'legacy-p1' });
    const corruptPiece = { id: 'bad-p', title: 'Empty', notes: [] };

    mockStorage.setItem(SESSIONS_KEY, JSON.stringify([validSession, corruptSession, validSession]));
    mockStorage.setItem(CUSTOM_PIECES_KEY, JSON.stringify([validPiece, corruptPiece]));
    mockStorage.setItem(COMPLETED_LESSONS_KEY, JSON.stringify(['lesson-1', '', 42, 'lesson-1', 'lesson-2']));
    mockStorage.setItem(THEME_KEY, 'dark');
    mockStorage.setItem(ACTIVE_PIECE_KEY, 'legacy-p1');

    assert.equal(getStorageSchemaVersion(), 1);

    const migratedTo = migrateStorage();
    assert.equal(migratedTo, CURRENT_SCHEMA_VERSION);
    assert.equal(getStorageSchemaVersion(), CURRENT_SCHEMA_VERSION);

    const sessions = loadSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].id, 'legacy-s1');

    const pieces = loadCustomPieces();
    assert.equal(pieces.length, 1);
    assert.equal(pieces[0].id, 'legacy-p1');

    assert.deepEqual(loadCompletedLessons(), ['lesson-1', 'lesson-2']);
    assert.equal(loadThemePreference(), 'dark');
    assert.equal(loadActivePieceId(), 'legacy-p1');

    // Stored payload now carries explicit v2 envelope
    const rawEnvelope = JSON.parse(mockStorage.getItem(SESSIONS_KEY)!);
    assert.equal(rawEnvelope.schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.equal(rawEnvelope.items.length, 1);
  });

  it('handles corrupt JSON and unavailable localStorage gracefully without throwing', () => {
    mockStorage.setItem(SESSIONS_KEY, '{broken-json');
    mockStorage.setItem(CUSTOM_PIECES_KEY, 'not-array');
    mockStorage.setItem(COMPLETED_LESSONS_KEY, '{oops');
    assert.deepEqual(loadSessions(), []);
    assert.deepEqual(loadCustomPieces(), []);
    assert.deepEqual(loadCompletedLessons(), []);

    // Simulate browser blocking localStorage getter (SecurityError)
    Object.defineProperty(globalThis, 'localStorage', {
      get() {
        throw new Error('SecurityError');
      },
      configurable: true,
    });

    assert.deepEqual(loadSessions(), []);
    assert.deepEqual(loadCustomPieces(), []);
    assert.deepEqual(loadCompletedLessons(), []);
    assert.equal(loadThemePreference(), null);
    assert.equal(loadActivePieceId(), null);
    assert.doesNotThrow(() => saveThemePreference('dark'));
    assert.doesNotThrow(() => saveActivePieceId('scale-c-major-1'));
    assert.doesNotThrow(() => clearAllSessions());
  });
});

describe('Phase 8: Backup export/import, validation, deduplication & atomic rollback', () => {
  it('exports v2 backups with preferences and imports both v1 and v2 backups with deduplication', () => {
    saveSession(makeSampleSession({ id: 's-existing', completedAt: '2026-11-21T10:00:00.000Z' }));
    saveCustomPiece(makeSamplePiece({ id: 'p-existing', title: 'Existing Piece' }));
    markLessonCompleted('lesson-1');
    saveThemePreference('dark');
    saveActivePieceId('p-existing');

    const exported = JSON.parse(exportProgressJson());
    assert.equal(exported.version, CURRENT_BACKUP_VERSION);
    assert.equal(exported.schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.deepEqual(exported.preferences, { activePieceId: 'p-existing', theme: 'dark' });

    // Import a legacy v1 backup containing a duplicate session ID and a new session + lesson + piece
    const v1Backup = JSON.stringify({
      version: 1,
      exportedAt: '2026-11-22T09:00:00.000Z',
      sessions: [
        makeSampleSession({ id: 's-existing', accuracyPct: 50 }), // duplicate id should not duplicate
        makeSampleSession({ id: 's-imported', completedAt: '2026-11-22T09:00:00.000Z' }),
      ],
      customPieces: [makeSamplePiece({ id: 'p-imported', title: 'Imported Piece' })],
      completedLessons: ['lesson-1', 'lesson-3'],
    });

    const merged = importProgressJson(v1Backup);
    assert.equal(merged.sessions.length, 2);
    assert.equal(merged.sessions[0].id, 's-imported'); // sorted newest first
    assert.equal(merged.customPieces.length, 2);
    assert.deepEqual(merged.completedLessons, ['lesson-1', 'lesson-3']);
    assert.equal(merged.preferences.theme, 'dark');

    deleteCustomPiece('p-imported');
    assert.equal(loadCustomPieces().length, 1);
  });

  it('rejects untrusted/malformed backups and rolls back atomically on quota errors', () => {
    saveSession(makeSampleSession({ id: 'keep-s' }));
    saveCustomPiece(makeSamplePiece({ id: 'keep-p' }));
    markLessonCompleted('keep-lesson');
    saveThemePreference('light');

    const invalidPayloads = [
      '',
      '{not json',
      '[]',
      JSON.stringify({ version: 99, sessions: [] }),
      JSON.stringify({ foo: 'bar' }),
      JSON.stringify({ version: 2, sessions: 'not-an-array' }),
      JSON.stringify({ version: 2, sessions: [{ id: 'bad', accuracyPct: 'NaN' }] }),
      JSON.stringify({ version: 2, customPieces: [{ id: 'bad-p', title: 'X', notes: [{ midi: 200, startBeat: 0, durationBeats: 1 }] }] }),
      JSON.stringify({ version: 2, completedLessons: [''] }),
      JSON.stringify({ version: 2, preferences: { theme: 'neon' } }),
    ];

    for (const payload of invalidPayloads) {
      assert.throws(() => importProgressJson(payload));
    }

    // Existing valid data must be 100% intact after all failed imports
    assert.deepEqual(loadSessions().map((s) => s.id), ['keep-s']);
    assert.deepEqual(loadCustomPieces().map((p) => p.id), ['keep-p']);
    assert.deepEqual(loadCompletedLessons(), ['keep-lesson']);
    assert.equal(loadThemePreference(), 'light');

    // Measure current bytes and cap maxBytes so mergedSessions fits, then mergedPieces overflows QuotaExceededError
    let currentBytes = 0;
    for (let i = 0; i < mockStorage.length; i++) {
      const k = mockStorage.key(i)!;
      currentBytes += k.length + (mockStorage.getItem(k)?.length ?? 0);
    }
    const validIncomingBackup = JSON.stringify({
      version: 2,
      sessions: [makeSampleSession({ id: 'incoming-s' })],
      customPieces: [makeSamplePiece({ id: 'incoming-p' })],
      completedLessons: ['incoming-lesson'],
    });
    mockStorage.maxBytes = currentBytes + 400;

    assert.throws(() => importProgressJson(validIncomingBackup), /quota/i);
    mockStorage.maxBytes = null;

    // Atomic rollback preserved previous state across ALL keys
    assert.deepEqual(loadSessions().map((s) => s.id), ['keep-s']);
    assert.deepEqual(loadCustomPieces().map((p) => p.id), ['keep-p']);
    assert.deepEqual(loadCompletedLessons(), ['keep-lesson']);
  });

  it('handles storage quota errors gracefully when saving new sessions', () => {
    for (let i = 0; i < 25; i++) {
      saveSession(
        makeSampleSession({
          id: `s-${i}`,
          completedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
        })
      );
    }

    // Fail the first write attempt (full 26-session write), allow trimmed fallback write
    const origSet = mockStorage.setItem.bind(mockStorage);
    let attempts = 0;
    mockStorage.setItem = (k: string, v: string) => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      origSet(k, v);
    };

    const result = saveSession(
      makeSampleSession({
        id: 'newest-s',
        completedAt: '2026-11-25T00:00:00.000Z',
      })
    );
    assert.equal(result[0].id, 'newest-s');
    assert.equal(loadSessions()[0].id, 'newest-s');
  });
});
