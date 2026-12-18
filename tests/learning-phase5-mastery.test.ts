import assert from 'node:assert/strict';
import test, { afterEach, beforeEach, describe } from 'node:test';
import {
  DAY_MS,
  classifyReviewOutcome,
  getDueReviews,
  scheduleNextReview,
} from '../src/learning/reviewScheduler.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import {
  COMPLETED_LESSONS_KEY,
  CURRENT_BACKUP_VERSION,
  CURRENT_SCHEMA_VERSION,
  CUSTOM_PIECES_KEY,
  LEARNING_STATE_KEY,
  SCHEMA_VERSION_KEY,
  SESSIONS_KEY,
  exportProgressJson,
  getStorageSchemaVersion,
  importProgressJson,
  loadCompletedLessons,
  loadCustomPieces,
  loadLearningState,
  loadSessions,
  migrateStorage,
  recordLearningAttempt,
  resetLearningProgress,
} from '../src/storage/progressStore.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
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
    this.store.set(key, String(value));
  }
}

function makeAttempt(
  overrides: Partial<ExerciseAttemptSummary> = {}
): ExerciseAttemptSummary {
  const id = overrides.id ?? 'att-1';
  return {
    id,
    exerciseId: 'ex-1',
    fingerprint: 'nr:staff-to-name:treble:64:#:O',
    generatorId: 'note-recognition-v1',
    generatorVersion: 1,
    seed: 1,
    exerciseType: 'staff-note-identification',
    targetSkillIds: ['treble-clef-lines-spaces'],
    supportingSkillIds: [],
    difficulty: 2,
    correct: true,
    accuracy: 1,
    usedHint: false,
    responseMs: 1200,
    timingStability: null,
    errorCategories: [],
    timestampMs: 1_700_000_000_000,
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

describe('Learning Phase 5: Skill Evidence, Mastery Rules & Spaced Review', () => {
  test('keeps lesson completion separate from mastery and never marks a skill fluent after one attempt', () => {
    const empty = createEmptyLearningState();
    const afterLesson = syncLessonIntroductions(empty, ['lesson-treble-clef'], 1_700_000_000_000);
    const introEv = afterLesson.skillEvidence['treble-clef-lines-spaces'];
    assert.ok(introEv);
    assert.equal(introEv.estimatedStatus, 'introduced');
    assert.equal(introEv.confidence, 'low');
    assert.equal(introEv.attempts, 0);

    // One perfect exercise cannot make it fluent or even consistent
    const afterOne = recordExerciseAttempt(
      afterLesson,
      makeAttempt({ id: 'att-one', timestampMs: 1_700_000_000_000 }),
      ['lesson-treble-clef']
    );
    const evOne = afterOne.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(evOne.attempts, 1);
    assert.equal(evOne.estimatedStatus, 'learning');
    assert.equal(evOne.confidence, 'low');

    // Cramming 6 exercises in the same hour without delayed review reaches 'developing', not 'consistent'/'fluent'
    let crammed = afterOne;
    for (let i = 2; i <= 6; i++) {
      crammed = recordExerciseAttempt(
        crammed,
        makeAttempt({
          id: `att-cram-${i}`,
          fingerprint: `fp-${i}`,
          seed: i,
          sessionId: 'same-session',
          timestampMs: 1_700_000_000_000 + i * 60_000,
        }),
        ['lesson-treble-clef']
      );
    }
    const evCram = crammed.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(evCram.estimatedStatus, 'developing');
    assert.equal(evCram.lastSuccessfulDelayedReviewAt, null);
  });

  test('advances mastery through developing -> consistent -> fluent with variety, multi-session, and delayed review', () => {
    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;

    // Session 1: 3 attempts across 2 patterns -> 'developing'
    for (let i = 0; i < 3; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `s1-${i}`,
          fingerprint: `pat-${i % 2}`,
          sessionId: 'sess-1',
          responseMs: 1100 + i * 100,
          timestampMs: t0 + i * 30_000,
        })
      );
    }
    assert.equal(state.skillEvidence['treble-clef-lines-spaces'].estimatedStatus, 'developing');

    // Session 2 (2 days later): 2 more attempts across 2 patterns -> delayed review achieved -> 'consistent'
    for (let i = 0; i < 2; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `s2-${i}`,
          fingerprint: `pat-${i + 2}`,
          sessionId: 'sess-2',
          responseMs: 950,
          timestampMs: t0 + 2 * DAY_MS + i * 30_000,
        })
      );
    }
    const evConsistent = state.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(evConsistent.estimatedStatus, 'consistent');
    assert.ok(evConsistent.lastSuccessfulDelayedReviewAt !== null);

    // Session 3 (5 days later): 3 more clean varied attempts -> 'fluent' & 'high' confidence
    for (let i = 0; i < 3; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `s3-${i}`,
          fingerprint: `pat-${i + 4}`,
          sessionId: 'sess-3',
          responseMs: 850,
          timestampMs: t0 + 5 * DAY_MS + i * 30_000,
        })
      );
    }
    const evFluent = state.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(evFluent.estimatedStatus, 'fluent');
    assert.equal(evFluent.confidence, 'high');
    assert.equal(evFluent.exerciseVarietyCount, 7);
    assert.equal(evFluent.hintRate, 0);
  });

  test('spaced review shortens interval on failure, extends on delayed success, and caps overdue load', () => {
    const t0 = 1_700_000_000_000;
    const rev1 = scheduleNextReview(null, {
      skillId: 'rh-five-finger-c4',
      outcome: 'good',
      exerciseType: 'note-sequence-performance',
      timestampMs: t0,
    });
    assert.equal(rev1.intervalDays, 1);

    // Delayed success 2 days later extends interval cleanly
    const rev2 = scheduleNextReview(rev1, {
      skillId: 'rh-five-finger-c4',
      outcome: 'good',
      exerciseType: 'note-sequence-performance',
      timestampMs: t0 + 2 * DAY_MS,
    });
    assert.ok(rev2.intervalDays > rev1.intervalDays);

    // Failed review shortens interval & increments recentFailures
    const outcomeFail = classifyReviewOutcome({
      accuracy: 0.4,
      usedHint: true,
      errorCategories: ['rhythm-mismatch'],
    });
    assert.equal(outcomeFail, 'again');
    const revFail = scheduleNextReview(rev2, {
      skillId: 'rh-five-finger-c4',
      outcome: outcomeFail,
      exerciseType: 'note-sequence-performance',
      timestampMs: t0 + 5 * DAY_MS,
    });
    assert.ok(revFail.intervalDays <= 1);
    assert.equal(revFail.recentFailures, 1);

    // Ranking & overload cap across 6 due skills prioritizes foundational skills
    const dueMap = {
      'harmony-blues-scale-groove': {
        skillId: 'harmony-blues-scale-groove',
        dueAt: t0 - DAY_MS,
        intervalDays: 2,
        successfulReviews: 1,
        recentFailures: 0,
        lastReviewedAt: t0 - 3 * DAY_MS,
        lastOutcome: 'good' as const,
      },
      'keyboard-black-key-groups': {
        skillId: 'keyboard-black-key-groups',
        dueAt: t0 - DAY_MS,
        intervalDays: 2,
        successfulReviews: 1,
        recentFailures: 1,
        lastReviewedAt: t0 - 3 * DAY_MS,
        lastOutcome: 'again' as const,
      },
      'treble-clef-lines-spaces': {
        skillId: 'treble-clef-lines-spaces',
        dueAt: t0 - 2 * DAY_MS,
        intervalDays: 2,
        successfulReviews: 1,
        recentFailures: 0,
        lastReviewedAt: t0 - 4 * DAY_MS,
        lastOutcome: 'good' as const,
      },
      'rhythm-basic-durations': {
        skillId: 'rhythm-basic-durations',
        dueAt: t0 - DAY_MS,
        intervalDays: 4,
        successfulReviews: 2,
        recentFailures: 0,
        lastReviewedAt: t0 - 5 * DAY_MS,
        lastOutcome: 'good' as const,
      },
    };
    const ranked = getDueReviews(dueMap, t0, { maxItems: 2 });
    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].reviewState.skillId, 'keyboard-black-key-groups');
  });

  test('migrates v2 storage to v3 cleanly, exports/restores learning data, ignores retired skills, and resets safely', () => {
    // Seed an existing v2 store
    mockStorage.setItem(SCHEMA_VERSION_KEY, '2');
    mockStorage.setItem(
      COMPLETED_LESSONS_KEY,
      JSON.stringify({ schemaVersion: 2, items: ['lesson-treble-clef'] })
    );
    mockStorage.setItem(
      SESSIONS_KEY,
      JSON.stringify({
        schemaVersion: 2,
        items: [
          {
            id: 'v2-sess',
            pieceId: 'lesson-treble-clef',
            pieceTitle: 'Treble Clef Lines & Spaces',
            category: 'etude',
            mode: 'wait',
            handFilter: 'right',
            tempoBpm: 72,
            accuracyPct: 92,
            perfectCount: 10,
            earlyCount: 0,
            lateCount: 0,
            missCount: 1,
            avgTimingOffsetMs: 0,
            maxStreak: 6,
            durationSec: 30,
            completedAt: '2026-11-24T10:00:00.000Z',
            weakNotes: {},
          },
        ],
      })
    );
    mockStorage.setItem(
      CUSTOM_PIECES_KEY,
      JSON.stringify({ schemaVersion: 2, items: [] })
    );

    assert.equal(getStorageSchemaVersion(), 2);
    const migrated = migrateStorage();
    assert.equal(migrated, CURRENT_SCHEMA_VERSION);
    assert.equal(getStorageSchemaVersion(), CURRENT_SCHEMA_VERSION);

    // Existing v2 records preserved intact
    assert.deepEqual(loadCompletedLessons(), ['lesson-treble-clef']);
    assert.equal(loadSessions().length, 1);
    assert.equal(loadSessions()[0].id, 'v2-sess');

    // Lesson completion only introduces the skill; it does not mark it fluent
    const loadedState = loadLearningState();
    assert.equal(loadedState.skillEvidence['treble-clef-lines-spaces']?.estimatedStatus, 'introduced');

    // Record a real attempt and export v3 backup
    const updated = recordLearningAttempt(
      makeAttempt({ id: 'persisted-att-1', timestampMs: 1_700_000_000_000 })
    );
    assert.equal(updated.attemptSummaries.length, 1);

    const exportedJson = exportProgressJson();
    const exportedObj = JSON.parse(exportedJson);
    assert.equal(exportedObj.version, CURRENT_BACKUP_VERSION);
    assert.equal(exportedObj.learningState.attemptSummaries.length, 1);

    // Inject a retired skill ID into a backup and import into fresh storage
    mockStorage.clear();
    exportedObj.learningState.skillEvidence['retired-legacy-skill'] = {
      skillId: 'retired-legacy-skill',
      attempts: 10,
      correctAttempts: 10,
    };
    const imported = importProgressJson(JSON.stringify(exportedObj));
    assert.equal(imported.learningState.skillEvidence['retired-legacy-skill'], undefined);
    assert.equal(imported.learningState.attemptSummaries.length, 1);
    assert.equal(loadSessions().length, 1);
    assert.deepEqual(loadCompletedLessons(), ['lesson-treble-clef']);

    // Malformed learningState in backup is rejected without erasing existing data
    assert.throws(() =>
      importProgressJson(JSON.stringify({ version: 3, learningState: 'corrupt' }))
    );
    assert.equal(loadLearningState().attemptSummaries.length, 1);

    // Resetting learning data clears skill evidence/reviews without erasing sessions/lessons/pieces
    resetLearningProgress();
    assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), null);
    assert.equal(loadLearningState().attemptSummaries.length, 0);
    assert.equal(loadSessions().length, 1);
    assert.deepEqual(loadCompletedLessons(), ['lesson-treble-clef']);
    assert.deepEqual(loadCustomPieces(), []);
  });
});
