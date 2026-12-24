import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NoteAttempt, PracticeMode, PracticeSessionRecord, PracticeHandFilter, Piece } from '../src/types/music.ts';
import { usePracticeSession, PracticeLoopRequest } from '../src/hooks/usePracticeSession.ts';
import {
  buildPracticeSteps,
  collectMissedFlowNotes,
  computeAccuracyPct,
  evaluateFlowNoteInput,
  evaluateWaitStepInput,
  getSessionResetKey,
  getTotalMeasures,
  normalizeLoopRange,
  summarizeSession,
} from '../src/engine/practiceEngine.ts';
import { getBeatRangeForLoop } from '../src/engine/timingEngine.ts';
import { transitionFlowPhase } from '../src/engine/flowStart.ts';
import { describeIntervalError, midiToNoteName } from '../src/utils/musicTheory.ts';
import {
  collectDueAccompanimentNotes,
  collectDueDemoNotes,
  computeTargetMidiNotes,
  fitKeyboardWindowToTargets,
  getInitialSessionFeedback,
  resolveInitialKeyboardWindow,
  shouldResetWaitChordHold,
} from '../src/engine/practiceSessionHelpers.ts';
import {
  dispatchAccompanimentPlayback,
  formatFlowArmedMissFeedback,
  formatFlowArmedStartFeedback,
  formatFlowRunningHitFeedback,
  formatFlowRunningMissFeedback,
  formatWaitAlreadySatisfiedFeedback,
  formatWaitIncompleteChordFeedback,
  formatWaitMatchFeedback,
  formatWaitMissFeedback,
  hasFlowSessionProgress,
  resolveFlowToggleFeedback,
} from '../src/engine/practiceSessionEvaluation.ts';

