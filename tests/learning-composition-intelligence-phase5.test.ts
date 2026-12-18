import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  PLAN_INTENSITY_LIMITS,
  SKILL_TO_GENERATOR_MAP,
  addCustomPreparationPlanStep,
  analyzeComposition,
  assessLearnerReadiness,
  buildPreparationPlan,
  movePreparationPlanStep,
  regeneratePreparationPlan,
  removePreparationPlanStep,
  resolveGeneratorTypeForSkill,
  setPreparationPlanIntensity,
  setPreparationPlanStatus,
  setPreparationPlanStepStatus,
  summarizePreparationPlan,
} from '../src/compositionIntelligence/index.ts';
import type { StorageLike } from '../src/compositionIntelligence/storage/analysisStore.ts';
import {
  deletePreparationPlan,
  listSavedPreparationPlanPieceIds,
  loadPreparationPlan,
  MAX_SAVED_PREPARATION_PLANS,
  savePreparationPlan,
} from '../src/compositionIntelligence/storage/preparationPlanStore.ts';
import { PREPARATION_PLAN_SCHEMA_VERSION } from '../src/compositionIntelligence/types/index.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { registerCoreGenerators } from '../src/learning/exercise/generators/index.ts';
import { createEmptyLearningState } from '../src/learning/skillTracker.ts';
import {
  MANAGED_STORAGE_KEYS,
  PREPARATION_PLAN_KEY,
} from '../src/storage/progressStore.ts';
import type { Piece } from '../src/types/music.ts';

