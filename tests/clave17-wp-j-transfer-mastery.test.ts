import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { evaluateSkillMastery, getSkillTransferRubric } from '../src/learning/masteryRules.ts';
import { normalizeSkillEvidence } from '../src/learning/skillCatalog.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
} from '../src/learning/skillTracker.ts';

function makeSummary(
  overrides: Partial<ExerciseAttemptSummary> = {}
): ExerciseAttemptSummary {
  return {
    id: overrides.id ?? 'att-j-1',
    exerciseId: 'ex-j-1',
    fingerprint: 'fp-default',
    generatorId: 'sight-reading-v1',
    generatorVersion: 1,
    seed: 1,
    exerciseType: 'simple-sight-reading',
    targetSkillIds: ['sight-reading-elementary'],
    supportingSkillIds: [],
    difficulty: 5,
    correct: true,
    accuracy: 1,
    usedHint: false,
    responseMs: 1100,
    timingStability: 0.9,
    errorCategories: [],
    timestampMs: 1_700_000_000_000,
    ...overrides,
  };
}

describe('Clave 17 WP-J: Multi-Dimensional Evidence, Transfer Gating & Quarantine', () => {
  test('capability matrix blocks planned/unverified skills from reaching consistent or fluent', () => {
    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;

    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < 3; i++) {
        state = recordExerciseAttempt(
          state,
          makeSummary({
            id: `ped-${s}-${i}`,
            generatorId: 'pedaling-legato-v1',
            exerciseType: 'hand-coordination',
            targetSkillIds: ['pedaling-syncopated-legato'],
            fingerprint: `ped-fp-${s}-${i}`,
            sessionId: `ped-sess-${s}`,
            timestampMs: t0 + s * 2 * DAY_MS + i * 30_000,
            isTransferAttempt: true,
          })
        );
      }
    }

    const ev = state.skillEvidence['pedaling-syncopated-legato'];
    assert.ok(ev);
    assert.equal(ev.attempts, 12);
    assert.equal(ev.estimatedStatus, 'developing');
    assert.notEqual(ev.estimatedStatus, 'consistent');
    assert.notEqual(ev.estimatedStatus, 'fluent');
  });

  test('applied-transfer skills reach consistent across sessions/patterns and require transfer to reach fluent while foundational skills remain unburdened', () => {
    assert.equal(getSkillTransferRubric('sight-reading-elementary'), 'applied-transfer');
    assert.equal(getSkillTransferRubric('treble-clef-lines-spaces'), 'foundational');

    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;

    // 9 clean attempts across 3 days and 3 fingerprints without any transfer flag
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < 3; i++) {
        state = recordExerciseAttempt(
          state,
          makeSummary({
            id: `sr-${s}-${i}`,
            targetSkillIds: ['sight-reading-elementary'],
            fingerprint: `sr-pat-${s}-${i}`,
            sessionId: `sr-sess-${s}`,
            timestampMs: t0 + s * 2 * DAY_MS + i * 25_000,
          })
        );
      }
    }

    const preTransfer = state.skillEvidence['sight-reading-elementary'];
    assert.ok(preTransfer);
    assert.equal(preTransfer.attempts, 9);
    assert.equal(preTransfer.estimatedStatus, 'consistent');
    assert.ok(preTransfer.evidenceDimensions);
    assert.ok(preTransfer.evidenceDimensions!.accuracy >= 0.99);
    assert.ok(preTransfer.evidenceDimensions!.delayedRetention === 1);
    assert.ok(preTransfer.evidenceDimensions!.evidenceConfidence > 0.5);

    // Completing an unfamiliar transfer attempt unlocks 'fluent'
    state = recordExerciseAttempt(
      state,
      makeSummary({
        id: 'sr-transfer-1',
        targetSkillIds: ['sight-reading-elementary'],
        fingerprint: 'sr-transfer-pat-1',
        sessionId: 'sr-sess-3',
        timestampMs: t0 + 7 * DAY_MS,
        isTransferAttempt: true,
        unfamiliarContext: true,
      })
    );

    const postTransfer = state.skillEvidence['sight-reading-elementary'];
    assert.equal(postTransfer.estimatedStatus, 'fluent');
    assert.equal(postTransfer.transferCount, 1);
    assert.equal(postTransfer.unfamiliarContextCount, 1);
    assert.ok((postTransfer.evidenceDimensions?.transfer ?? 0) >= 0.6);
  });

  test('quarantines low-confidence or unverified attempts without inflating mastery or review state', () => {
    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 5; i++) {
      state = recordExerciseAttempt(
        state,
        makeSummary({
          id: `quar-${i}`,
          targetSkillIds: ['chord-progressions-diatonic'],
          fingerprint: `cp-q-${i}`,
          sessionId: `q-sess-${i}`,
          timestampMs: t0 + i * 2 * DAY_MS,
          evidenceConfidence: 0.25,
          quarantineReason: 'unverified-timing-source',
        }),
        ['lesson-cadences-i-iv-v-i']
      );
    }

    const ev = state.skillEvidence['chord-progressions-diatonic'];
    assert.ok(ev);
    assert.equal(ev.attempts, 0);
    assert.equal(ev.correctAttempts, 0);
    assert.equal(ev.estimatedStatus, 'introduced');
    assert.equal(ev.quarantinedEvidenceCount, 5);
    assert.deepEqual(ev.quarantineReasons, ['unverified-timing-source']);
    assert.equal(state.reviewStates['chord-progressions-diatonic'], undefined);
  });

  test('preserves compatibility with legacy stored SkillEvidence and backups without retroactive downgrades', () => {
    const legacyEvidenceRaw = {
      skillId: 'chord-progressions-diatonic',
      attempts: 10,
      correctAttempts: 10,
      recentAccuracy: 0.96,
      timingStability: 0.88,
      medianResponseMs: 950,
      hintRate: 0.05,
      lastPracticedAt: 1_700_000_000_000,
      lastSuccessfulDelayedReviewAt: 1_700_000_000_000,
      exerciseVarietyCount: 4,
      errorCounts: {},
      estimatedStatus: 'fluent',
      confidence: 'high',
    };

    const normalized = normalizeSkillEvidence(legacyEvidenceRaw);
    assert.ok(normalized);
    assert.equal(normalized!.estimatedStatus, 'fluent');
    assert.equal(normalized!.transferCount, undefined);

    // Re-evaluating legacy evidence without forcing transferCount respects existing profile continuity
    const evalResult = evaluateSkillMastery(normalized!, {
      isLessonIntroduced: true,
      distinctSessionsCount: 4,
      nowMs: 1_700_000_000_000 + 60_000,
    });
    assert.equal(evalResult.status, 'fluent');

    // PersistedLearningState roundtrip preserves optional evidenceDimensions
    const state = normalizeLearningState({
      catalogVersion: 1,
      skillEvidence: { 'chord-progressions-diatonic': legacyEvidenceRaw },
      reviewStates: {},
      attemptSummaries: [],
      recentFingerprints: [],
      preferences: { dailyGoalMinutes: 15, hintsEnabledByDefault: true },
    });
    assert.equal(state.skillEvidence['chord-progressions-diatonic']?.estimatedStatus, 'fluent');
  });
});
