import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPLETED_LESSONS_KEY,
  CREATIVE_PORTFOLIO_KEY,
  CURRENT_SCHEMA_VERSION,
  CUSTOM_PIECES_KEY,
  LEARNING_STATE_KEY,
  LESSON_PROGRESS_KEY,
  REPERTOIRE_EXPOSURE_KEY,
  SESSIONS_KEY,
  clearAllSessions,
  deleteCreativePortfolioArtifact,
  deleteCustomPiece,
  discardQuarantine,
  exportQuarantinedJson,
  getLastStorageWriteResult,
  getStorageHealth,
  getStorageSchemaVersion,
  importProgressJson,
  listQuarantinedKeys,
  loadCompletedLessons,
  loadCreativePortfolio,
  loadCustomPieces,
  loadLearningState,
  loadLessonProgress,
  loadSessions,
  markLessonCompleted,
  migrateStorage,
  recordLearningAttempt,
  recordLessonActivityCompletion,
  recordLessonDrillAccuracy,
  recordLessonKnowledgeCheck,
  recordRepertoireExposure,
  resetLearningProgress,
  resetLessonProgress,
  saveCreativePortfolioArtifact,
  saveCustomPiece,
  saveLearningState,
  saveLessonReflection,
  saveSession,
  subscribeStorageHealth,
} from '../src/storage/progressStore.ts';
import { createEmptyLearningState, syncLessonIntroductions } from '../src/learning/skillTracker.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  public throwOnRemoveKeys = new Set<string>();
  public silentDropRemoveKeys = new Set<string>();
  public throwOnSetPrefixes: string[] = [];
  public throwOnSetKeys = new Set<string>();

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
    if (this.throwOnRemoveKeys.has(key)) {
      const err = new Error('Simulated removeItem failure');
      err.name = 'SecurityError';
      throw err;
    }
    if (this.silentDropRemoveKeys.has(key)) {
      return;
    }
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    if (
      this.throwOnSetKeys.has(key) ||
      this.throwOnSetPrefixes.some((p) => key.startsWith(p))
    ) {
      const err = new Error('Simulated QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, String(value));
  }
}

function makeSampleSession(id = 'sess-p21'): PracticeSessionRecord {
  return {
    id,
    pieceId: 'scale-c-major-1',
    pieceTitle: 'C Major Scale (1 Octave)',
    category: 'scale',
    mode: 'wait',
    handFilter: 'right',
    tempoBpm: 80,
    accuracyPct: 94,
    perfectCount: 15,
    earlyCount: 0,
    lateCount: 0,
    missCount: 1,
    avgTimingOffsetMs: 0,
    maxStreak: 12,
    durationSec: 32,
    completedAt: '2026-12-01T10:00:00.000Z',
    weakNotes: { 65: 1 },
  };
}

