import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { SightReadingExerciseView } from '../src/components/SightReadingExerciseView.tsx';
import { buildPracticeSteps } from '../src/engine/practiceEngine.ts';
import {
  evaluateSightReadingPerformance,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { ExerciseGeneratorConfig } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  SIGHT_READING_GENERATOR_ID,
  createDefaultGeneratorConfig,
  sightReadingExerciseGenerator,
} from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  getEnabledExerciseTypesForSkill,
  getSkillCapability,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import { NoteAttempt } from '../src/types/music.ts';

function makeSightReadingConfig(
  overrides: Omit<Partial<ExerciseGeneratorConfig>, 'constraints'> & {
    constraints?: Partial<ExerciseGeneratorConfig['constraints']>;
  } = {}
): ExerciseGeneratorConfig {
  const base = createDefaultGeneratorConfig({
    skillId: 'sight-reading-elementary',
    seed: overrides.seed ?? 101,
    difficulty: overrides.difficulty ?? 2,
  })!;
  return {
    ...base,
    ...overrides,
    constraints: {
      ...base.constraints,
      ...(overrides.constraints ?? {}),
    },
  };
}

describe('Phase 10 WP 10.5: Elementary Sight-Reading Foundations & Single-Dimension Progression', () => {
  test('capability matrix enables sight-reading-elementary backed by sight-reading-v1 and config rejects invalid staff/hand pairs', () => {
    const cap = getSkillCapability('sight-reading-elementary');
    assert.ok(cap);
    assert.equal(cap.capabilityState, 'enabled');
    assert.deepEqual(cap.generatorIds, [SIGHT_READING_GENERATOR_ID]);
    assert.equal(cap.evaluatorSupported, true);
    assert.equal(isSkillEnabledForLearning('sight-reading-elementary'), true);
    assert.deepEqual(getEnabledExerciseTypesForSkill('sight-reading-elementary'), [
      'simple-sight-reading',
    ]);

    // First release rejects grand staff / both hands / mismatched clef-hand
    const grandRejected = defaultExerciseRegistry.generate(
      makeSightReadingConfig({
        constraints: { clef: 'grand', hand: 'both', minMidi: 48, maxMidi: 72 },
      })
    );
    assert.equal(grandRejected.ok, false);

    const mismatchedHand = defaultExerciseRegistry.generate(
      makeSightReadingConfig({
        constraints: { clef: 'treble', hand: 'left', minMidi: 60, maxMidi: 72 },
      })
    );
    assert.equal(mismatchedHand.ok, false);

    const accidentalConflict = defaultExerciseRegistry.generate(
      makeSightReadingConfig({
        constraints: { allowAccidentals: false, scaleKeyId: 'g-major' },
      })
    );
    assert.equal(accidentalConflict.ok, false);
  });

  test('determinism and explicit single-dimension progressive difficulty across stages 1 to 4', () => {
    const cfgA = makeSightReadingConfig({ difficulty: 2, seed: 2026 });
    const genA = defaultExerciseRegistry.generate(cfgA, 1_700_000_000_000);
    const genB = defaultExerciseRegistry.generate(cfgA, 1_700_000_000_000);
    assert.deepEqual(genA, genB);

    let sawBassFiveFinger = false;
    let sawGentleSkips = false;
    let sawPositionShift = false;
    let sawRhythmicEighths = false;
    let sawGMajor = false;
    let sawFMajor = false;

    for (let difficulty = 2; difficulty <= 6; difficulty++) {
      for (let seed = 1; seed <= 16; seed++) {
        const cfg = makeSightReadingConfig({ difficulty, seed: seed * 13 + difficulty });
        const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
        assert.equal(res.ok, true, `Failed d=${difficulty}, seed=${seed}`);
        if (!res.ok) continue;

        const payload = res.exercise.answerPayload;
        assert.equal(payload.kind, 'sight-reading');
        if (payload.kind !== 'sight-reading') continue;

        assert.ok(payload.notes.length >= 4 && payload.notes.length <= 12);
        assert.equal(payload.hand, payload.clef === 'treble' ? 'right' : 'left');
        assert.equal(buildPracticeSteps(res.exercise.piece!, payload.hand, null).length, payload.notes.length);

        if (difficulty <= 2) {
          assert.equal(payload.stage, 1);
          assert.equal(payload.keyId, 'c-major');
          assert.equal(payload.allowAccidentals, false);
          assert.equal(payload.allowEighths, false);
          assert.equal(payload.positionShiftCount, 0);
          assert.equal(payload.maxIntervalSemitones, 2);
        } else if (difficulty === 3) {
          assert.equal(payload.stage, 2);
          assert.equal(payload.keyId, 'c-major');
          assert.equal(payload.allowAccidentals, false);
          assert.equal(payload.allowEighths, false);
          assert.equal(payload.positionShiftCount, 0);
          if (payload.dimensionFocus === 'bass-five-finger') {
            sawBassFiveFinger = true;
            assert.equal(payload.clef, 'bass');
            assert.equal(payload.hand, 'left');
          } else if (payload.dimensionFocus === 'gentle-skips') {
            sawGentleSkips = true;
            assert.ok(payload.maxIntervalSemitones <= 4);
          }
        } else if (difficulty === 4) {
          assert.equal(payload.stage, 3);
          assert.equal(payload.keyId, 'c-major');
          assert.equal(payload.allowAccidentals, false);
          if (payload.dimensionFocus === 'position-shift') {
            sawPositionShift = true;
            assert.equal(payload.allowEighths, false);
          } else if (payload.dimensionFocus === 'rhythmic-variety') {
            sawRhythmicEighths = true;
            assert.equal(payload.allowEighths, true);
            assert.equal(payload.positionShiftCount, 0);
          }
        } else {
          assert.equal(payload.stage, 4);
          assert.equal(payload.allowAccidentals, true);
          // Key signature is the single newly introduced dimension (no eighths, no shifts)
          assert.equal(payload.allowEighths, false);
          assert.equal(payload.positionShiftCount, 0);
          if (payload.keyId === 'g-major') {
            sawGMajor = true;
            assert.equal(payload.sharpsOrFlats, 1);
            assert.equal(payload.notes.some((n) => n.midi % 12 === 6), true, 'Expected F# in G Major');
          } else if (payload.keyId === 'f-major') {
            sawFMajor = true;
            assert.equal(payload.sharpsOrFlats, -1);
            assert.equal(payload.preferFlats, true);
            assert.equal(payload.notes.some((n) => n.midi % 12 === 10), true, 'Expected Bb in F Major');
          }
        }
      }
    }

    assert.equal(sawBassFiveFinger, true);
    assert.equal(sawGentleSkips, true);
    assert.equal(sawPositionShift, true);
    assert.equal(sawRhythmicEighths, true);
    assert.equal(sawGMajor, true);
    assert.equal(sawFMajor, true);
  });

  test('validator rejects unintroduced accidentals, out-of-key pitches, wide leaps, and sub-sequence tampering', () => {
    const cfg = makeSightReadingConfig({ difficulty: 2, seed: 55 });
    const baseEx = sightReadingExerciseGenerator.generate(cfg, 1_700_000_000_000);
    assert.equal(validateGeneratedExercise(baseEx).valid, true);
    if (baseEx.answerPayload.kind !== 'sight-reading') throw new Error('unexpected kind');

    // Out-of-key accidental injected into C-major no-accidental excerpt
    const tamperedAccidental = {
      ...baseEx,
      answerPayload: {
        ...baseEx.answerPayload,
        notes: baseEx.answerPayload.notes.map((n, idx) =>
          idx === 1 ? { ...n, midi: 61, noteName: 'C#4', accidental: '#' as const } : n
        ),
      },
    };
    const accCheck = validateGeneratedExercise(tamperedAccidental);
    assert.equal(accCheck.valid, false);
    assert.ok(accCheck.errors.some((e) => e.includes('outside key') || e.includes('accidental')));

    // Single isolated note fails sight-reading validation
    const tamperedSingleNote = {
      ...baseEx,
      answerPayload: {
        ...baseEx.answerPayload,
        notes: baseEx.answerPayload.notes.slice(0, 1),
      },
    };
    const singleCheck = validateGeneratedExercise(tamperedSingleNote);
    assert.equal(singleCheck.valid, false);
    assert.ok(singleCheck.errors.some((e) => e.includes('at least 4 notes')));

    // Excessive leap fails validation
    const tamperedLeap = {
      ...baseEx,
      answerPayload: {
        ...baseEx.answerPayload,
        notes: baseEx.answerPayload.notes.map((n, idx) =>
          idx === 1 ? { ...n, midi: 72, noteName: 'C5', octave: 5 } : n
        ),
      },
    };
    const leapCheck = validateGeneratedExercise(tamperedLeap);
    assert.equal(leapCheck.valid, false);
    assert.ok(leapCheck.errors.some((e) => e.includes('exceeds maxIntervalSemitones')));
  });

  test('evaluateSightReadingPerformance classifies pitch, octave, rhythm, missed-note, and order errors', () => {
    const res = defaultExerciseRegistry.generate(makeSightReadingConfig({ difficulty: 5, seed: 19 }));
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'sight-reading') return;
    const ex = res.exercise;
    const payload = ex.answerPayload;
    if (payload.kind !== 'sight-reading') return;
    const notes = payload.notes;

    // 1. Clean 100% performance
    const cleanAttempts: NoteAttempt[] = notes.map((n, i) => ({
      noteId: `sr-n${i + 1}`,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 0,
      timestamp: 1000 + i * 500,
    }));
    const cleanOutcome = summarizeSequencePerformanceExercise({
      exercise: ex,
      attempts: cleanAttempts,
      maxStreak: notes.length,
      durationSec: 4,
    });
    assert.equal(cleanOutcome.correct, true);
    assert.equal(cleanOutcome.accuracy, 1);
    assert.deepEqual(cleanOutcome.errorCategories, []);

    // 2. Wrong pitch error (e.g. off by 1 semitone)
    const wrongPitchAttempts: NoteAttempt[] = [
      ...cleanAttempts,
      {
        noteId: `sr-n2-err-2000-1`,
        expectedMidi: notes[1].midi,
        playedMidi: notes[1].midi + 1,
        judgment: 'miss',
        timingOffsetMs: 0,
        timestamp: 2000,
      },
    ];
    const pitchOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: wrongPitchAttempts,
      maxStreak: 2,
      durationSec: 5,
    });
    assert.equal(pitchOutcome.errorCategories.includes('wrong-pitch'), true);
    assert.match(pitchOutcome.feedback, /Bar|pitch|G Major|F Major|C Major/i);

    // 3. Wrong octave error
    const octaveShiftMidi = notes[0].midi >= 60 ? notes[0].midi - 12 : notes[0].midi + 12;
    const octaveAttempts: NoteAttempt[] = [
      {
        noteId: `sr-n1-err-1000-1`,
        expectedMidi: notes[0].midi,
        playedMidi: octaveShiftMidi,
        judgment: 'miss',
        timingOffsetMs: 0,
        timestamp: 1000,
      },
      ...cleanAttempts,
    ];
    const octaveOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: octaveAttempts,
      maxStreak: 2,
      durationSec: 5,
    });
    assert.equal(octaveOutcome.errorCategories.includes('wrong-octave'), true);
    assert.match(octaveOutcome.feedback, /octave/i);

    // 4. Rhythm timing error (early/late -> rhythm-mismatch)
    const rhythmAttempts: NoteAttempt[] = notes.map((n, i) => ({
      noteId: `sr-n${i + 1}`,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: i % 2 === 0 ? 'early' : 'late',
      timingOffsetMs: i % 2 === 0 ? -120 : 140,
      timestamp: 1000 + i * 500,
    }));
    const rhythmOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: rhythmAttempts,
      maxStreak: notes.length,
      durationSec: 4,
    });
    assert.equal(rhythmOutcome.errorCategories.includes('rhythm-mismatch'), true);
    assert.equal(
      rhythmOutcome.errorCategories.includes('early-onset') ||
        rhythmOutcome.errorCategories.includes('late-onset'),
      true
    );

    // 5. Missed note error
    const missedAttempts: NoteAttempt[] = notes.map((n, i) =>
      i === 1
        ? {
            noteId: `sr-n2`,
            expectedMidi: n.midi,
            playedMidi: null,
            judgment: 'miss',
            timingOffsetMs: 0,
            timestamp: 1500,
          }
        : cleanAttempts[i]
    );
    const missedOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: missedAttempts,
      maxStreak: 2,
      durationSec: 4,
    });
    assert.equal(missedOutcome.correct, false);
    assert.equal(missedOutcome.errorCategories.includes('missed-note'), true);
    assert.match(missedOutcome.feedback, /missed/i);

    // 6. Wrong order error (swapped adjacent notes in sequence)
    const swappedMidis = notes.map((n) => n.midi);
    const diffIdx = swappedMidis.findIndex((m, idx) => idx > 0 && m !== swappedMidis[idx - 1]);
    assert.ok(diffIdx > 0);
    [swappedMidis[diffIdx - 1], swappedMidis[diffIdx]] = [
      swappedMidis[diffIdx],
      swappedMidis[diffIdx - 1],
    ];
    const orderOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: cleanAttempts,
      maxStreak: 2,
      durationSec: 4,
      playedMidis: swappedMidis,
    });
    assert.equal(orderOutcome.correct, false);
    assert.equal(orderOutcome.errorCategories.includes('wrong-order'), true);
    assert.match(orderOutcome.feedback, /out of score order/i);
  });

  test('SightReadingExerciseView renders notation with note names hidden by default and adaptive engine integrates sight-reading mastery', () => {
    const t0 = 1_700_000_000_000;
    const completed = ['lesson-middle-c', 'lesson-treble-clef', 'lesson-rhythm-pulse'];
    let state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);

    // Before practicing prerequisites, sight-reading-elementary stays gated unless overridden
    const initialPlan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      completedLessonIds: completed,
    });
    assert.equal(
      initialPlan.items.some((i) => i.skillId === 'sight-reading-elementary'),
      false
    );

    // Explicit override launches sight-reading-v1
    const overridePlan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 12,
      completedLessonIds: completed,
      preferredSkillId: 'sight-reading-elementary',
    });
    assert.equal(overridePlan.unavailableOverrideReason, undefined);
    assert.equal(overridePlan.items[0].skillId, 'sight-reading-elementary');
    assert.equal(overridePlan.items[0].exerciseType, 'simple-sight-reading');
    assert.equal(overridePlan.items[0].generatorConfig!.generatorId, SIGHT_READING_GENERATOR_ID);

    const gen = defaultExerciseRegistry.generate(overridePlan.items[0].generatorConfig!, t0);
    assert.equal(gen.ok, true);
    if (!gen.ok || gen.exercise.answerPayload.kind !== 'sight-reading') return;

    // SSR checks: notation renders cleanly and Labels button is unpressed (note names hidden by default)
    const viewHtml = renderToStaticMarkup(
      React.createElement(SightReadingExerciseView, {
        exercise: gen.exercise,
        payload: gen.exercise.answerPayload,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        completedOutcome: null,
        onDetailedSequenceComplete: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(viewHtml, /Grand staff notation/);
    assert.match(viewHtml, /Prepare before playing/);
    assert.match(viewHtml, /aria-pressed="false"[^>]*>.*Labels/);

    const runnerHtml = renderToStaticMarkup(
      React.createElement(ExerciseRunner, {
        exercise: gen.exercise,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(runnerHtml, /Sight-Reading/);

    // Recording a sight-reading attempt updates skillEvidence['sight-reading-elementary']
    state = recordExerciseAttempt(
      state,
      {
        id: 'sr-att-1',
        exerciseId: gen.exercise.id,
        fingerprint: gen.exercise.fingerprint,
        generatorId: gen.exercise.generatorId,
        generatorVersion: gen.exercise.generatorVersion,
        seed: gen.exercise.seed,
        exerciseType: 'simple-sight-reading',
        targetSkillIds: ['sight-reading-elementary'],
        supportingSkillIds: [],
        difficulty: gen.exercise.difficulty,
        correct: true,
        accuracy: 1,
        usedHint: false,
        responseMs: null,
        timingStability: null,
        errorCategories: [],
        timestampMs: t0 + 5000,
      },
      completed
    );
    assert.equal(state.skillEvidence['sight-reading-elementary'].attempts, 1);
    assert.equal(state.skillEvidence['sight-reading-elementary'].correctAttempts, 1);
  });
});
