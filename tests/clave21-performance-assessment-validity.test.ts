import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFORMANCE_ASSESSMENT_POLICY,
  PERFORMANCE_EVALUATOR_VERSION,
  assessMusicalPerformance,
} from '../src/learning/performanceAssessment.ts';
import { summarizeSession } from '../src/engine/practiceEngine.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import type { NoteAttempt, NoteEvent, Piece } from '../src/types/music.ts';

describe('WP 21.6: Performance assessment validity, policy & edge cases', () => {
  it('declares an explicit audit policy covering all 8 performance dimensions and missing-data rules', () => {
    assert.equal(PERFORMANCE_ASSESSMENT_POLICY.length, 8);
    const ids = new Set(PERFORMANCE_ASSESSMENT_POLICY.map((p) => p.dimension));
    for (const dimId of [
      'pitch-accuracy',
      'rhythm-accuracy',
      'continuity',
      'bimanual-coordination',
      'tempo-stability',
      'dynamics',
      'pedal-behavior',
      'slip-recovery',
    ] as const) {
      assert.ok(ids.has(dimId), `Missing policy entry for ${dimId}`);
    }
    for (const entry of PERFORMANCE_ASSESSMENT_POLICY) {
      assert.ok(entry.inputSignals.length > 5);
      assert.ok(entry.normalization.length > 5);
      assert.ok(entry.weight > 0);
      assert.ok(entry.missingDataPolicy.length > 5);
    }
  });

  it('marks pitch-accuracy unavailable on attemptless pedaling tasks so clean pedaling scores 1.0 instead of 0.5', () => {
    const report = assessMusicalPerformance({
      expectedNotes: [
        { id: 'p1', midi: 60, startBeat: 0, durationBeats: 4, hand: 'right' },
      ],
      attempts: [],
      tempoBpm: 72,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      pedalingSummary: {
        cleanTransitionCount: 3,
        blurCount: 0,
        dryGapCount: 0,
        missedChangeCount: 0,
      },
      progressionLevel: 'P4',
    });

    const pitch = report.dimensions.find((d) => d.dimension === 'pitch-accuracy');
    const pedal = report.dimensions.find((d) => d.dimension === 'pedal-behavior');
    assert.equal(pitch?.availability, 'unavailable');
    assert.equal(pitch?.score, undefined);
    assert.equal(pedal?.availability, 'directly-measurable');
    assert.equal(pedal?.score, 1);
    assert.equal(report.overallScore, 1);

    // If all dimensions are unavailable (e.g., missingInput: true), overallScore stays cleanly defined at 0
    const allUnavailable = assessMusicalPerformance({
      expectedNotes: [],
      attempts: [],
      tempoBpm: 72,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      pedalingSummary: {
        cleanTransitionCount: 0,
        blurCount: 0,
        dryGapCount: 0,
        missedChangeCount: 1,
        missingInput: true,
      },
      progressionLevel: 'P4',
    });
    assert.equal(allUnavailable.overallScore, 0);
    assert.equal(allUnavailable.unavailableDimensionIds.length, 8);
  });

  it('detects misses inside multi-note simultaneous two-hand chords and handles held durations without false pause penalties', () => {
    // Two-note RH chord (C4 + E4) + LH (C3) on beat 0; whole note held 4 beats before beat 4
    const expected: NoteEvent[] = [
      { id: 'rh-c4', midi: 60, startBeat: 0, durationBeats: 4, hand: 'right' },
      { id: 'rh-e4', midi: 64, startBeat: 0, durationBeats: 4, hand: 'right' },
      { id: 'lh-c3', midi: 48, startBeat: 0, durationBeats: 4, hand: 'left' },
      { id: 'rh-g4', midi: 67, startBeat: 4, durationBeats: 2, hand: 'right' },
      { id: 'lh-g2', midi: 43, startBeat: 4, durationBeats: 2, hand: 'left' },
    ];

    // Learner hits E4, misses inner C4 on beat 0, then hits beat 4 cleanly after 4000ms (whole note at 60 BPM)
    const attempts: NoteAttempt[] = [
      { noteId: 'rh-c4', expectedMidi: 60, playedMidi: 61, judgment: 'miss', timingOffsetMs: 0, timestamp: 1000, inputSource: 'midi', velocity: 80 },
      { noteId: 'rh-e4', expectedMidi: 64, playedMidi: 64, judgment: 'perfect', timingOffsetMs: 5, timestamp: 1005, inputSource: 'midi', velocity: 80 },
      { noteId: 'lh-c3', expectedMidi: 48, playedMidi: 48, judgment: 'perfect', timingOffsetMs: 0, timestamp: 1002, inputSource: 'midi', velocity: 80 },
      { noteId: 'rh-g4', expectedMidi: 67, playedMidi: 67, judgment: 'perfect', timingOffsetMs: 8, timestamp: 5000, inputSource: 'midi', velocity: 80 },
      { noteId: 'lh-g2', expectedMidi: 43, playedMidi: 43, judgment: 'perfect', timingOffsetMs: 4, timestamp: 5002, inputSource: 'midi', velocity: 80 },
    ];

    const report = assessMusicalPerformance({
      expectedNotes: expected,
      attempts,
      tempoBpm: 60,
      timeSignature: [4, 4],
      practiceMode: 'flow',
      handAssignmentReliable: true,
    });

    const bimanual = report.dimensions.find((d) => d.dimension === 'bimanual-coordination');
    assert.equal(bimanual?.availability, 'directly-measurable');
    // Previously beatHandMap overwrote rh-c4 with rh-e4 and reported 0 simultaneous misses!
    assert.match(bimanual?.detail ?? '', /1 simultaneous two-hand beat had alignment slips/);
    assert.ok((bimanual?.score ?? 1) < 0.7);
    assert.equal(report.errorMetrics.pauseCount, 0);
  });

  it('guards against NaN timing offsets and overlapping/repeated notes deterministically', () => {
    const expected: NoteEvent[] = [
      { id: 'r1', midi: 60, startBeat: 0, durationBeats: 2, hand: 'right' },
      { id: 'r2', midi: 60, startBeat: 1, durationBeats: 1, hand: 'right' }, // overlapping repeated pitch
    ];
    const attempts: NoteAttempt[] = [
      { noteId: 'r1', expectedMidi: 60, playedMidi: 60, judgment: 'perfect', timingOffsetMs: Number.NaN, timestamp: 1000 },
      { noteId: 'r2', expectedMidi: 60, playedMidi: 60, judgment: 'perfect', timingOffsetMs: 25, timestamp: 1500 },
    ];

    const a = assessMusicalPerformance({
      expectedNotes: expected,
      attempts,
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
    });
    const b = assessMusicalPerformance({
      expectedNotes: expected,
      attempts,
      tempoBpm: 100,
      timeSignature: [4, 4],
      practiceMode: 'flow',
    });
    assert.equal(a.evaluatorVersion, PERFORMANCE_EVALUATOR_VERSION);
    assert.deepEqual(a, b);
    assert.equal(Number.isFinite(a.errorMetrics.meanSignedOffsetMs), true);
    assert.equal(Number.isFinite(a.errorMetrics.meanAbsOffsetMs), true);
    assert.equal(Number.isFinite(a.overallScore), true);
  });

  it('marks bimanual-coordination unavailable for unreviewed provisional MIDI pitch-60 hand assignments', () => {
    const provisionalPiece: Piece = {
      ...BUILTIN_REPERTOIRE[0],
      id: 'provisional-midi-piece',
      category: 'custom',
      notes: [
        {
          id: 'm1',
          midi: 55,
          startBeat: 0,
          durationBeats: 1,
          hand: 'left',
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        },
        {
          id: 'm2',
          midi: 64,
          startBeat: 0,
          durationBeats: 1,
          hand: 'right',
          handAssignmentSource: 'pitch-fallback',
          handAssignmentConfidence: 'low',
        },
      ],
    };

    const summary = summarizeSession({
      piece: provisionalPiece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: 80,
      attempts: [
        { noteId: 'm1', expectedMidi: 55, playedMidi: 55, judgment: 'perfect', timingOffsetMs: 0, timestamp: 1000 },
        { noteId: 'm2', expectedMidi: 64, playedMidi: 64, judgment: 'perfect', timingOffsetMs: 0, timestamp: 1005 },
      ],
      maxStreak: 2,
      durationSec: 10,
      weakNotes: {},
    });

    assert.equal(summary.performanceReport?.inputCapabilities.handAssignmentReliable, false);
    const bi = summary.performanceReport?.dimensions.find((d) => d.dimension === 'bimanual-coordination');
    assert.equal(bi?.availability, 'unavailable');
    assert.equal(bi?.score, undefined);
  });
});
