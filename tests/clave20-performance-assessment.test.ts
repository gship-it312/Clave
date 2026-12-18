import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFORMANCE_EVALUATOR_VERSION,
  assessMusicalPerformance,
} from '../src/learning/performanceAssessment.ts';
import type { NoteAttempt, NoteEvent } from '../src/types/music.ts';

const SAMPLE_EXPECTED: NoteEvent[] = [
  { id: 'n1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
  { id: 'n2', midi: 62, startBeat: 1, durationBeats: 1, hand: 'right' },
  { id: 'n3', midi: 64, startBeat: 2, durationBeats: 1, hand: 'right' },
  { id: 'n4', midi: 65, startBeat: 3, durationBeats: 1, hand: 'right' },
];

describe('WP-20A: Deterministic musical performance assessment', () => {
  it('produces identical reports for identical normalized inputs and evaluator version', () => {
    const attempts: NoteAttempt[] = [
      { noteId: 'n1', expectedMidi: 60, playedMidi: 60, judgment: 'perfect', timingOffsetMs: 12, timestamp: 1000, velocity: 82, inputSource: 'midi' },
      { noteId: 'n2', expectedMidi: 62, playedMidi: 62, judgment: 'late', timingOffsetMs: 95, timestamp: 1600, velocity: 78, inputSource: 'midi' },
      { noteId: 'n3', expectedMidi: 64, playedMidi: 64, judgment: 'perfect', timingOffsetMs: -20, timestamp: 2200, velocity: 85, inputSource: 'midi' },
      { noteId: 'n4', expectedMidi: 65, playedMidi: 65, judgment: 'perfect', timingOffsetMs: 5, timestamp: 2800, velocity: 80, inputSource: 'midi' },
    ];

    const reportA = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts,
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      inputSources: ['midi'],
    });
    const reportB = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts: attempts.map((a) => ({ ...a })),
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      inputSources: ['midi'],
    });

    assert.equal(reportA.evaluatorVersion, PERFORMANCE_EVALUATOR_VERSION);
    assert.deepEqual(reportA, reportB);
    assert.ok(reportA.summaryObservations.some((o) => o.includes('95 ms late')));
  });

  it('respects exact timing tolerance boundaries (just inside, exact, just outside)', () => {
    const makeAttempt = (id: string, midi: number, offsetMs: number, ts: number): NoteAttempt => ({
      noteId: id,
      expectedMidi: midi,
      playedMidi: midi,
      judgment: Math.abs(offsetMs) <= 65 ? 'perfect' : Math.abs(offsetMs) <= 320 ? (offsetMs < 0 ? 'early' : 'late') : 'miss',
      timingOffsetMs: offsetMs,
      timestamp: ts,
      inputSource: 'midi',
      velocity: 80,
    });

    const boundaryReport = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts: [
        makeAttempt('n1', 60, 64, 1000),  // just inside perfect window (65ms)
        makeAttempt('n2', 62, 65, 1600),  // exact boundary of perfect window (65ms)
        makeAttempt('n3', 64, 66, 2200),  // just outside perfect window -> late
        makeAttempt('n4', 65, 321, 2800), // just outside hit window (320ms) -> missed timing
      ],
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      tolerances: { perfectWindowMs: 65, hitWindowMs: 320 },
    });

    assert.equal(boundaryReport.errorMetrics.perfectTimingCount, 2);
    assert.equal(boundaryReport.errorMetrics.lateCount, 1);
    assert.equal(boundaryReport.errorMetrics.missedTimingCount, 1);
    assert.equal(boundaryReport.errorMetrics.correctPitchCount, 4);
  });

  it('strictly separates correct-pitch/wrong-timing from wrong-pitch/correct-timing, omissions, extra notes, and octave errors', () => {
    const rightPitchBadTiming = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts: [
        { noteId: 'n1', expectedMidi: 60, playedMidi: 60, judgment: 'late', timingOffsetMs: 140, timestamp: 1000 },
        { noteId: 'n2', expectedMidi: 62, playedMidi: 62, judgment: 'early', timingOffsetMs: -160, timestamp: 1600 },
        { noteId: 'n3', expectedMidi: 64, playedMidi: 64, judgment: 'late', timingOffsetMs: 180, timestamp: 2200 },
        { noteId: 'n4', expectedMidi: 65, playedMidi: 65, judgment: 'miss', timingOffsetMs: 340, timestamp: 2800 },
      ],
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
    });

    const wrongPitchGoodTiming = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts: [
        { noteId: 'n1', expectedMidi: 60, playedMidi: 61, judgment: 'miss', timingOffsetMs: 0, timestamp: 1000 }, // wrong pitch
        { noteId: 'n2', expectedMidi: 62, playedMidi: 74, judgment: 'miss', timingOffsetMs: 5, timestamp: 1600 }, // octave error
        { noteId: 'n3', expectedMidi: 64, playedMidi: null, judgment: 'miss', timingOffsetMs: 0, timestamp: 2200 }, // omission
        { noteId: 'flow-err-70-2500-1', expectedMidi: 65, playedMidi: 70, judgment: 'miss', timingOffsetMs: 10, timestamp: 2500 }, // extra note
      ],
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
    });

    const pitchA = rightPitchBadTiming.dimensions.find((d) => d.dimension === 'pitch-accuracy')?.score ?? 0;
    const rhythmA = rightPitchBadTiming.dimensions.find((d) => d.dimension === 'rhythm-accuracy')?.score ?? 0;
    assert.equal(pitchA, 1);
    assert.ok(rhythmA < 0.7);

    const pitchB = wrongPitchGoodTiming.dimensions.find((d) => d.dimension === 'pitch-accuracy')?.score ?? 1;
    assert.ok(pitchB < 0.3);
    assert.equal(wrongPitchGoodTiming.errorMetrics.wrongPitchCount, 1);
    assert.equal(wrongPitchGoodTiming.errorMetrics.wrongOctaveCount, 1);
    assert.ok(wrongPitchGoodTiming.errorMetrics.omissionCount >= 1);
    assert.equal(wrongPitchGoodTiming.errorMetrics.extraNoteCount, 1);
  });

  it('never turns unavailable velocity (QWERTY/touch) or missing pedal hardware into a failing score', () => {
    const report = assessMusicalPerformance({
      expectedNotes: SAMPLE_EXPECTED,
      attempts: SAMPLE_EXPECTED.map((n, i) => ({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        judgment: 'perfect',
        timingOffsetMs: 0,
        timestamp: 1000 + i * 500,
        velocity: 88,
        inputSource: 'qwerty',
      })),
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      inputSources: ['qwerty'],
      dynamicObjective: { minVelocity: 40, maxVelocity: 80, label: 'Mezzo-piano phrasing' },
      sustainWindows: [
        {
          measureIndex: 0,
          attackBeat: 0,
          releaseWindowStartBeat: 3.5,
          releaseWindowEndBeat: 4.1,
          catchWindowStartBeat: 0.1,
          catchWindowEndBeat: 0.6,
        },
      ],
      pedalingSummary: {
        cleanTransitionCount: 0,
        blurCount: 0,
        dryGapCount: 0,
        missedChangeCount: 1,
        missingInput: true,
      },
    });

    const dynDim = report.dimensions.find((d) => d.dimension === 'dynamics');
    const pedDim = report.dimensions.find((d) => d.dimension === 'pedal-behavior');
    assert.equal(dynDim?.availability, 'unavailable');
    assert.equal(dynDim?.passed, true);
    assert.equal(dynDim?.score, undefined);
    assert.equal(pedDim?.availability, 'unavailable');
    assert.equal(pedDim?.passed, true);
    assert.equal(pedDim?.score, undefined);
    assert.ok(report.unavailableDimensionIds.includes('dynamics'));
    assert.ok(report.unavailableDimensionIds.includes('pedal-behavior'));
  });
});
