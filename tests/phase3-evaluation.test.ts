import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPracticeSteps,
  collectMissedFlowNotes,
  computeAccuracyPct,
  evaluateFlowNoteInput,
  evaluateWaitStepInput,
  isDuplicateNoteOnEvent,
  summarizeSession,
} from '../src/engine/practiceEngine.ts';
import type { NoteAttempt, NoteJudgment, Piece } from '../src/types/music.ts';

const EVALUATION_PIECE: Piece = {
  id: 'phase3-eval-piece',
  title: 'Phase 3 Evaluation Study',
  composer: 'Clave',
  category: 'etude',
  difficulty: 'Foundational',
  keySignature: 'C Major',
  sharpsOrFlats: 0,
  timeSignature: [4, 4],
  defaultTempo: 120, // 500 ms per beat
  totalBeats: 8,
  description: 'Single notes, repeated notes, and a C major triad.',
  notes: [
    // Beat 0: single C4
    { id: 'n-single-c4', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
    // Beat 1: repeated C4 at a new musical position
    { id: 'n-repeat-c4', midi: 60, startBeat: 1, durationBeats: 1, hand: 'right', finger: 1 },
    // Beat 2: C major chord (C4 + E4 + G4)
    { id: 'n-chord-c4', midi: 60, startBeat: 2, durationBeats: 2, hand: 'right', finger: 1 },
    { id: 'n-chord-e4', midi: 64, startBeat: 2, durationBeats: 2, hand: 'right', finger: 3 },
    { id: 'n-chord-g4', midi: 67, startBeat: 2, durationBeats: 2, hand: 'right', finger: 5 },
    // Beat 4 (Measure 2): LH G3 outside single-measure loop [1, 1]
    { id: 'n-m2-lh-g3', midi: 55, startBeat: 4, durationBeats: 2, hand: 'left', finger: 1 },
  ],
};

describe('Phase 3: Wait Mode single notes, repeated notes, chords & out-of-order input', () => {
  it('treats repeated notes at different beats as separate steps and evaluates out-of-order chords once per note', () => {
    const steps = buildPracticeSteps(EVALUATION_PIECE, 'right', null);
    assert.equal(steps.length, 3);
    assert.equal(steps[0].notes.length, 1);
    assert.equal(steps[1].notes.length, 1);
    assert.equal(steps[2].notes.length, 3);

    const recorded = new Set<string>();
    const attempts: NoteAttempt[] = [];
    let streak = 0;

    // Step 0: Beat 0 C4
    const s0 = evaluateWaitStepInput({
      step: steps[0],
      playedMidi: 60,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: new Set(),
      recordedNoteIds: recorded,
      timestampMs: 1000,
      attemptSeq: 1,
    });
    assert.equal(s0.outcome, 'matched');
    assert.equal(s0.stepCompleted, true);
    assert.equal(s0.newAttempts.length, 1);
    s0.newAttempts.forEach((a) => {
      recorded.add(a.noteId);
      attempts.push(a);
    });
    streak += s0.streakDelta;

    // Step 1: Beat 1 repeated C4
    const s1 = evaluateWaitStepInput({
      step: steps[1],
      playedMidi: 60,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: new Set(),
      recordedNoteIds: recorded,
      timestampMs: 1500,
      attemptSeq: 2,
    });
    assert.equal(s1.outcome, 'matched');
    assert.equal(s1.stepCompleted, true);
    assert.equal(s1.newAttempts[0].noteId, 'n-repeat-c4');
    s1.newAttempts.forEach((a) => {
      recorded.add(a.noteId);
      attempts.push(a);
    });
    streak += s1.streakDelta;

    // Step 2: Beat 2 chord played out of order (G4 -> C4 -> E4)
    const chordSatisfied = new Set<string>();
    const c1 = evaluateWaitStepInput({
      step: steps[2],
      playedMidi: 67, // G4 first
      activeHeldMidis: new Set(),
      satisfiedNoteIds: chordSatisfied,
      recordedNoteIds: recorded,
      timestampMs: 2000,
      attemptSeq: 3,
    });
    assert.equal(c1.outcome, 'matched');
    assert.equal(c1.stepCompleted, false); // must NOT complete chord after 1 note
    c1.newlySatisfiedNotes.forEach((n) => chordSatisfied.add(n.id));
    c1.newAttempts.forEach((a) => {
      recorded.add(a.noteId);
      attempts.push(a);
    });
    streak += c1.streakDelta;

    // Re-pressing already-satisfied G4 before finishing chord must NOT penalize or break streak
    const cRePress = evaluateWaitStepInput({
      step: steps[2],
      playedMidi: 67,
      activeHeldMidis: new Set([67]),
      satisfiedNoteIds: chordSatisfied,
      recordedNoteIds: recorded,
      timestampMs: 2060,
      attemptSeq: 4,
    });
    assert.equal(cRePress.outcome, 'already_satisfied');
    assert.equal(cRePress.newAttempts.length, 0);
    assert.equal(cRePress.resetStreak, false);
    assert.equal(cRePress.stepCompleted, false);

    // Hold C4 while pressing E4 simultaneously -> both remaining chord notes recorded & counted
    const c23 = evaluateWaitStepInput({
      step: steps[2],
      playedMidi: 64,
      activeHeldMidis: new Set([60, 67]),
      satisfiedNoteIds: chordSatisfied,
      recordedNoteIds: recorded,
      timestampMs: 2120,
      attemptSeq: 5,
    });
    assert.equal(c23.outcome, 'matched');
    assert.equal(c23.stepCompleted, true);
    assert.equal(c23.newlySatisfiedNotes.length, 2);
    assert.equal(c23.newAttempts.length, 2);
    c23.newAttempts.forEach((a) => {
      recorded.add(a.noteId);
      attempts.push(a);
    });
    streak += c23.streakDelta;

    assert.equal(streak, 5);
    assert.equal(attempts.length, 5);
    assert.equal(computeAccuracyPct(attempts, 100), 100);
  });

  it('prevents double-counting a chord note if released and re-pressed before chord completion', () => {
    const steps = buildPracticeSteps(EVALUATION_PIECE, 'right', null);
    const chordStep = steps[2];
    const recorded = new Set<string>();
    const satisfied = new Set<string>();

    // Press C4 -> recorded once
    const first = evaluateWaitStepInput({
      step: chordStep,
      playedMidi: 60,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: satisfied,
      recordedNoteIds: recorded,
      timestampMs: 1000,
      attemptSeq: 1,
    });
    assert.equal(first.newAttempts.length, 1);
    first.newAttempts.forEach((a) => recorded.add(a.noteId));

    // Simulate partial chord timeout clearing `satisfied` (user released C4 too early)
    satisfied.clear();

    // User re-presses C4 + holds it while pressing E4 and G4 -> C4 must NOT produce a 2nd attempt
    const replayC4 = evaluateWaitStepInput({
      step: chordStep,
      playedMidi: 60,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: satisfied,
      recordedNoteIds: recorded,
      timestampMs: 1450,
      attemptSeq: 2,
    });
    assert.equal(replayC4.outcome, 'matched');
    assert.equal(replayC4.newlySatisfiedNotes.length, 1);
    assert.equal(replayC4.newAttempts.length, 0);
    assert.equal(replayC4.streakDelta, 0);
  });

  it('penalizes wrong keys consistently between live accuracy and summarizeSession', () => {
    const steps = buildPracticeSteps(EVALUATION_PIECE, 'right', null);
    const recorded = new Set<string>();
    const attempts: NoteAttempt[] = [];

    // Wrong note F#4 (66) on Step 0 (expects C4=60)
    const wrong = evaluateWaitStepInput({
      step: steps[0],
      playedMidi: 66,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: new Set(),
      recordedNoteIds: recorded,
      timestampMs: 1000,
      attemptSeq: 1,
    });
    assert.equal(wrong.outcome, 'wrong');
    assert.equal(wrong.resetStreak, true);
    assert.equal(wrong.newAttempts.length, 1);
    attempts.push(...wrong.newAttempts);

    // Correct note C4 (60) on Step 0
    const right = evaluateWaitStepInput({
      step: steps[0],
      playedMidi: 60,
      activeHeldMidis: new Set(),
      satisfiedNoteIds: new Set(),
      recordedNoteIds: recorded,
      timestampMs: 1200,
      attemptSeq: 2,
    });
    attempts.push(...right.newAttempts);

    const liveAcc = computeAccuracyPct(attempts, 100);
    const summary = summarizeSession({
      piece: EVALUATION_PIECE,
      mode: 'wait',
      handFilter: 'right',
      tempoBpm: 120,
      attempts,
      maxStreak: 1,
      durationSec: 2,
      weakNotes: { 60: 1 },
    });

    assert.equal(liveAcc, 50);
    assert.equal(summary.accuracyPct, liveAcc);
    assert.equal(summary.perfectCount, 1);
    assert.equal(summary.missCount, 1);
  });
});

describe('Phase 3: Duplicate MIDI deduplication & Flow Mode timing/misses/extra notes', () => {
  it('suppresses duplicate NoteOn events within the 25ms bounce window while allowing fast repeats outside it', () => {
    const lastMap = new Map<number, number>();
    assert.equal(isDuplicateNoteOnEvent(lastMap, 60, 1000), false);
    lastMap.set(60, 1000);

    // Same-tick or 12ms hardware bounce -> suppressed
    assert.equal(isDuplicateNoteOnEvent(lastMap, 60, 1000), true);
    assert.equal(isDuplicateNoteOnEvent(lastMap, 60, 1012), true);
    assert.equal(isDuplicateNoteOnEvent(lastMap, 60, 1025), true);

    // Distinct pitch at same timestamp -> allowed
    assert.equal(isDuplicateNoteOnEvent(lastMap, 64, 1000), false);

    // Intentional repeated C4 outside 25ms window -> allowed
    assert.equal(isDuplicateNoteOnEvent(lastMap, 60, 1040), false);
  });

  it('scores Flow Mode perfect/early/late/extra notes and respects A-B loop scope for hits and misses', () => {
    const judgments: Record<string, NoteJudgment> = {};
    const recorded = new Set<string>();
    const attempts: NoteAttempt[] = [];

    // At 120 BPM, 1 beat = 500ms. Practice scope = measure 1 (beats 0..4).
    // Hit beat 0 C4 slightly early (-100ms -> beat -0.2) -> early
    const earlyHit = evaluateFlowNoteInput({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      judgments,
      recordedNoteIds: recorded,
      playedMidi: 60,
      nowBeat: -0.2,
      tempoBpm: 120,
      timestampMs: 900,
      attemptSeq: 1,
    });
    assert.equal(earlyHit.outcome, 'hit');
    assert.equal(earlyHit.judgment, 'early');
    assert.equal(earlyHit.targetNote?.id, 'n-single-c4');
    judgments[earlyHit.targetNote!.id] = earlyHit.judgment;
    recorded.add(earlyHit.targetNote!.id);
    attempts.push(earlyHit.attempt);

    // Hit beat 1 repeated C4 on beat (+20ms -> beat 1.04) -> perfect
    const repeatHit = evaluateFlowNoteInput({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      judgments,
      recordedNoteIds: recorded,
      playedMidi: 60,
      nowBeat: 1.04,
      tempoBpm: 120,
      timestampMs: 1520,
      attemptSeq: 2,
    });
    assert.equal(repeatHit.outcome, 'hit');
    assert.equal(repeatHit.judgment, 'perfect');
    assert.equal(repeatHit.targetNote?.id, 'n-repeat-c4');
    judgments[repeatHit.targetNote!.id] = repeatHit.judgment;
    recorded.add(repeatHit.targetNote!.id);
    attempts.push(repeatHit.attempt);

    // Extra wrong note F#4 at beat 1.2 -> logged as miss attempt
    const extraWrong = evaluateFlowNoteInput({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      judgments,
      recordedNoteIds: recorded,
      playedMidi: 66,
      nowBeat: 1.2,
      tempoBpm: 120,
      timestampMs: 1600,
      attemptSeq: 3,
    });
    assert.equal(extraWrong.outcome, 'wrong');
    assert.equal(extraWrong.attempt.judgment, 'miss');
    attempts.push(extraWrong.attempt);

    // G3 at beat 4.0 belongs to Measure 2; playing G3 at beat 3.9 must NOT match outside [0, 4) loop
    const outOfLoopHit = evaluateFlowNoteInput({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      judgments,
      recordedNoteIds: recorded,
      playedMidi: 55,
      nowBeat: 3.9,
      tempoBpm: 120,
      timestampMs: 2950,
      attemptSeq: 4,
    });
    assert.equal(outOfLoopHit.outcome, 'wrong');

    // Play only E4 (+100ms late) on the beat 2 chord, skipping C4 & G4
    const chordLateE4 = evaluateFlowNoteInput({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      judgments,
      recordedNoteIds: recorded,
      playedMidi: 64,
      nowBeat: 2.2,
      tempoBpm: 120,
      timestampMs: 2100,
      attemptSeq: 5,
    });
    assert.equal(chordLateE4.outcome, 'hit');
    assert.equal(chordLateE4.judgment, 'late');
    judgments[chordLateE4.targetNote!.id] = chordLateE4.judgment;
    recorded.add(chordLateE4.targetNote!.id);
    attempts.push(chordLateE4.attempt);

    // Advance playhead past beat 2 + 320ms (= 2.64) -> C4 and G4 from beat 2 must be missed once
    const firstMissSweep = collectMissedFlowNotes({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      nowBeat: 2.8,
      tempoBpm: 120,
      judgments,
      recordedNoteIds: recorded,
      timestampMs: 2400,
    });
    assert.deepEqual(
      firstMissSweep.missedNotes.map((n) => n.id),
      ['n-chord-c4', 'n-chord-g4']
    );
    firstMissSweep.missedNotes.forEach((n, i) => {
      judgments[n.id] = 'miss';
      recorded.add(n.id);
      attempts.push(firstMissSweep.missAttempts[i]);
    });

    // Second sweep at beat 5.0 must NOT re-miss beat 2 notes and must NOT miss beat 4 outside loop [0, 4)
    const secondMissSweep = collectMissedFlowNotes({
      notes: EVALUATION_PIECE.notes,
      handFilter: 'both',
      minBeat: 0,
      maxBeat: 4,
      nowBeat: 5.0,
      tempoBpm: 120,
      judgments,
      recordedNoteIds: recorded,
      timestampMs: 3500,
    });
    assert.equal(secondMissSweep.missedNotes.length, 0);

    // Live accuracy and summarizeSession must agree 100%
    const summary = summarizeSession({
      piece: EVALUATION_PIECE,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: 120,
      attempts,
      maxStreak: 2,
      durationSec: 4,
      weakNotes: { 60: 1, 67: 1 },
    });
    assert.equal(computeAccuracyPct(attempts, 100), summary.accuracyPct);
  });
});
