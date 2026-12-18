import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTimeline,
  getBeatAt,
  getBeatRangeForLoop,
  getMetronomeTick,
  getMsPerBeat,
  getMusicalPosition,
  pauseTimeline,
  seekTimeline,
  setTimelineTempo,
  startOrResumeTimeline,
} from '../src/engine/timingEngine.ts';
import {
  collectMissedFlowNotes,
  evaluateFlowNoteInput,
} from '../src/engine/practiceEngine.ts';
import type { NoteEvent } from '../src/types/music.ts';

describe('Phase 5: Monotonic musical timeline, tempo changes, pause/resume & frame-rate independence', () => {
  it('computes identical beats at any timestamp regardless of rAF frame rate', () => {
    // 120 BPM = 2 beats/sec = 500 ms/beat
    const tl = createTimeline(0, 120, true, 1000);

    // At 120Hz (frames every ~8.33ms), 60Hz (~16.67ms), or throttled 10Hz (100ms),
    // elapsed musical beat at t=3750ms must be exact: (3750 - 1000) / 500 = 5.5 beats.
    assert.equal(getMsPerBeat(120), 500);
    assert.equal(getBeatAt(tl, 3750), 5.5);
    assert.equal(getBeatAt(tl, 1000), 0);

    // Same timestamp queried after slow frame vs fast frame produces identical scoring offset
    const note: NoteEvent = {
      id: 'n1',
      midi: 60,
      startBeat: 4.0,
      durationBeats: 1,
      hand: 'right',
    };
    const inputTimeMs = 3025; // exact beat = (3025 - 1000) / 500 = 4.05 -> +25ms
    const fastFrameBeat = getBeatAt(tl, inputTimeMs);
    const slowFrameBeat = getBeatAt(tl, inputTimeMs);

    const resFast = evaluateFlowNoteInput({
      notes: [note],
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 8,
      judgments: {},
      recordedNoteIds: new Set(),
      playedMidi: 60,
      nowBeat: fastFrameBeat,
      tempoBpm: tl.tempoBpm,
      timestampMs: 5000,
      attemptSeq: 1,
    });
    const resSlow = evaluateFlowNoteInput({
      notes: [note],
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 8,
      judgments: {},
      recordedNoteIds: new Set(),
      playedMidi: 60,
      nowBeat: slowFrameBeat,
      tempoBpm: tl.tempoBpm,
      timestampMs: 5000,
      attemptSeq: 1,
    });

    assert.equal(resFast.judgment, 'perfect');
    assert.equal(resFast.offsetMs, 25);
    assert.equal(resSlow.offsetMs, resFast.offsetMs);
  });

  it('preserves beat continuity across mid-playback tempo changes, pause/resume, and seeks', () => {
    // Start at beat 0, 120 BPM (500ms/beat) at t=1000
    let tl = createTimeline(0, 120, true, 1000);
    assert.equal(getBeatAt(tl, 2000), 2.0);

    // Change tempo to 60 BPM (1000ms/beat) at t=2000 -> beat remains exactly 2.0
    tl = setTimelineTempo(tl, 60, 2000);
    assert.equal(getBeatAt(tl, 2000), 2.0);
    // After 1500ms at 60 BPM -> beat 3.5
    assert.equal(getBeatAt(tl, 3500), 3.5);

    // Pause while tab goes hidden at t=3500; resume 10 seconds later at t=13500
    tl = pauseTimeline(tl, 3500);
    assert.equal(getBeatAt(tl, 13500), 3.5); // frozen during hidden tab / pause!

    tl = startOrResumeTimeline(tl, 13500);
    assert.equal(getBeatAt(tl, 13500), 3.5);
    assert.equal(getBeatAt(tl, 14500), 4.5);

    // Seek to beat 8.0 while paused
    tl = pauseTimeline(seekTimeline(tl, 8.0, 15000), 15000);
    assert.equal(getBeatAt(tl, 16000), 8.0);
  });

  it('computes measure, subdivision, loop range, and metronome downbeats across 4/4, 3/4, and 3/8', () => {
    // 4/4 loop bars 2..3 -> beats 4..12
    assert.deepEqual(getBeatRangeForLoop([4, 4], 16, [2, 3]), {
      beatsPerMeasure: 4,
      minBeat: 4,
      maxBeat: 12,
    });

    // 3/8 -> 1.5 quarter-note beats per measure, beat unit = 0.5 quarter notes
    const pos38 = getMusicalPosition(1.5, [3, 8], 2);
    assert.equal(pos38.measure, 2);
    assert.equal(pos38.beatsPerMeasure, 1.5);

    const t0 = getMetronomeTick(0.0, [3, 8]);
    assert.equal(t0.tickIndex, 0);
    assert.equal(t0.isDownbeat, true);

    const t1 = getMetronomeTick(0.5, [3, 8]);
    assert.equal(t1.tickIndex, 1);
    assert.equal(t1.isDownbeat, false);

    const t3 = getMetronomeTick(1.5, [3, 8]);
    assert.equal(t3.tickIndex, 3);
    assert.equal(t3.isDownbeat, true);

    // 3/4 downbeats at ticks 0, 3, 6
    assert.equal(getMetronomeTick(2.9, [3, 4]).isDownbeat, false);
    assert.equal(getMetronomeTick(3.0, [3, 4]).isDownbeat, true);
  });

  it('enforces exact early/perfect/late boundaries (-65ms/+65ms) and >320ms miss deadlines', () => {
    // At 60 BPM, 1 beat = 1000ms -> 1ms = 0.001 beat
    const note: NoteEvent = {
      id: 'thresh-note',
      midi: 64,
      startBeat: 2.0,
      durationBeats: 1,
      hand: 'right',
    };

    const checkOffset = (beat: number) =>
      evaluateFlowNoteInput({
        notes: [note],
        handFilter: 'both',
        minBeat: 0,
        maxBeat: 4,
        judgments: {},
        recordedNoteIds: new Set(),
        playedMidi: 64,
        nowBeat: beat,
        tempoBpm: 60,
        timestampMs: 1000,
        attemptSeq: 1,
      });

    assert.equal(checkOffset(1.934).judgment, 'early'); // -66ms
    assert.equal(checkOffset(1.935).judgment, 'perfect'); // -65ms
    assert.equal(checkOffset(2.065).judgment, 'perfect'); // +65ms
    assert.equal(checkOffset(2.066).judgment, 'late'); // +66ms
    assert.equal(checkOffset(2.320).outcome, 'hit'); // +320ms still within window
    assert.equal(checkOffset(2.321).outcome, 'wrong'); // +321ms outside window

    const notMissedYet = collectMissedFlowNotes({
      notes: [note],
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      nowBeat: 2.319,
      tempoBpm: 60,
      judgments: {},
      recordedNoteIds: new Set(),
      timestampMs: 3000,
    });
    assert.equal(notMissedYet.missedNotes.length, 0);

    const missedAfterDeadline = collectMissedFlowNotes({
      notes: [note],
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      nowBeat: 2.321,
      tempoBpm: 60,
      judgments: {},
      recordedNoteIds: new Set(),
      timestampMs: 3321,
    });
    assert.equal(missedAfterDeadline.missedNotes.length, 1);
  });
});
