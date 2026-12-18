import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.tsx';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { LessonsView } from '../src/components/LessonsView.tsx';
import { MetricsDashboard } from '../src/components/MetricsDashboard.tsx';
import { RepertoireLibrary } from '../src/components/RepertoireLibrary.tsx';
import { ReviewQueueView } from '../src/components/ReviewQueueView.tsx';
import { SkillMapView } from '../src/components/SkillMapView.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { createEmptyLearningState } from '../src/learning/skillTracker.ts';

describe('WP 10.9.13.2A: SSR Smoke Test (Server-Side Component & App Shell Rendering)', () => {
  test('main application modules import cleanly and root App renders expected shell structure on the server', () => {
    assert.equal(typeof App, 'function');
    assert.equal(typeof AdaptivePracticeView, 'function');
    assert.equal(typeof LessonsView, 'function');
    assert.equal(typeof ReviewQueueView, 'function');
    assert.equal(typeof SkillMapView, 'function');
    assert.equal(typeof RepertoireLibrary, 'function');
    assert.equal(typeof MetricsDashboard, 'function');

    const appHtml = renderToStaticMarkup(React.createElement(App));
    assert.ok(appHtml.length > 500, 'Expected substantial SSR HTML markup from root App');
    assert.match(appHtml, /Clave/);
    assert.match(appHtml, /Primary navigation/);
    assert.match(appHtml, /Practice/);
    assert.match(appHtml, /Academy/);
    assert.match(appHtml, /Review/);
    assert.match(appHtml, /Skills/);
    assert.match(appHtml, /Library/);
    assert.match(appHtml, /Metrics/);
    assert.match(appHtml, /Your practice for today/);
    assert.match(appHtml, /Start Recommended/);
    assert.match(appHtml, /Generate a Custom Exercise/);

    // Verify all secondary views and repertoire studio mode also render server-side without throwing
    const emptyLearning = createEmptyLearningState();
    const repertoirePracticeHtml = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: emptyLearning,
        completedLessonIds: [],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'repertoire',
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
    assert.match(repertoirePracticeHtml, /Interactive Piano Keyboard/);

    const lessonsHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
        learningState: emptyLearning,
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
    assert.match(lessonsHtml, /Academy|Lesson/i);

    const reviewHtml = renderToStaticMarkup(
      React.createElement(ReviewQueueView, {
        learningState: emptyLearning,
        completedLessonIds: [],
        onPracticeSkill: () => {},
        onPostponeSkill: () => {},
        onOpenAdaptivePractice: () => {},
      })
    );
    assert.match(reviewHtml, /Spaced Review/);

    const skillMapHtml = renderToStaticMarkup(
      React.createElement(SkillMapView, {
        learningState: emptyLearning,
        completedLessonIds: [],
        onPracticeSkill: () => {},
        onOpenLesson: () => {},
        onResetLearning: () => {},
      })
    );
    assert.match(skillMapHtml, /Skill Map/);

    const libraryHtml = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: BUILTIN_REPERTOIRE,
        activePieceId: BUILTIN_REPERTOIRE[0].id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
      })
    );
    assert.ok(
      libraryHtml.includes(BUILTIN_REPERTOIRE[0].title),
      `Expected library SSR markup to include ${BUILTIN_REPERTOIRE[0].title}`
    );

    const metricsHtml = renderToStaticMarkup(
      React.createElement(MetricsDashboard, {
        sessions: [],
        onImportBackup: () => {},
        onClearHistory: () => {},
      })
    );
    assert.match(metricsHtml, /Performance Metrics/);
  });
});
