import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { LessonsView } from '../src/components/LessonsView.tsx';
import { ReviewQueueView } from '../src/components/ReviewQueueView.tsx';
import { SkillMapView } from '../src/components/SkillMapView.tsx';
import { LESSONS_CURRICULUM, LESSON_TRACKS } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  createInitialPracticeBlockState,
  markPracticeBlockEnded,
  resolveBlockStateForExerciseStart,
} from '../src/learning/practiceBlock.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import {
  DEFERRED_SKILL_REQUIREMENTS,
  SKILL_CAPABILITY_MATRIX,
  getDeferredSkillRequirements,
  getEnabledExerciseTypesForSkill,
  getEnabledSkills,
  getPlannedSkills,
  getSkillCapability,
  isSkillEnabledForLearning,
  validateSkillCapabilityMatrix,
} from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';

const EXPECTED_DEFERRED_SKILL_IDS = [
  'pedaling-syncopated-legato',
] as const;

describe('Phase 10 WP 10.8: Pedaling & Advanced Skill Gating + End-to-End Verification', () => {
  test('all deferred advanced skills remain planned, documented, and blocked from generic generator fallback', () => {
    const matrixCheck = validateSkillCapabilityMatrix(SKILL_CATALOG);
    assert.deepEqual(matrixCheck, { valid: true, errors: [] });

    const plannedSkills = getPlannedSkills(SKILL_CATALOG);
    assert.deepEqual(
      plannedSkills.map((s) => s.id).sort(),
      [...EXPECTED_DEFERRED_SKILL_IDS].sort()
    );

    for (const sid of EXPECTED_DEFERRED_SKILL_IDS) {
      const cap = getSkillCapability(sid);
      assert.ok(cap);
      assert.equal(cap.capabilityState, 'planned');
      assert.equal(cap.evaluatorSupported, false);
      assert.deepEqual(cap.generatorIds, []);
      assert.deepEqual(cap.enabledExerciseTypes, []);
      assert.equal(isSkillEnabledForLearning(sid), false);
      assert.deepEqual(getEnabledExerciseTypesForSkill(sid), []);

      // Release requirements contract must explicitly define prerequisites, concept, format, generator, evaluator, mastery
      const req = getDeferredSkillRequirements(sid);
      assert.ok(req, `Missing DEFERRED_SKILL_REQUIREMENTS entry for ${sid}`);
      assert.equal(req!.skillId, sid);
      assert.ok(req!.requiredPrerequisites.length >= 2);
      assert.ok(req!.musicalConcept.length > 15);
      assert.ok(req!.dedicatedExerciseFormat.length > 15);
      assert.ok(req!.requiredGeneratorId.endsWith('-v1'));
      assert.ok(req!.requiredEvaluatorRule.length > 15);
      assert.ok(req!.requiredMasteryPolicy.length > 15);

      // Must NEVER fall back to an unrelated generic generator
      assert.equal(createDefaultGeneratorConfig({ skillId: sid, seed: 42 }), null);
    }

    // Verify all plannedExerciseTypes on enabled skills also refuse generic fallback
    for (const skill of getEnabledSkills(SKILL_CATALOG, defaultExerciseRegistry)) {
      const cap = SKILL_CAPABILITY_MATRIX[skill.id];
      for (const plannedType of cap.plannedExerciseTypes) {
        assert.equal(
          createDefaultGeneratorConfig({
            skillId: skill.id,
            exerciseType: plannedType,
            seed: 99,
          }),
          null,
          `Expected planned exerciseType ${plannedType} on ${skill.id} to return null`
        );
      }
    }

    assert.equal(
      Object.keys(DEFERRED_SKILL_REQUIREMENTS).length,
      EXPECTED_DEFERRED_SKILL_IDS.length
    );
  });

  test('adaptive plans and all UI surfaces exclude deferred skills even when all 20 lessons and due/upcoming reviews exist', () => {
    const t0 = 1_700_000_000_000;
    const allLessonIds = LESSONS_CURRICULUM.map((l) => l.id);
    let state = syncLessonIntroductions(createEmptyLearningState(), allLessonIds, t0);

    // Inject both due and upcoming review entries for every deferred skill
    const injectedReviews = { ...state.reviewStates };
    EXPECTED_DEFERRED_SKILL_IDS.forEach((sid, idx) => {
      injectedReviews[sid] = {
        skillId: sid,
        dueAt: idx % 2 === 0 ? t0 - DAY_MS : t0 + 3 * DAY_MS,
        intervalDays: 2,
        successfulReviews: 1,
        recentFailures: idx % 2 === 0 ? 1 : 0,
        lastReviewedAt: t0 - 2 * DAY_MS,
        lastOutcome: idx % 2 === 0 ? 'again' : 'good',
      };
    });
    injectedReviews['treble-clef-lines-spaces'] = {
      skillId: 'treble-clef-lines-spaces',
      dueAt: t0 - DAY_MS,
      intervalDays: 1,
      successfulReviews: 0,
      recentFailures: 0,
      lastReviewedAt: t0 - 2 * DAY_MS,
      lastOutcome: 'hard',
    };
    state = { ...state, reviewStates: injectedReviews };

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 45,
      completedLessonIds: allLessonIds,
    });
    const recommendedIds = new Set(plan.items.map((i) => i.skillId).filter(Boolean));
    for (const sid of EXPECTED_DEFERRED_SKILL_IDS) {
      assert.equal(
        recommendedIds.has(sid),
        false,
        `Deferred skill ${sid} must never appear in adaptive plan`
      );
      const overridePlan = buildAdaptivePracticePlan(state, {
        nowMs: t0,
        sessionMinutes: 10,
        completedLessonIds: allLessonIds,
        preferredSkillId: sid,
      });
      assert.ok(
        overridePlan.unavailableOverrideReason,
        `Expected unavailableOverrideReason for ${sid}`
      );
    }

    // ReviewQueueView filters both Due Today and Upcoming Schedule against capability gating
    const reviewHtml = renderToStaticMarkup(
      React.createElement(ReviewQueueView, {
        learningState: state,
        completedLessonIds: allLessonIds,
        onPracticeSkill: () => {},
        onPostponeSkill: () => {},
        onOpenAdaptivePractice: () => {},
      })
    );
    assert.match(reviewHtml, /Due Today \(1\)/);
    assert.equal(reviewHtml.includes('Damper Pedaling'), false);

    // Lessons associated with deferred skills must NOT show "Practice Independent Drills"
    const deferredLessonIds = ['lesson-pedaling'];
    for (const lid of deferredLessonIds) {
      const lessonHtml = renderToStaticMarkup(
        React.createElement(LessonsView, {
          completedLessonIds: allLessonIds,
          learningState: state,
          initialLessonId: lid,
          onClearInitialLesson: () => {},
          onPracticeSkill: () => {},
          activeMidiNotes: new Set<number>(),
          sustainActive: false,
          onSustainToggle: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          registerPracticeNoteHandler: () => {},
          onSessionComplete: () => {},
          onCompleteLesson: () => {},
          onOpenPieceInStudio: () => {},
          onOpenLibrary: () => {},
        })
      );
      assert.equal(
        lessonHtml.includes('Practice Independent Drills'),
        false,
        `${lid} must not render Practice Independent Drills`
      );
    }

    // AdaptivePracticeView with preferredSkillId set to a deferred skill shows warning banner & omits deferred skills from custom selector
    const adaptiveHtml = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: state,
        completedLessonIds: allLessonIds,
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: () => {},
        preferredSkillId: 'pedaling-syncopated-legato',
        onClearPreferredSkill: () => {},
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onUpdatePreferences: () => {},
      })
    );
    assert.match(adaptiveHtml, /not yet enabled with a dedicated generator/);
    assert.equal(adaptiveHtml.includes('value="pedaling-syncopated-legato"'), false);

    // SkillMapView labels gated skills honestly without offering a Practice CTA for them
    const skillMapHtml = renderToStaticMarkup(
      React.createElement(SkillMapView, {
        learningState: state,
        completedLessonIds: allLessonIds,
        onPracticeSkill: () => {},
        onOpenLesson: () => {},
        onResetLearning: () => {},
      })
    );
    assert.match(skillMapHtml, /Lesson drill only/);
  });

  test('verifies all 25 enabled skills and all lesson follow-ups generate valid deterministic exercises', () => {
    assert.ok(LESSONS_CURRICULUM.length >= 33);
    assert.equal(LESSON_TRACKS.length, 6);

    const enabledSkills = getEnabledSkills(SKILL_CATALOG, defaultExerciseRegistry);
    assert.equal(enabledSkills.length, 25);

    for (const skill of enabledSkills) {
      const enabledTypes = getEnabledExerciseTypesForSkill(skill.id, defaultExerciseRegistry);
      assert.ok(enabledTypes.length >= 1, `${skill.id} has no enabled exercise types`);

      for (const exType of enabledTypes) {
        const cfg = createDefaultGeneratorConfig({
          skillId: skill.id,
          exerciseType: exType,
          seed: 707,
          difficulty: skill.difficultyRange[0],
        });
        assert.ok(cfg, `Missing config for ${skill.id} (${exType})`);

        const genA = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
        const genB = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
        assert.equal(genA.ok, true, `Failed generating ${skill.id} (${exType})`);
        assert.equal(genB.ok, true);
        if (!genA.ok || !genB.ok) continue;

        assert.equal(genA.exercise.fingerprint, genB.exercise.fingerprint);
        assert.deepEqual(genA.exercise.answerPayload, genB.exercise.answerPayload);
        const validation = validateGeneratedExercise(genA.exercise);
        assert.equal(
          validation.valid,
          true,
          `Validation failed for ${skill.id} (${exType}): ${validation.errors.join('; ')}`
        );
      }
    }

    // Every lesson follow-up CTA must map to an enabled skill & enabled exerciseType
    for (const lesson of LESSONS_CURRICULUM) {
      if (!lesson.followUpSkillId) continue;
      assert.equal(
        isSkillEnabledForLearning(lesson.followUpSkillId, defaultExerciseRegistry),
        true,
        `${lesson.id} followUpSkillId ${lesson.followUpSkillId} must be enabled`
      );
      const cfg = createDefaultGeneratorConfig({
        skillId: lesson.followUpSkillId,
        exerciseType: lesson.followUpExerciseType,
        seed: 100 + lesson.order,
      });
      assert.ok(
        cfg,
        `${lesson.id} follow-up (${lesson.followUpSkillId} / ${lesson.followUpExerciseType}) failed capability gating`
      );
      const res = defaultExerciseRegistry.generate(cfg!);
      assert.equal(res.ok, true);
    }
  });

  test('preserves multi-session mastery progression and practice-block separation across new Phase 10 exercise types', () => {
    const t0 = 1_700_000_000_000;
    const completed = ['lesson-middle-c', 'lesson-treble-clef', 'lesson-thumb-under'];
    let state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);

    // Block 1: practice scale-major-crossover
    const b1 = createInitialPracticeBlockState(t0);
    const scaleCfg = createDefaultGeneratorConfig({
      skillId: 'scale-major-crossover',
      exerciseType: 'scale-practice',
      seed: 11,
      difficulty: 2,
    })!;
    const scaleEx = defaultExerciseRegistry.generate(scaleCfg, t0);
    assert.equal(scaleEx.ok, true);
    if (!scaleEx.ok) return;

    state = recordExerciseAttempt(
      state,
      {
        id: 'p10-att-1',
        exerciseId: scaleEx.exercise.id,
        fingerprint: scaleEx.exercise.fingerprint,
        generatorId: scaleEx.exercise.generatorId,
        generatorVersion: scaleEx.exercise.generatorVersion,
        seed: scaleEx.exercise.seed,
        exerciseType: 'scale-practice',
        targetSkillIds: ['scale-major-crossover'],
        supportingSkillIds: [],
        difficulty: 2,
        correct: true,
        accuracy: 1,
        usedHint: false,
        responseMs: 1800,
        timingStability: null,
        errorCategories: [],
        sessionId: b1.blockId,
        timestampMs: t0 + 1000,
      },
      completed
    );

    const b1Ended = markPracticeBlockEnded(b1);
    const b2Start = resolveBlockStateForExerciseStart(b1Ended, t0 + 2 * DAY_MS);
    assert.equal(b2Start.startedNewBlock, true);
    assert.notEqual(b2Start.nextState.blockId, b1.blockId);

    // Block 2 (delayed review 2 days later): practice different seed variation of scale-major-crossover
    for (let i = 0; i < 4; i++) {
      const varCfg = createDefaultGeneratorConfig({
        skillId: 'scale-major-crossover',
        exerciseType: 'scale-practice',
        seed: 20 + i,
        difficulty: 3,
      })!;
      const varEx = defaultExerciseRegistry.generate(varCfg, t0 + 2 * DAY_MS + i * 1000);
      assert.equal(varEx.ok, true);
      if (!varEx.ok) continue;

      state = recordExerciseAttempt(
        state,
        {
          id: `p10-att-${i + 2}`,
          exerciseId: varEx.exercise.id,
          fingerprint: varEx.exercise.fingerprint,
          generatorId: varEx.exercise.generatorId,
          generatorVersion: varEx.exercise.generatorVersion,
          seed: varEx.exercise.seed,
          exerciseType: 'scale-practice',
          targetSkillIds: ['scale-major-crossover'],
          supportingSkillIds: [],
          difficulty: 3,
          correct: true,
          accuracy: 1,
          usedHint: false,
          responseMs: 1600,
          timingStability: null,
          errorCategories: [],
          sessionId: b2Start.nextState.blockId,
          timestampMs: t0 + 2 * DAY_MS + (i + 1) * 1000,
        },
        completed
      );
    }

    const scaleEv = state.skillEvidence['scale-major-crossover'];
    assert.ok(scaleEv);
    assert.equal(scaleEv.attempts, 5);
    assert.equal(scaleEv.correctAttempts, 5);
    assert.equal(scaleEv.estimatedStatus, 'consistent');
    assert.ok(state.reviewStates['scale-major-crossover']);
  });
});
