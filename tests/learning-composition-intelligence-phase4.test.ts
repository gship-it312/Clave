import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  analyzeComposition,
  assessLearnerReadiness,
} from '../src/compositionIntelligence/index.ts';
import {
  INSUFFICIENT_EVIDENCE_COPY,
  MIN_ATTEMPTS_FOR_JUDGEMENT,
} from '../src/compositionIntelligence/readiness/learnerReadiness.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { DEFAULT_MASTERY_THRESHOLDS } from '../src/learning/masteryRules.ts';
import { getLessonsForSkill } from '../src/learning/skillCatalog.ts';
import { createEmptyLearningState, type PersistedLearningState } from '../src/learning/skillTracker.ts';
import type { SkillEvidence, SkillStatus } from '../src/learning/skillTypes.ts';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

function makeEvidence(
  skillId: string,
  status: SkillStatus,
  overrides: Partial<SkillEvidence> = {}
): SkillEvidence {
  return {
    skillId,
    attempts: status === 'not-introduced' || status === 'introduced' ? 0 : 8,
    correctAttempts: status === 'not-introduced' || status === 'introduced' ? 0 : 7,
    recentAccuracy: status === 'not-introduced' || status === 'introduced' ? null : 0.9,
    timingStability: status === 'fluent' ? 0.85 : 0.72,
    medianResponseMs: 650,
    hintRate: 0.05,
    lastPracticedAt: Date.now() - 2 * 60 * 60 * 1000,
    lastSuccessfulDelayedReviewAt:
      status === 'fluent' || status === 'consistent' ? Date.now() - 24 * 60 * 60 * 1000 : null,
    exerciseVarietyCount: status === 'fluent' ? 3 : 2,
    errorCounts: {},
    estimatedStatus: status,
    confidence: status === 'fluent' ? 'high' : status === 'consistent' ? 'medium' : 'low',
    ...overrides,
  };
}