function makeCustomPiece(id = 'custom-p21'): Piece {
  return {
    ...BUILTIN_REPERTOIRE[0],
    id,
    title: 'Phase 21 Custom Study',
    category: 'custom',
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
  // Ensure clean health tracker between tests
  clearAllSessions();
  resetLearningProgress();
  resetLessonProgress();
  discardQuarantine();
});

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('WP 21.1: Structural storage validation & quarantine', () => {
  it('loads valid legacy arrays and current versioned collections without creating quarantine keys', () => {
    const legacySessions = [makeSampleSession('legacy-1')];
    mockStorage.setItem(SESSIONS_KEY, JSON.stringify(legacySessions));
    const loadedLegacy = loadSessions();
    assert.equal(loadedLegacy.length, 1);
    assert.equal(loadedLegacy[0].id, 'legacy-1');
    assert.deepEqual(listQuarantinedKeys(), []);

    mockStorage.clear();
    mockStorage.setItem(
      CUSTOM_PIECES_KEY,
      JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, items: [makeCustomPiece('v3-1')] })
    );
    const loadedV3 = loadCustomPieces();
    assert.equal(loadedV3.length, 1);
    assert.equal(loadedV3[0].id, 'v3-1');
    assert.deepEqual(listQuarantinedKeys(), []);
  });

  it('quarantines malformed JSON and structurally invalid JSON envelopes byte-for-byte', () => {
    const malformed = '{unclosed-json';
    mockStorage.setItem(SESSIONS_KEY, malformed);
    assert.deepEqual(loadSessions(), []);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), malformed);

    // Valid JSON, structurally wrong shape (items is a string / plain object)
    const wrongShape = JSON.stringify({ schemaVersion: 3, items: 'not-an-array', extra: 42 });
    mockStorage.setItem(CUSTOM_PIECES_KEY, wrongShape);
    assert.deepEqual(loadCustomPieces(), []);
    assert.equal(mockStorage.getItem(`${CUSTOM_PIECES_KEY}__corrupt`), wrongShape);

    const primitiveJson = '"just-a-string"';
    mockStorage.setItem(COMPLETED_LESSONS_KEY, primitiveJson);
    assert.deepEqual(loadCompletedLessons(), []);
    assert.equal(mockStorage.getItem(`${COMPLETED_LESSONS_KEY}__corrupt`), primitiveJson);

    // Missing keys must remain normal empty state and never create quarantine keys
    assert.deepEqual(loadLessonProgress(), {});
    assert.equal(listQuarantinedKeys().includes(`${LESSON_PROGRESS_KEY}__corrupt`), false);
  });

  it('preserves unsupported future schema versions untouched across migrateStorage and saves', () => {
    const futurePayload = JSON.stringify({
      schemaVersion: 99,
      items: [makeSampleSession('future-session')],
      futureMetadata: { mode: 'experimental' },
    });
    mockStorage.setItem(SESSIONS_KEY, futurePayload);
    // Do NOT set SCHEMA_VERSION_KEY yet so migrateStorage() exercises v1/v3 path too
    const migrated = migrateStorage();
    assert.equal(migrated, CURRENT_SCHEMA_VERSION);
    assert.equal(mockStorage.getItem(SESSIONS_KEY), futurePayload);
    assert.equal(listQuarantinedKeys().length, 0);
    // Attempting a save on the future-version collection must not overwrite the v99 payload
    saveSession(makeSampleSession('current-v3-session'));
    assert.equal(mockStorage.getItem(SESSIONS_KEY), futurePayload);
    assert.equal(getStorageSchemaVersion() <= CURRENT_SCHEMA_VERSION, true);
  });

  it('never silently overwrites an existing quarantine entry and isolates unrelated saves', () => {
    const firstCorrupt = '{first-corrupt-payload';
    const secondCorrupt = '{"schemaVersion":3,"items":"corrupt-second"}';
    mockStorage.setItem(SESSIONS_KEY, firstCorrupt);
    assert.deepEqual(loadSessions(), []);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), firstCorrupt);

    // Simulate a second corrupt payload landing in SESSIONS_KEY later
    mockStorage.setItem(SESSIONS_KEY, secondCorrupt);
    assert.deepEqual(loadSessions(), []);

    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), firstCorrupt);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt_2`), secondCorrupt);

    const exported = JSON.parse(exportQuarantinedJson()) as Record<string, string>;
    assert.equal(exported[`${SESSIONS_KEY}__corrupt`], firstCorrupt);
    assert.equal(exported[`${SESSIONS_KEY}__corrupt_2`], secondCorrupt);

    // Unrelated save to custom pieces must preserve both quarantined session copies
    saveCustomPiece(makeCustomPiece('unrelated-save'));
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), firstCorrupt);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt_2`), secondCorrupt);
  });

  it('surfaces quarantine failure to StorageHealth without exposing raw payload contents', () => {
    const secretLikeCorrupt = '{"items":"SECRET_RAW_DATA_DO_NOT_LEAK"}';
    mockStorage.setItem(SESSIONS_KEY, secretLikeCorrupt);
    mockStorage.throwOnSetKeys.add(`${SESSIONS_KEY}__corrupt`);

    assert.deepEqual(loadSessions(), []);
    const health = getStorageHealth();
    assert.equal(health.state, 'write-failed');
    assert.ok(health.failedKeys.includes(SESSIONS_KEY));
    const qOp = health.failedOperations.find(
      (op) => op.operation === 'quarantine' && op.key === SESSIONS_KEY
    );
    assert.ok(qOp);
    assert.equal(qOp.message.includes('SECRET_RAW_DATA_DO_NOT_LEAK'), false);
    assert.equal(health.lastError?.includes('SECRET_RAW_DATA_DO_NOT_LEAK'), false);
  });
});