function createMemoryStorage(options: { throwOnSet?: boolean } = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (options.throwOnSet) {
        throw new Error('QuotaExceededError');
      }
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

describe('Composition Intelligence Phase 5: Optional Editable Preparation Plan', () => {
  const samplePiece = BUILTIN_REPERTOIRE[1] ?? BUILTIN_REPERTOIRE[0];
  const sampleAnalysis = analyzeComposition(samplePiece, { sourceKind: 'clave-score' });

  test('registers PREPARATION_PLAN_KEY as a separate managed storage key', () => {
    assert.equal(PREPARATION_PLAN_KEY, 'clave_preparation_plans_v1');
    assert.equal(
      (MANAGED_STORAGE_KEYS as readonly string[]).includes(PREPARATION_PLAN_KEY),
      true
    );
  });

  test('builds ordered preparation plan with intensity limits, real generator IDs, due reviews, and zero invented durations (CI-06, CI-07)', () => {
    registerCoreGenerators(defaultExerciseRegistry);

    const frozenPiece = deepFreeze(JSON.parse(JSON.stringify(samplePiece))) as Piece;
    const frozenAnalysis = deepFreeze(JSON.parse(JSON.stringify(sampleAnalysis)));
    const learningState = createEmptyLearningState();
    const dueSkillId = sampleAnalysis.skillRequirements[0]?.skillId ?? 'rhythm-basic-durations';
    const nowMs = Date.parse('2026-12-15T05:00:00.000Z');
    learningState.reviewStates[dueSkillId] = {
      skillId: dueSkillId,
      dueAt: nowMs - 2 * 86_400_000,
      intervalDays: 1,
      successfulReviews: 1,
      recentFailures: 1,
      lastReviewedAt: nowMs - 3 * 86_400_000,
      lastOutcome: 'again',
    };

    const readiness = deepFreeze(
      assessLearnerReadiness(sampleAnalysis, learningState, { nowMs })
    );

    const lightPlan = buildPreparationPlan({
      piece: frozenPiece,
      analysis: frozenAnalysis,
      readiness,
      learningState,
      intensity: 'light',
      nowMs,
      nowIso: '2026-12-15T05:00:00.000Z',
    });
    assert.equal(lightPlan.intensity, 'light');
    assert.equal(lightPlan.status, 'active');
    assert.ok(lightPlan.steps.length <= PLAN_INTENSITY_LIMITS.light.maxSteps);
    assert.equal(
      lightPlan.steps.some((s) => s.kind === 'passage-loop'),
      false,
      'Light intensity omits passage loops'
    );

    const balancedPlan = buildPreparationPlan({
      piece: frozenPiece,
      analysis: frozenAnalysis,
      readiness,
      learningState,
      intensity: 'balanced',
      nowMs,
      nowIso: '2026-12-15T05:00:00.000Z',
    });
    assert.equal(balancedPlan.intensity, 'balanced');
    assert.ok(balancedPlan.steps.length <= PLAN_INTENSITY_LIMITS.balanced.maxSteps);
    assert.equal(
      balancedPlan.steps[balancedPlan.steps.length - 1].kind,
      'full-piece'
    );

    const focusedPlan = buildPreparationPlan({
      piece: frozenPiece,
      analysis: frozenAnalysis,
      readiness,
      learningState,
      intensity: 'focused',
      nowMs,
      nowIso: '2026-12-15T05:00:00.000Z',
    });
    assert.equal(focusedPlan.intensity, 'focused');
    assert.ok(focusedPlan.steps.length <= PLAN_INTENSITY_LIMITS.focused.maxSteps);

    // Every review step references a review that is actually due
    const reviewSteps = balancedPlan.steps.filter((s) => s.kind === 'review');
    assert.ok(reviewSteps.length >= 1, 'Due review produces a review step');
    for (const reviewStep of reviewSteps) {
      assert.ok(reviewStep.skillId);
      const rs = learningState.reviewStates[reviewStep.skillId];
      assert.ok(rs && rs.dueAt <= nowMs);
    }

    // Every skill-drill step references an existing registered generator and no auto step invents duration
    for (const plan of [lightPlan, balancedPlan, focusedPlan]) {
      for (const step of plan.steps) {
        assert.equal(
          step.estimatedMinutes,
          undefined,
          `Auto-generated step ${step.id} must not invent an estimatedMinutes value`
        );
        if (step.kind === 'skill-drill') {
          assert.ok(step.generatorType, 'skill-drill step must record generatorType');
          assert.ok(
            defaultExerciseRegistry.getById(step.generatorType),
            `Generator ${step.generatorType} must exist in defaultExerciseRegistry`
          );
          if (step.skillId) {
            assert.equal(step.generatorType, resolveGeneratorTypeForSkill(step.skillId));
          }
        }
      }
    }

    // Planned skill with null mapping falls back away from skill-drill
    assert.equal(SKILL_TO_GENERATOR_MAP['pedaling-syncopated-legato'], null);
    assert.equal(resolveGeneratorTypeForSkill('pedaling-syncopated-legato'), null);

    // Non-due skill does not produce review steps
    const emptyState = createEmptyLearningState();
    const fallbackPlan = buildPreparationPlan({
      piece: frozenPiece,
      analysis: frozenAnalysis,
      readiness: null,
      learningState: emptyState,
      nowIso: '2026-12-15T05:00:00.000Z',
    });
    assert.equal(fallbackPlan.steps.some((s) => s.kind === 'review'), false);
    assert.equal(fallbackPlan.steps[fallbackPlan.steps.length - 1].kind, 'full-piece');
  });

  test('supports immutable step editing, plan pause/resume, dismiss/restore, intensity switch, and non-destructive regenerate (CI-06)', () => {
    const learningState = createEmptyLearningState();
    const readiness = assessLearnerReadiness(sampleAnalysis, learningState);
    const initial = deepFreeze(
      buildPreparationPlan({
        piece: samplePiece,
        analysis: sampleAnalysis,
        readiness,
        learningState,
        intensity: 'focused',
        nowIso: '2026-12-15T05:00:00.000Z',
      })
    );

    assert.ok(initial.steps.length >= 2);
    const firstId = initial.steps[0].id;
    const secondId = initial.steps[1].id;

    // Move down & out-of-bounds no-op
    const moved = movePreparationPlanStep(initial, firstId, 'down', '2026-12-15T05:01:00.000Z');
    assert.equal(moved.steps[0].id, secondId);
    assert.equal(moved.steps[1].id, firstId);
    assert.equal(movePreparationPlanStep(initial, firstId, 'up'), initial);

    // Status transitions (done / skipped / paused)
    const markedDone = setPreparationPlanStepStatus(moved, firstId, 'done');
    const markedSkipped = setPreparationPlanStepStatus(markedDone, secondId, 'skipped');
    const summary = summarizePreparationPlan(markedSkipped);
    assert.equal(summary.doneSteps, 1);
    assert.equal(summary.skippedSteps, 1);
    assert.equal(summary.activeSteps, markedSkipped.steps.length - 1);
    assert.equal(summary.remainingMinutes, null);

    // Custom focus step addition (with optional duration) & collision-free after deletion
    assert.equal(addCustomPreparationPlanStep(markedSkipped, '   '), markedSkipped);
    const withCustom1 = addCustomPreparationPlanStep(markedSkipped, 'Practice LH jump slowly', 5);
    const custom1Id = withCustom1.steps[withCustom1.steps.length - 1].id;
    assert.equal(withCustom1.steps[withCustom1.steps.length - 1].estimatedMinutes, 5);
    assert.equal(summarizePreparationPlan(withCustom1).remainingMinutes, 5);

    const withCustom2 = addCustomPreparationPlanStep(withCustom1, 'Check pedal release at cadence');
    const custom2Id = withCustom2.steps[withCustom2.steps.length - 1].id;
    assert.equal(withCustom2.steps[withCustom2.steps.length - 1].estimatedMinutes, undefined);
    assert.notEqual(custom1Id, custom2Id);

    const pausedThird = withCustom2.steps.find(
      (s) => s.status === 'pending' && !s.isCustom
    );
    const withPausedStep = pausedThird
      ? setPreparationPlanStepStatus(withCustom2, pausedThird.id, 'paused')
      : withCustom2;

    // Pause and dismiss/restore whole plan without losing history
    const pausedPlan = setPreparationPlanStatus(withPausedStep, 'paused', '2026-12-15T05:02:00.000Z');
    assert.equal(pausedPlan.status, 'paused');
    const dismissedPlan = setPreparationPlanStatus(pausedPlan, 'dismissed', '2026-12-15T05:03:00.000Z');
    assert.equal(dismissedPlan.status, 'dismissed');
    const restoredPlan = setPreparationPlanStatus(dismissedPlan, 'active', '2026-12-15T05:04:00.000Z');
    assert.equal(restoredPlan.status, 'active');
    assert.equal(restoredPlan.steps.length, withPausedStep.steps.length);

    // Regenerate keeps done, skipped, paused, and user-added steps unchanged while rebuilding pending steps
    const regenerated = regeneratePreparationPlan(restoredPlan, {
      piece: samplePiece,
      analysis: sampleAnalysis,
      readiness,
      learningState,
      intensity: 'balanced',
      nowIso: '2026-12-15T05:05:00.000Z',
    });
    assert.equal(regenerated.intensity, 'balanced');
    assert.ok(regenerated.steps.some((s) => s.id === firstId && s.status === 'done'));
    assert.ok(regenerated.steps.some((s) => s.id === secondId && s.status === 'skipped'));
    assert.ok(regenerated.steps.some((s) => s.id === custom1Id && s.isCustom));
    assert.ok(regenerated.steps.some((s) => s.id === custom2Id && s.isCustom));
    if (pausedThird) {
      assert.ok(regenerated.steps.some((s) => s.id === pausedThird.id && s.status === 'paused'));
    }

    // Intensity switcher updates plan intensity and regenerates pending steps
    const switchedLight = setPreparationPlanIntensity(regenerated, 'light', {
      piece: samplePiece,
      analysis: sampleAnalysis,
      readiness,
      learningState,
      nowIso: '2026-12-15T05:06:00.000Z',
    });
    assert.equal(switchedLight.intensity, 'light');

    const removed = removePreparationPlanStep(switchedLight, custom1Id);
    assert.equal(removed.steps.some((s) => s.id === custom1Id), false);
    const withCustom3 = addCustomPreparationPlanStep(removed, 'Slow metronome pass', 4);
    const custom3Id = withCustom3.steps[withCustom3.steps.length - 1].id;
    assert.notEqual(custom3Id, custom2Id);
  });

  test('persists v2 plans, migrates legacy v1 plans cleanly, invalidates on piece edit, and handles corrupt/quota/cap storage states', () => {
    const storage = createMemoryStorage();
    const piece = JSON.parse(JSON.stringify(samplePiece)) as Piece;
    const plan = buildPreparationPlan({
      piece,
      analysis: sampleAnalysis,
      nowIso: '2026-12-15T05:00:00.000Z',
    });

    assert.equal(savePreparationPlan(plan, storage), true);
    const restored = loadPreparationPlan(piece, storage);
    assert.ok(restored);
    assert.equal(restored.schemaVersion, PREPARATION_PLAN_SCHEMA_VERSION);
    assert.deepStrictEqual(restored, JSON.parse(JSON.stringify(plan)));

    // Legacy v1 plan migrates to v2 with default balanced/active and strips invented durations on generated steps
    const legacyStorage = createMemoryStorage();
    legacyStorage.setItem(
      PREPARATION_PLAN_KEY,
      JSON.stringify({
        schemaVersion: 1,
        plans: {
          [piece.id]: {
            schemaVersion: 1,
            pieceId: piece.id,
            pieceFingerprint: sampleAnalysis.pieceFingerprint,
            pieceTitle: piece.title,
            createdAt: '2026-12-10T10:00:00.000Z',
            updatedAt: '2026-12-10T10:05:00.000Z',
            steps: [
              {
                id: 'legacy-skill-step',
                kind: 'skill-drill',
                title: 'Warm up: Rhythm',
                reason: 'Legacy step',
                estimatedMinutes: 3,
                status: 'done',
                skillId: 'rhythm-basic-durations',
              },
              {
                id: 'legacy-custom-step',
                kind: 'custom-note',
                title: 'My note',
                reason: 'Personal focus note.',
                estimatedMinutes: 5,
                status: 'pending',
                isCustom: true,
              },
            ],
          },
        },
      })
    );
    const migrated = loadPreparationPlan(piece, legacyStorage);
    assert.ok(migrated);
    assert.equal(migrated.schemaVersion, 2);
    assert.equal(migrated.intensity, 'balanced');
    assert.equal(migrated.status, 'active');
    assert.equal(migrated.steps[0].status, 'done');
    assert.equal(migrated.steps[0].estimatedMinutes, undefined);
    assert.equal(migrated.steps[1].estimatedMinutes, 5);

    // Editing piece notes changes content fingerprint -> old plan does not leak across versions
    const editedPiece: Piece = {
      ...piece,
      defaultTempo: piece.defaultTempo + 12,
    };
    assert.equal(loadPreparationPlan(editedPiece, storage), null);

    // Delete single piece plan
    assert.equal(deletePreparationPlan(piece.id, storage), true);
    assert.equal(loadPreparationPlan(piece, storage), null);

    // Corrupt JSON resilience
    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem(PREPARATION_PLAN_KEY, '{bad-json');
    assert.equal(loadPreparationPlan(piece, corruptStorage), null);

    // Quota failure resilience
    const fullStorage = createMemoryStorage({ throwOnSet: true });
    assert.equal(savePreparationPlan(plan, fullStorage), false);

    // Bounded cap eviction at MAX_SAVED_PREPARATION_PLANS
    const boundedStorage = createMemoryStorage();
    for (let i = 0; i < MAX_SAVED_PREPARATION_PLANS + 4; i++) {
      const syntheticPiece: Piece = { ...piece, id: `plan-piece-${i}` };
      const syntheticPlan = buildPreparationPlan({
        piece: syntheticPiece,
        analysis: { ...sampleAnalysis, pieceId: syntheticPiece.id },
        nowIso: new Date(1765770000000 + i * 1000).toISOString(),
      });
      savePreparationPlan(syntheticPlan, boundedStorage);
    }
    assert.equal(
      listSavedPreparationPlanPieceIds(boundedStorage).length,
      MAX_SAVED_PREPARATION_PLANS
    );
  });

  test('enforces module boundaries, non-gating copy, and zero nested forms in Phase 5 files', () => {
    const planningSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/planning/preparationPlan.ts'),
      'utf8'
    );
    const planStoreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/storage/preparationPlanStore.ts'),
      'utf8'
    );
    for (const src of [planningSrc, planStoreSrc]) {
      assert.equal(/\b(window|document)\./.test(src), false);
      assert.equal(/from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(src), false);
      assert.equal(/not ready|must complete|\blocked\b/i.test(src), false);
    }

    const sectionSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PreparationPlanSection.tsx'),
      'utf8'
    );
    assert.equal(/not ready|must complete|\blocked\b/i.test(sectionSrc), false);
    assert.equal(/<form[\s>]/i.test(sectionSrc), false);
    assert.ok(sectionSrc.includes('Optional preparation plan'));
    assert.ok(sectionSrc.includes('Build preparation plan'));
    assert.ok(sectionSrc.includes('Regenerate'));
    assert.ok(sectionSrc.includes('Pause plan'));
    assert.ok(sectionSrc.includes('Dismiss'));
    assert.ok(sectionSrc.includes('Restore plan'));
    assert.ok(sectionSrc.includes('Reset plan'));
    assert.ok(sectionSrc.includes('Delete plan'));
  });
});
