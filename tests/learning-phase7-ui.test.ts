import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView';
import { ExerciseRunner } from '../src/components/ExerciseRunner';
import { LessonsView } from '../src/components/LessonsView';
import { ReviewQueueView } from '../src/components/ReviewQueueView';
import { SkillMapView } from '../src/components/SkillMapView';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators';
import { DAY_MS } from '../src/learning/reviewScheduler';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker';

describe('Learning Phase 7: Learning UI Integration & Accessibility', () => {
  test('App renders unified Academy, Practice, Review, Skills, Library, Metrics, and MIDI navigation cleanly', () => {
    const html = renderToStaticMarkup(React.createElement(App));
    assert.match(html, />Clave</);
    assert.match(html, />Practice</);
    assert.match(html, />Academy</);
    assert.match(html, />Review</);
    assert.match(html, />Skills</);
    assert.match(html, />Library</);
    assert.match(html, />Metrics</);
    assert.match(html, /Connect MIDI/);
    assert.match(html, /Your practice for today/);
  });

  test('AdaptivePracticeView renders daily plan reasons, session controls, and Repertoire Studio toggle', () => {
    const t0 = 1_700_000_000_000;
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef'],
      t0
    );

    const html = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: state,
        completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef'],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: () => {},
        preferredSkillId: null,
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

    assert.match(html, /Adaptive Practice/);
    assert.match(html, /Repertoire Studio/);
    assert.match(html, /Generate a Custom Exercise/);
    assert.match(html, /Practice session duration minutes/);
    assert.match(html, /Practice Now/);
  });

  test('ReviewQueueView renders due review items with postpone and practice actions', () => {
    const t0 = Date.now();
    let state = createEmptyLearningState();
    state = recordExerciseAttempt(state, {
      id: 'rev-ui-1',
      exerciseId: 'ex-1',
      fingerprint: 'fp-1',
      generatorId: 'note-recognition-v1',
      generatorVersion: 1,
      seed: 1,
      exerciseType: 'staff-note-identification',
      targetSkillIds: ['treble-clef-lines-spaces'],
      supportingSkillIds: [],
      difficulty: 1,
      correct: false,
      accuracy: 0.5,
      usedHint: false,
      responseMs: 1200,
      timingStability: null,
      errorCategories: ['wrong-pitch'],
      timestampMs: t0 - 2 * DAY_MS,
    });
    state = {
      ...state,
      reviewStates: {
        ...state.reviewStates,
        'treble-clef-lines-spaces': {
          skillId: 'treble-clef-lines-spaces',
          dueAt: t0 - DAY_MS,
          intervalDays: 1,
          successfulReviews: 0,
          recentFailures: 1,
          lastReviewedAt: t0 - 2 * DAY_MS,
          lastOutcome: 'again',
        },
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(ReviewQueueView, {
        learningState: state,
        completedLessonIds: ['lesson-treble-clef'],
        onPracticeSkill: () => {},
        onPostponeSkill: () => {},
        onOpenAdaptivePractice: () => {},
      })
    );

    assert.match(html, /Spaced Review/);
    assert.match(html, /Due Today \(1\)/);
    assert.match(html, /Treble-Clef Lines &amp; Spaces/);
    assert.match(html, /Postpone 1 Day/);
    assert.match(html, /Practice Now/);
  });

  test('SkillMapView renders domain tabs, skill mastery metadata, and isolated reset action', () => {
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef'],
      1_700_000_000_000
    );

    const html = renderToStaticMarkup(
      React.createElement(SkillMapView, {
        learningState: state,
        completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef'],
        onPracticeSkill: () => {},
        onOpenLesson: () => {},
        onResetLearning: () => {},
      })
    );

    assert.match(html, /Skill Map &amp; Evidence/);
    assert.match(html, /All Domains/);
    assert.match(html, /Reset Skill Progress/);
    assert.match(html, /Keyboard Landmarks &amp; Middle C/);
    assert.match(html, /Introduced/);
    assert.match(html, /Confidence:/);
  });

  test('LessonsView renders Academy objectives and prerequisite context for active lessons', () => {
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c'],
      1_700_000_000_000
    );

    const html = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: ['lesson-middle-c'],
        learningState: state,
        initialLessonId: 'lesson-treble-clef',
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

    assert.match(html, /Learning Objectives &amp; Prerequisite Context/);
    assert.match(html, /Practice Independent Drills/);
    assert.match(html, /Start Guided Drill/);
  });

  test('ExerciseRunner renders all 4 generated exercise families cleanly', () => {
    const configs = [
      createDefaultGeneratorConfig({
        skillId: 'treble-clef-lines-spaces',
        exerciseType: 'staff-note-identification',
        seed: 101,
      }),
      createDefaultGeneratorConfig({
        skillId: 'keyboard-black-key-groups',
        exerciseType: 'keyboard-note-finding',
        seed: 202,
      }),
      createDefaultGeneratorConfig({
        skillId: 'rh-five-finger-c4',
        exerciseType: 'note-sequence-performance',
        seed: 303,
      }),
      createDefaultGeneratorConfig({
        skillId: 'rhythm-basic-durations',
        exerciseType: 'rhythm-performance',
        seed: 404,
      }),
    ];

    for (const cfg of configs) {
      assert.ok(cfg);
      const gen = defaultExerciseRegistry.generate(cfg!);
      assert.equal(gen.ok, true);
      if (!gen.ok) continue;

      const html = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: gen.exercise,
          recommendationReason: 'Recommended for verification.',
          activeMidiNotes: new Set<number>(),
          sustainActive: false,
          onSustainToggle: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          registerPracticeNoteHandler: () => {},
          onAttemptRecorded: () => {},
          onSessionComplete: () => {},
          onOpenLibrary: () => {},
        })
      );

      assert.ok(html.includes(gen.exercise.title));
      assert.match(html, /Repeat/);
    }
  });
});