describe('Composition Intelligence Phase 4: Learner Skill Readiness Comparison', () => {
  const samplePiece = BUILTIN_REPERTOIRE[1] ?? BUILTIN_REPERTOIRE[0];
  const sampleAnalysis = analyzeComposition(samplePiece, { sourceKind: 'clave-score' });

  test('reports honest unassessed state for empty learner profile without mutating inputs', () => {
    const emptyState = createEmptyLearningState();
    const frozenAnalysis = deepFreeze(JSON.parse(JSON.stringify(sampleAnalysis)));
    const frozenState = deepFreeze(JSON.parse(JSON.stringify(emptyState)));

    const report = assessLearnerReadiness(frozenAnalysis, frozenState);

    assert.equal(report.pieceId, samplePiece.id);
    if (sampleAnalysis.skillRequirements.length > 0) {
      assert.equal(report.overallBand, 'unassessed-profile');
      assert.equal(report.counts.notIntroducedCount, sampleAnalysis.skillRequirements.length);
      assert.equal(report.counts.insufficientEvidenceCount, 0);
      assert.equal(report.counts.weaknessCount, 0);
      assert.equal(report.counts.readyCount, 0);
      assert.equal(report.headline, INSUFFICIENT_EVIDENCE_COPY);
      for (const item of report.skills) {
        assert.equal(item.readinessBucket, 'not-introduced');
        assert.equal(item.learnerStatus, 'not-introduced');
        assert.equal(item.learnerAttempts, 0);
      }
    }
    assert.ok(report.nonGatingNotice.length > 0);
  });

  test('reports ready-now when all mapped skills are fluent or consistent (and not overdue)', () => {
    const state = createEmptyLearningState();
    for (const req of sampleAnalysis.skillRequirements) {
      state.skillEvidence[req.skillId] = makeEvidence(req.skillId, 'fluent');
    }

    const report = assessLearnerReadiness(sampleAnalysis, state);
    assert.equal(report.overallBand, 'ready-now');
    assert.equal(report.headline, 'Ready now');
    assert.equal(report.counts.readyCount, sampleAnalysis.skillRequirements.length);
    assert.equal(report.recommendedFocusSkillIds.length, 0);
  });

  test('treats high-demand skills (>= 4.8) with consistent status as building and prioritizes overdue reviews', () => {
    assert.ok(sampleAnalysis.skillRequirements.length >= 2);
    const nowMs = Date.now();
    const syntheticAnalysis = {
      ...sampleAnalysis,
      skillRequirements: [
        {
          ...sampleAnalysis.skillRequirements[0],
          importance: 'essential' as const,
          estimatedDemand: 5.2,
        },
        {
          ...sampleAnalysis.skillRequirements[1],
          importance: 'essential' as const,
          estimatedDemand: 3.0,
        },
      ],
    };

    const firstId = syntheticAnalysis.skillRequirements[0].skillId;
    const secondId = syntheticAnalysis.skillRequirements[1].skillId;

    const state: PersistedLearningState = createEmptyLearningState();
    state.skillEvidence[firstId] = makeEvidence(firstId, 'consistent', {
      lastPracticedAt: nowMs - 60_000,
    });
    state.skillEvidence[secondId] = makeEvidence(secondId, 'consistent', {
      lastPracticedAt: nowMs - 48 * 60 * 60 * 1000,
    });
    state.reviewStates[secondId] = {
      skillId: secondId,
      dueAt: nowMs - 60_000,
      intervalDays: 3,
      successfulReviews: 1,
      recentFailures: 0,
      lastReviewedAt: nowMs - 72 * 60 * 60 * 1000,
      lastOutcome: 'good',
    };

    const report = assessLearnerReadiness(syntheticAnalysis, state, { nowMs });
    const firstItem = report.skills.find((s) => s.skillId === firstId)!;
    const secondItem = report.skills.find((s) => s.skillId === secondId)!;

    assert.equal(firstItem.readinessBucket, 'building');
    assert.equal(secondItem.readinessBucket, 'due-for-review');
    assert.equal(secondItem.isOverdueReview, true);
    assert.equal(report.counts.dueForReviewCount, 1);
    assert.equal(report.recommendedFocusSkillIds[0], secondId);
    assert.notEqual(report.overallBand, 'ready-now');
  });

  test('marks zero-attempt skills with a completed lesson as insufficient-evidence, never weakness or ready', () => {
    const req = sampleAnalysis.skillRequirements[0];
    assert.ok(req);
    const lessons = getLessonsForSkill(req.skillId);
    assert.ok(lessons.length > 0);

    const state = createEmptyLearningState();
    const report = assessLearnerReadiness(sampleAnalysis, state, {
      completedLessonIds: [lessons[0].id],
    });
    const matched = report.skills.find((s) => s.skillId === req.skillId)!;
    assert.equal(matched.learnerStatus, 'introduced');
    assert.equal(matched.readinessBucket, 'insufficient-evidence');
    assert.equal(matched.learnerAttempts, 0);
    assert.ok(matched.summary.includes(INSUFFICIENT_EVIDENCE_COPY));
  });

  test('requires MIN_ATTEMPTS_FOR_JUDGEMENT before classifying weakness and separates due-for-review scheduling', () => {
    assert.ok(sampleAnalysis.skillRequirements.length >= 2);
    const nowMs = Date.now();
    const lowAttemptsId = sampleAnalysis.skillRequirements[0].skillId;
    const weakId = sampleAnalysis.skillRequirements[1].skillId;

    const state = createEmptyLearningState();
    // Only 2 attempts (< MIN_ATTEMPTS_FOR_JUDGEMENT = 3) with low accuracy must NOT produce weakness
    state.skillEvidence[lowAttemptsId] = makeEvidence(lowAttemptsId, 'needs-review', {
      attempts: MIN_ATTEMPTS_FOR_JUDGEMENT - 1,
      correctAttempts: 0,
      recentAccuracy: 0.25,
    });
    // 3+ attempts below accuracy floor MUST produce weakness
    state.skillEvidence[weakId] = makeEvidence(weakId, 'developing', {
      attempts: MIN_ATTEMPTS_FOR_JUDGEMENT,
      correctAttempts: 1,
      recentAccuracy: DEFAULT_MASTERY_THRESHOLDS.needsReviewAccuracyFloor - 0.1,
    });

    const report = assessLearnerReadiness(sampleAnalysis, state, { nowMs });
    const lowItem = report.skills.find((s) => s.skillId === lowAttemptsId)!;
    const weakItem = report.skills.find((s) => s.skillId === weakId)!;

    assert.equal(lowItem.readinessBucket, 'insufficient-evidence');
    assert.ok(lowItem.summary.includes(INSUFFICIENT_EVIDENCE_COPY));
    assert.equal(weakItem.readinessBucket, 'weakness');
    assert.equal(report.counts.weaknessCount, 1);
  });

  test('enforces module boundaries and supportive non-gating copy across Phase 4 module & panel', () => {
    const readinessSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/readiness/learnerReadiness.ts'),
      'utf8'
    );
    assert.equal(/\b(window|document)\./.test(readinessSrc), false);
    assert.equal(/from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(readinessSrc), false);
    assert.equal(/not ready|must complete|\blocked\b/i.test(readinessSrc), false);

    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CompositionAnalysisPanel.tsx'),
      'utf8'
    );
    assert.equal(/not ready|must complete|\blocked\b/i.test(panelSrc), false);
    assert.ok(panelSrc.includes('Your skill readiness'));
    assert.ok(panelSrc.includes('Helpful skills to sharpen first'));
    assert.ok(panelSrc.includes('Not yet introduced'));
    assert.ok(panelSrc.includes(INSUFFICIENT_EVIDENCE_COPY));
  });
});
