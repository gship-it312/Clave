import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { ContinuousPracticeDock } from '../src/components/ContinuousPracticeDock.tsx';
import { ExerciseHeaderBanner } from '../src/components/exerciseRunner/ExerciseHeaderBanner.tsx';
import { PracticeNavigationSettingsModal } from '../src/components/PracticeNavigationSettingsModal.tsx';
import { PracticeToolbar } from '../src/components/PracticeToolbar.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import {
  CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY,
  DEFAULT_MIDI_NAVIGATION_MAPPING,
  DEFAULT_PRACTICE_LAYOUT_MODE,
  DEFAULT_PRACTICE_SHORTCUTS,
  createMidiCommandTrackerState,
  isContinuousPracticeFeatureEnabled,
  isPianoKeyboardCode,
  matchKeyboardCommand,
  matchMidiCommandMessage,
  normalizeKeyboardShortcuts,
  normalizeMidiNavigationMapping,
  normalizePracticeLayoutMode,
  validateKeyboardShortcut,
  validateMidiBinding,
} from '../src/learning/practiceNavigation.ts';
import {
  createEmptyLearningState,
  normalizeLearningState,
  resolveMidiNavigationMapping,
  resolvePracticeLayoutMode,
  resolvePracticeShortcuts,
} from '../src/learning/skillTracker.ts';
import { exportProgressJson, importProgressJson } from '../src/storage/backup.ts';
import { loadLearningState, saveLearningState } from '../src/storage/collectionsStore.ts';
import { CODE_TO_BASE_MIDI } from '../src/utils/musicTheory.ts';

const noop = () => {};

function createInMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Phase 1 UX-02: Continuous Practice Mode, Keyboard Shortcuts, and MIDI Commands', () => {
  test('Feature flag rollback forces classic layout without erasing persisted preference', () => {
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    const storage = createInMemoryStorage();
    (globalThis as { localStorage: Storage }).localStorage = storage;

    try {
      assert.equal(DEFAULT_PRACTICE_LAYOUT_MODE, 'continuous');
      assert.equal(isContinuousPracticeFeatureEnabled(), true);
      assert.equal(normalizePracticeLayoutMode(undefined), 'continuous');
      assert.equal(normalizePracticeLayoutMode('classic'), 'classic');
      assert.equal(resolvePracticeLayoutMode({ dailyGoalMinutes: 10, hintsEnabledByDefault: true }), 'continuous');

      storage.setItem(CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY, 'false');
      assert.equal(isContinuousPracticeFeatureEnabled(), false);
      assert.equal(normalizePracticeLayoutMode('continuous'), 'classic');
      assert.equal(
        resolvePracticeLayoutMode({
          dailyGoalMinutes: 10,
          hintsEnabledByDefault: true,
          practiceLayoutMode: 'continuous',
        }),
        'classic'
      );

      storage.removeItem(CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY);
      assert.equal(isContinuousPracticeFeatureEnabled(), true);
      assert.equal(
        resolvePracticeLayoutMode({
          dailyGoalMinutes: 10,
          hintsEnabledByDefault: true,
          practiceLayoutMode: 'continuous',
        }),
        'continuous'
      );
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage: Storage }).localStorage = prevStorage;
      }
    }
  });

  test('Default keyboard shortcuts have zero collision with musical QWERTY keys or Space and validator enforces collisions', () => {
    for (const [action, code] of Object.entries(DEFAULT_PRACTICE_SHORTCUTS)) {
      assert.equal(
        isPianoKeyboardCode(code),
        false,
        `Default shortcut ${action} (${code}) must not collide with CODE_TO_BASE_MIDI or Space`
      );
      assert.equal(
        Object.prototype.hasOwnProperty.call(CODE_TO_BASE_MIDI, code),
        false,
        `Default shortcut ${code} must not exist in CODE_TO_BASE_MIDI`
      );
    }

    assert.equal(validateKeyboardShortcut('next', 'KeyA', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.equal(validateKeyboardShortcut('next', 'KeyP', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.equal(validateKeyboardShortcut('pauseResume', 'Space', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.equal(validateKeyboardShortcut('next', 'Tab', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.equal(validateKeyboardShortcut('next', 'Enter', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.equal(validateKeyboardShortcut('next', 'ArrowLeft', DEFAULT_PRACTICE_SHORTCUTS).ok, false);
    assert.deepEqual(validateKeyboardShortcut('next', 'BracketRight', DEFAULT_PRACTICE_SHORTCUTS), {
      ok: true,
      code: 'BracketRight',
    });

    const sanitized = normalizeKeyboardShortcuts({
      previous: 'KeyA', // invalid musical key -> falls back to ArrowLeft
      next: 'BracketRight',
      repeat: 'BracketRight', // duplicate -> falls back to KeyR
      pauseResume: 'Space', // invalid reserved -> falls back to KeyQ
    });
    assert.deepEqual(sanitized, {
      previous: 'ArrowLeft',
      next: 'BracketRight',
      repeat: 'KeyR',
      pauseResume: 'KeyQ',
    });
  });

  test('matchKeyboardCommand ignores editable fields, modifier combos, key repeat, musical keys, and arrow tabs', () => {
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowRight', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      'next'
    );
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowLeft', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      'previous'
    );
    assert.equal(
      matchKeyboardCommand({ code: 'KeyR', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      'repeat'
    );
    assert.equal(
      matchKeyboardCommand({ code: 'KeyQ', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      'pauseResume'
    );

    // Musical keys never dispatch navigation even if somehow passed
    assert.equal(
      matchKeyboardCommand({ code: 'KeyA', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'Space', target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );

    // Modifiers & repeat ignored
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowRight', metaKey: true, target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'KeyR', ctrlKey: true, target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowRight', repeat: true, target: null }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );

    // Editable inputs & arrow-interactive widgets ignored
    const inputTarget = { tagName: 'INPUT' } as unknown as EventTarget;
    const selectTarget = { tagName: 'SELECT' } as unknown as EventTarget;
    const editableTarget = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget;
    const tabTarget = {
      tagName: 'BUTTON',
      getAttribute: (name: string) => (name === 'role' ? 'tab' : null),
    } as unknown as EventTarget;

    assert.equal(
      matchKeyboardCommand({ code: 'KeyR', target: inputTarget }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowRight', target: selectTarget }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'KeyQ', target: editableTarget }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    assert.equal(
      matchKeyboardCommand({ code: 'ArrowRight', target: tabTarget }, DEFAULT_PRACTICE_SHORTCUTS),
      null
    );
    // Non-arrow shortcut still works when focus is on a tab if needed
    assert.equal(
      matchKeyboardCommand({ code: 'KeyR', target: tabTarget }, DEFAULT_PRACTICE_SHORTCUTS),
      'repeat'
    );
  });

  test('MIDI navigation defaults disabled, guards reserved CCs, warns on playable range, and applies rising-edge + held-note safety', () => {
    assert.equal(DEFAULT_MIDI_NAVIGATION_MAPPING.enabled, false);
    assert.equal(DEFAULT_MIDI_NAVIGATION_MAPPING.requireNoHeldNotes, true);

    assert.equal(
      validateMidiBinding('next', { kind: 'cc', ccNumber: 64, minValue: 64 }, DEFAULT_MIDI_NAVIGATION_MAPPING).ok,
      false
    );
    assert.equal(
      validateMidiBinding('next', { kind: 'cc', ccNumber: 120, minValue: 64 }, DEFAULT_MIDI_NAVIGATION_MAPPING).ok,
      false
    );
    assert.equal(
      validateMidiBinding('next', { kind: 'cc', ccNumber: 123, minValue: 64 }, DEFAULT_MIDI_NAVIGATION_MAPPING).ok,
      false
    );
    assert.equal(
      validateMidiBinding('next', { kind: 'cc', ccNumber: 80, minValue: 64 }, DEFAULT_MIDI_NAVIGATION_MAPPING).ok,
      false // already mapped to previous
    );

    const pianoRangeNoteCheck = validateMidiBinding(
      'next',
      { kind: 'note', midi: 60 },
      DEFAULT_MIDI_NAVIGATION_MAPPING
    );
    assert.equal(pianoRangeNoteCheck.ok, true);
    if (pianoRangeNoteCheck.ok) {
      assert.match(pianoRangeNoteCheck.warning ?? '', /88-key piano range/);
    }

    const tracker = createMidiCommandTrackerState();
    // Disabled by default -> ignores CC 81
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 127], DEFAULT_MIDI_NAVIGATION_MAPPING, 0, tracker, 1000),
      { action: null, consumeMessage: false }
    );

    const enabledMapping = normalizeMidiNavigationMapping({
      ...DEFAULT_MIDI_NAVIGATION_MAPPING,
      enabled: true,
    });

    // Held-note safety blocks accidental trigger when a piano note is currently held
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 127], enabledMapping, 1, tracker, 1100),
      { action: null, consumeMessage: true }
    );

    // Must release below threshold before triggering again (hysteresis)
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 127], enabledMapping, 0, tracker, 1400),
      { action: null, consumeMessage: true }
    );
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 0], enabledMapping, 0, tracker, 1500),
      { action: null, consumeMessage: true }
    );
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 127], enabledMapping, 0, tracker, 1800),
      { action: 'next', consumeMessage: true }
    );

    // Rapid bounce inside debounce window does not double-trigger
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 0], enabledMapping, 0, tracker, 1820),
      { action: null, consumeMessage: true }
    );
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 81, 127], enabledMapping, 0, tracker, 1850),
      { action: null, consumeMessage: true }
    );

    // Musical notes are left unconsumed unless explicitly mapped
    assert.deepEqual(
      matchMidiCommandMessage([0x90, 60, 100], enabledMapping, 0, tracker, 2000),
      { action: null, consumeMessage: false }
    );

    // Unmapped CC 64 (sustain) is also left untouched
    assert.deepEqual(
      matchMidiCommandMessage([0xb0, 64, 127], enabledMapping, 0, tracker, 2100),
      { action: null, consumeMessage: false }
    );

    // Mapped note consumes both NoteOn and NoteOff
    const noteMapped = normalizeMidiNavigationMapping({
      enabled: true,
      requireNoHeldNotes: true,
      bindings: {
        ...DEFAULT_MIDI_NAVIGATION_MAPPING.bindings,
        repeat: { kind: 'note', midi: 108 },
      },
    });
    assert.deepEqual(
      matchMidiCommandMessage([0x90, 108, 90], noteMapped, 0, tracker, 2500),
      { action: 'repeat', consumeMessage: true }
    );
    assert.deepEqual(
      matchMidiCommandMessage([0x80, 108, 0], noteMapped, 0, tracker, 2550),
      { action: null, consumeMessage: true }
    );
  });

  test('Persistence & backup round-trip preserves layout mode, keyboard shortcuts, and MIDI navigation mapping', () => {
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage: Storage }).localStorage = createInMemoryStorage();

    try {
      const customState = normalizeLearningState({
        ...createEmptyLearningState(),
        preferences: {
          dailyGoalMinutes: 15,
          hintsEnabledByDefault: false,
          showInstructionalKeyHighlights: true,
          practiceLayoutMode: 'classic',
          practiceShortcuts: {
            previous: 'BracketLeft',
            next: 'BracketRight',
            repeat: 'KeyR',
            pauseResume: 'KeyQ',
          },
          midiNavigationMapping: {
            enabled: true,
            requireNoHeldNotes: false,
            bindings: {
              previous: { kind: 'cc', ccNumber: 84, minValue: 64 },
              next: { kind: 'cc', ccNumber: 85, minValue: 64 },
              repeat: { kind: 'note', midi: 21 },
              pauseResume: { kind: 'none' },
            },
          },
        },
      });

      saveLearningState(customState);
      const exported = exportProgressJson();

      saveLearningState(createEmptyLearningState());
      assert.equal(loadLearningState().preferences.practiceLayoutMode, 'continuous');

      importProgressJson(exported, { mode: 'replace' });
      const restored = loadLearningState();

      assert.equal(resolvePracticeLayoutMode(restored.preferences), 'classic');
      assert.deepEqual(resolvePracticeShortcuts(restored.preferences), {
        previous: 'BracketLeft',
        next: 'BracketRight',
        repeat: 'KeyR',
        pauseResume: 'KeyQ',
      });
      assert.deepEqual(resolveMidiNavigationMapping(restored.preferences), {
        enabled: true,
        requireNoHeldNotes: false,
        bindings: {
          previous: { kind: 'cc', ccNumber: 84, minValue: 64 },
          next: { kind: 'cc', ccNumber: 85, minValue: 64 },
          repeat: { kind: 'note', midi: 21 },
          pauseResume: { kind: 'none' },
        },
      });
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage: Storage }).localStorage = prevStorage;
      }
    }
  });

  test('ContinuousPracticeDock renders contextual Play/Pause only when available, Repeat, Prev disabled state, and Continue highlight', () => {
    const staticRecognitionHtml = renderToStaticMarkup(
      React.createElement(ContinuousPracticeDock, {
        mode: 'exercise',
        canGoPrevious: false,
        onPrevious: noop,
        onRepeat: noop,
        transport: {
          hasPlayPause: false,
          isPlaying: false,
          playPauseLabel: 'Play',
        },
        isCompleted: false,
        onNext: noop,
        onBackToPlan: noop,
        onOpenControls: noop,
        exercisePositionLabel: '1/1',
      })
    );
    const prevBtnTagWhenDisabled =
      staticRecognitionHtml.match(/<button[^>]*data-testid="dock-prev-btn"[^>]*>/)?.[0] ?? '';
    assert.match(staticRecognitionHtml, /data-testid="continuous-practice-dock"/);
    assert.match(prevBtnTagWhenDisabled, /\sdisabled=""/);
    assert.match(staticRecognitionHtml, /data-testid="dock-repeat-btn"/);
    assert.match(staticRecognitionHtml, /data-testid="dock-next-btn"/);
    assert.match(staticRecognitionHtml, />Next</);
    assert.doesNotMatch(staticRecognitionHtml, /data-testid="dock-play-pause-btn"/);

    const activeTempoCompletedHtml = renderToStaticMarkup(
      React.createElement(ContinuousPracticeDock, {
        mode: 'exercise',
        canGoPrevious: true,
        onPrevious: noop,
        onRepeat: noop,
        transport: {
          hasPlayPause: true,
          isPlaying: true,
          playPauseLabel: 'Pause',
          togglePlayPause: noop,
        },
        isCompleted: true,
        onNext: noop,
        onBackToPlan: noop,
        onOpenControls: noop,
        exercisePositionLabel: '4/5',
      })
    );
    const prevBtnTagWhenEnabled =
      activeTempoCompletedHtml.match(/<button[^>]*data-testid="dock-prev-btn"[^>]*>/)?.[0] ?? '';
    assert.doesNotMatch(prevBtnTagWhenEnabled, /\sdisabled=""/);
    assert.match(activeTempoCompletedHtml, /data-testid="dock-play-pause-btn"/);
    assert.match(activeTempoCompletedHtml, />Pause</);
    assert.match(activeTempoCompletedHtml, />Continue</);
    assert.match(activeTempoCompletedHtml, /bg-blue-600/);
  });

  test('ExerciseHeaderBanner collapses secondary disclosures on mobile in continuous layout and AdaptivePracticeView exposes layout controls', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'treble-clef-lines-spaces',
      seed: 12,
      difficulty: 1,
    })!;
    const gen = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
    assert.equal(gen.ok, true);
    if (!gen.ok) return;

    const compactBannerHtml = renderToStaticMarkup(
      React.createElement(ExerciseHeaderBanner, {
        exercise: gen.exercise,
        provenanceLabel: 'Adaptive drill',
        resolvedSkillTitle: 'Treble Clef Lines & Spaces',
        measuredTargets: ['Note identification'],
        equivalentInputGuide: 'MIDI, piano keys, or QWERTY',
        recommendationReason: 'Due for spaced review.',
        showReason: true,
        onToggleReason: noop,
        showHint: false,
        onToggleHint: noop,
        onRepeat: noop,
        onPreviousExercise: noop,
        canGoPrevious: true,
        compactMobileLayout: true,
        delegatesToPracticeWorkspace: false,
        feedback: 'Play the prompted note.',
        feedbackTone: 'neutral',
        completedOutcome: null,
        outcomeDimensions: [],
        outcomeObservations: [],
      })
    );
    assert.match(compactBannerHtml, /Exercise details &amp; inputs/);
    assert.match(compactBannerHtml, /hidden lg:inline-flex/);

    const adaptiveHtml = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: createEmptyLearningState(),
        completedLessonIds: [],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: noop,
        preferredSkillId: null,
        onClearPreferredSkill: noop,
        sustainActive: false,
        onSustainToggle: noop,
        onTriggerNoteOn: noop,
        onTriggerNoteOff: noop,
        registerPracticeNoteHandler: noop,
        onAttemptRecorded: noop,
        onSessionComplete: noop,
        onOpenLibrary: noop,
        onUpdatePreferences: noop,
      })
    );
    assert.match(adaptiveHtml, /aria-expanded="false"/);
    assert.match(adaptiveHtml, />Controls</);
    assert.match(adaptiveHtml, /Sight-Reading Challenge/);

    const openControlsHtml = renderToStaticMarkup(
      React.createElement(PracticeToolbar, {
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: noop,
        sessionMinutes: 10,
        onChangeSessionMinutes: noop,
        hintsEnabledByDefault: true,
        onToggleHints: noop,
        showInstructionalKeyHighlights: true,
        onToggleKeyHighlights: noop,
        isSightReadingChallenge: false,
        onToggleSightReadingChallenge: noop,
        continuousFeatureEnabled: true,
        effectiveLayoutMode: 'continuous',
        onChangeLayoutMode: noop,
        midiNavigationEnabled: false,
        onOpenNavigationSettings: noop,
        initialControlsOpen: true,
      })
    );
    assert.match(openControlsHtml, /aria-label="Practice layout mode"/);
    assert.match(openControlsHtml, />Continuous</);
    assert.match(openControlsHtml, />Classic</);
    assert.match(openControlsHtml, />Hints On</);
    assert.match(openControlsHtml, />Key Highlights On</);

    const modalHtml = renderToStaticMarkup(
      React.createElement(PracticeNavigationSettingsModal, {
        open: true,
        onClose: noop,
        layoutMode: 'continuous',
        onChangeLayoutMode: noop,
        shortcuts: DEFAULT_PRACTICE_SHORTCUTS,
        onChangeShortcuts: noop,
        midiMapping: DEFAULT_MIDI_NAVIGATION_MAPPING,
        onChangeMidiMapping: noop,
      })
    );
    assert.match(modalHtml, /Practice Layout Mode/);
    assert.match(modalHtml, /Keyboard Navigation Shortcuts/);
    assert.match(modalHtml, /Optional MIDI Hardware Commands/);
  });
});