describe('WP 21.2: Storage health & UI reconciliation for destructive operations', () => {
  it('reports simulated removeItem() failures to StorageHealth, avoids false cleared state, and recovers on subsequent removal', () => {
    saveSession(makeSampleSession('s-1'));
    mockStorage.throwOnRemoveKeys.add(SESSIONS_KEY);

    let notifications = 0;
    const unsub = subscribeStorageHealth(() => {
      notifications += 1;
    });
    try {
      const ok = clearAllSessions();
      assert.equal(ok, false);
      const health = getStorageHealth();
      assert.equal(health.state, 'write-failed');
      assert.ok(health.failedKeys.includes(SESSIONS_KEY));
      assert.ok(health.failedOperations.some((op) => op.operation === 'remove' && op.key === SESSIONS_KEY));
      assert.ok(notifications >= 1);
      // Session remains persisted cleanly and loadSessions matches persisted reality
      assert.equal(loadSessions().length, 1);

      // Clearing error on subsequent successful removal
      mockStorage.throwOnRemoveKeys.delete(SESSIONS_KEY);
      const ok2 = clearAllSessions();
      assert.equal(ok2, true);
      assert.equal(getStorageHealth().state, 'ok');
      assert.deepEqual(getStorageHealth().failedKeys, []);
      assert.deepEqual(getStorageHealth().failedOperations, []);
      assert.deepEqual(loadSessions(), []);
    } finally {
      unsub();
    }
  });

  it('treats missing keys as already removed and verifies silent removeItem drops as failures', () => {
    assert.equal(clearAllSessions(), true);
    assert.equal(getStorageHealth().state, 'ok');

    // Silent drop (removeItem does not throw, but key remains in storage)
    saveSession(makeSampleSession('sticky-1'));
    mockStorage.silentDropRemoveKeys.add(SESSIONS_KEY);
    assert.equal(clearAllSessions(), false);
    assert.equal(getStorageHealth().state, 'write-failed');
    assert.ok(
      getStorageHealth().failedOperations.some(
        (op) => op.operation === 'remove' && op.key === SESSIONS_KEY
      )
    );
    assert.equal(loadSessions().length, 1);

    // discardQuarantine also verifies removal
    mockStorage.setItem(`${SESSIONS_KEY}__corrupt`, '{bad');
    mockStorage.throwOnRemoveKeys.add(`${SESSIONS_KEY}__corrupt`);
    assert.equal(discardQuarantine(), false);
    assert.ok(listQuarantinedKeys().includes(`${SESSIONS_KEY}__corrupt`));

    mockStorage.throwOnRemoveKeys.delete(`${SESSIONS_KEY}__corrupt`);
    assert.equal(discardQuarantine(), true);
    assert.deepEqual(listQuarantinedKeys(), []);
  });

  it('enforces strict isolation for Reset Skills, Reset Lesson Progress, and Clear Sessions', () => {
    markLessonCompleted('lesson-middle-c');
    recordLessonKnowledgeCheck('lesson-middle-c', 'kc-1');
    const learning = syncLessonIntroductions(createEmptyLearningState(), ['lesson-middle-c']);
    saveLearningState(learning);
    saveSession(makeSampleSession('keep-1'));
    saveCustomPiece(makeCustomPiece('keep-piece'));

    // Reset Lesson Progress clears ONLY LESSON_PROGRESS_KEY
    assert.equal(resetLessonProgress(), true);
    assert.deepEqual(loadLessonProgress(), {});
    assert.deepEqual(loadCompletedLessons(), ['lesson-middle-c']);
    assert.equal(loadSessions().length, 1);
    assert.equal(loadCustomPieces().length, 1);
    assert.ok(mockStorage.getItem(LEARNING_STATE_KEY) !== null);

    // Clear Sessions clears ONLY SESSIONS_KEY
    assert.equal(clearAllSessions(), true);
    assert.deepEqual(loadSessions(), []);
    assert.deepEqual(loadCompletedLessons(), ['lesson-middle-c']);
    assert.equal(loadCustomPieces().length, 1);
    assert.ok(mockStorage.getItem(LEARNING_STATE_KEY) !== null);

    // Reset Skills clears ONLY LEARNING_STATE_KEY
    markLessonCompleted('lesson-middle-c');
    recordLessonKnowledgeCheck('lesson-middle-c', 'kc-1');
    saveSession(makeSampleSession('keep-2'));
    const resetResult = resetLearningProgress();
    assert.deepEqual(resetResult.attemptSummaries, []);
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), null);
    assert.deepEqual(loadCompletedLessons(), ['lesson-middle-c']);
    assert.ok(loadLessonProgress()['lesson-middle-c']);
    assert.equal(loadSessions().length, 1);
    assert.equal(loadCustomPieces().length, 1);
  });

  it('keeps UI/return state consistent with persisted storage when delete or reset fails', () => {
    const piece = makeCustomPiece('custom-sticky');
    saveCustomPiece(piece);
    mockStorage.throwOnSetKeys.add(CUSTOM_PIECES_KEY);
    const afterFailedDelete = deleteCustomPiece('custom-sticky');
    assert.equal(afterFailedDelete.length, 1);
    assert.equal(afterFailedDelete[0].id, 'custom-sticky');
    assert.equal(getStorageHealth().state, 'write-failed');

    mockStorage.throwOnSetKeys.delete(CUSTOM_PIECES_KEY);
    saveCreativePortfolioArtifact({
      id: 'port-sticky',
      lessonId: 'lesson-motif-writing',
      activityId: 'act-1',
      title: 'Sticky Motif',
      prompt: 'Prompt',
      constraintsSummary: ['4 notes'],
      notes: [{ midi: 60 }, { midi: 62 }, { midi: 64 }, { midi: 60 }],
      reflection: 'Test',
      selfRatings: {
        coherence: 4,
        motifUse: 4,
        contrast: 3,
        phraseShape: 4,
        harmonicFit: 4,
        revisionEffort: 4,
      },
    });
    mockStorage.throwOnSetKeys.add(CREATIVE_PORTFOLIO_KEY);
    const afterFailedPortDelete = deleteCreativePortfolioArtifact('port-sticky');
    assert.equal(afterFailedPortDelete.length, 1);
    assert.equal(loadCreativePortfolio().length, 1);

    mockStorage.throwOnSetKeys.delete(CREATIVE_PORTFOLIO_KEY);
    saveLearningState(syncLessonIntroductions(createEmptyLearningState(), ['lesson-middle-c']));
    mockStorage.throwOnRemoveKeys.add(LEARNING_STATE_KEY);
    const returnedLearning = resetLearningProgress();
    assert.equal(getStorageHealth().state, 'write-failed');
    assert.ok(
      getStorageHealth().failedOperations.some(
        (op) => op.operation === 'remove' && op.key === LEARNING_STATE_KEY
      )
    );
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY) !== null, true);
    assert.deepEqual(returnedLearning, loadLearningState());

    // Restore clean health state for subsequent suites
    mockStorage.throwOnRemoveKeys.delete(LEARNING_STATE_KEY);
    resetLearningProgress();
    deleteCreativePortfolioArtifact('port-sticky');
  });
});

