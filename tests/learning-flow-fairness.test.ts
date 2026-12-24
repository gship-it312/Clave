import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_FLOW_HIT_WINDOW_MS,
  DEFAULT_PERFECT_WINDOW_MS,
  evaluateFlowNoteInput,
  getFlowCompletionBeat,
  summarizeSession,
} from '../src/engine/practiceEngine.ts';
import type { NoteAttempt, Piece } from '../src/types/music.ts';

const TWO_HAND_TWO_BAR_PIECE: Piece = {
  id: 'flow-fairness-piece',
  title: 'Flow Fairness Study',
  composer: 'Test',
  difficulty: 'Foundational',
  keySignature: 'C Major',
  sharpsOrFlats: 0,
  timeSignature: [4, 4],
  defaultTempo: 120,
  totalBeats: 8,
  defaultHand: 'both',
  category: 'etude',
  description: 'Two-hand two-bar fixture to verify Flow Mode fairness.',
  notes: [
    // Bar 1 (beats 0..3)
    { id: 'rh-0', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'lh-0', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', velocity: 72 },
    { id: 'rh-1', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'rh-2', midi: 67, startBeat: 2, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'lh-2', midi: 55, startBeat: 2, durationBeats: 2, hand: 'left', velocity: 72 },
    { id: 'rh-3', midi: 72, startBeat: 3.75, durationBeats: 0.25, hand: 'right', velocity: 80 },
    // Bar 2 (beats 4..7)
    { id: 'rh-4', midi: 72, startBeat: 4, durationBeats: 1, hand: 'right', velocity: 80 },
    { id: 'lh-4', midi: 48, startBeat: 4, durationBeats: 4, hand: 'left', velocity: 72 },
    { id: 'rh-7', midi: 60, startBeat: 7.5, durationBeats: 0.5, hand: 'right', velocity: 80 },
  ],
};

function makePerfectAttempts(notes: Piece['notes'], tempoBpm: number): NoteAttempt[] {
  const msPerBeat = 60000 / tempoBpm;
  return notes.map((n, i) => ({
    noteId: n.id,
    expectedMidi: n.midi,
    playedMidi: n.midi,
    judgment: 'perfect',
    timingOffsetMs: i % 2 === 0 ? 0 : 12,
    timestamp: 10_000 + Math.round(n.startBeat * msPerBeat),
    velocity: 80,
    inputSource: 'midi',
  }));
}

describe('Flow Mode Fairness Audit & Fixes', () => {
  it('never cuts off the final note late-hit window at fast tempos', () => {
    // At 60 BPM (1000 ms/beat), 320 ms = 0.32 beats -> note at 7.5 ends window at 7.87 < baseline 8.5
    assert.equal(
      getFlowCompletionBeat({ lastNoteStartBeat: 7.5, maxBeat: 8, tempoBpm: 60 }),
      8.5
    );

    // At 120 BPM (500 ms/beat), 320 ms = 0.64 beats -> note at 3.75 (bar 1 loop, maxBeat=4) needs 3.75 + 0.64 + 0.05 = 4.44 (<= 4.5)
    // Note at 3.9 needs 3.9 + 0.64 + 0.05 = 4.59 > 4.5!
    const bar1Late120 = getFlowCompletionBeat({ lastNoteStartBeat: 3.9, maxBeat: 4, tempoBpm: 120 });
    assert.ok(bar1Late120 >= 3.9 + DEFAULT_FLOW_HIT_WINDOW_MS / 500);

    // At 160 BPM (375 ms/beat), 320 ms = 0.853 beats -> note at 7.5 needs >= 8.353; note at 7.75 needs >= 8.603 > 8.5
    const fast160 = getFlowCompletionBeat({ lastNoteStartBeat: 7.75, maxBeat: 8, tempoBpm: 160 });
    assert.ok(fast160 > 8.5);
    assert.ok(fast160 >= 7.75 + DEFAULT_FLOW_HIT_WINDOW_MS / (60000 / 160));
  });

  it('does not penalize single-hand practice for unpracticed notes in the other hand', () => {
    const rhNotes = TWO_HAND_TWO_BAR_PIECE.notes.filter((n) => n.hand === 'right');
    const summary = summarizeSession({
      piece: TWO_HAND_TWO_BAR_PIECE,
      mode: 'flow',
      handFilter: 'right',
      tempoBpm: 120,
      attempts: makePerfectAttempts(rhNotes, 120),
      maxStreak: rhNotes.length,
      durationSec: 4,
      weakNotes: {},
    });

    assert.equal(summary.accuracyPct, 100);
    assert.equal(summary.missCount, 0);
    assert.ok(summary.performanceReport);
    assert.equal(summary.performanceReport.errorMetrics.omissionCount, 0);
    assert.equal(summary.performanceReport.errorMetrics.missedTimingCount, 0);
    assert.equal(
      summary.performanceReport.dimensions.find((d) => d.dimension === 'pitch-accuracy')?.score,
      1
    );
    assert.equal(
      summary.performanceReport.dimensions.find((d) => d.dimension === 'rhythm-accuracy')?.score,
      1
    );
    assert.equal(
      summary.performanceReport.dimensions.find((d) => d.dimension === 'continuity')?.score,
      1
    );
    assert.ok(summary.performanceReport.overallScore >= 0.99);
  });

  it('does not penalize A-B loop practice for notes outside the active loop range', () => {
    const bar1Notes = TWO_HAND_TWO_BAR_PIECE.notes.filter((n) => n.startBeat >= 0 && n.startBeat < 4);
    const summary = summarizeSession({
      piece: TWO_HAND_TWO_BAR_PIECE,
      mode: 'flow',
      handFilter: 'both',
      loopRange: [1, 1],
      tempoBpm: 120,
      attempts: makePerfectAttempts(bar1Notes, 120),
      maxStreak: bar1Notes.length,
      durationSec: 2,
      weakNotes: {},
    });

    assert.equal(summary.accuracyPct, 100);
    assert.equal(summary.missCount, 0);
    assert.ok(summary.performanceReport);
    assert.equal(summary.performanceReport.errorMetrics.omissionCount, 0);
    assert.equal(summary.performanceReport.errorMetrics.missedTimingCount, 0);
    assert.ok(summary.performanceReport.overallScore >= 0.99);
  });

  it('keeps early and late timing judgment boundaries strictly symmetric', () => {
    const tempoBpm = 120; // 500 ms/beat
    const msPerBeat = 60000 / tempoBpm;

    for (const offsetMs of [-DEFAULT_PERFECT_WINDOW_MS, 0, DEFAULT_PERFECT_WINDOW_MS]) {
      const res = evaluateFlowNoteInput({
        notes: TWO_HAND_TWO_BAR_PIECE.notes,
        handFilter: 'right',
        minBeat: 0,
        maxBeat: 8,
        judgments: {},
        recordedNoteIds: new Set(),
        playedMidi: 64,
        nowBeat: 1 + offsetMs / msPerBeat,
        tempoBpm,
        timestampMs: 2000,
        attemptSeq: 1,
      });
      assert.equal(res.outcome, 'hit');
      assert.equal(res.judgment, 'perfect');
    }

    const justEarly = evaluateFlowNoteInput({
      notes: TWO_HAND_TWO_BAR_PIECE.notes,
      handFilter: 'right',
      minBeat: 0,
      maxBeat: 8,
      judgments: {},
      recordedNoteIds: new Set(),
      playedMidi: 64,
      nowBeat: 1 - (DEFAULT_PERFECT_WINDOW_MS + 1) / msPerBeat,
      tempoBpm,
      timestampMs: 2000,
      attemptSeq: 2,
    });
    const justLate = evaluateFlowNoteInput({
      notes: TWO_HAND_TWO_BAR_PIECE.notes,
      handFilter: 'right',
      minBeat: 0,
      maxBeat: 8,
      judgments: {},
      recordedNoteIds: new Set(),
      playedMidi: 64,
      nowBeat: 1 + (DEFAULT_PERFECT_WINDOW_MS + 1) / msPerBeat,
      tempoBpm,
      timestampMs: 2000,
      attemptSeq: 3,
    });
    assert.equal(justEarly.judgment, 'early');
    assert.equal(justLate.judgment, 'late');
  });

  it('keeps Flow playback and session hooks wired to fair completion, loop scoping, and demo beat restoration', () => {
    const playbackSrc = fs.readFileSync('src/hooks/usePracticePlayback.ts', 'utf8');
    const sessionSrc = fs.readFileSync('src/hooks/usePracticeSession.ts', 'utf8');

    assert.match(playbackSrc, /getFlowCompletionBeat\(/);
    assert.match(playbackSrc, /savedFlowBeatRef/);
    assert.match(sessionSrc, /loopRange:\s*activeLoopRange/);
    assert.match(sessionSrc, /isDuplicateNoteOnEvent\(lastNoteOnByMidiRef\.current,\s*midi,\s*inputNowMs\)/);
  });
});
