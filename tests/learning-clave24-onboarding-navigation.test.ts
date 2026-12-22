import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.tsx';
import { HelpGuidePanel } from '../src/components/HelpGuidePanel.tsx';
import { LessonsView } from '../src/components/LessonsView.tsx';
import { OnboardingFlow } from '../src/components/OnboardingFlow.tsx';
import { createEmptyLearningState } from '../src/learning/skillTracker.ts';
import {
  COMPLETED_LESSONS_KEY,
  ONBOARDING_DISMISSED_KEY,
  SESSIONS_KEY,
  hasDismissedOnboarding,
  markLessonCompleted,
  markOnboardingDismissed,
} from '../src/storage/progressStore.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function withMockStorage(fn: (storage: Storage) => void): void {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  try {
    fn(storage);
  } finally {
    if (prev) {
      Object.defineProperty(globalThis, 'localStorage', prev);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
}

describe('Clave v24: Beginner Onboarding, Landing View & Academy Navigation', () => {
  test('fresh profile (empty localStorage) renders OnboardingFlow before main shell', () => {
    withMockStorage(() => {
      assert.equal(hasDismissedOnboarding(), false);
      const html = renderToStaticMarkup(React.createElement(App));
      assert.match(html, /Clave getting started guide/);
      assert.match(html, /Keyboard geography: locate Middle C/);
      assert.match(html, /Skip guide/);
      assert.doesNotMatch(html, /Primary navigation/);
    });
  });

  test('returning profile with completed lesson skips onboarding and defaults to Practice view', () => {
    withMockStorage(() => {
      markLessonCompleted('lesson-middle-c');
      const html = renderToStaticMarkup(React.createElement(App));
      assert.doesNotMatch(html, /Clave getting started guide/);
      assert.match(html, /Primary navigation/);
      assert.match(html, /Your practice for today/);
      assert.match(html, /Help/);
    });
  });

  test('returning profile with practice session skips onboarding even without completed lessons', () => {
    withMockStorage((storage) => {
      storage.setItem(
        SESSIONS_KEY,
        JSON.stringify({
          schemaVersion: 3,
          items: [
            {
              id: 's1',
              pieceId: 'scale-c-major-1',
              pieceTitle: 'C Major Scale',
              category: 'scale',
              mode: 'wait',
              handFilter: 'right',
              tempoBpm: 72,
              accuracyPct: 92,
              perfectCount: 7,
              earlyCount: 1,
              lateCount: 0,
              missCount: 0,
              avgTimingOffsetMs: 0,
              maxStreak: 7,
              durationSec: 25,
              completedAt: '2026-12-01T10:00:00.000Z',
              weakNotes: {},
            },
          ],
        })
      );
      const html = renderToStaticMarkup(React.createElement(App));
      assert.doesNotMatch(html, /Clave getting started guide/);
      assert.match(html, /Your practice for today/);
    });
  });

  test('dismissed zero-progress profile skips onboarding and lands inside Lesson 1 concept screen', () => {
    withMockStorage((storage) => {
      markOnboardingDismissed();
      assert.equal(storage.getItem(ONBOARDING_DISMISSED_KEY), '1');
      assert.equal(hasDismissedOnboarding(), true);
      assert.equal(storage.getItem(COMPLETED_LESSONS_KEY), null);

      const html = renderToStaticMarkup(React.createElement(App));
      assert.doesNotMatch(html, /Clave getting started guide/);
      assert.match(html, /Primary navigation/);
      assert.doesNotMatch(html, /Your practice for today/);
      assert.match(html, /Help/);
    });
  });

  test('Academy hub shows single starting card with collapsed 4-axis catalog for beginners and expands at threshold', () => {
    const emptyLearning = createEmptyLearningState();
    const zeroProgressHtml = renderToStaticMarkup(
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
    assert.match(zeroProgressHtml, /Start here → Lesson 1:/);
    assert.match(zeroProgressHtml, /Browse all 61 lessons/);
    assert.match(zeroProgressHtml, /<details[^>]*>/);
    assert.doesNotMatch(zeroProgressHtml, /<details[^>]*open=/);

    const progressedHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: ['lesson-middle-c', 'lesson-lh-bass', 'lesson-two-hands-unison'],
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
    assert.match(progressedHtml, /Academy: Guided Piano Curriculum/);
    assert.doesNotMatch(progressedHtml, /Browse all 61 lessons/);
    assert.match(progressedHtml, /By Level \(1–12\)/);
  });

  test('OnboardingFlow and non-blocking HelpGuidePanel render expected static content', () => {
    const onboardingHtml = renderToStaticMarkup(
      React.createElement(OnboardingFlow, {
        onStartLesson1: () => {},
        onSkip: () => {},
        onChooseOwnStart: () => {},
      })
    );
    assert.match(onboardingHtml, /Step 1 of 3/);
    assert.match(onboardingHtml, /Keyboard geography: locate Middle C/);
    assert.match(onboardingHtml, /Optional check: find Middle C \(C4\) on the keyboard below/);
    assert.match(onboardingHtml, /Interactive one-octave keyboard from C4 to B4/);
    assert.match(onboardingHtml, /continue without completing this check/);
    assert.match(onboardingHtml, /pitch names and landmark descriptions always appear in text/);
    assert.match(onboardingHtml, /Keyboard landmark → Find C4 → C4–G4 pattern \(Lesson 1\)/);
    assert.doesNotMatch(onboardingHtml, /Middle C located/);
    assert.doesNotMatch(onboardingHtml, /superstar|amazing|great job|well done/i);

    const closedHelpHtml = renderToStaticMarkup(
      React.createElement(HelpGuidePanel, {
        open: false,
        onClose: () => {},
        onReopenOnboarding: () => {},
      })
    );
    assert.equal(closedHelpHtml, '');

    const openHelpHtml = renderToStaticMarkup(
      React.createElement(HelpGuidePanel, {
        open: true,
        onClose: () => {},
        onReopenOnboarding: () => {},
      })
    );
    assert.match(openHelpHtml, /How Clave Works/);
    assert.match(openHelpHtml, /Supported Input Methods/);
    assert.match(openHelpHtml, /Keyboard &amp; Feedback Colors/);
    assert.match(openHelpHtml, /Modes &amp; Scoring/);
    assert.match(openHelpHtml, /Open Getting Started Guide/);
    assert.doesNotMatch(openHelpHtml, /inset-0/);
  });
});
