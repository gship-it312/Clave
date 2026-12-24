import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  FlowCountInMode,
  FlowLifecyclePhase,
  computeCountInSchedule,
  evaluateArmedFirstNote,
  findArmedTargetStep,
  normalizeFlowCountInMode,
  resolveDefaultFlowCountInMode,
  sampleCountInProgress,
  transitionFlowPhase,
} from '../src/engine/flowStart.ts';
import {
  buildPracticeSteps,
  evaluateFlowNoteInput,
  normalizeLoopRange,
} from '../src/engine/practiceEngine.ts';
import {
  createTimeline,
  getBeatAt,
  getBeatRangeForLoop,
  pauseTimeline,
} from '../src/engine/timingEngine.ts';
import {
  createEmptyLearningState,
  normalizeLearningState,
  resolveFlowCountInMode,
  resolveFlowStartOnFirstCorrectNote,
} from '../src/learning/skillTracker.ts';
import {
  exportProgressJson,
  importProgressJson,
  loadLearningState,
  saveLearningState,
} from '../src/storage/progressStore.ts';
import { PracticeWorkspace } from '../src/components/PracticeWorkspace.tsx';
import { NoteEvent, Piece } from '../src/types/music.ts';

function createInMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

const SAMPLE_PIECE: Piece = {
  id: 'ux03-test-piece',
  title: 'UX-03 Flow Ergonomics Etude',
  composer: 'Test',
  difficulty: 'Foundational',
  keySignature: 'C Major',
  sharpsOrFlats: 0,
  timeSignature: [4, 4],
  defaultTempo: 80,
  totalBeats: 8,
  defaultHand: 'both',
  category: 'etude',
  description: 'Two-bar study for Tempo Flow count-in and armed start tests.',
  notes: [
    // Bar 1 (beats 0..3)
    { id: 'rh-0', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'lh-0', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', velocity: 72 },
    { id: 'rh-1', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'rh-2', midi: 67, startBeat: 2, durationBeats: 1, hand: 'right', velocity: 80 },
    // Bar 2 (beats 4..7)
    { id: 'rh-4', midi: 72, startBeat: 4, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'lh-4', midi: 55, startBeat: 4, durationBeats: 2, hand: 'left', velocity: 72 },
    { id: 'rh-5', midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', velocity: 80 },
  ],
};

describe('UX-03 Tempo Flow Start Ergonomics', () => {
  it('transitions cleanly across explicit Flow lifecycle phases', () => {
    const offOpts = { countInMode: 'off' as FlowCountInMode, startOnFirstCorrectNote: false };
    const countInOpts = { countInMode: '3s' as FlowCountInMode, startOnFirstCorrectNote: false };
    const armedOpts = { countInMode: '3s' as FlowCountInMode, startOnFirstCorrectNote: true };

    // Immediate start when count-in is off
    assert.equal(transitionFlowPhase('stopped', 'PRESS_PRIMARY', offOpts), 'running');
    assert.equal(transitionFlowPhase('running', 'PRESS_PRIMARY', offOpts), 'paused');
    assert.equal(transitionFlowPhase('paused', 'PRESS_PRIMARY', offOpts), 'running');
    assert.equal(transitionFlowPhase('running', 'COMPLETE', offOpts), 'completed');

    // Count-in path
    assert.equal(transitionFlowPhase('stopped', 'PRESS_PRIMARY', countInOpts), 'counting-in');
    assert.equal(
      transitionFlowPhase('counting-in', 'COUNT_IN_DONE', countInOpts),
      'running'
    );
    // Cancelling count-in returns cleanly without running
    assert.equal(
      transitionFlowPhase('counting-in', 'PRESS_PRIMARY', {
        ...countInOpts,
        hasPausedProgress: false,
      }),
      'stopped'
    );
    assert.equal(
      transitionFlowPhase('counting-in', 'CANCEL', {
        ...countInOpts,
        hasPausedProgress: true,
      }),
      'paused'
    );

    // Armed first-correct-note path
    assert.equal(transitionFlowPhase('stopped', 'PRESS_PRIMARY', armedOpts), 'armed');
    // COUNT_IN_DONE cannot fire while armed; FIRST_CORRECT_NOTE transitions armed -> running
    assert.equal(transitionFlowPhase('armed', 'COUNT_IN_DONE', armedOpts), 'armed');
    assert.equal(transitionFlowPhase('armed', 'FIRST_CORRECT_NOTE', armedOpts), 'running');
    assert.equal(transitionFlowPhase('stopped', 'FIRST_CORRECT_NOTE', armedOpts), 'stopped');

    // Hidden browser tab / seek / demo / reset safety across all active phases
    for (const activePhase of ['armed', 'counting-in', 'running'] as FlowLifecyclePhase[]) {
      assert.equal(
        transitionFlowPhase(activePhase, 'PAUSE_VISIBILITY', {
          ...countInOpts,
          hasPausedProgress: false,
        }),
        'stopped'
      );
      assert.equal(
        transitionFlowPhase(activePhase, 'PAUSE_VISIBILITY', {
          ...countInOpts,
          hasPausedProgress: true,
        }),
        'paused'
      );
      assert.equal(
        transitionFlowPhase(activePhase, 'SEEK', { ...countInOpts, hasPausedProgress: false }),
        'stopped'
      );
      assert.equal(
        transitionFlowPhase(activePhase, 'START_DEMO', { ...countInOpts, hasPausedProgress: false }),
        'stopped'
      );
      assert.equal(transitionFlowPhase(activePhase, 'RESET', countInOpts), 'stopped');
    }
  });

  it('computes accurate count-in schedules and keeps timeline stationary before completion (fake-clock simulation)', () => {
    const offSchedule = computeCountInSchedule('off', [4, 4], 80);
    assert.equal(offSchedule.totalDurationMs, 0);
    assert.equal(offSchedule.ticks.length, 0);
    assert.equal(sampleCountInProgress(offSchedule, 0).completed, true);

    const threeSec = computeCountInSchedule('3s', [4, 4], 80);
    assert.equal(threeSec.totalDurationMs, 3000);
    assert.deepEqual(
      threeSec.ticks.map((t) => [t.offsetMs, t.label, t.isDownbeat]),
      [
        [0, '3', true],
        [1000, '2', false],
        [2000, '1', false],
      ]
    );

    // Simulate monotonic fake clock + musical timeline remaining frozen during count-in
    let timeline = createTimeline(0, 120, false, 1000);
    for (const elapsedMs of [0, 999, 1500, 2999]) {
      const sample = sampleCountInProgress(threeSec, elapsedMs);
      assert.equal(sample.completed, false);
      assert.ok(sample.displayState);
      assert.equal(getBeatAt(timeline, 1000 + elapsedMs), 0, 'Playhead must remain at 0 during count-in');
    }
    const atThreeSec = sampleCountInProgress(threeSec, 3000);
    assert.equal(atThreeSec.completed, true);
    timeline = createTimeline(0, 120, true, 4000);
    assert.equal(getBeatAt(timeline, 4500), 1);

    // 1-measure count-in in 4/4 at 120 BPM = 2000 ms (4 beats x 500 ms)
    const bar44 = computeCountInSchedule('1-measure', [4, 4], 120);
    assert.equal(bar44.totalDurationMs, 2000);
    assert.deepEqual(
      bar44.ticks.map((t) => [t.offsetMs, t.label, t.isDownbeat]),
      [
        [0, '4', true],
        [500, '3', false],
        [1000, '2', false],
        [1500, '1', false],
      ]
    );

    // 1-measure count-in in 3/4 at 60 BPM = 3000 ms (3 beats x 1000 ms)
    const bar34 = computeCountInSchedule('1-measure', [3, 4], 60);
    assert.equal(bar34.totalDurationMs, 3000);
    assert.equal(bar34.ticks.length, 3);
    assert.deepEqual(
      bar34.ticks.map((t) => t.offsetMs),
      [0, 1000, 2000]
    );

    // 1-measure count-in in 6/8 at 60 BPM = 3 quarter beats = 3000 ms, 6 eighth-note clicks x 500 ms
    const bar68 = computeCountInSchedule('1-measure', [6, 8], 60);
    assert.equal(bar68.totalDurationMs, 3000);
    assert.equal(bar68.ticks.length, 6);
    assert.equal(bar68.ticks[0].isDownbeat, true);
    assert.equal(bar68.ticks[3].offsetMs, 1500);
  });

  it('armed first-correct-note start rejects wrong notes, respects hand/loop filters, and aligns trigger note once with 0 ms offset', () => {
    const loopRange = normalizeLoopRange(true, 2, 2, 2); // Measure 2 only (beats 4..8)
    const { minBeat, maxBeat } = getBeatRangeForLoop(
      SAMPLE_PIECE.timeSignature,
      SAMPLE_PIECE.totalBeats,
      loopRange
    );
    const stepsLhBar2 = buildPracticeSteps(SAMPLE_PIECE, 'left', loopRange);
    assert.equal(stepsLhBar2.length, 1);
    assert.equal(stepsLhBar2[0].startBeat, 4);

    const recorded = new Set<string>();
    const targetStep = findArmedTargetStep({
      steps: stepsLhBar2,
      currentBeat: minBeat,
      recordedNoteIds: recorded,
    });
    assert.ok(targetStep);
    assert.equal(targetStep.notes[0].id, 'lh-4');

    // Wrong note (or RH note outside LH filter) must NOT start timeline or record attempts
    const wrongEval = evaluateArmedFirstNote({
      targetStep,
      playedMidi: 72, // RH note, not LH G3 (55)
      activeHeldMidis: new Set([72]),
      recordedNoteIds: recorded,
      handFilter: 'left',
      minBeat,
      maxBeat,
      timestampMs: 10_000,
      inputSource: 'midi',
    });
    assert.equal(wrongEval.matched, false);
    assert.equal(wrongEval.triggerBeat, null);
    assert.equal(wrongEval.newAttempts.length, 0);
    assert.equal(wrongEval.expectedNote?.midi, 55);

    // Valid first note in scope starts aligned at beat 4 with 0 ms perfect attempt
    const hitEval = evaluateArmedFirstNote({
      targetStep,
      playedMidi: 55,
      activeHeldMidis: new Set([55]),
      recordedNoteIds: recorded,
      handFilter: 'left',
      minBeat,
      maxBeat,
      timestampMs: 10_200,
      velocity: 88,
      inputSource: 'midi',
    });
    assert.equal(hitEval.matched, true);
    assert.equal(hitEval.triggerBeat, 4);
    assert.equal(hitEval.newAttempts.length, 1);
    assert.equal(hitEval.newAttempts[0].noteId, 'lh-4');
    assert.equal(hitEval.newAttempts[0].judgment, 'perfect');
    assert.equal(hitEval.newAttempts[0].timingOffsetMs, 0);

    // Mark trigger note recorded & confirm subsequent running evaluation never double-records it
    recorded.add(hitEval.newAttempts[0].noteId);
    const duplicateCheck = evaluateFlowNoteInput({
      notes: SAMPLE_PIECE.notes,
      handFilter: 'left',
      minBeat,
      maxBeat,
      judgments: { 'lh-4': 'perfect' },
      recordedNoteIds: recorded,
      playedMidi: 55,
      nowBeat: 4.02,
      tempoBpm: 80,
      timestampMs: 10_235,
      attemptSeq: 2,
      inputSource: 'midi',
    });
    assert.equal(duplicateCheck.outcome, 'wrong', 'Already-recorded trigger note must not be scored twice');
  });

  it('handles two-hand chords cleanly on armed first-note start across midi, touch, qwerty, and mouse parity', () => {
    const stepsBoth = buildPracticeSteps(SAMPLE_PIECE, 'both', null);
    const firstStep = stepsBoth[0];
    assert.equal(firstStep.startBeat, 0);
    assert.deepEqual(
      firstStep.notes.map((n: NoteEvent) => n.midi).sort((a, b) => a - b),
      [48, 60]
    );

    for (const source of ['midi', 'touch', 'qwerty', 'mouse'] as const) {
      const recorded = new Set<string>();
      // Strike RH C4 (60) first while LH C3 (48) arrives 20 ms later after running starts
      const armedHit = evaluateArmedFirstNote({
        targetStep: firstStep,
        playedMidi: 60,
        activeHeldMidis: new Set([60]),
        recordedNoteIds: recorded,
        handFilter: 'both',
        minBeat: 0,
        maxBeat: 8,
        timestampMs: 5000,
        velocity: 84,
        inputSource: source,
      });
      assert.equal(armedHit.matched, true);
      assert.equal(armedHit.newAttempts.length, 1);
      assert.equal(armedHit.newAttempts[0].inputSource, source);
      assert.equal(armedHit.newAttempts[0].timingOffsetMs, 0);

      recorded.add(armedHit.newAttempts[0].noteId);
      const timeline = createTimeline(0, 80, true, 5000);
      const mateBeat = getBeatAt(timeline, 5020);
      const mateEval = evaluateFlowNoteInput({
        notes: SAMPLE_PIECE.notes,
        handFilter: 'both',
        minBeat: 0,
        maxBeat: 8,
        judgments: { 'rh-0': 'perfect' },
        recordedNoteIds: recorded,
        playedMidi: 48,
        nowBeat: mateBeat,
        tempoBpm: 80,
        timestampMs: 5020,
        attemptSeq: 2,
        inputSource: source,
      });
      assert.equal(mateEval.outcome, 'hit');
      assert.equal(mateEval.targetNote?.id, 'lh-0');
      assert.equal(mateEval.judgment, 'perfect');
      assert.equal(mateEval.attempt.inputSource, source);

      // Pause/resume preserves timeline position cleanly
      const paused = pauseTimeline(timeline, 5500);
      assert.equal(paused.running, false);
      assert.ok(Math.abs(paused.anchorBeat - (500 * 80) / 60000) < 1e-6);
    }
  });

  it('persists count-in & first-note preferences cleanly, resolves pointer defaults safely, and round-trips through backup', () => {
    // Without window.matchMedia, pointer default resolves to 'off'
    assert.equal(resolveDefaultFlowCountInMode(), 'off');
    assert.equal(normalizeFlowCountInMode('3s'), '3s');
    assert.equal(normalizeFlowCountInMode('1-measure'), '1-measure');
    assert.equal(normalizeFlowCountInMode('invalid-value'), undefined);

    const state = createEmptyLearningState();
    assert.equal(resolveFlowCountInMode(state.preferences), 'off');
    assert.equal(resolveFlowStartOnFirstCorrectNote(state.preferences), false);

    state.preferences.flowCountInMode = '1-measure';
    state.preferences.flowStartOnFirstCorrectNote = true;

    const normalized = normalizeLearningState(state);
    assert.equal(normalized.preferences.flowCountInMode, '1-measure');
    assert.equal(normalized.preferences.flowStartOnFirstCorrectNote, true);

    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage: Storage }).localStorage = createInMemoryStorage();
    try {
      saveLearningState(normalized);
      const exported = exportProgressJson();
      saveLearningState(createEmptyLearningState());
      assert.equal(loadLearningState().preferences.flowCountInMode, undefined);
      assert.equal(loadLearningState().preferences.flowStartOnFirstCorrectNote, undefined);

      importProgressJson(exported, { mode: 'replace' });
      const restored = loadLearningState();
      assert.equal(restored.preferences.flowCountInMode, '1-measure');
      assert.equal(restored.preferences.flowStartOnFirstCorrectNote, true);
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as { localStorage: Storage }).localStorage = prevStorage;
      }
    }
  });

  it('auto-arms Tempo Flow directly in PracticeWorkspace without start buttons or 3s count-in controls', () => {
    const htmlFlow = renderToStaticMarkup(
      React.createElement(PracticeWorkspace, {
        piece: SAMPLE_PIECE,
        initialMode: 'flow',
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.doesNotMatch(htmlFlow, /data-testid="flow-primary-btn"/);
    assert.doesNotMatch(htmlFlow, /Start Flow|Arm Flow|Resume Flow|Cancel Count-in|Cancel Arm/);
    assert.doesNotMatch(htmlFlow, /data-testid="flow-start-controls"/);
    assert.doesNotMatch(htmlFlow, /data-testid="flow-count-in-banner"/);
    assert.doesNotMatch(htmlFlow, /data-testid="flow-armed-banner"/);
    assert.doesNotMatch(htmlFlow, /Start on 1st Correct Note/);
    assert.match(htmlFlow, /Play the first highlighted note to begin Tempo Flow\./);

    const withLegacyPrefs = createEmptyLearningState();
    withLegacyPrefs.preferences.flowStartOnFirstCorrectNote = true;
    withLegacyPrefs.preferences.flowCountInMode = '3s';

    const htmlWithLegacyPrefs = renderToStaticMarkup(
      React.createElement(PracticeWorkspace, {
        piece: SAMPLE_PIECE,
        initialMode: 'flow',
        learningState: withLegacyPrefs,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.doesNotMatch(htmlWithLegacyPrefs, /data-testid="flow-primary-btn"/);
    assert.doesNotMatch(htmlWithLegacyPrefs, /data-testid="flow-start-controls"/);
    assert.doesNotMatch(htmlWithLegacyPrefs, /Start Flow|Arm Flow/);
    assert.match(htmlWithLegacyPrefs, /Play the first highlighted note to begin Tempo Flow\./);
  });
});