describe('FIX 21.1: Block writes when quarantine preservation fails', () => {
  it('leaves malformed SESSIONS_KEY byte-for-byte unchanged on saveSession when quarantine fails, isolates unrelated keys, and recovers when quarantine succeeds', () => {
    const rawCorrupt = '{corrupt-session-payload';
    mockStorage.setItem(SESSIONS_KEY, rawCorrupt);
    mockStorage.throwOnSetKeys.add(`${SESSIONS_KEY}__corrupt`);

    const saved = saveSession(makeSampleSession('blocked-sess'));
    assert.deepEqual(saved, []);
    assert.equal(mockStorage.getItem(SESSIONS_KEY), rawCorrupt);
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), null);

    const health = getStorageHealth();
    assert.equal(health.state, 'write-failed');
    assert.ok(health.failedKeys.includes(SESSIONS_KEY));
    assert.ok(
      health.failedOperations.some(
        (op) => op.key === SESSIONS_KEY && op.operation === 'quarantine'
      )
    );
    assert.ok(
      health.failedOperations.some(
        (op) => op.key === SESSIONS_KEY && op.operation === 'write'
      )
    );
    const lastWrite = getLastStorageWriteResult();
    assert.equal(lastWrite?.key, SESSIONS_KEY);
    assert.equal(lastWrite?.ok, false);
    assert.equal(lastWrite?.blockedReason, 'quarantine-failed');

    // Unrelated keys remain writable while SESSIONS_KEY is protected
    const unrelatedPieces = saveCustomPiece(makeCustomPiece('unrelated-ok'));
    assert.equal(unrelatedPieces.length, 1);
    assert.equal(loadCustomPieces().length, 1);
    assert.equal(mockStorage.getItem(SESSIONS_KEY), rawCorrupt);

    // Once quarantine storage succeeds again, original key can be safely quarantined & rewritten
    mockStorage.throwOnSetKeys.delete(`${SESSIONS_KEY}__corrupt`);
    const savedAfterRecovery = saveSession(makeSampleSession('recovered-sess'));
    assert.equal(savedAfterRecovery.length, 1);
    assert.equal(savedAfterRecovery[0].id, 'recovered-sess');
    assert.equal(mockStorage.getItem(`${SESSIONS_KEY}__corrupt`), rawCorrupt);
    assert.equal(getStorageHealth().state, 'ok');
  });

  it('blocks saveCustomPiece and deleteCustomPiece when CUSTOM_PIECES_KEY has invalid structure and quarantine fails', () => {
    const invalidPiecesPayload = JSON.stringify({ schemaVersion: 3, items: 'not-an-array' });
    mockStorage.setItem(CUSTOM_PIECES_KEY, invalidPiecesPayload);
    mockStorage.throwOnSetKeys.add(`${CUSTOM_PIECES_KEY}__corrupt`);

    const afterSave = saveCustomPiece(makeCustomPiece('blocked-piece'));
    assert.deepEqual(afterSave, []);
    assert.equal(mockStorage.getItem(CUSTOM_PIECES_KEY), invalidPiecesPayload);
    assert.equal(getLastStorageWriteResult()?.blockedReason, 'quarantine-failed');

    const afterDelete = deleteCustomPiece('anything');
    assert.deepEqual(afterDelete, []);
    assert.equal(mockStorage.getItem(CUSTOM_PIECES_KEY), invalidPiecesPayload);
  });

  it('blocks writes across all remaining read-modify-write paths when quarantine fails', () => {
    const corrupt = '{invalid-json';

    // COMPLETED_LESSONS_KEY
    mockStorage.setItem(COMPLETED_LESSONS_KEY, corrupt);
    mockStorage.throwOnSetKeys.add(`${COMPLETED_LESSONS_KEY}__corrupt`);
    assert.deepEqual(markLessonCompleted('lesson-middle-c'), []);
    assert.equal(mockStorage.getItem(COMPLETED_LESSONS_KEY), corrupt);
    assert.equal(getLastStorageWriteResult()?.blockedReason, 'quarantine-failed');

    // CREATIVE_PORTFOLIO_KEY
    mockStorage.setItem(CREATIVE_PORTFOLIO_KEY, corrupt);
    mockStorage.throwOnSetKeys.add(`${CREATIVE_PORTFOLIO_KEY}__corrupt`);
    const savedPortfolio = saveCreativePortfolioArtifact({
      id: 'blocked-port',
      lessonId: 'lesson-motif-writing',
      activityId: 'act-1',
      title: 'Blocked',
      prompt: 'Prompt',
      constraintsSummary: ['4 notes'],
      notes: [{ midi: 60 }, { midi: 62 }],
      reflection: 'Test',
      selfRatings: {
        coherence: 3,
        motifUse: 3,
        contrast: 3,
        phraseShape: 3,
        harmonicFit: 3,
        revisionEffort: 3,
      },
    });
    assert.deepEqual(savedPortfolio, []);
    assert.equal(mockStorage.getItem(CREATIVE_PORTFOLIO_KEY), corrupt);
    assert.deepEqual(deleteCreativePortfolioArtifact('blocked-port'), []);
    assert.equal(mockStorage.getItem(CREATIVE_PORTFOLIO_KEY), corrupt);

    // REPERTOIRE_EXPOSURE_KEY
    mockStorage.setItem(REPERTOIRE_EXPOSURE_KEY, corrupt);
    mockStorage.throwOnSetKeys.add(`${REPERTOIRE_EXPOSURE_KEY}__corrupt`);
    const savedExp = recordRepertoireExposure({
      stimulusId: 'sr-pd-1',
      sourceCategory: 'curatedRepertoire',
      status: 'seen',
    });
    assert.deepEqual(savedExp, []);
    assert.equal(mockStorage.getItem(REPERTOIRE_EXPOSURE_KEY), corrupt);

    // LEARNING_STATE_KEY (saveLearningState & recordLearningAttempt)
    mockStorage.setItem(LEARNING_STATE_KEY, corrupt);
    mockStorage.throwOnSetKeys.add(`${LEARNING_STATE_KEY}__corrupt`);
    assert.equal(saveLearningState(createEmptyLearningState()), false);
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), corrupt);
    const attemptResult = recordLearningAttempt({
      id: 'att-blocked',
      exerciseId: 'ex-blocked',
      fingerprint: 'fp-blocked',
      generatorId: 'pitch-identify',
      generatorVersion: 1,
      seed: 1,
      exerciseType: 'staff-note-identification',
      targetSkillIds: ['pitch-middle-c'],
      supportingSkillIds: [],
      difficulty: 1,
      correct: true,
      accuracy: 1,
      usedHint: false,
      responseMs: 500,
      timingStability: null,
      errorCategories: [],
      timestampMs: 1_700_000_000_000,
    });
    assert.deepEqual(attemptResult.attemptSummaries, []);
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), corrupt);

    // LESSON_PROGRESS_KEY (knowledge check, activity, reflection, drill accuracy)
    mockStorage.setItem(LESSON_PROGRESS_KEY, corrupt);
    mockStorage.throwOnSetKeys.add(`${LESSON_PROGRESS_KEY}__corrupt`);
    assert.deepEqual(recordLessonKnowledgeCheck('lesson-middle-c', 'kc-1'), {});
    assert.equal(mockStorage.getItem(LESSON_PROGRESS_KEY), corrupt);
    assert.deepEqual(recordLessonActivityCompletion('lesson-middle-c', 'act-1'), {});
    assert.equal(mockStorage.getItem(LESSON_PROGRESS_KEY), corrupt);
    assert.deepEqual(saveLessonReflection('lesson-middle-c', 'ref-1', 'My reflection'), {});
    assert.equal(mockStorage.getItem(LESSON_PROGRESS_KEY), corrupt);
    assert.deepEqual(recordLessonDrillAccuracy('lesson-middle-c', 95), {});
    assert.equal(mockStorage.getItem(LESSON_PROGRESS_KEY), corrupt);

    // importProgressJson refuses to overwrite unquarantinable keys
    assert.throws(
      () =>
        importProgressJson(
          JSON.stringify({
            version: 3,
            sessions: [makeSampleSession('imp-1')],
          })
        ),
      /quarantine/i
    );
    assert.equal(mockStorage.getItem(COMPLETED_LESSONS_KEY), corrupt);
  });

  it('still permits normal saves for absent keys and valid empty collections while preserving future schemas', () => {
    // Absent key
    assert.equal(saveSession(makeSampleSession('first-ever')).length, 1);

    // Valid empty versioned collection & legacy empty array
    mockStorage.setItem(CUSTOM_PIECES_KEY, JSON.stringify({ schemaVersion: 3, items: [] }));
    assert.equal(saveCustomPiece(makeCustomPiece('after-empty-v3')).length, 1);

    mockStorage.setItem(COMPLETED_LESSONS_KEY, '[]');
    assert.deepEqual(markLessonCompleted('lesson-middle-c'), ['lesson-middle-c']);

    // Future-schema protection intact for collections, learning state, and lesson progress
    const futureLearning = JSON.stringify({ schemaVersion: 99, skillEvidence: {} });
    const futureLessonProg = JSON.stringify({ schemaVersion: 99, entries: {} });
    mockStorage.setItem(LEARNING_STATE_KEY, futureLearning);
    mockStorage.setItem(LESSON_PROGRESS_KEY, futureLessonProg);
    assert.equal(saveLearningState(createEmptyLearningState()), false);
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), futureLearning);
    assert.deepEqual(recordLessonKnowledgeCheck('lesson-middle-c', 'kc-1'), {});
    assert.equal(mockStorage.getItem(LESSON_PROGRESS_KEY), futureLessonProg);
  });
});

