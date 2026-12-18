import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChordExerciseView } from '../src/components/ChordExerciseView.tsx';
import { CreativeTaskExerciseView } from '../src/components/CreativeTaskExerciseView.tsx';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { IntervalExerciseView } from '../src/components/IntervalExerciseView.tsx';
import { LessonSectionRenderer } from '../src/components/LessonSectionRenderer.tsx';
import { PianoKeyboard } from '../src/components/PianoKeyboard.tsx';
import { PracticeWorkspace } from '../src/components/PracticeWorkspace.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  evaluateNoteRecognitionAnswer,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { GeneratedExercise } from '../src/learning/exercise/exerciseTypes.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
  resolveShowInstructionalKeyHighlights,
} from '../src/learning/skillTracker.ts';
import { exportProgressJson, importProgressJson } from '../src/storage/backup.ts';
import { loadLearningState, saveLearningState } from '../src/storage/collectionsStore.ts';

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

describe('Phase 1 UX-01: Instructional Keyboard Target Highlights Preference', () => {
  test('PianoKeyboard gates pre-answer target highlights and target-forced labels independently from labels, active, and wrong states', () => {
    const commonProps = {
      startMidi: 60,
      endMidi: 72,
      targetMidiNotes: new Set([62, 66]), // D4 (white) and F#4 (black)
      activeMidiNotes: new Set<number>(),
      wrongMidiNotes: new Set<number>(),
      showQwertyHints: false,
      onNoteOn: noop,
      onNoteOff: noop,
    };

    const htmlDefault = renderToStaticMarkup(
      React.createElement(PianoKeyboard, {
        ...commonProps,
        showKeyLabels: false,
        showTargetHighlights: true,
      })
    );
    assert.match(htmlDefault, /bg-blue-100/);
    assert.match(htmlDefault, /ring-blue-600/);
    assert.match(htmlDefault, /bg-blue-700/);
    assert.match(htmlDefault, />D4</);
    assert.match(htmlDefault, />F#</);

    const htmlSuppressedNoLabels = renderToStaticMarkup(
      React.createElement(PianoKeyboard, {
        ...commonProps,
        showKeyLabels: false,
        showTargetHighlights: false,
      })
    );
    assert.doesNotMatch(htmlSuppressedNoLabels, /bg-blue-100/);
    assert.doesNotMatch(htmlSuppressedNoLabels, /ring-blue-600/);
    assert.doesNotMatch(htmlSuppressedNoLabels, /bg-blue-700/);
    assert.doesNotMatch(htmlSuppressedNoLabels, />D4</);
    assert.doesNotMatch(htmlSuppressedNoLabels, />F#</);
    // Middle C landmark and accessible labels remain intact
    assert.match(htmlSuppressedNoLabels, />C4</);
    assert.match(htmlSuppressedNoLabels, /aria-label="Piano key D4"/);
    assert.match(htmlSuppressedNoLabels, /aria-label="Piano key F#4"/);

    // Note labels remain independent when showKeyLabels=true
    const htmlSuppressedWithLabels = renderToStaticMarkup(
      React.createElement(PianoKeyboard, {
        ...commonProps,
        showKeyLabels: true,
        showTargetHighlights: false,
      })
    );
    assert.doesNotMatch(htmlSuppressedWithLabels, /bg-blue-100/);
    assert.doesNotMatch(htmlSuppressedWithLabels, /bg-blue-700/);
    assert.match(htmlSuppressedWithLabels, />D4</);
    assert.match(htmlSuppressedWithLabels, />F#</);

    // Active target confirmation (emerald) & wrong error flash (rose) remain visible even when showTargetHighlights=false
    const htmlActiveAndWrong = renderToStaticMarkup(
      React.createElement(PianoKeyboard, {
        ...commonProps,
        targetMidiNotes: new Set([62, 66]),
        activeMidiNotes: new Set([62, 64]),
        wrongMidiNotes: new Set([61]),
        showKeyLabels: false,
        showTargetHighlights: false,
      })
    );
    assert.match(htmlActiveAndWrong, /bg-emerald-400/);
    assert.match(htmlActiveAndWrong, /bg-blue-400/);
    assert.match(htmlActiveAndWrong, /bg-rose-600/);
    assert.match(htmlActiveAndWrong, /aria-pressed="true"/);
  });

  test('PracticeWorkspace masks target key highlights & target readout when off without altering Labels toggle', () => {
    const piece = BUILTIN_REPERTOIRE[0];
    const baseProps = {
      piece,
      activeMidiNotes: new Set<number>(),
      sustainActive: false,
      onSustainToggle: noop,
      onTriggerNoteOn: noop,
      onTriggerNoteOff: noop,
      registerPracticeNoteHandler: noop,
      onSessionComplete: noop,
      onOpenLibrary: noop,
    };

    const htmlOn = renderToStaticMarkup(
      React.createElement(PracticeWorkspace, {
        ...baseProps,
        showInstructionalKeyHighlights: true,
        initialShowNoteNames: false,
      })
    );
    assert.match(htmlOn, /Key Hints On/);
    assert.match(htmlOn, /bg-blue-100|bg-blue-700/);
    assert.doesNotMatch(htmlOn, /Hidden \(Key Hints Off\)/);
    assert.match(htmlOn, /aria-pressed="false"[^>]*>.*Labels/);

    const htmlOff = renderToStaticMarkup(
      React.createElement(PracticeWorkspace, {
        ...baseProps,
        showInstructionalKeyHighlights: false,
        initialShowNoteNames: false,
      })
    );
    assert.match(htmlOff, /Key Hints Off/);
    assert.match(htmlOff, /Hidden \(Key Hints Off\)/);
    assert.doesNotMatch(htmlOff, /bg-blue-100/);
    assert.doesNotMatch(htmlOff, /bg-blue-700/);
    assert.match(htmlOff, /aria-pressed="false"[^>]*>.*Labels/);
  });

  test('ExerciseRunner key-to-name falls back to GrandStaffView when keyHighlightsDefaultOn=false and keeps other exercise views functional', () => {
    // 1. Find an authentic key-to-name note-recognition exercise
    let keyToNameExercise: GeneratedExercise | null = null;
    for (let seed = 1; seed <= 60; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'treble-clef-lines-spaces',
        seed,
        difficulty: 2,
      });
      if (!cfg) continue;
      const gen = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      if (
        gen.ok &&
        gen.exercise.answerPayload.kind === 'note-recognition' &&
        gen.exercise.answerPayload.variant === 'key-to-name'
      ) {
        keyToNameExercise = gen.exercise;
        break;
      }
    }
    assert.ok(keyToNameExercise, 'Expected to generate a key-to-name exercise');

    const runnerOffHtml = renderToStaticMarkup(
      React.createElement(ExerciseRunner, {
        exercise: keyToNameExercise,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        keyHighlightsDefaultOn: false,
        hintsDefaultOn: false,
        onSustainToggle: noop,
        onTriggerNoteOn: noop,
        onTriggerNoteOff: noop,
        registerPracticeNoteHandler: noop,
        onAttemptRecorded: noop,
        onSessionComplete: noop,
        onOpenLibrary: noop,
      })
    );
    assert.match(runnerOffHtml, /Key Hints Off/);
    assert.match(runnerOffHtml, /Grand staff notation/);
    assert.match(runnerOffHtml, /Sight-reading mode \(key highlights off\)/);
    assert.doesNotMatch(runnerOffHtml, /bg-blue-100/);
    assert.doesNotMatch(runnerOffHtml, /bg-blue-700/);

    // 2. Chord build keeps selectedBuildMidis active when showKeyHighlights=false
    const chordCfg = createDefaultGeneratorConfig({
      skillId: 'triads-major-minor-root',
      seed: 44,
      difficulty: 3,
    })!;
    assert.ok(chordCfg, 'Expected chord generator config');
    const chordGen = defaultExerciseRegistry.generate(chordCfg, 1_700_000_000_000);
    assert.equal(chordGen.ok, true);
    if (chordGen.ok && chordGen.exercise.answerPayload.kind === 'chord') {
      const chordHtml = renderToStaticMarkup(
        React.createElement(ChordExerciseView, {
          exercise: chordGen.exercise,
          payload: { ...chordGen.exercise.answerPayload, mode: 'build-triad' },
          showKeyHighlights: false,
          activeMidiNotes: new Set<number>(),
          selectedBuildMidis: [60, 64],
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: noop,
          onTriggerNoteOff: noop,
          onSelectChoice: noop,
          onClearBuildMidis: noop,
          onSubmitBuildMidis: noop,
        })
      );
      assert.match(chordHtml, /bg-blue-400/);
      assert.doesNotMatch(chordHtml, /bg-blue-100/);
    }

    // 3. Interval build-on-keyboard suppresses anchor highlight when showKeyHighlights=false
    const intCfg = createDefaultGeneratorConfig({
      skillId: 'intervals-basic-recognition',
      seed: 9,
      difficulty: 2,
    })!;
    assert.ok(intCfg, 'Expected interval generator config');
    const intGen = defaultExerciseRegistry.generate(intCfg, 1_700_000_000_000);
    assert.equal(intGen.ok, true);
    if (intGen.ok && intGen.exercise.answerPayload.kind === 'interval') {
      const intHtml = renderToStaticMarkup(
        React.createElement(IntervalExerciseView, {
          exercise: intGen.exercise,
          payload: { ...intGen.exercise.answerPayload, mode: 'build-on-keyboard' },
          showKeyHighlights: false,
          activeMidiNotes: new Set<number>(),
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: noop,
          onTriggerNoteOff: noop,
          onSelectChoice: noop,
        })
      );
      assert.doesNotMatch(intHtml, /bg-blue-100/);
      assert.doesNotMatch(intHtml, /bg-blue-700/);
      assert.match(intHtml, /Anchor Note/);
    }

    // 4. Creative task gates palette hints when showKeyHighlights=false while keeping labels
    const creativeCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      seed: 7,
      difficulty: 2,
      pedagogicalStage: 'C1',
    });
    assert.ok(creativeCfg, 'Expected creative generator config');
    const creativeGen = defaultExerciseRegistry.generate(creativeCfg, 1_700_000_000_000);
    assert.equal(creativeGen.ok, true);
    if (creativeGen.ok && creativeGen.exercise.answerPayload.kind === 'creative-task') {
      const creativeHtml = renderToStaticMarkup(
        React.createElement(CreativeTaskExerciseView, {
          exercise: creativeGen.exercise,
          payload: creativeGen.exercise.answerPayload,
          showKeyHighlights: false,
          activeMidiNotes: new Set<number>(),
          capturedEvents: [],
          activeSection: 'A',
          onChangeActiveSection: noop,
          onUndoLastNote: noop,
          onClearDraft: noop,
          onSubmitDraft: noop,
          completedOutcome: null,
          onTriggerNoteOn: noop,
          onTriggerNoteOff: noop,
        })
      );
      assert.doesNotMatch(creativeHtml, /bg-blue-100/);
      assert.doesNotMatch(creativeHtml, /ring-blue-600/);
      assert.doesNotMatch(creativeHtml, /bg-blue-700 text-white border-blue-400/);
      assert.match(creativeHtml, /aria-label="Piano key/);
    }

    // 5. Pure rhythm exercises do not display an inapplicable Key Hints toggle
    const rhythmCfg = createDefaultGeneratorConfig({
      skillId: 'rhythm-basic-durations',
      seed: 3,
      difficulty: 1,
    })!;
    assert.ok(rhythmCfg, 'Expected rhythm generator config');
    const rhythmGen = defaultExerciseRegistry.generate(rhythmCfg, 1_700_000_000_000);
    assert.equal(rhythmGen.ok, true);
    if (rhythmGen.ok) {
      const rhythmHtml = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: rhythmGen.exercise,
          activeMidiNotes: new Set<number>(),
          sustainActive: false,
          keyHighlightsDefaultOn: false,
          onSustainToggle: noop,
          onTriggerNoteOn: noop,
          onTriggerNoteOff: noop,
          registerPracticeNoteHandler: noop,
          onAttemptRecorded: noop,
          onSessionComplete: noop,
          onOpenLibrary: noop,
        })
      );
      assert.doesNotMatch(rhythmHtml, /Key Hints/);
    }
  });

  test('LessonSectionRenderer respects showInstructionalKeyHighlights on keyboard visuals', () => {
    const htmlOff = renderToStaticMarkup(
      React.createElement(LessonSectionRenderer, {
        lessonId: 'lesson-1',
        section: {
          id: 'vis-1',
          kind: 'visual-audio-demo',
          title: 'Keyboard Landmarks',
          description: 'Find C and F.',
          visual: {
            kind: 'keyboard',
            startMidi: 48,
            endMidi: 72,
            highlightMidis: [62, 65],
          },
        },
        activeMidiNotes: new Set<number>(),
        playingAudioId: null,
        onPlayAudio: noop,
        onTriggerNoteOn: noop,
        onTriggerNoteOff: noop,
        onKnowledgeCheckPassed: noop,
        onActivityCompleted: noop,
        onSaveReflection: noop,
        showInstructionalKeyHighlights: false,
      })
    );
    assert.match(htmlOff, /Key Hints Off/);
    assert.doesNotMatch(htmlOff, /bg-blue-100/);
    assert.doesNotMatch(htmlOff, /ring-blue-600/);
  });

  test('Scoring, usedHint, and skill evidence tracking are unaffected by showInstructionalKeyHighlights', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'treble-clef-lines-spaces',
      seed: 19,
      difficulty: 1,
    })!;
    const gen = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
    assert.equal(gen.ok, true);
    if (!gen.ok || gen.exercise.answerPayload.kind !== 'note-recognition') return;

    const evalA = evaluateNoteRecognitionAnswer(gen.exercise, {
      playedMidi: gen.exercise.answerPayload.promptMidi,
      usedHint: false,
      responseMs: 1200,
    });
    const evalB = evaluateNoteRecognitionAnswer(gen.exercise, {
      playedMidi: gen.exercise.answerPayload.promptMidi,
      usedHint: false,
      responseMs: 1200,
    });
    assert.deepEqual(evalA, evalB);

    const srCfg = createDefaultGeneratorConfig({
      skillId: 'sight-reading-elementary',
      seed: 101,
      difficulty: 2,
    })!;
    const srGen = defaultExerciseRegistry.generate(srCfg, 1_700_000_000_000);
    assert.equal(srGen.ok, true);
    if (srGen.ok && srGen.exercise.piece) {
      const attempts = srGen.exercise.piece.notes.map((n, idx) => ({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        judgment: 'perfect' as const,
        timingOffsetMs: 12,
        timestamp: 1_700_000_000_000 + idx * 500,
      }));
      const summary = summarizeSequencePerformanceExercise({
        exercise: srGen.exercise,
        attempts,
        maxStreak: attempts.length,
        durationSec: 4,
        usedHint: false,
      });
      assert.equal(summary.usedHint, false);
      assert.equal(summary.correct, true);
    }

    const baseState = createEmptyLearningState();
    const attemptSummary: ExerciseAttemptSummary = {
      id: 'att-1',
      exerciseId: gen.exercise.id,
      fingerprint: gen.exercise.fingerprint,
      generatorId: gen.exercise.generatorId,
      generatorVersion: gen.exercise.generatorVersion,
      seed: gen.exercise.seed,
      exerciseType: gen.exercise.exerciseType,
      targetSkillIds: gen.exercise.targetSkillIds,
      supportingSkillIds: gen.exercise.supportingSkillIds,
      difficulty: gen.exercise.difficulty,
      correct: true,
      accuracy: 1,
      usedHint: false,
      responseMs: 1200,
      timingStability: null,
      errorCategories: [],
      timestampMs: 1_700_000_010_000,
    };

    const stateWithHighlightsOn = recordExerciseAttempt(
      {
        ...baseState,
        preferences: { ...baseState.preferences, showInstructionalKeyHighlights: true },
      },
      attemptSummary
    );
    const stateWithHighlightsOff = recordExerciseAttempt(
      {
        ...baseState,
        preferences: { ...baseState.preferences, showInstructionalKeyHighlights: false },
      },
      attemptSummary
    );
    assert.deepEqual(stateWithHighlightsOn.skillEvidence, stateWithHighlightsOff.skillEvidence);
  });

  test('Persistence & backup round-trip preserves showInstructionalKeyHighlights=false on replace and defaults missing legacy prefs to true', () => {
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage: Storage }).localStorage = createInMemoryStorage();
    try {
      assert.equal(resolveShowInstructionalKeyHighlights(undefined), true);
      assert.equal(
        resolveShowInstructionalKeyHighlights({
          dailyGoalMinutes: 10,
          hintsEnabledByDefault: true,
        }),
        true
      );
      assert.equal(
        resolveShowInstructionalKeyHighlights({
          dailyGoalMinutes: 10,
          hintsEnabledByDefault: true,
          showInstructionalKeyHighlights: false,
        }),
        false
      );

      const legacyNormalized = normalizeLearningState({
        catalogVersion: 2,
        skillEvidence: {},
        reviewStates: {},
        attemptSummaries: [],
        recentFingerprints: [],
        preferences: { dailyGoalMinutes: 15, hintsEnabledByDefault: false },
      });
      assert.equal(legacyNormalized.preferences.showInstructionalKeyHighlights, true);

      const stateOff = normalizeLearningState({
        ...createEmptyLearningState(),
        preferences: {
          dailyGoalMinutes: 15,
          hintsEnabledByDefault: false,
          showInstructionalKeyHighlights: false,
        },
      });
      saveLearningState(stateOff);
      const exportedJson = exportProgressJson();

      // Reset local storage to default (true), then restore with mode='replace'
      saveLearningState(createEmptyLearningState());
      assert.equal(loadLearningState().preferences.showInstructionalKeyHighlights, true);

      importProgressJson(exportedJson, { mode: 'replace' });
      const restored = loadLearningState();
      assert.equal(restored.preferences.showInstructionalKeyHighlights, false);
      assert.equal(restored.preferences.hintsEnabledByDefault, false);
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage: Storage }).localStorage = prevStorage;
      }
    }
  });
});