const CHARACTERIZATION_PIECE: Piece = {
  id: 'char-piece-1',
  title: 'Characterization Two-Hand Study',
  composer: 'Audit Suite',
  category: 'etude',
  difficulty: 'Foundational',
  keySignature: 'C Major',
  sharpsOrFlats: 0,
  timeSignature: [4, 4],
  defaultTempo: 90,
  defaultHand: 'both',
  totalBeats: 8,
  description: 'Characterization fixture for usePracticeSession contract and behaviors.',
  notes: [
    // Bar 1 (beats 0..3): Chord on beat 0, RH melody on beats 1, 2
    { id: 'c-rh-0', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', velocity: 84 },
    { id: 'c-lh-0', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', velocity: 72 },
    { id: 'c-rh-1', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', velocity: 84 },
    { id: 'c-rh-2', midi: 67, startBeat: 2, durationBeats: 1, hand: 'right', velocity: 84 },
    // Bar 2 (beats 4..7): Chord on beat 4 + high note E5 (76) requiring octave span adjustment
    { id: 'c-rh-4', midi: 76, startBeat: 4, durationBeats: 2, hand: 'right', velocity: 88 },
    { id: 'c-lh-4', midi: 43, startBeat: 4, durationBeats: 2, hand: 'left', velocity: 72 },
  ],
};

function captureHookSnapshot(params: {
  piece?: Piece;
  initialMode?: PracticeMode;
  initialHandFilter?: PracticeHandFilter;
  initialLoopRequest?: PracticeLoopRequest | null;
  initialCountInMode?: 'off' | '3s' | '1-measure';
  initialStartOnFirstNote?: boolean;
}) {
  let captured: ReturnType<typeof usePracticeSession> | null = null;
  const Harness: React.FC = () => {
    captured = usePracticeSession({
      piece: params.piece ?? CHARACTERIZATION_PIECE,
      initialMode: params.initialMode,
      initialHandFilter: params.initialHandFilter,
      initialLoopRequest: params.initialLoopRequest,
      initialCountInMode: params.initialCountInMode,
      initialStartOnFirstNote: params.initialStartOnFirstNote,
      registerPracticeNoteHandler: () => {},
      onSessionComplete: () => {},
    });
    return React.createElement('div', {
      'data-status': captured.sessionStatus,
      'data-phase': captured.flowPhase,
      'data-step-count': String(captured.steps.length),
    });
  };
  const html = renderToStaticMarkup(React.createElement(Harness));
  assert.ok(captured, 'Hook must return a session object');
  return { snapshot: captured as ReturnType<typeof usePracticeSession>, html };
}

describe('Task 5 Characterization: usePracticeSession contract & behavior baseline', () => {
  it('preserves exact public return contract & initial state for Wait Mode', () => {
    const { snapshot, html } = captureHookSnapshot({ initialMode: 'wait' });
    assert.match(html, /data-status="ready"/);
    assert.match(html, /data-phase="stopped"/);
    assert.match(html, /data-step-count="4"/);

    const expectedKeys = [
      'practiceMode',
      'setPracticeMode',
      'handFilter',
      'setHandFilter',
      'tempoBpm',
      'setTempoBpm',
      'metronomeOn',
      'setMetronomeOn',
      'muted',
      'toggleMute',
      'totalMeasures',
      'loopEnabled',
      'setLoopEnabled',
      'loopStart',
      'setLoopStart',
      'loopEnd',
      'setLoopEnd',
      'activeLoopRange',
      'activateMeasureLoop',
      'steps',
      'sessionStatus',
      'flowPhase',
      'flowCountInMode',
      'setFlowCountInMode',
      'flowStartOnFirstNote',
      'setFlowStartOnFirstNote',
      'countInState',
      'armedTargetStep',
      'cancelFlowStart',
      'isPlayingFlow',
      'toggleFlowPlayback',
      'isDemoPlaying',
      'toggleDemoPlayback',
      'currentStepIdx',
      'currentBeat',
      'judgments',
      'wrongMidiNotes',
      'feedbackText',
      'feedbackTone',
      'streak',
      'liveAccuracy',
      'completedSummary',
      'targetMidiNotes',
      'octaveSpan',
      'setOctaveSpan',
      'baseOctave',
      'setBaseOctave',
      'startMidi',
      'endMidi',
      'resetSession',
      'handleJumpToBeat',
    ];
    for (const key of expectedKeys) {
      assert.ok(key in snapshot, `Expected public key "${key}" in usePracticeSession return`);
    }

    assert.equal(snapshot.practiceMode, 'wait');
    assert.equal(snapshot.handFilter, 'both');
    assert.equal(snapshot.tempoBpm, 90);
    assert.equal(snapshot.metronomeOn, true);
    assert.equal(snapshot.muted, false);
    assert.equal(snapshot.totalMeasures, 2);
    assert.equal(snapshot.loopEnabled, false);
    assert.equal(snapshot.activeLoopRange, null);
    assert.equal(snapshot.sessionStatus, 'ready');
    assert.equal(snapshot.flowPhase, 'stopped');
    assert.equal(snapshot.isPlayingFlow, false);
    assert.equal(snapshot.isDemoPlaying, false);
    assert.equal(snapshot.currentStepIdx, 0);
    assert.equal(snapshot.currentBeat, 0);
    assert.equal(snapshot.streak, 0);
    assert.equal(snapshot.liveAccuracy, 100);
    assert.equal(snapshot.completedSummary, null);
    assert.deepEqual(Array.from(snapshot.targetMidiNotes).sort((a, b) => a - b), [48, 60]);
    assert.equal(snapshot.startMidi, 48);
    assert.equal(snapshot.endMidi, 96);
    assert.equal(typeof snapshot.toggleFlowPlayback, 'function');
    assert.equal(typeof snapshot.toggleDemoPlayback, 'function');
    assert.equal(typeof snapshot.resetSession, 'function');
    assert.equal(typeof snapshot.handleJumpToBeat, 'function');
  });

  it('transitions to idle cleanly when no notes match the active piece or hand filter', () => {
    const emptyHandPiece: Piece = {
      ...CHARACTERIZATION_PIECE,
      id: 'rh-only',
      notes: CHARACTERIZATION_PIECE.notes.filter((n) => n.hand === 'right'),
    };
    const { snapshot } = captureHookSnapshot({
      piece: emptyHandPiece,
      initialHandFilter: 'left',
    });
    assert.equal(snapshot.steps.length, 0);
    assert.equal(snapshot.sessionStatus, 'idle');
    assert.equal(snapshot.targetMidiNotes.size, 0);
  });

  it('preserves Tempo Flow initial target notes, count-in config, and armed settings', () => {
    const { snapshot } = captureHookSnapshot({
      initialMode: 'flow',
      initialCountInMode: '1-measure',
      initialStartOnFirstNote: true,
    });
    assert.equal(snapshot.practiceMode, 'flow');
    assert.equal(snapshot.flowPhase, 'armed');
    assert.equal(snapshot.flowCountInMode, '1-measure');
    assert.equal(snapshot.flowStartOnFirstNote, true);
    assert.equal(snapshot.countInState, null);
    assert.ok(snapshot.armedTargetStep);
    assert.equal(snapshot.armedTargetStep.startBeat, 0);
    assert.equal(typeof snapshot.setFlowCountInMode, 'function');
    assert.equal(typeof snapshot.setFlowStartOnFirstNote, 'function');
    assert.equal(typeof snapshot.cancelFlowStart, 'function');
    assert.equal(typeof snapshot.toggleFlowPlayback, 'function');
    assert.equal(typeof snapshot.toggleDemoPlayback, 'function');
    assert.equal(typeof snapshot.handleJumpToBeat, 'function');
    // At currentBeat=0 in flow mode, targetMidiNotes captures beat-0 unjudged notes within 0.35 beats
    assert.deepEqual(Array.from(snapshot.targetMidiNotes).sort((a, b) => a - b), [48, 60]);
  });

  it('characterizes Wait, Flow, Loop, and Session Summary behavior end-to-end', () => {
    const loop = normalizeLoopRange(true, 1, 1, getTotalMeasures(CHARACTERIZATION_PIECE));
    const { minBeat, maxBeat } = getBeatRangeForLoop(
      CHARACTERIZATION_PIECE.timeSignature,
      CHARACTERIZATION_PIECE.totalBeats,
      loop
    );
    const bar1Steps = buildPracticeSteps(CHARACTERIZATION_PIECE, 'right', loop);
    assert.equal(bar1Steps.length, 3);
    assert.equal(getSessionResetKey({
      pieceId: CHARACTERIZATION_PIECE.id,
      mode: 'wait',
      handFilter: 'right',
      loopRange: loop,
    }), 'char-piece-1::wait::right::1-1');

    // Step through Bar 1 RH in Wait Mode
    const recorded = new Set<string>();
    const attempts: NoteAttempt[] = [];
    for (let i = 0; i < bar1Steps.length; i++) {
      const step = bar1Steps[i];
      const hit = evaluateWaitStepInput({
        step,
        playedMidi: step.notes[0].midi,
        activeHeldMidis: new Set([step.notes[0].midi]),
        satisfiedNoteIds: new Set<string>(),
        recordedNoteIds: recorded,
        timestampMs: 1000 + i * 200,
        attemptSeq: i + 1,
        inputSource: 'midi',
      });
      assert.equal(hit.outcome, 'matched');
      assert.equal(hit.stepCompleted, true);
      hit.newAttempts.forEach((a) => {
        recorded.add(a.noteId);
        attempts.push(a);
      });
    }
    assert.equal(computeAccuracyPct(attempts, 0), 100);

    // Tempo Flow: verify missed note collection after window expiration
    const flowMissed = collectMissedFlowNotes({
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'right',
      minBeat,
      maxBeat,
      nowBeat: 2.0,
      tempoBpm: 60, // 1000ms per beat => miss window 320ms = 0.32 beats -> threshold 1.68 beats
      judgments: {},
      recordedNoteIds: new Set<string>(),
      timestampMs: 2500,
    });
    assert.deepEqual(
      flowMissed.missedNotes.map((n) => n.id),
      ['c-rh-0', 'c-rh-1']
    );

    // Verify early/late/perfect Flow hit
    const lateHit = evaluateFlowNoteInput({
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'right',
      minBeat,
      maxBeat,
      judgments: { 'c-rh-0': 'miss', 'c-rh-1': 'miss' },
      recordedNoteIds: new Set(['c-rh-0', 'c-rh-1']),
      playedMidi: 67,
      nowBeat: 2.12, // +120 ms at 60 BPM -> 'late'
      tempoBpm: 60,
      timestampMs: 2620,
      attemptSeq: 3,
      inputSource: 'qwerty',
    });
    assert.equal(lateHit.outcome, 'hit');
    assert.equal(lateHit.judgment, 'late');
    assert.equal(lateHit.offsetMs, 120);

    const summary: PracticeSessionRecord = summarizeSession({
      piece: CHARACTERIZATION_PIECE,
      mode: 'flow',
      handFilter: 'right',
      tempoBpm: 60,
      attempts: [...flowMissed.missAttempts, lateHit.attempt],
      maxStreak: 1,
      durationSec: 4,
      weakNotes: { 60: 1, 64: 1 },
    });
    assert.equal(summary.missCount, 2);
    assert.equal(summary.lateCount, 1);
    assert.equal(summary.accuracyPct, 25); // 0.75 / 3 = 25%
  });

  it('verifies extracted pure helpers preserve keyboard windowing, chord hold release, accompaniment/demo selection, and target notes', () => {
    assert.deepEqual(resolveInitialKeyboardWindow(undefined), { octaveSpan: 4, baseOctave: 3 });
    assert.deepEqual(resolveInitialKeyboardWindow(390), { octaveSpan: 2, baseOctave: 4 });
    assert.deepEqual(resolveInitialKeyboardWindow(768), { octaveSpan: 3, baseOctave: 3 });
    assert.deepEqual(resolveInitialKeyboardWindow(1280), { octaveSpan: 4, baseOctave: 3 });

    // Targets already in visible range -> null (no re-fit)
    assert.equal(
      fitKeyboardWindowToTargets({
        targetMidiNotes: new Set([60, 64]),
        baseOctave: 3,
        octaveSpan: 4,
      }),
      null
    );

    // Wide two-hand chord C2 (36) + E5 (76) widens span to 4 octaves and anchors baseOctave cleanly
    const wideFit = fitKeyboardWindowToTargets({
      targetMidiNotes: new Set([36, 76]),
      baseOctave: 4,
      octaveSpan: 2,
    });
    assert.deepEqual(wideFit, { nextOctaveSpan: 4, nextBaseOctave: 2 });

    // Incomplete Wait Mode chord release check
    const stepsBoth = buildPracticeSteps(CHARACTERIZATION_PIECE, 'both', null);
    const chordStep = stepsBoth[0];
    const pressTimes = new Map<string, number>([['c-rh-0', 1000]]);
    assert.equal(
      shouldResetWaitChordHold({
        step: chordStep,
        satisfiedNoteIds: new Set(['c-rh-0']),
        heldNotes: new Set<number>(),
        chordPressTimes: pressTimes,
        nowMs: 1200, // within 280ms grace window
      }),
      false
    );
    assert.equal(
      shouldResetWaitChordHold({
        step: chordStep,
        satisfiedNoteIds: new Set(['c-rh-0']),
        heldNotes: new Set([60]), // physically still held
        chordPressTimes: pressTimes,
        nowMs: 1800,
      }),
      false
    );
    assert.equal(
      shouldResetWaitChordHold({
        step: chordStep,
        satisfiedNoteIds: new Set(['c-rh-0']),
        heldNotes: new Set<number>(), // released past 280ms
        chordPressTimes: pressTimes,
        nowMs: 1350,
      }),
      true
    );

    // Accompaniment selection when practicing RH only
    const waitAccomp = collectDueAccompanimentNotes({
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'right',
      minBeat: 0,
      maxBeat: 8,
      startBeatFloor: -0.01,
      maxStartBeat: 0.99,
      startBeatCeilingInclusive: false,
      alreadyPlayedIds: new Set<string>(),
    });
    assert.deepEqual(
      waitAccomp.map((n) => n.id),
      ['c-lh-0']
    );

    // Demo triggering respects hand & loop bounds and skips alreadyTriggeredIds
    const demoDue = collectDueDemoNotes({
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'right',
      minBeat: 0,
      maxBeat: 4,
      currentBeat: 1.0,
      alreadyTriggeredIds: new Set(['c-rh-0']),
    });
    assert.deepEqual(
      demoDue.map((n) => n.id),
      ['c-rh-1']
    );

    // Compute target MIDI notes across Wait, Flow Armed, and Flow Running
    const waitTargets = computeTargetMidiNotes({
      practiceMode: 'wait',
      flowPhase: 'stopped',
      steps: stepsBoth,
      currentStepIdx: 0,
      satisfiedNoteIds: new Set(['c-rh-0']),
      armedTargetStep: null,
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 8,
      currentBeat: 0,
      judgments: {},
    });
    assert.deepEqual(Array.from(waitTargets), [48]);

    const armedTargets = computeTargetMidiNotes({
      practiceMode: 'flow',
      flowPhase: 'armed',
      steps: stepsBoth,
      currentStepIdx: 0,
      satisfiedNoteIds: new Set<string>(),
      armedTargetStep: stepsBoth[3],
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 8,
      currentBeat: 4,
      judgments: {},
    });
    assert.deepEqual(Array.from(armedTargets).sort((a, b) => a - b), [43, 76]);

    assert.equal(
      getInitialSessionFeedback({ lifecycle: 'idle', practiceMode: 'wait', flowStartOnFirstNote: false }),
      'No notes match the active hand or loop filter.'
    );
    assert.equal(
      getInitialSessionFeedback({ lifecycle: 'ready', practiceMode: 'flow', flowStartOnFirstNote: true }),
      'Play the first highlighted note to begin Tempo Flow.'
    );
  });

  it('characterizes Wait/Flow feedback formatting, interval error wording, and loop progress checks', () => {
    const chordLabel = [60, 48].map((m) => midiToNoteName(m, false)).join(' + ');
    assert.equal(chordLabel, 'C4 + C3');
    assert.equal(describeIntervalError(62, 60, false), 'Played D4 · Expected C4 (+2 semitones)');
    assert.equal(
      transitionFlowPhase('counting-in', 'CANCEL', {
        countInMode: '3s',
        startOnFirstCorrectNote: false,
        hasPausedProgress: false,
      }),
      'stopped'
    );
    assert.equal(
      transitionFlowPhase('counting-in', 'CANCEL', {
        countInMode: '3s',
        startOnFirstCorrectNote: false,
        hasPausedProgress: true,
      }),
      'paused'
    );
  });

  it('verifies extracted pure evaluation feedback, flow progress checks, and accompaniment dispatch', () => {
    const stepsBoth = buildPracticeSteps(CHARACTERIZATION_PIECE, 'both', null);
    const firstChord = stepsBoth[0];

    assert.deepEqual(formatWaitIncompleteChordFeedback(firstChord, false), {
      text: 'Press together: C3 + C4',
      tone: 'warn',
    });

    assert.deepEqual(
      formatWaitAlreadySatisfiedFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0']),
        playedMidi: 60,
        preferFlats: false,
      }),
      { text: 'Holding C4 · Press C3', tone: 'neutral' }
    );
    assert.equal(
      formatWaitAlreadySatisfiedFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0', 'c-lh-0']),
        playedMidi: 60,
        preferFlats: false,
      }),
      null
    );

    assert.deepEqual(
      formatWaitMatchFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0']),
        playedMidi: 60,
        source: 'mouse',
        stepCompleted: false,
        isFinalStep: false,
        preferFlats: false,
      }),
      { text: 'Clicked C4 · Click remaining: C3', tone: 'success' }
    );
    assert.deepEqual(
      formatWaitMatchFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0']),
        playedMidi: 60,
        source: 'midi',
        stepCompleted: false,
        isFinalStep: false,
        preferFlats: false,
      }),
      { text: 'Hold C4 + C3 together', tone: 'success' }
    );
    assert.deepEqual(
      formatWaitMatchFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0', 'c-lh-0']),
        playedMidi: 48,
        source: 'midi',
        stepCompleted: true,
        isFinalStep: false,
        preferFlats: false,
      }),
      { text: 'Hit C3 + C4', tone: 'success' }
    );
    assert.deepEqual(
      formatWaitMatchFeedback({
        step: firstChord,
        satisfiedNoteIds: new Set(['c-rh-0', 'c-lh-0']),
        playedMidi: 48,
        source: 'midi',
        stepCompleted: true,
        isFinalStep: true,
        preferFlats: false,
      }),
      { text: 'Hit C3 + C4 · Passage complete', tone: 'success' }
    );

    assert.deepEqual(
      formatWaitMissFeedback({ playedMidi: 62, targetNote: { midi: 60 }, preferFlats: false }),
      { text: 'Played D4 · Expected C4 (+2 semitones)', tone: 'error' }
    );
    assert.equal(formatWaitMissFeedback({ playedMidi: 62, targetNote: null, preferFlats: false }), null);

    assert.deepEqual(
      formatFlowArmedMissFeedback({ playedMidi: 62, expectedNote: null, preferFlats: false }),
      { text: 'Waiting to start — play the first expected note.', tone: 'error' }
    );
    assert.deepEqual(
      formatFlowArmedStartFeedback({ matchedNotes: [{ midi: 60 }, { midi: 48 }], preferFlats: false }),
      { text: 'Started · Perfect C4 + C3 (0 ms)', tone: 'success' }
    );

    assert.deepEqual(
      formatFlowRunningHitFeedback({ judgment: 'perfect', offsetMs: 12, playedMidi: 60, preferFlats: false }),
      { text: 'Perfect C4 (+12 ms)', tone: 'success' }
    );
    assert.deepEqual(
      formatFlowRunningHitFeedback({ judgment: 'early', offsetMs: -75, playedMidi: 64, preferFlats: false }),
      { text: 'Early E4 (-75 ms)', tone: 'warn' }
    );
    assert.deepEqual(
      formatFlowRunningHitFeedback({ judgment: 'late', offsetMs: 88, playedMidi: 67, preferFlats: false }),
      { text: 'Late G4 (+88 ms)', tone: 'warn' }
    );

    assert.deepEqual(
      formatFlowRunningMissFeedback({ playedMidi: 61, expectedMidi: 61, preferFlats: true }),
      { text: 'Extra note Db4', tone: 'error' }
    );
    assert.deepEqual(
      formatFlowRunningMissFeedback({ playedMidi: 62, expectedMidi: 60, preferFlats: false }),
      { text: 'Played D4 · Expected C4 (+2 semitones)', tone: 'error' }
    );

    assert.deepEqual(
      resolveFlowToggleFeedback({ currentPhase: 'counting-in', nextPhase: 'stopped' }),
      { text: 'Count-in cancelled.', tone: 'neutral' }
    );
    assert.deepEqual(
      resolveFlowToggleFeedback({ currentPhase: 'armed', nextPhase: 'paused' }),
      { text: 'Flow arm cancelled.', tone: 'neutral' }
    );
    assert.deepEqual(
      resolveFlowToggleFeedback({ currentPhase: 'stopped', nextPhase: 'armed' }),
      { text: 'Armed — play the first correct note to start Tempo Flow.', tone: 'neutral' }
    );
    assert.deepEqual(
      resolveFlowToggleFeedback({ currentPhase: 'stopped', nextPhase: 'counting-in' }),
      { text: 'Count-in active — get your hands ready on the keys.', tone: 'neutral' }
    );
    assert.deepEqual(
      resolveFlowToggleFeedback({ currentPhase: 'running', nextPhase: 'paused' }),
      { text: 'Tempo Flow paused.', tone: 'neutral' }
    );

    assert.equal(
      hasFlowSessionProgress({
        timeSignature: [4, 4],
        totalBeats: 8,
        activeLoopRange: [2, 2],
        attemptsCount: 0,
        beat: 4,
      }),
      false
    );
    assert.equal(
      hasFlowSessionProgress({
        timeSignature: [4, 4],
        totalBeats: 8,
        activeLoopRange: [2, 2],
        attemptsCount: 0,
        beat: 4.5,
      }),
      true
    );
    assert.equal(
      hasFlowSessionProgress({
        timeSignature: [4, 4],
        totalBeats: 8,
        activeLoopRange: [2, 2],
        attemptsCount: 2,
        beat: 4.5,
        reset: true,
      }),
      false
    );

    const playedIds = new Set<string>();
    const events: string[] = [];
    const scheduled: number[] = [];
    const dispatched = dispatchAccompanimentPlayback({
      notes: CHARACTERIZATION_PIECE.notes,
      handFilter: 'right',
      minBeat: 0,
      maxBeat: 8,
      startBeatFloor: -0.01,
      maxStartBeat: 0.99,
      startBeatCeilingInclusive: false,
      alreadyPlayedIds: playedIds,
      velocity: 58,
      msPerBeat: 500,
      durationCapMs: 900,
      noteOn: (m, vel) => events.push(`on:${m}@${vel}`),
      noteOff: (m) => events.push(`off:${m}`),
      scheduleTimeout: (fn, delay) => {
        scheduled.push(delay);
        fn();
      },
    });
    assert.deepEqual(dispatched.map((n) => n.id), ['c-lh-0']);
    assert.deepEqual(events, ['on:48@58', 'off:48']);
    assert.deepEqual(scheduled, [900]); // durationBeats(2)*500*0.9 === 900
    assert.equal(playedIds.has('c-lh-0'), true);
  });
});
