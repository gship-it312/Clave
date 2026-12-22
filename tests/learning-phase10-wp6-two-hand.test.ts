import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { TwoHandExerciseView } from '../src/components/TwoHandExerciseView.tsx';
import { buildPracticeSteps } from '../src/engine/practiceEngine.ts';
import {
  TwoHandEvaluationOutcome,
  evaluateTwoHandPerformance,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { TwoHandTexturePattern } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  TWO_HAND_COORDINATION_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  getEnabledExerciseTypesForSkill,
  getSkillCapability,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import { createEmptyLearningState, syncLessonIntroductions } from '../src/learning/skillTracker.ts';
import { NoteAttempt } from '../src/types/music.ts';

describe('Phase 10 WP 10.6: Two-Hand Coordination & Accompaniment Foundations', () => {
  test('capability matrix enables two-hand-melody-accompaniment via two-hand-coordination-v1 and rejects single-hand requests', () => {
    const cap = getSkillCapability('two-hand-melody-accompaniment');
    assert.ok(cap);
    assert.equal(cap.capabilityState, 'enabled');
    assert.deepEqual(cap.generatorIds, [TWO_HAND_COORDINATION_GENERATOR_ID]);
    assert.equal(isSkillEnabledForLearning('two-hand-melody-accompaniment'), true);
    assert.deepEqual(
      getEnabledExerciseTypesForSkill('two-hand-melody-accompaniment'),
      ['hand-coordination']
    );

    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 101,
      difficulty: 3,
    });
    assert.ok(cfg);
    assert.equal(cfg!.generatorId, TWO_HAND_COORDINATION_GENERATOR_ID);
    assert.equal(cfg!.exerciseType, 'hand-coordination');
    assert.equal(cfg!.constraints.hand, 'both');
    assert.equal(cfg!.constraints.clef, 'grand');

    // Reject single-hand config
    const rejectedSingleHand = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        hand: 'right',
      },
    });
    assert.equal(rejectedSingleHand.ok, false);

    // Reject single-staff clef
    const rejectedSingleClef = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        clef: 'treble',
      },
    });
    assert.equal(rejectedSingleClef.ok, false);

    // Reject range with no left-hand bass room
    const rejectedNarrowRange = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        minMidi: 58,
        maxMidi: 72,
      },
    });
    assert.equal(rejectedNarrowRange.ok, false);
  });

  test('staged progression 1..6 generates deterministic, meter-aligned, non-colliding RH/LH parts with synchronized PracticeSteps', () => {
    const expectedStages: Array<{ difficulty: number; pattern: TwoHandTexturePattern; stage: number }> = [
      { difficulty: 1, pattern: 'alternating-hands', stage: 1 },
      { difficulty: 2, pattern: 'simultaneous-anchors', stage: 2 },
      { difficulty: 4, pattern: 'repeated-bass-accompaniment', stage: 3 },
      { difficulty: 5, pattern: 'sustained-bass-melody', stage: 4 },
      { difficulty: 6, pattern: 'patterned-bass-melody', stage: 5 },
      { difficulty: 7, pattern: 'varied-two-hand', stage: 6 },
    ];

    for (const spec of expectedStages) {
      const baseCfg = createDefaultGeneratorConfig({
        skillId: 'two-hand-melody-accompaniment',
        seed: 42 + spec.stage,
        difficulty: spec.difficulty,
      });
      assert.ok(baseCfg);
      // Override difficulty directly when testing stages 1 & 2 below skill's min difficultyRange[0]=3
      const cfg = {
        ...baseCfg!,
        difficulty: spec.difficulty,
      };

      const resA = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      const resB = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(resA.ok, true, `Failed stage ${spec.stage}`);
      assert.equal(resB.ok, true);
      if (!resA.ok || !resB.ok) continue;

      // Determinism
      assert.equal(resA.exercise.fingerprint, resB.exercise.fingerprint);
      assert.deepEqual(resA.exercise.answerPayload, resB.exercise.answerPayload);

      const payload = resA.exercise.answerPayload;
      assert.equal(payload.kind, 'two-hand');
      if (payload.kind !== 'two-hand') continue;

      assert.equal(payload.stage, spec.stage);
      assert.equal(payload.pattern, spec.pattern);
      assert.ok(payload.rightHandNotes.length >= 2);
      assert.ok(payload.leftHandNotes.length >= 2);

      // Hand separation (non-colliding treble RH >= 60, bass LH < 60)
      const minRh = Math.min(...payload.rightHandNotes.map((n) => n.midi));
      const maxLh = Math.max(...payload.leftHandNotes.map((n) => n.midi));
      assert.ok(minRh >= 60, `RH dropped below C4 in stage ${spec.stage}`);
      assert.ok(maxLh < 60, `LH crossed above B3 in stage ${spec.stage}`);
      assert.ok(minRh > maxLh, `Hands overlapped in stage ${spec.stage}`);

      // Verify PracticeEngine step grouping preserves simultaneous beats
      const steps = buildPracticeSteps(resA.exercise.piece!, 'both', null);
      const simultaneousSteps = steps.filter((s) => s.notes.length > 1);
      if (spec.pattern === 'alternating-hands') {
        assert.equal(payload.simultaneousBeats.length, 0);
        assert.equal(simultaneousSteps.length, 0);
      } else {
        assert.ok(payload.simultaneousBeats.length >= 2);
        assert.equal(simultaneousSteps.length, payload.simultaneousBeats.length);
        for (const simStep of simultaneousSteps) {
          const hands = new Set(simStep.notes.map((n) => n.hand));
          assert.deepEqual(Array.from(hands).sort(), ['left', 'right']);
        }
      }
    }

    // Verify 3/4 meter and G/F Major keys across stages 5-6
    const waltzCfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 10, // seed % 3 === 1 -> 3/4 in difficulty >= 6
      difficulty: 6,
    });
    assert.ok(waltzCfg);
    const waltzRes = defaultExerciseRegistry.generate(waltzCfg!);
    assert.equal(waltzRes.ok, true);
    if (waltzRes.ok && waltzRes.exercise.answerPayload.kind === 'two-hand') {
      assert.deepEqual(waltzRes.exercise.answerPayload.timeSignature, [3, 4]);
      assert.equal(waltzRes.exercise.answerPayload.beatsPerMeasure, 3);
      assert.equal(waltzRes.exercise.answerPayload.totalBeats, 6);
    }

    // Sweep 60 varied seeds to verify 100% validation compliance
    for (let d = 3; d <= 7; d++) {
      for (let s = 1; s <= 12; s++) {
        const sweepCfg = createDefaultGeneratorConfig({
          skillId: 'two-hand-melody-accompaniment',
          seed: s * 31 + d,
          difficulty: d,
        });
        assert.ok(sweepCfg);
        const sweepRes = defaultExerciseRegistry.generate(sweepCfg!);
        assert.equal(sweepRes.ok, true, `Sweep failed for d=${d}, seed=${s}`);
      }
    }
  });

  test('validator rejects hand collisions, missing left-hand part, measure mismatches, and cross-barline notes', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 77,
      difficulty: 5,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate(cfg!);
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'two-hand') return;

    const validExercise = res.exercise;
    const validPayload = res.exercise.answerPayload;

    // 1. Missing left-hand part
    const missingLh = validateGeneratedExercise({
      ...validExercise,
      answerPayload: {
        ...validPayload,
        leftHandNotes: [],
      },
    });
    assert.equal(missingLh.valid, false);

    // 2. Hand collision (left-hand pitch >= 60 crossing into RH)
    const collidingLh = validateGeneratedExercise({
      ...validExercise,
      answerPayload: {
        ...validPayload,
        leftHandNotes: validPayload.leftHandNotes.map((n, i) =>
          i === 0 ? { ...n, midi: 64, noteName: 'E4', octave: 4, diatonicFromC4: 2 } : n
        ),
      },
    });
    assert.equal(collidingLh.valid, false);

    // 3. Measure sum mismatch on LH
    const badMeasureSum = validateGeneratedExercise({
      ...validExercise,
      answerPayload: {
        ...validPayload,
        leftHandNotes: validPayload.leftHandNotes.map((n, i) =>
          i === 0 ? { ...n, durationBeats: 1 } : n
        ),
      },
    });
    assert.equal(badMeasureSum.valid, false);

    // 4. Out-of-sync simultaneousBeats
    const badSimBeats = validateGeneratedExercise({
      ...validExercise,
      answerPayload: {
        ...validPayload,
        simultaneousBeats: [0],
      },
    });
    assert.equal(badSimBeats.valid, false);
  });

  test('evaluator identifies which hand contains pitch, octave, missed-note, timing, or wrong-hand errors', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 19,
      difficulty: 5, // sustained-bass-melody
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        twoHandPattern: 'sustained-bass-melody',
      },
    });
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'two-hand') return;

    const ex = res.exercise;
    const payload = res.exercise.answerPayload;

    // 1. Clean 100% performance
    const cleanAttempts: NoteAttempt[] = payload.notes.map((n, idx) => ({
      noteId: n.id,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 5,
      timestamp: 1000 + idx * 400,
    }));
    const cleanOutcome = summarizeSequencePerformanceExercise({
      exercise: ex,
      attempts: cleanAttempts,
      maxStreak: cleanAttempts.length,
      durationSec: 8,
    }) as TwoHandEvaluationOutcome;
    assert.equal(cleanOutcome.correct, true);
    assert.equal(cleanOutcome.accuracy, 1);
    assert.equal(cleanOutcome.dominantErrorHand, 'none');
    assert.equal(cleanOutcome.rightHandAccuracy, 1);
    assert.equal(cleanOutcome.leftHandAccuracy, 1);

    // 2. Left-hand bass pitch mistake while right-hand melody is clean
    const lhTarget = payload.leftHandNotes[0];
    const lhErrorAttempts: NoteAttempt[] = payload.notes.map((n, idx) =>
      n.id === lhTarget.id
        ? {
            noteId: n.id,
            expectedMidi: n.midi,
            playedMidi: n.midi + 2, // wrong bass note
            judgment: 'miss',
            timingOffsetMs: 0,
            timestamp: 1000 + idx * 400,
          }
        : {
            noteId: n.id,
            expectedMidi: n.midi,
            playedMidi: n.midi,
            judgment: 'perfect',
            timingOffsetMs: 0,
            timestamp: 1000 + idx * 400,
          }
    );
    const lhOutcome = evaluateTwoHandPerformance({
      exercise: ex,
      attempts: lhErrorAttempts,
      maxStreak: 4,
      durationSec: 8,
    });
    assert.equal(lhOutcome.dominantErrorHand, 'left');
    assert.equal(lhOutcome.leftHandErrorCount, 1);
    assert.equal(lhOutcome.rightHandErrorCount, 0);
    assert.equal(lhOutcome.rightHandAccuracy, 1);
    assert.ok(lhOutcome.leftHandAccuracy !== null && lhOutcome.leftHandAccuracy < 1);
    assert.ok(lhOutcome.errorCategories.includes('wrong-pitch'));
    assert.match(lhOutcome.feedback, /left hand/i);

    // 3. Right-hand octave mistake while left-hand bass is steady
    const rhTarget = payload.rightHandNotes[1];
    const rhErrorAttempts: NoteAttempt[] = payload.notes.map((n, idx) =>
      n.id === rhTarget.id
        ? {
            noteId: n.id,
            expectedMidi: n.midi,
            playedMidi: n.midi + 12,
            judgment: 'miss',
            timingOffsetMs: 0,
            timestamp: 1000 + idx * 400,
          }
        : {
            noteId: n.id,
            expectedMidi: n.midi,
            playedMidi: n.midi,
            judgment: 'perfect',
            timingOffsetMs: 0,
            timestamp: 1000 + idx * 400,
          }
    );
    const rhOutcome = evaluateTwoHandPerformance({
      exercise: ex,
      attempts: rhErrorAttempts,
      maxStreak: 3,
      durationSec: 8,
    });
    assert.equal(rhOutcome.dominantErrorHand, 'right');
    assert.equal(rhOutcome.rightHandErrorCount, 1);
    assert.equal(rhOutcome.leftHandErrorCount, 0);
    assert.equal(rhOutcome.leftHandAccuracy, 1);
    assert.ok(rhOutcome.errorCategories.includes('wrong-octave'));
    assert.match(rhOutcome.feedback, /right hand/i);

    // 4. Simultaneous timing slip + wrong-hand register slip
    const simRh = payload.rightHandNotes.find((n) => n.simultaneousWithOtherHand)!;
    const simLh = payload.leftHandNotes.find(
      (n) => Math.abs(n.startBeat - simRh.startBeat) < 0.001
    )!;
    const mixedAttempts: NoteAttempt[] = payload.notes.map((n, idx) => {
      if (n.id === simRh.id) {
        return {
          noteId: n.id,
          expectedMidi: n.midi,
          playedMidi: simLh.midi, // played LH bass key when RH treble was expected
          judgment: 'miss',
          timingOffsetMs: 0,
          timestamp: 1000 + idx * 400,
        };
      }
      if (n.id === simLh.id) {
        return {
          noteId: n.id,
          expectedMidi: n.midi,
          playedMidi: n.midi,
          judgment: 'late',
          timingOffsetMs: 140,
          timestamp: 1000 + idx * 400,
        };
      }
      return {
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        judgment: 'perfect',
        timingOffsetMs: 0,
        timestamp: 1000 + idx * 400,
      };
    });
    const mixedOutcome = evaluateTwoHandPerformance({
      exercise: ex,
      attempts: mixedAttempts,
      maxStreak: 2,
      durationSec: 8,
    });
    assert.equal(mixedOutcome.dominantErrorHand, 'both');
    assert.equal(mixedOutcome.simultaneousErrorCount, 2);
    assert.equal(mixedOutcome.wrongHandCount, 1);
    assert.ok(mixedOutcome.errorCategories.includes('wrong-hand'));
    assert.ok(mixedOutcome.errorCategories.includes('late-onset'));
    assert.ok(mixedOutcome.errorCategories.includes('rhythm-mismatch'));
    assert.equal(mixedOutcome.correct, false);
  });

  test('integrates cleanly with adaptive recommendations and TwoHandExerciseView / ExerciseRunner SSR', () => {
    const t0 = 1_700_000_000_000;
    const completed = [
      'lesson-middle-c',
      'lesson-lh-bass',
      'lesson-treble-clef',
      'lesson-bass-clef',
      'lesson-grand-staff',
      'lesson-rhythm-pulse',
      'lesson-two-hand-unison',
    ];
    const state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      completedLessonIds: completed,
      preferredSkillId: 'two-hand-melody-accompaniment',
    });

    assert.equal(plan.unavailableOverrideReason, undefined);
    const twoHandItem = plan.items.find(
      (i) => i.skillId === 'two-hand-melody-accompaniment'
    );
    assert.ok(twoHandItem, 'Expected adaptive plan to schedule two-hand-melody-accompaniment');

    const cfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 303,
      difficulty: 5,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate(cfg!);
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'two-hand') return;

    const viewHtml = renderToStaticMarkup(
      React.createElement(TwoHandExerciseView, {
        exercise: res.exercise,
        payload: res.exercise.answerPayload,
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
        onNextExercise: () => {},
      })
    );
    assert.match(viewHtml, /Right Hand \(Treble\)/);
    assert.match(viewHtml, /Left Hand \(Bass\)/);
    assert.match(viewHtml, /4\/4 Meter/);

    const runnerHtml = renderToStaticMarkup(
      React.createElement(ExerciseRunner, {
        exercise: res.exercise,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onNextExercise: () => {},
      })
    );
    assert.match(runnerHtml, /Right Hand \(Treble\)/);
    assert.match(runnerHtml, /Left Hand \(Bass\)/);
  });

  test('WP 10.9.2: verifies exact C, G, and F major tonic triad accompaniment across low and shifted registers, 4/4 & 3/4 meters, and all broken-triad branches', () => {
    const KEY_DIATONIC_NOTE_CLASSES: Readonly<Record<'c-major' | 'g-major' | 'f-major', ReadonlySet<string>>> = {
      'c-major': new Set(['C', 'D', 'E', 'F', 'G', 'A', 'B']),
      'g-major': new Set(['G', 'A', 'B', 'C', 'D', 'E', 'F#']),
      'f-major': new Set(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']),
    };
    const KEY_TRIAD_CLASSES: Readonly<
      Record<'c-major' | 'g-major' | 'f-major', { tonic: string; third: string; fifth: string }>
    > = {
      'c-major': { tonic: 'C', third: 'E', fifth: 'G' },
      'g-major': { tonic: 'G', third: 'B', fifth: 'D' },
      'f-major': { tonic: 'F', third: 'A', fifth: 'C' },
    };

    const noteClass = (n: { letter: string; accidental: string }) => `${n.letter}${n.accidental}`;

    // Explicit cases covering C major, G major (low minMidi=43 & shifted minMidi=48),
    // and F major (low minMidi=41 & shifted minMidi=43 and minMidi=48)
    const registerCases: Array<{
      label: string;
      keyId: 'c-major' | 'g-major' | 'f-major';
      minMidi: number;
      maxMidi: number;
      expected44Bar0: string[];
      expected44Fingers: number[];
      expected34Bar0: string[];
      expected34Fingers: number[];
    }> = [
      {
        label: 'C Major standard',
        keyId: 'c-major',
        minMidi: 48,
        maxMidi: 72,
        expected44Bar0: ['C3', 'G3', 'E3', 'G3'],
        expected44Fingers: [5, 1, 3, 1],
        expected34Bar0: ['C3', 'E3', 'G3'],
        expected34Fingers: [5, 3, 1],
      },
      {
        label: 'G Major low register (minMidi=43)',
        keyId: 'g-major',
        minMidi: 43,
        maxMidi: 74,
        expected44Bar0: ['G2', 'D3', 'B2', 'D3'],
        expected44Fingers: [5, 1, 3, 1],
        expected34Bar0: ['G2', 'B2', 'D3'],
        expected34Fingers: [5, 3, 1],
      },
      {
        label: 'G Major shifted register (minMidi=48, previously G-D-E bug)',
        keyId: 'g-major',
        minMidi: 48,
        maxMidi: 74,
        expected44Bar0: ['G3', 'D3', 'B3', 'D3'],
        expected44Fingers: [2, 5, 1, 5],
        expected34Bar0: ['G3', 'B3', 'D3'],
        expected34Fingers: [2, 1, 5],
      },
      {
        label: 'F Major low register (minMidi=41)',
        keyId: 'f-major',
        minMidi: 41,
        maxMidi: 72,
        expected44Bar0: ['F2', 'C3', 'A2', 'C3'],
        expected44Fingers: [5, 1, 3, 1],
        expected34Bar0: ['F2', 'A2', 'C3'],
        expected34Fingers: [5, 3, 1],
      },
      {
        label: 'F Major shifted register minMidi=43 (previously F-C-D bug)',
        keyId: 'f-major',
        minMidi: 43,
        maxMidi: 72,
        expected44Bar0: ['F3', 'C3', 'A3', 'C3'],
        expected44Fingers: [3, 5, 1, 5],
        expected34Bar0: ['F3', 'A3', 'C3'],
        expected34Fingers: [3, 1, 5],
      },
      {
        label: 'F Major shifted register minMidi=48 (previously F-C-D bug)',
        keyId: 'f-major',
        minMidi: 48,
        maxMidi: 72,
        expected44Bar0: ['F3', 'C3', 'A3', 'C3'],
        expected44Fingers: [3, 5, 1, 5],
        expected34Bar0: ['F3', 'A3', 'C3'],
        expected34Fingers: [3, 1, 5],
      },
    ];

    for (const rc of registerCases) {
      const baseCfg = createDefaultGeneratorConfig({
        skillId: 'two-hand-melody-accompaniment',
        seed: 7,
        difficulty: 6,
      })!;

      // 1) Force Stage 5 patterned-bass-melody 4/4 broken-triad [Tonic, Fifth, Third, Fifth]
      const stage5Broken = defaultExerciseRegistry.generate({
        ...baseCfg,
        difficulty: 6,
        constraints: {
          ...baseCfg.constraints,
          allowAccidentals: true,
          scaleKeyId: rc.keyId,
          minMidi: rc.minMidi,
          maxMidi: rc.maxMidi,
          twoHandPattern: 'patterned-bass-melody',
          timeSignature: [4, 4],
          bars: 2,
        },
      });
      assert.equal(stage5Broken.ok, true, `${rc.label} stage 5 4/4 failed`);
      if (stage5Broken.ok && stage5Broken.exercise.answerPayload.kind === 'two-hand') {
        const p = stage5Broken.exercise.answerPayload;
        const bar0Lh = p.leftHandNotes.filter((n) => n.measureIndex === 0);
        assert.deepEqual(
          bar0Lh.map((n) => n.noteName),
          rc.expected44Bar0,
          `${rc.label} stage 5 4/4 broken triad mismatch`
        );
        assert.deepEqual(
          bar0Lh.map((n) => n.finger),
          rc.expected44Fingers,
          `${rc.label} stage 5 4/4 finger assignment mismatch`
        );
      }

      // 2) Force Stage 6 varied-two-hand 4/4 [Tonic, Fifth, Third, Fifth]
      const stage6FourFour = defaultExerciseRegistry.generate({
        ...baseCfg,
        difficulty: 7,
        constraints: {
          ...baseCfg.constraints,
          allowAccidentals: true,
          scaleKeyId: rc.keyId,
          minMidi: rc.minMidi,
          maxMidi: rc.maxMidi,
          twoHandPattern: 'varied-two-hand',
          timeSignature: [4, 4],
          bars: 2,
        },
      });
      assert.equal(stage6FourFour.ok, true, `${rc.label} stage 6 4/4 failed`);
      if (stage6FourFour.ok && stage6FourFour.exercise.answerPayload.kind === 'two-hand') {
        const p = stage6FourFour.exercise.answerPayload;
        const bar0Lh = p.leftHandNotes.filter((n) => n.measureIndex === 0);
        assert.deepEqual(bar0Lh.map((n) => n.noteName), rc.expected44Bar0);
        assert.deepEqual(bar0Lh.map((n) => n.finger), rc.expected44Fingers);
      }

      // 3) Force Stage 6 varied-two-hand 3/4 [Tonic, Third, Fifth]
      const stage6ThreeFour = defaultExerciseRegistry.generate({
        ...baseCfg,
        difficulty: 7,
        constraints: {
          ...baseCfg.constraints,
          allowAccidentals: true,
          scaleKeyId: rc.keyId,
          minMidi: rc.minMidi,
          maxMidi: rc.maxMidi,
          twoHandPattern: 'varied-two-hand',
          timeSignature: [3, 4],
          bars: 2,
        },
      });
      assert.equal(stage6ThreeFour.ok, true, `${rc.label} stage 6 3/4 failed`);
      if (stage6ThreeFour.ok && stage6ThreeFour.exercise.answerPayload.kind === 'two-hand') {
        const p = stage6ThreeFour.exercise.answerPayload;
        const bar0Lh = p.leftHandNotes.filter((n) => n.measureIndex === 0);
        assert.deepEqual(
          bar0Lh.map((n) => n.noteName),
          rc.expected34Bar0,
          `${rc.label} stage 6 3/4 triad mismatch`
        );
        assert.deepEqual(
          bar0Lh.map((n) => n.finger),
          rc.expected34Fingers,
          `${rc.label} stage 6 3/4 finger mismatch`
        );
      }

      // 4) Check Stages 3 & 4 in both 3/4 and 4/4 use only tonic/fifth triad tones
      for (const pattern of ['repeated-bass-accompaniment', 'sustained-bass-melody'] as const) {
        for (const timeSignature of [[4, 4], [3, 4]] as const) {
          const stageRes = defaultExerciseRegistry.generate({
            ...baseCfg,
            difficulty: pattern === 'repeated-bass-accompaniment' ? 4 : 5,
            constraints: {
              ...baseCfg.constraints,
              allowAccidentals: true,
              scaleKeyId: rc.keyId,
              minMidi: rc.minMidi,
              maxMidi: rc.maxMidi,
              twoHandPattern: pattern,
              timeSignature: [...timeSignature] as [number, number],
              bars: 2,
            },
          });
          assert.equal(stageRes.ok, true, `${rc.label} ${pattern} ${timeSignature.join('/')} failed`);
          if (stageRes.ok && stageRes.exercise.answerPayload.kind === 'two-hand') {
            const triad = KEY_TRIAD_CLASSES[rc.keyId];
            const allowedTriad = new Set([triad.tonic, triad.third, triad.fifth]);
            for (const lhNote of stageRes.exercise.answerPayload.leftHandNotes) {
              assert.ok(
                allowedTriad.has(noteClass(lhNote)),
                `${rc.label} ${pattern} generated non-triad LH note ${lhNote.noteName}`
              );
            }
          }
        }
      }
    }

    // Broad deterministic sweep across difficulties 1..7 validating musical invariants
    const seenSweepKeys = new Set<string>();
    for (let difficulty = 1; difficulty <= 7; difficulty++) {
      for (let seed = 1; seed <= 18; seed++) {
        const baseCfg = createDefaultGeneratorConfig({
          skillId: 'two-hand-melody-accompaniment',
          seed: seed * 17 + difficulty,
          difficulty,
        })!;
        const cfg = {
          ...baseCfg,
          difficulty,
          constraints: {
            ...baseCfg.constraints,
            allowAccidentals: difficulty >= 6,
            minMidi: difficulty >= 6 && seed % 2 === 0 ? 41 : 48,
            maxMidi: difficulty >= 6 ? 74 : 72,
          },
        };
        const res = defaultExerciseRegistry.generate(cfg);
        assert.equal(res.ok, true, `Sweep failed d=${difficulty}, seed=${seed}`);
        if (!res.ok || res.exercise.answerPayload.kind !== 'two-hand') continue;

        const payload = res.exercise.answerPayload;
        seenSweepKeys.add(payload.keyId);
        const keyId = payload.keyId as 'c-major' | 'g-major' | 'f-major';
        const allowedClasses = KEY_DIATONIC_NOTE_CLASSES[keyId];
        const triad = KEY_TRIAD_CLASSES[keyId];
        const allowedTriadClasses = new Set([triad.tonic, triad.third, triad.fifth]);

        // Verify range, register separation, diatonic spelling, accompaniment triad, and monotonic hand-position fingers
        const lhPitchToFinger = new Map<number, number>();
        const rhPitchToFinger = new Map<number, number>();
        for (const n of payload.leftHandNotes) {
          assert.ok(n.midi >= cfg.constraints.minMidi && n.midi < 60, `LH ${n.noteName} out of bass range`);
          assert.ok(allowedClasses.has(noteClass(n)), `LH ${n.noteName} not diatonic to ${payload.keyLabel}`);
          assert.ok(n.finger >= 1 && n.finger <= 5);
          if (payload.stage >= 3 && n.role === 'accompaniment') {
            assert.ok(
              allowedTriadClasses.has(noteClass(n)),
              `Stage ${payload.stage} LH accompaniment ${n.noteName} is not a ${payload.keyLabel} triad tone`
            );
          }
          if (lhPitchToFinger.has(n.midi)) {
            assert.equal(lhPitchToFinger.get(n.midi), n.finger, `Inconsistent LH finger on ${n.noteName}`);
          }
          lhPitchToFinger.set(n.midi, n.finger);
        }
        for (const n of payload.rightHandNotes) {
          assert.ok(n.midi >= 60 && n.midi <= cfg.constraints.maxMidi, `RH ${n.noteName} out of treble range`);
          assert.ok(allowedClasses.has(noteClass(n)), `RH ${n.noteName} not diatonic to ${payload.keyLabel}`);
          assert.ok(n.finger >= 1 && n.finger <= 5);
          if (rhPitchToFinger.has(n.midi)) {
            assert.equal(rhPitchToFinger.get(n.midi), n.finger, `Inconsistent RH finger on ${n.noteName}`);
          }
          rhPitchToFinger.set(n.midi, n.finger);
        }

        // Playable monotonic hand-position finger order:
        // LH ascending MIDI -> non-increasing fingers (5 down to 1); RH ascending MIDI -> non-decreasing fingers (1 up to 5)
        const lhSorted = [...lhPitchToFinger.entries()].sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < lhSorted.length; i++) {
          assert.ok(
            lhSorted[i][1] < lhSorted[i - 1][1],
            `LH finger order invalid for ${payload.keyLabel}: ${JSON.stringify(lhSorted)}`
          );
        }
        const rhSorted = [...rhPitchToFinger.entries()].sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < rhSorted.length; i++) {
          assert.ok(
            rhSorted[i][1] > rhSorted[i - 1][1],
            `RH finger order invalid for ${payload.keyLabel}: ${JSON.stringify(rhSorted)}`
          );
        }
      }
    }
    assert.ok(seenSweepKeys.has('c-major'));
    assert.ok(seenSweepKeys.has('g-major'));
    assert.ok(seenSweepKeys.has('f-major'));
  });

  test('WP 10.9.2: rejects invalid keys, impossible MIDI ranges, and structurally valid payloads containing wrong chord tones', () => {
    const baseCfg = createDefaultGeneratorConfig({
      skillId: 'two-hand-melody-accompaniment',
      seed: 7,
      difficulty: 6,
    })!;

    // Unsupported keys must be rejected cleanly (no silent fallback to C Major)
    for (const unsupportedKey of ['d-major', 'eb-major', 'a-minor']) {
      const res = defaultExerciseRegistry.generate({
        ...baseCfg,
        constraints: { ...baseCfg.constraints, allowAccidentals: true, scaleKeyId: unsupportedKey },
      });
      assert.equal(res.ok, false, `Expected ${unsupportedKey} to be rejected`);
    }

    // Conflicting keyId vs sharpsOrFlats
    const conflicting = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: {
        ...baseCfg.constraints,
        allowAccidentals: true,
        scaleKeyId: 'g-major',
        sharpsOrFlats: -1,
      },
    });
    assert.equal(conflicting.ok, false);

    // G/F Major with allowAccidentals=false
    const disallowedG = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: { ...baseCfg.constraints, allowAccidentals: false, scaleKeyId: 'g-major', minMidi: 43, maxMidi: 74 },
    });
    assert.equal(disallowedG.ok, false);

    // Impossible MIDI ranges for G Major, F Major, and C Major
    const impossibleRanges: Array<{ keyId: string; minMidi: number; maxMidi: number }> = [
      { keyId: 'c-major', minMidi: 50, maxMidi: 72 }, // cannot fit C3
      { keyId: 'c-major', minMidi: 48, maxMidi: 66 }, // cannot fit G4
      { keyId: 'g-major', minMidi: 52, maxMidi: 74 }, // cannot place G-B-D below C4
      { keyId: 'g-major', minMidi: 43, maxMidi: 68 }, // cannot fit D4-A4
      { keyId: 'f-major', minMidi: 50, maxMidi: 72 }, // cannot fit C3 for F-A-C
      { keyId: 'f-major', minMidi: 43, maxMidi: 70 }, // cannot fit F4-C5
    ];
    for (const bad of impossibleRanges) {
      const res = defaultExerciseRegistry.generate({
        ...baseCfg,
        constraints: {
          ...baseCfg.constraints,
          allowAccidentals: bad.keyId !== 'c-major',
          scaleKeyId: bad.keyId,
          minMidi: bad.minMidi,
          maxMidi: bad.maxMidi,
        },
      });
      assert.equal(res.ok, false, `Expected ${bad.keyId} [${bad.minMidi},${bad.maxMidi}] to be rejected`);
    }

    // Validator MUST reject a structurally valid G-major payload where E3 replaces B3 as chord third
    const gValid = defaultExerciseRegistry.generate({
      ...baseCfg,
      difficulty: 6,
      constraints: {
        ...baseCfg.constraints,
        allowAccidentals: true,
        scaleKeyId: 'g-major',
        minMidi: 48,
        maxMidi: 74,
        twoHandPattern: 'patterned-bass-melody',
        timeSignature: [4, 4],
      },
    });
    assert.equal(gValid.ok, true);
    if (gValid.ok && gValid.exercise.answerPayload.kind === 'two-hand') {
      const corruptedG = {
        ...gValid.exercise,
        answerPayload: {
          ...gValid.exercise.answerPayload,
          leftHandNotes: gValid.exercise.answerPayload.leftHandNotes.map((n, idx) =>
            idx === 2
              ? {
                  ...n,
                  midi: 52,
                  noteName: 'E3',
                  letter: 'E' as const,
                  accidental: '' as const,
                  octave: 3,
                }
              : n
          ),
        },
      };
      const val = validateGeneratedExercise(corruptedG);
      assert.equal(val.valid, false, 'Validator must reject E3 inside G major tonic triad accompaniment');
    }

    // Validator MUST reject a structurally valid F-major payload where D3 replaces A3 as chord third
    const fValid = defaultExerciseRegistry.generate({
      ...baseCfg,
      difficulty: 6,
      constraints: {
        ...baseCfg.constraints,
        allowAccidentals: true,
        scaleKeyId: 'f-major',
        minMidi: 48,
        maxMidi: 72,
        twoHandPattern: 'patterned-bass-melody',
        timeSignature: [4, 4],
      },
    });
    assert.equal(fValid.ok, true);
    if (fValid.ok && fValid.exercise.answerPayload.kind === 'two-hand') {
      const corruptedF = {
        ...fValid.exercise,
        answerPayload: {
          ...fValid.exercise.answerPayload,
          leftHandNotes: fValid.exercise.answerPayload.leftHandNotes.map((n, idx) =>
            idx === 2
              ? {
                  ...n,
                  midi: 50,
                  noteName: 'D3',
                  letter: 'D' as const,
                  accidental: '' as const,
                  octave: 3,
                }
              : n
          ),
        },
      };
      const val = validateGeneratedExercise(corruptedF);
      assert.equal(val.valid, false, 'Validator must reject D3 inside F major tonic triad accompaniment');
    }
  });
});

