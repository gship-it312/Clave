import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LessonsView } from '../src/components/LessonsView.tsx';
import { LESSONS_CURRICULUM } from '../src/data/lessons.ts';

describe('Task 5 Characterization: LessonsView catalog navigation baseline', () => {
  it('renders beginner single-start-card hub with collapsed full catalog below threshold', () => {
    const html = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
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

    assert.match(html, /Start here → Lesson 1:/);
    assert.match(html, /Start Lesson 1/);
    assert.match(html, /Browse all /);
    assert.match(html, /By Level \(1–12\)/);
    assert.match(html, /By Domain \(A–E\)/);
    assert.match(html, /By Pathway \(1–6\)/);
    assert.match(html, /By Track \(01–06\)/);
  });

  it('expands full Academy curriculum hub when completed lessons meet threshold', () => {
    const completedIds = LESSONS_CURRICULUM.slice(0, 3).map((l) => l.id);
    const html = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: completedIds,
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

    assert.match(html, /Academy: Guided Piano Curriculum/);
    assert.match(html, /Curriculum Map/);
    assert.match(html, /Search lessons/);
    assert.doesNotMatch(html, /Start here → Lesson 1:/);
  });

  it('renders active Stage 1 concept workspace when initialLessonId is provided', () => {
    const first = LESSONS_CURRICULUM[0];
    const html = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
        initialLessonId: first.id,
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

    assert.match(html, /All Lessons/);
    assert.match(html, /1\. Concept &amp; Listen/);
    assert.match(html, /2\. Guided Drill/);
    const escapedTitle = first.title
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    assert.match(html, new RegExp(escapedTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });
});

describe('Task 5 Helpers: lessonsCatalogHelpers pure behavior', () => {
  it('filters lessons across levels, domains, pathways, tracks, and case-sensitive query', async () => {
    const { filterCurriculumLessons, FULL_CATALOG_PROGRESS_THRESHOLD } = await import(
      '../src/learning/lessonsCatalogHelpers.ts'
    );
    const { getNormalizedLesson } = await import('../src/data/lessons.ts');

    assert.equal(FULL_CATALOG_PROGRESS_THRESHOLD, 3);

    const first = LESSONS_CURRICULUM[0];
    const firstNorm = getNormalizedLesson(first);

    const byLevel = filterCurriculumLessons(LESSONS_CURRICULUM, {
      browseMode: 'levels',
      selectedLevel: firstNorm.levelId,
      selectedDomain: 'all',
      selectedPathway: 'all',
      selectedTrack: 'all',
      lessonQuery: '',
      caseSensitive: true,
    });
    assert.ok(byLevel.length > 0);
    assert.ok(byLevel.every((l) => getNormalizedLesson(l).levelId === firstNorm.levelId));

    const byDomain = filterCurriculumLessons(LESSONS_CURRICULUM, {
      browseMode: 'domains',
      selectedLevel: 'all',
      selectedDomain: firstNorm.primaryDomain,
      selectedPathway: 'all',
      selectedTrack: 'all',
      lessonQuery: '',
      caseSensitive: true,
    });
    assert.ok(byDomain.some((l) => l.id === first.id));

    const byTrack = filterCurriculumLessons(LESSONS_CURRICULUM, {
      browseMode: 'tracks',
      selectedLevel: 'all',
      selectedDomain: 'all',
      selectedPathway: 'all',
      selectedTrack: first.trackId,
      lessonQuery: '',
      caseSensitive: true,
    });
    assert.ok(byTrack.every((l) => l.trackId === first.trackId));

    const lowerQuery = first.title.toLowerCase();
    const caseSensitiveMiss = filterCurriculumLessons(LESSONS_CURRICULUM, {
      browseMode: 'levels',
      selectedLevel: 'all',
      selectedDomain: 'all',
      selectedPathway: 'all',
      selectedTrack: 'all',
      lessonQuery: lowerQuery,
      caseSensitive: true,
    });
    const caseInsensitiveHit = filterCurriculumLessons(LESSONS_CURRICULUM, {
      browseMode: 'levels',
      selectedLevel: 'all',
      selectedDomain: 'all',
      selectedPathway: 'all',
      selectedTrack: 'all',
      lessonQuery: lowerQuery,
      caseSensitive: false,
    });
    assert.ok(caseInsensitiveHit.some((l) => l.id === first.id));
    if (lowerQuery !== first.title) {
      assert.ok(!caseSensitiveMiss.some((l) => l.id === first.id));
    }
  });

  it('selects next recommended lesson from graph recommendation or first uncompleted', async () => {
    const { selectNextRecommendedLesson } = await import(
      '../src/learning/lessonsCatalogHelpers.ts'
    );
    const { getRecommendedNextLessons } = await import('../src/learning/curriculumGraph.ts');

    const second = LESSONS_CURRICULUM[1];
    const recs = getRecommendedNextLessons({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [LESSONS_CURRICULUM[0].id],
      limit: 1,
    });
    const selectedFromRec = selectNextRecommendedLesson(
      LESSONS_CURRICULUM,
      recs,
      new Set([LESSONS_CURRICULUM[0].id])
    );
    assert.equal(selectedFromRec.id, recs[0].lessonId);

    const fallback = selectNextRecommendedLesson(
      LESSONS_CURRICULUM,
      [],
      new Set([LESSONS_CURRICULUM[0].id])
    );
    assert.equal(fallback.id, second.id);
  });

  it('picks first uncompleted keyboard-accepting section and falls back to first', async () => {
    const { selectKeyboardAcceptingSections, pickDefaultInputSectionId } = await import(
      '../src/learning/lessonsCatalogHelpers.ts'
    );
    const { getNormalizedLesson } = await import('../src/data/lessons.ts');

    const lessonWithKeyboard = LESSONS_CURRICULUM.find(
      (l) => selectKeyboardAcceptingSections(getNormalizedLesson(l).sections).length >= 2
    );
    assert.ok(lessonWithKeyboard, 'expected at least one lesson with 2+ keyboard sections');

    const sections = selectKeyboardAcceptingSections(
      getNormalizedLesson(lessonWithKeyboard).sections
    );
    assert.equal(pickDefaultInputSectionId([], undefined), null);
    assert.equal(pickDefaultInputSectionId(sections, undefined), sections[0].id);

    const firstSec = sections[0];
    const progress =
      firstSec.kind === 'knowledge-check'
        ? {
            lessonId: lessonWithKeyboard.id,
            completedKnowledgeCheckIds: [firstSec.check.id],
            completedActivityIds: [],
            creativeCheckPassedIds: [],
            reflections: {},
            bestDrillAccuracyPct: 0,
            lastVisitedAt: null,
          }
        : firstSec.kind === 'activity'
          ? {
              lessonId: lessonWithKeyboard.id,
              completedKnowledgeCheckIds: [],
              completedActivityIds: [firstSec.activity.id],
              creativeCheckPassedIds: [],
              reflections: {},
              bestDrillAccuracyPct: 0,
              lastVisitedAt: null,
            }
          : undefined;
    assert.equal(pickDefaultInputSectionId(sections, progress), sections[1].id);
  });

  it('derives lesson card context hints and beginner start card copy accurately', async () => {
    const { deriveLessonCardContextHint, deriveBeginnerStartCardCopy } = await import(
      '../src/learning/lessonsCatalogHelpers.ts'
    );

    const blockedHint = deriveLessonCardContextHint({
      done: false,
      graphCtx: {
        lessonId: 'l-test',
        readiness: 'prerequisites-missing',
        requiredPrerequisites: [
          {
            nodeId: 'req-1',
            nodeKind: 'lesson',
            title: 'Middle C Basics',
            edgeType: 'required-prerequisite',
            reason: 'Required',
            satisfied: false,
          },
        ],
        recommendedPrerequisites: [],
        coRequisites: [],
        supports: [],
        applications: [],
        suggestedNextLessonIds: [],
      },
      repertoireLinks: [{ title: 'Minuet in G' }],
    });
    assert.equal(blockedHint.isBlocked, true);
    assert.equal(blockedHint.contextHint, 'Requires: Middle C Basics');

    const start0 = deriveBeginnerStartCardCopy(0, { order: 1, title: 'Finding Middle C' });
    assert.equal(start0.heading, 'Start here → Lesson 1: Finding Middle C');
    assert.equal(start0.cta, 'Start Lesson 1');
    assert.equal(start0.statusText, 'First step');

    const start2 = deriveBeginnerStartCardCopy(2, { order: 3, title: 'Basic Rhythm' });
    assert.equal(start2.heading, 'Continue Lesson 3: Basic Rhythm');
    assert.equal(start2.cta, 'Continue Lesson 3');
    assert.equal(start2.statusText, '2 completed');
  });
});
