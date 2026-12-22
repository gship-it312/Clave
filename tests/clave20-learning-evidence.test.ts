import assert from 'node:assert/strict';
import test, { afterEach, beforeEach, describe } from 'node:test';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import {
  ExerciseAttemptSummary,
  classifyAttemptEvidenceCategory,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
} from '../src/learning/skillTracker.ts';
import {
  CURRENT_BACKUP_VERSION,
  exportProgressJson,
  importProgressJson,
  loadLearningState,
  recordLearningAttempt,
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

function makeAttempt(overrides: Partial<ExerciseAttemptSummary> = {}): ExerciseAttemptSummary {
  const id = overrides.id ?? `att-${Math.random()}`;
  return {
    id,
    exerciseId: 'ex-1',
    fingerprint: `fp-${id}`,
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
    responseMs: 1100,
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

describe('Phase 20 WP-20E: Learning Evidence & Anti-Gaming Mastery', () => {
  test('distinguishes acquisition, delayed retention, transfer, and independence cleanly', () => {
    const t0 = 1_700_000_000_000;
    const first = makeAttempt({
      id: 'cat-1',
      assistanceLevel: 'guided',
      usedHint: false,
      timestampMs: t0,
    });
    assert.equal(classifyAttemptEvidenceCategory(first, []), 'acquisition');

    // Immediate same-session retry cannot masquerade as retention
    const immediateRetry = makeAttempt({
      id: 'cat-2',
      evidenceCategory: 'retention',
      assistanceLevel: 'none',
      timestampMs: t0 + 15 * 60_000,
    });
    assert.notEqual(classifyAttemptEvidenceCategory(immediateRetry, [first]), 'retention');

    // Unassisted creative or follow-up attempt without delay -> independence
    const independent = makeAttempt({
      id: 'cat-3',
      assistanceLevel: 'none',
      timestampMs: t0 + 20 * 60_000,
    });
    assert.equal(classifyAttemptEvidenceCategory(independent, [first]), 'independence');

    // Verified unfamiliar transfer attempt -> transfer
    const transfer = makeAttempt({
      id: 'cat-4',
      assistanceLevel: 'none',
      exposureStatus: 'new',
      transferEvidence: {
        isTransferAttempt: true,
        unfamiliarContext: true,
        verified: true,
      },
      timestampMs: t0 + 25 * 60_000,
    });
    assert.equal(classifyAttemptEvidenceCategory(transfer, [first]), 'transfer');

    // Delayed attempt >= 12h later -> retention
    const retention = makeAttempt({
      id: 'cat-5',
      assistanceLevel: 'none',
      timestampMs: t0 + 2 * DAY_MS,
    });
    assert.equal(classifyAttemptEvidenceCategory(retention, [first]), 'retention');
  });

  test('blocks single-attempt, identical-item repeats, and assisted-only streaks from durable consistent/fluent mastery', () => {
    const t0 = 1_700_000_000_000;

    // 1. Identical item repeated across multiple days still cannot unlock consistent/fluent
    let identicalState = createEmptyLearningState();
    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < 3; i++) {
        identicalState = recordExerciseAttempt(
          identicalState,
          makeAttempt({
            id: `ident-${s}-${i}`,
            itemId: 'same-item-forever',
            fingerprint: 'same-fp-forever',
            sessionId: `sess-${s}`,
            timestampMs: t0 + s * 2 * DAY_MS + i * 20_000,
          }),
          ['lesson-treble-clef']
        );
      }
    }
    const identicalEv = identicalState.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(identicalEv.distinctItemCount, 1);
    assert.equal(identicalEv.estimatedStatus, 'developing');

    // 2. Assisted-only ('demonstration' / 'guided') attempts across days cannot unlock consistent/fluent
    let assistedState = createEmptyLearningState();
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < 3; i++) {
        assistedState = recordExerciseAttempt(
          assistedState,
          makeAttempt({
            id: `assist-${s}-${i}`,
            itemId: `item-${s}-${i}`,
            fingerprint: `fp-${s}-${i}`,
            assistanceLevel: s % 2 === 0 ? 'guided' : 'demonstration',
            usedHint: false,
            sessionId: `asess-${s}`,
            timestampMs: t0 + s * 2 * DAY_MS + i * 20_000,
          }),
          ['lesson-treble-clef']
        );
      }
    }
    const assistedEv = assistedState.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(assistedEv.independentCorrectCount, 0);
    assert.equal(assistedEv.assistedAttemptCount, 9);
    assert.equal(assistedEv.estimatedStatus, 'developing');
    assert.match(assistedEv.evidenceCategoryCounts?.acquisition?.toString() ?? '0', /[1-9]/);
  });

  test('recommendations cite measured dimensions and rotate away from repeated narrow formats', () => {
    const t0 = 1_700_000_000_000;
    let state = createEmptyLearningState();

    // Skill with strong pitch but weak coordination/timing -> recommendation explanation must cite both
    for (let i = 0; i < 3; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `dim-${i}`,
          exerciseType: 'hand-coordination',
          targetSkillIds: ['two-hand-melody-accompaniment'],
          fingerprint: `th-${i}`,
          accuracy: 0.72,
          correct: false,
          dimensionResults: [
            { dimension: 'pitch-accuracy', passed: true, score: 0.94 },
            { dimension: 'bimanual-coordination', passed: false, score: 0.52 },
          ],
          timestampMs: t0 + i * 30_000,
        })
      );
    }

    // Skill succeeding 3x consecutively in one narrow format ('staff-note-identification')
    // where multiple formats exist ('staff-note-identification', 'keyboard-note-finding')
    for (let i = 0; i < 3; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `narrow-${i}`,
          exerciseType: 'staff-note-identification',
          targetSkillIds: ['accidentals-sharps-flats'],
          fingerprint: `acc-${i}`,
          accuracy: 1,
          correct: true,
          timestampMs: t0 + 100_000 + i * 30_000,
        }),
        ['lesson-accidentals']
      );
    }

    const planForWeak = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 500_000,
      preferredSkillId: 'two-hand-melody-accompaniment',
      sessionMinutes: 10,
    });
    assert.ok(planForWeak.items[0]);
    assert.match(planForWeak.items[0].reason, /two-hand coordination/i);
    assert.match(
      planForWeak.items[0].diagnosticDetail ?? '',
      /pitch accuracy.*94%.*two-hand coordination.*52%/i
    );

    const planForSwitch = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 500_000,
      preferredSkillId: 'accidentals-sharps-flats',
      completedLessonIds: ['lesson-accidentals'],
      sessionMinutes: 10,
    });
    assert.ok(planForSwitch.items[0]);
    assert.equal(planForSwitch.items[0].exerciseType, 'keyboard-note-finding');

    // Also test non-override recommendation builds switch rationale citing repeated format
    const autoPlan = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 500_000,
      skippedSkillIds: ['two-hand-melody-accompaniment'],
      completedLessonIds: ['lesson-accidentals'],
      sessionMinutes: 12,
    });
    const accItem = autoPlan.items.find((it) => it.skillId === 'accidentals-sharps-flats');
    if (accItem) {
      assert.equal(accItem.exerciseType, 'keyboard-note-finding');
      assert.match(accItem.reason, /keyboard note finding|transfer/i);
    }
  });

  test('old backups import cleanly and Phase 20 evidence metadata round-trips without data loss', () => {
    const t0 = 1_700_000_000_000;

    // 1. Old v2/v3 backup without Phase 20 fields imports cleanly
    const legacyBackup = {
      version: 3,
      completedLessons: ['lesson-treble-clef'],
      learningState: {
        catalogVersion: 1,
        skillEvidence: {},
        reviewStates: {},
        attemptSummaries: [
          {
            id: 'legacy-att-1',
            exerciseId: 'ex-leg-1',
            fingerprint: 'leg-fp-1',
            generatorId: 'note-recognition-v1',
            generatorVersion: 1,
            seed: 42,
            exerciseType: 'staff-note-identification',
            targetSkillIds: ['treble-clef-lines-spaces'],
            supportingSkillIds: [],
            difficulty: 1,
            correct: true,
            accuracy: 1,
            usedHint: false,
            responseMs: 1200,
            timingStability: null,
            errorCategories: [],
            timestampMs: t0,
          },
        ],
        recentFingerprints: ['leg-fp-1'],
        preferences: { dailyGoalMinutes: 10, hintsEnabledByDefault: true },
      },
    };
    const importedLegacy = importProgressJson(JSON.stringify(legacyBackup));
    assert.equal(importedLegacy.learningState.attemptSummaries.length, 1);
    assert.equal(importedLegacy.learningState.attemptSummaries[0].id, 'legacy-att-1');

    // 2. Record Phase 20 enriched attempt and round-trip export -> clear -> import
    recordLearningAttempt({
      id: 'p20-att-1',
      exerciseId: 'ex-p20-1',
      fingerprint: 'p20-fp-1',
      generatorId: 'sight-reading-v1',
      generatorVersion: 1,
      seed: 99,
      exerciseType: 'simple-sight-reading',
      targetSkillIds: ['sight-reading-elementary'],
      supportingSkillIds: [],
      difficulty: 6,
      correct: true,
      accuracy: 0.92,
      usedHint: false,
      responseMs: 4200,
      timingStability: 0.88,
      errorCategories: [],
      evidenceVersion: 1,
      evidenceCategory: 'transfer',
      sourceCategory: 'curatedRepertoire',
      itemId: 'curated-bach-minuet-1',
      exposureStatus: 'new',
      assistanceLevel: 'none',
      evaluatorVersion: '20.1.0',
      measuredDimensions: ['pitch-accuracy', 'rhythmic-accuracy'],
      unavailableDimensions: ['pedal-behavior'],
      constraintResults: [
        {
          dimension: 'pitch-accuracy',
          passed: true,
          score: 0.95,
          availability: 'directly-measurable',
        },
      ],
      timestampMs: t0 + DAY_MS,
    });

    const exported = exportProgressJson();
    const parsed = JSON.parse(exported);
    assert.equal(parsed.version, CURRENT_BACKUP_VERSION);
    mockStorage.clear();

    const restored = importProgressJson(exported);
    const loaded = loadLearningState();
    const p20Attempt = loaded.attemptSummaries.find((a) => a.id === 'p20-att-1');
    assert.ok(p20Attempt);
    assert.equal(p20Attempt.evidenceVersion, 1);
    assert.equal(p20Attempt.evidenceCategory, 'transfer');
    assert.equal(p20Attempt.sourceCategory, 'curatedRepertoire');
    assert.equal(p20Attempt.itemId, 'curated-bach-minuet-1');
    assert.equal(p20Attempt.exposureStatus, 'new');
    assert.equal(p20Attempt.assistanceLevel, 'none');
    assert.equal(p20Attempt.evaluatorVersion, '20.1.0');
    assert.deepEqual(p20Attempt.measuredDimensions, ['pitch-accuracy', 'rhythmic-accuracy']);
    assert.deepEqual(p20Attempt.unavailableDimensions, ['pedal-behavior']);
    assert.equal(p20Attempt.constraintResults?.length, 1);

    const normalizedOnly = normalizeLearningState(restored.learningState);
    assert.equal(normalizedOnly.attemptSummaries.length, 2);
  });
});
