import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import type { GeneratedExercise } from '../src/learning/exercise/exerciseTypes.ts';
import {
  computeRehearsedPieceIds,
  resolveBootNavigationFlags,
  resolveExcerptExposurePayload,
  resolveImportedActivePieceId,
  resolveImportedThemePreference,
  resolveSessionExposurePayload,
} from '../src/storage/appStateHelpers.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';
import {
  COMPLETED_LESSONS_KEY,
  ONBOARDING_DISMISSED_KEY,
  RepertoireExposureRecord,
  SESSIONS_KEY,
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

function makeSession(pieceId: string, accuracyPct = 90): PracticeSessionRecord {
  return {
    id: `s-${pieceId}`,
    pieceId,
    pieceTitle: `Piece ${pieceId}`,
    category: 'etude',
    mode: 'wait',
    handFilter: 'both',
    tempoBpm: 80,
    accuracyPct,
    perfectCount: 8,
    earlyCount: 0,
    lateCount: 0,
    missCount: 1,
    avgTimingOffsetMs: 0,
    maxStreak: 8,
    durationSec: 20,
    completedAt: '2026-12-11T10:00:00.000Z',
    weakNotes: {},
  };
}

describe('Task 5 Characterization: App persistence & boot-state baseline', () => {
  it('routes zero-progress new users to OnboardingFlow and returning users to Practice view', () => {
    withMockStorage((storage) => {
      const freshHtml = renderToStaticMarkup(React.createElement(App));
      assert.match(freshHtml, /Clave getting started guide/);
      assert.equal(storage.getItem(COMPLETED_LESSONS_KEY), null);

      markOnboardingDismissed();
      const dismissedZeroHtml = renderToStaticMarkup(React.createElement(App));
      assert.doesNotMatch(dismissedZeroHtml, /Clave getting started guide/);
      assert.match(dismissedZeroHtml, /Primary navigation/);
      assert.doesNotMatch(dismissedZeroHtml, /Your practice for today/);

      markLessonCompleted('lesson-middle-c');
      const progressedHtml = renderToStaticMarkup(React.createElement(App));
      assert.match(progressedHtml, /Your practice for today/);
    });
  });

  it('derives boot routing when only practice sessions exist without completed lessons', () => {
    withMockStorage((storage) => {
      const sampleSession = makeSession(BUILTIN_REPERTOIRE[0].id, 95);
      storage.setItem(SESSIONS_KEY, JSON.stringify({ schemaVersion: 3, items: [sampleSession] }));
      assert.equal(storage.getItem(ONBOARDING_DISMISSED_KEY), null);
      const html = renderToStaticMarkup(React.createElement(App));
      assert.doesNotMatch(html, /Clave getting started guide/);
      assert.match(html, /Your practice for today/);
    });
  });

  it('resolves boot navigation flags deterministically across storage and progress states', () => {
    assert.deepEqual(
      resolveBootNavigationFlags({
        hasStorageApi: false,
        completedLessonsCount: 0,
        sessionsCount: 0,
        onboardingDismissed: false,
        firstLessonId: 'lesson-middle-c',
      }),
      {
        isZeroProgressAtBoot: false,
        initialView: 'practice',
        initialLessonId: null,
        initialOpenLessonId: null,
        initialOnboardingMode: 'none',
      }
    );

    assert.deepEqual(
      resolveBootNavigationFlags({
        hasStorageApi: true,
        completedLessonsCount: 0,
        sessionsCount: 0,
        onboardingDismissed: false,
        firstLessonId: 'lesson-middle-c',
      }),
      {
        isZeroProgressAtBoot: true,
        initialView: 'lessons',
        initialLessonId: 'lesson-middle-c',
        initialOpenLessonId: 'lesson-middle-c',
        initialOnboardingMode: 'first-run',
      }
    );

    assert.deepEqual(
      resolveBootNavigationFlags({
        hasStorageApi: true,
        completedLessonsCount: 0,
        sessionsCount: 0,
        onboardingDismissed: true,
        firstLessonId: 'lesson-middle-c',
      }),
      {
        isZeroProgressAtBoot: true,
        initialView: 'lessons',
        initialLessonId: 'lesson-middle-c',
        initialOpenLessonId: 'lesson-middle-c',
        initialOnboardingMode: 'none',
      }
    );

    assert.deepEqual(
      resolveBootNavigationFlags({
        hasStorageApi: true,
        completedLessonsCount: 0,
        sessionsCount: 2,
        onboardingDismissed: false,
        firstLessonId: 'lesson-middle-c',
      }),
      {
        isZeroProgressAtBoot: false,
        initialView: 'practice',
        initialLessonId: null,
        initialOpenLessonId: null,
        initialOnboardingMode: 'none',
      }
    );
  });

  it('collects rehearsed piece IDs cleanly from both sessions and exposure records', () => {
    const sessions: PracticeSessionRecord[] = [makeSession('piece-a')];
    const exposures: RepertoireExposureRecord[] = [
      {
        stimulusId: 'stim-seen',
        sourceCategory: 'curatedRepertoire',
        status: 'seen',
        attemptCount: 0,
        firstSeenAt: '2026-12-10T10:00:00.000Z',
        lastSeenAt: '2026-12-10T10:00:00.000Z',
      },
      {
        stimulusId: 'stim-reh',
        sourcePieceId: 'piece-b',
        sourceCategory: 'userImport',
        status: 'rehearsed',
        attemptCount: 1,
        firstSeenAt: '2026-12-10T10:00:00.000Z',
        lastSeenAt: '2026-12-11T10:00:00.000Z',
      },
    ];

    assert.deepEqual(computeRehearsedPieceIds(sessions, exposures).sort(), [
      'piece-a',
      'piece-b',
      'stim-reh',
    ]);
  });

  it('resolves imported theme and active piece IDs under merge and replace modes', () => {
    assert.equal(resolveImportedThemePreference('merge', 'dark', false), 'dark');
    assert.equal(resolveImportedThemePreference('merge', undefined, true), null);
    assert.equal(resolveImportedThemePreference('replace', undefined, true), 'dark');
    assert.equal(resolveImportedThemePreference('replace', undefined, false), 'light');

    const pieces = [BUILTIN_REPERTOIRE[0]];
    assert.equal(
      resolveImportedActivePieceId('merge', BUILTIN_REPERTOIRE[0].id, pieces, 'fallback-id'),
      BUILTIN_REPERTOIRE[0].id
    );
    assert.equal(resolveImportedActivePieceId('merge', 'missing-id', pieces, 'fallback-id'), null);
    assert.equal(
      resolveImportedActivePieceId('replace', 'missing-id', pieces, 'fallback-id'),
      'fallback-id'
    );
  });

  it('derives session and sight-reading exposure payloads consistently', () => {
    const customPiece: Piece = {
      id: 'custom-1',
      title: 'Custom Study',
      composer: 'Student',
      category: 'etude',
      difficulty: 'Foundational',
      defaultTempo: 90,
      timeSignature: [4, 4],
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      totalBeats: 8,
      description: 'Test custom study',
      notes: [
        { id: 'n1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
        { id: 'n2', midi: 62, startBeat: 1, durationBeats: 1, hand: 'right' },
        { id: 'n3', midi: 64, startBeat: 2, durationBeats: 1, hand: 'right' },
        { id: 'n4', midi: 65, startBeat: 3, durationBeats: 1, hand: 'right' },
        { id: 'n5', midi: 67, startBeat: 4, durationBeats: 1, hand: 'right' },
        { id: 'n6', midi: 69, startBeat: 5, durationBeats: 1, hand: 'right' },
      ],
    };

    assert.equal(resolveSessionExposurePayload(makeSession(''), [customPiece]), null);

    const curatedPayload = resolveSessionExposurePayload(makeSession('sr-pd-minuet', 80), [customPiece]);
    assert.deepEqual(curatedPayload, {
      stimulusId: 'sr-pd-minuet',
      sourcePieceId: 'sr-pd-minuet',
      sourceCategory: 'curatedRepertoire',
      status: 'rehearsed',
      lastAccuracy: 0.8,
    });

    const builtinPayload = resolveSessionExposurePayload(makeSession('bach-prelude-c', 92), [customPiece]);
    assert.deepEqual(builtinPayload, {
      stimulusId: 'bach-prelude-c',
      sourcePieceId: 'bach-prelude-c',
      sourceCategory: 'builtinRepertoire',
      status: 'rehearsed',
      lastAccuracy: 0.92,
    });

    const customPayload = resolveSessionExposurePayload(makeSession('custom-1', 75), [customPiece]);
    assert.equal(customPayload?.sourcePieceId, 'custom-1');
    assert.equal(customPayload?.sourceCategory, 'userImport');
    assert.equal(customPayload?.status, 'rehearsed');
    assert.equal(customPayload?.lastAccuracy, 0.75);

    const sightReadingExercise = {
      answerPayload: {
        kind: 'sight-reading',
        stimulusId: 'sr-pd-ex1',
        stimulusSourceCategory: 'unfamiliar-repertoire',
        repertoireSourceMeta: {
          rightsStatus: 'public-domain',
          excerptFingerprint: 'fp-1',
        },
      },
    } as unknown as GeneratedExercise;

    assert.deepEqual(resolveExcerptExposurePayload(sightReadingExercise), {
      stimulusId: 'sr-pd-ex1',
      excerptFingerprint: 'fp-1',
      sourceCategory: 'curatedRepertoire',
      status: 'seen',
      attemptIncrement: 0,
    });
  });
});
