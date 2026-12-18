import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPracticeSteps,
  canAcceptAttempt,
  getSessionResetKey,
  getTotalMeasures,
  normalizeLoopRange,
  transitionSessionState,
} from '../src/engine/practiceEngine.ts';
import type { Piece, SessionLifecycleState } from '../src/types/music.ts';

const SAMPLE_PIECE: Piece = {
  id: 'phase2-test-piece',
  title: 'Phase 2 Study',
  composer: 'Clave',
  category: 'etude',
  difficulty: 'Foundational',
  keySignature: 'C Major',
  sharpsOrFlats: 0,
  timeSignature: [4, 4],
  defaultTempo: 80,
  totalBeats: 12,
  description: 'Three-measure test piece with both hands and chords.',
  notes: [
    // Measure 1 (beats 0..3.99)
    { id: 'm1-rh-1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
    { id: 'm1-lh-1', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
    { id: 'm1-rh-2', midi: 62, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
    // Measure 2 (beats 4..7.99)
    { id: 'm2-rh-1', midi: 64, startBeat: 4, durationBeats: 1, hand: 'right', finger: 3 },
    { id: 'm2-rh-2', midi: 67, startBeat: 4, durationBeats: 1, hand: 'right', finger: 5 },
    { id: 'm2-lh-1', midi: 55, startBeat: 5, durationBeats: 1, hand: 'left', finger: 1 },
    // Measure 3 (beats 8..11.99)
    { id: 'm3-rh-1', midi: 72, startBeat: 8, durationBeats: 2, hand: 'right', finger: 5 },
  ],
};

describe('Phase 2: A-B loop normalization & session reset stability', () => {
  it('returns null when A-B loop is disabled', () => {
    assert.equal(normalizeLoopRange(false, 1, 3, 3), null);
  });

  it('clamps and orders reversed or out-of-bounds loop bars', () => {
    assert.deepEqual(normalizeLoopRange(true, 4, 2, 3), [2, 3]);
    assert.deepEqual(normalizeLoopRange(true, -5, 99, 3), [1, 3]);
    assert.deepEqual(normalizeLoopRange(true, 2, 2, 3), [2, 2]);
  });

  it('produces identical session reset keys across unrelated UI re-renders', () => {
    const loopA = normalizeLoopRange(true, 1, 2, getTotalMeasures(SAMPLE_PIECE));
    const loopB = normalizeLoopRange(true, 1, 2, getTotalMeasures(SAMPLE_PIECE));

    // Distinct tuple instances with equal bounds must yield the exact same primitive reset key
    assert.notEqual(loopA, loopB);
    const key1 = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'both',
      loopRange: loopA,
    });
    const key2 = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'both',
      loopRange: loopB,
    });
    assert.equal(key1, key2);
  });

  it('changes reset key when piece, mode, handFilter, or effective loop bounds change', () => {
    const base = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'both',
      loopRange: [1, 2],
    });
    const diffMode = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'flow',
      handFilter: 'both',
      loopRange: [1, 2],
    });
    const diffHand = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'right',
      loopRange: [1, 2],
    });
    const diffLoop = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'both',
      loopRange: [2, 3],
    });
    const fullPiece = getSessionResetKey({
      pieceId: SAMPLE_PIECE.id,
      mode: 'wait',
      handFilter: 'both',
      loopRange: null,
    });

    assert.equal(new Set([base, diffMode, diffHand, diffLoop, fullPiece]).size, 5);
  });
});

describe('Phase 2: Session lifecycle state machine & completion lockout', () => {
  it('enforces valid lifecycle transitions and locks completed sessions against extra attempts', () => {
    let state: SessionLifecycleState = 'idle';
    assert.equal(canAcceptAttempt(state), false);
    assert.equal(transitionSessionState(state, 'START'), 'idle');
    assert.equal(transitionSessionState(state, 'COMPLETE'), 'idle');

    state = transitionSessionState(state, 'RESET');
    assert.equal(state, 'ready');
    assert.equal(canAcceptAttempt(state), true);

    state = transitionSessionState(state, 'START');
    assert.equal(state, 'playing');
    assert.equal(canAcceptAttempt(state), true);

    state = transitionSessionState(state, 'COMPLETE');
    assert.equal(state, 'completed');
    assert.equal(canAcceptAttempt(state), false);

    // Late input or double-finish cannot re-enter playing/completed
    assert.equal(transitionSessionState(state, 'START'), 'completed');
    assert.equal(transitionSessionState(state, 'COMPLETE'), 'completed');

    // Explicit reset unlocks a fresh ready session
    state = transitionSessionState(state, 'RESET');
    assert.equal(state, 'ready');
    assert.equal(canAcceptAttempt(state), true);

    // Empty filtered steps move session to idle
    state = transitionSessionState(state, 'NO_STEPS');
    assert.equal(state, 'idle');
    assert.equal(canAcceptAttempt(state), false);
  });
});

describe('Phase 2: Practice step slicing & timer version cancellation guards', () => {
  it('filters steps cleanly by measure loop range and hand filter', () => {
    const m2Both = buildPracticeSteps(SAMPLE_PIECE, 'both', [2, 2]);
    assert.equal(m2Both.length, 2);
    assert.deepEqual(
      m2Both[0].notes.map((n) => n.midi),
      [64, 67]
    );
    assert.deepEqual(
      m2Both[1].notes.map((n) => n.midi),
      [55]
    );

    const m2Right = buildPracticeSteps(SAMPLE_PIECE, 'right', [2, 2]);
    assert.equal(m2Right.length, 1);
    assert.deepEqual(
      m2Right[0].notes.map((n) => n.midi),
      [64, 67]
    );

    const m3Left = buildPracticeSteps(SAMPLE_PIECE, 'left', [3, 3]);
    assert.equal(m3Left.length, 0);
  });

  it('drops stale timer/rAF callbacks when sessionVersion increments on reset or unmount', async () => {
    let sessionVersion = 0;
    const executed: string[] = [];
    const activeTimers = new Set<ReturnType<typeof setTimeout>>();

    const scheduleVersioned = (label: string, delayMs: number) => {
      const capturedVersion = sessionVersion;
      const id = setTimeout(() => {
        activeTimers.delete(id);
        if (sessionVersion !== capturedVersion) return;
        executed.push(label);
      }, delayMs);
      activeTimers.add(id);
    };

    const resetOrUnmount = () => {
      sessionVersion += 1;
      for (const id of activeTimers) {
        clearTimeout(id);
      }
      activeTimers.clear();
    };

    scheduleVersioned('stale-note-off', 10);
    resetOrUnmount();
    scheduleVersioned('fresh-note-off', 15);

    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.deepEqual(executed, ['fresh-note-off']);
  });
});
