import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import '../src/learning/exercise/generators/index.ts';
import {
  buildAdaptivePracticePlan,
  buildPracticeBlockSummary,
} from '../src/learning/learningRecommendations.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { SKILL_CATALOG, getSkillDefinition } from '../src/learning/skillCatalog.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';

function makeAttempt(
  overrides: Partial<ExerciseAttemptSummary> = {}
): ExerciseAttemptSummary {
  const id = overrides.id ?? 'att-1';
  return {
    id,
    exerciseId: `ex-${id}`,
    fingerprint: `fp-${id}`,
    generatorId: 'note-recognition-v1',
    generatorVersion: 1,
    seed: 1,
    exerciseType: 'staff-note-identification',
    targetSkillIds: ['treble-clef-lines-spaces'],
    supportingSkillIds: [],
    difficulty: 1,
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

describe('Learning Phase 6: Adaptive Practice Recommendations', () => {
  test('produces deterministic plans and valid executable generatorConfigs for identical state and configuration', () => {
    const t0 = 1_700_000_000_000;
    let state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse'],
      t0
    );
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'det-1',
        exerciseType: 'keyboard-note-finding',
        targetSkillIds: ['keyboard-black-key-groups'],
        correct: true,
        accuracy: 1,
        timestampMs: t0 + 10_000,
      }),
      ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse']
    );

    const options = {
      nowMs: t0 + 2 * DAY_MS,
      sessionMinutes: 12,
      completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse'],
      activePiece: { id: 'minuet-g', title: 'Minuet in G (Excerpt)' },
    };

    const planA = buildAdaptivePracticePlan(state, options);
    const planB = buildAdaptivePracticePlan(state, options);
    assert.deepEqual(planA, planB);
    assert.ok(planA.items.length >= 2);
    assert.ok(planA.totalEstimatedMinutes <= 12);

    // Every generated exercise recommendation must build a valid exercise locally
    for (const item of planA.items) {
      assert.ok(item.reason.trim().length > 10);
      assert.ok(item.evidenceSummary.trim().length > 5);
      if (item.generatorConfig) {
        const generated = defaultExerciseRegistry.generate(item.generatorConfig);
        assert.equal(generated.ok, true);
        if (generated.ok) {
          assert.ok(generated.exercise.id);
          assert.equal(generated.exercise.exerciseType, item.exerciseType);
        }
      }
    }
  });

  test('never recommends skills missing generator support and warns cleanly on manual override', () => {
    const t0 = 1_700_000_000_000;
    // Complete advanced lessons whose skills lack registered generators in Phase 3-4
    const completedLessons = [
      'lesson-middle-c',
      'lesson-lh-bass',
      'lesson-treble-clef',
      'lesson-bass-clef',
      'lesson-rhythm-pulse',
      'lesson-pop-progression',
      'lesson-pedaling',
      'lesson-counterpoint',
    ];
    let state = syncLessonIntroductions(createEmptyLearningState(), completedLessons, t0);
    // Even if a stored review entry existed for an unsupported skill, it must not be auto-recommended
    state = {
      ...state,
      reviewStates: {
        ...state.reviewStates,
        'pedaling-syncopated-legato': {
          skillId: 'pedaling-syncopated-legato',
          dueAt: t0 - DAY_MS,
          intervalDays: 1,
          successfulReviews: 1,
          recentFailures: 0,
          lastReviewedAt: t0 - 2 * DAY_MS,
          lastOutcome: 'good',
        },
      },
    };

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      completedLessonIds: completedLessons,
    });

    for (const item of plan.items) {
      if (!item.skillId) continue;
      const skill = getSkillDefinition(item.skillId);
      assert.ok(skill);
      const hasRegistered = skill.supportedExerciseTypes.some(
        (type) => defaultExerciseRegistry.getForType(type).length > 0
      );
      assert.equal(hasRegistered, true, `Skill ${item.skillId} lacks generator support`);
    }

    // Explicit manual override to an unsupported skill gives clear explanation instead of crashing
    const overridePlan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: completedLessons,
      preferredSkillId: 'pedaling-syncopated-legato',
    });
    assert.ok(overridePlan.unavailableOverrideReason);
    assert.match(overridePlan.unavailableOverrideReason!, /Damper Pedaling/i);
    assert.ok(overridePlan.items.length >= 1);
  });

  test('caps overdue reviews and ranks foundational + struggling due skills first with evidence explanations', () => {
    const t0 = 1_700_000_000_000;
    let state = createEmptyLearningState();

    // Create 4 due review skills, including foundational landmarks with errors
    const reviewEntries = [
      { id: 'keyboard-black-key-groups', acc: 0.5, err: ['wrong-octave'] as const, daysOverdue: 2 },
      { id: 'treble-clef-lines-spaces', acc: 0.65, err: ['wrong-pitch'] as const, daysOverdue: 3 },
      { id: 'rhythm-basic-durations', acc: 0.9, err: [] as const, daysOverdue: 1 },
      { id: 'lh-five-finger-c3', acc: 0.85, err: [] as const, daysOverdue: 2 },
    ];

    for (const entry of reviewEntries) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `rev-${entry.id}`,
          exerciseType:
            entry.id === 'rhythm-basic-durations'
              ? 'rhythm-performance'
              : entry.id === 'lh-five-finger-c3'
                ? 'note-sequence-performance'
                : entry.id === 'keyboard-black-key-groups'
                  ? 'keyboard-note-finding'
                  : 'staff-note-identification',
          targetSkillIds: [entry.id],
          correct: entry.acc >= 0.8,
          accuracy: entry.acc,
          errorCategories: [...entry.err],
          timestampMs: t0 - 4 * DAY_MS,
        })
      );
      state = {
        ...state,
        reviewStates: {
          ...state.reviewStates,
          [entry.id]: {
            skillId: entry.id,
            dueAt: t0 - entry.daysOverdue * DAY_MS,
            intervalDays: 2,
            successfulReviews: 1,
            recentFailures: entry.acc < 0.7 ? 1 : 0,
            lastReviewedAt: t0 - 4 * DAY_MS,
            lastOutcome: entry.acc < 0.7 ? 'again' : 'good',
          },
        },
      };
    }

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      maxDueReviews: 2,
      completedLessonIds: [
        'lesson-middle-c',
        'lesson-lh-bass',
        'lesson-treble-clef',
        'lesson-rhythm-pulse',
      ],
    });

    const dueItems = plan.items.filter((i) => i.role === 'due-review');
    assert.equal(dueItems.length, 2, 'Overdue items must be capped by maxDueReviews');
    assert.equal(dueItems[0].skillId, 'keyboard-black-key-groups');
    assert.match(dueItems[0].reason, /due for review|review check/i);

    // Remaining overdue/weak skills become weak-focus rather than flooding as due-review
    const weakTreble = plan.items.find((i) => i.skillId === 'treble-clef-lines-spaces');
    assert.ok(weakTreble);
    assert.match(weakTreble!.reason, /65%|note pitch mismatches|due for review/i);
  });

  test('avoids 3 consecutive identical exercise families when diverse skills are available', () => {
    const t0 = 1_700_000_000_000;
    const completed = [
      'lesson-middle-c',
      'lesson-lh-bass',
      'lesson-two-hands-unison',
      'lesson-treble-clef',
      'lesson-rhythm-pulse',
    ];
    let state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);
    // Simulate last 2 recent attempts both being note-sequence-performance
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'seq-1',
        exerciseType: 'note-sequence-performance',
        targetSkillIds: ['rh-five-finger-c4'],
        accuracy: 0.6,
        correct: false,
        errorCategories: ['wrong-pitch'],
        timestampMs: t0 + 1000,
      }),
      completed
    );
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'seq-2',
        exerciseType: 'note-sequence-performance',
        targetSkillIds: ['lh-five-finger-c3'],
        accuracy: 0.65,
        correct: false,
        errorCategories: ['wrong-pitch'],
        timestampMs: t0 + 2000,
      }),
      completed
    );

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 5000,
      sessionMinutes: 14,
      completedLessonIds: completed,
    });

    const types = plan.items.map((i) => i.exerciseType).filter(Boolean);
    assert.ok(types.length >= 2);
    // Ensure we don't emit 3 identical exercise types consecutively
    for (let i = 2; i < types.length; i++) {
      const threeInRow = types[i] === types[i - 1] && types[i] === types[i - 2];
      assert.equal(threeInRow, false, `Detected 3 consecutive ${types[i]} activities`);
    }
    // Also avoids starting with a 3rd note-sequence-performance right after two recent ones
    assert.notEqual(types[0], 'note-sequence-performance');
  });

  test('respects session duration budget, skip/postpone controls, and learner choice override', () => {
    const t0 = 1_700_000_000_000;
    const completed = ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse'];
    let state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'ok-1',
        exerciseType: 'keyboard-note-finding',
        targetSkillIds: ['keyboard-black-key-groups'],
        timestampMs: t0,
      }),
      completed
    );

    const shortPlan = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 60_000,
      sessionMinutes: 6,
      completedLessonIds: completed,
      skippedSkillIds: ['treble-clef-lines-spaces'],
      postponedSkillIds: ['rhythm-basic-durations'],
    });

    assert.ok(shortPlan.totalEstimatedMinutes <= 6);
    assert.equal(
      shortPlan.items.some((i) => i.skillId === 'treble-clef-lines-spaces'),
      false
    );
    assert.equal(
      shortPlan.items.some((i) => i.skillId === 'rhythm-basic-durations'),
      false
    );

    // Explicit learner override places chosen skill & exerciseType first
    const chosenPlan = buildAdaptivePracticePlan(state, {
      nowMs: t0 + 60_000,
      sessionMinutes: 10,
      completedLessonIds: completed,
      preferredSkillId: 'rhythm-basic-durations',
      preferredExerciseType: 'rhythm-clap-or-tap',
    });
    assert.equal(chosenPlan.items[0]?.role, 'learner-choice');
    assert.equal(chosenPlan.items[0]?.skillId, 'rhythm-basic-durations');
    assert.equal(chosenPlan.items[0]?.exerciseType, 'rhythm-clap-or-tap');
  });

  test('builds honest multi-aspect end-of-session summary without single-score reduction', () => {
    const t0 = 1_700_000_000_000;
    const completed = ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse'];
    const sessionAttempts: ExerciseAttemptSummary[] = [
      makeAttempt({
        id: 'sum-1',
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['treble-clef-lines-spaces'],
        accuracy: 1,
        correct: true,
        timestampMs: t0,
      }),
      makeAttempt({
        id: 'sum-2',
        exerciseType: 'rhythm-performance',
        targetSkillIds: ['rhythm-basic-durations'],
        accuracy: 0.55,
        correct: false,
        errorCategories: ['late-onset'],
        timestampMs: t0 + 60_000,
      }),
    ];

    let updatedState = syncLessonIntroductions(createEmptyLearningState(), completed, t0);
    for (const att of sessionAttempts) {
      updatedState = recordExerciseAttempt(updatedState, att, completed);
    }

    const summary = buildPracticeBlockSummary({
      sessionAttempts,
      updatedState,
      completedLessonIds: completed,
      nowMs: t0 + 120_000,
    });

    assert.equal(summary.exercisesCompleted, 2);
    assert.equal(summary.skillsPracticed.length, 2);
    assert.equal(summary.wentWell.length, 1);
    assert.match(summary.wentWell[0], /Treble-Clef Lines & Spaces/);
    assert.equal(summary.needsMorePractice.length, 1);
    assert.match(summary.needsMorePractice[0], /landing behind the beat/i);
    assert.ok(summary.suggestedNext);
    assert.ok(summary.suggestedNext!.reason.length > 10);
  });

  test('never unlocks advanced skills whose prerequisites are unmet unless explicitly overridden', () => {
    const t0 = 1_700_000_000_000;
    const state = createEmptyLearningState();
    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: [],
    });

    // On a blank slate, only prerequisite-free launch skill should be suggested
    assert.equal(plan.items.length, 1);
    assert.equal(plan.items[0].skillId, 'keyboard-black-key-groups');
    assert.ok(SKILL_CATALOG.length >= 25);
  });
});
