import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { MelodicMemoryExerciseView } from '../src/components/MelodicMemoryExerciseView.tsx';
import {
  MelodyImitationEvaluationOutcome,
  evaluateMelodyImitationAnswer,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { MelodyImitationNoteItem } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  CREATIVE_TASK_GENERATOR_ID,
  MELODY_IMITATION_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  getEnabledExerciseTypesForSkill,
  getSkillCapability,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import { createEmptyLearningState, syncLessonIntroductions } from '../src/learning/skillTracker.ts';

describe('Phase 10 WP 10.7: Melody Imitation & Musical Memory', () => {
  test('capability matrix enables melody-imitation-memory via melody-imitation-v1 and validates generator constraints', () => {
    const cap = getSkillCapability('melody-imitation-memory');
    assert.ok(cap);
    assert.equal(cap.capabilityState, 'enabled');
    assert.deepEqual(cap.generatorIds, [MELODY_IMITATION_GENERATOR_ID, CREATIVE_TASK_GENERATOR_ID]);
    assert.equal(isSkillEnabledForLearning('melody-imitation-memory'), true);
    assert.deepEqual(getEnabledExerciseTypesForSkill('melody-imitation-memory'), [
      'melody-imitation',
      'sound-to-note',
    ]);

    const cfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'melody-imitation',
      seed: 101,
      difficulty: 2,
    });
    assert.ok(cfg);
    assert.equal(cfg!.generatorId, MELODY_IMITATION_GENERATOR_ID);
    assert.equal(cfg!.exerciseType, 'melody-imitation');

    const rejectedBothHands = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        hand: 'both',
      },
    });
    assert.equal(rejectedBothHands.ok, false);

    const rejectedGrandClef = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        clef: 'grand',
      },
    });
    assert.equal(rejectedGrandClef.ok, false);

    const rejectedNarrowRange = defaultExerciseRegistry.generate({
      ...cfg!,
      constraints: {
        ...cfg!.constraints,
        minMidi: 60,
        maxMidi: 62, // Only C4 and D4 diatonically
      },
    });
    assert.equal(rejectedNarrowRange.ok, false);
  });

  test('staged progression 1..5 generates deterministic phrases with canonical playback timing matching answers', () => {
    const stageChecks = [
      { difficulty: 1, minNotes: 2, maxNotes: 3, delayMs: 0, rhythmVar: false, maxMidi: 64 },
      { difficulty: 2, minNotes: 3, maxNotes: 4, delayMs: 0, rhythmVar: false, maxMidi: 67 },
      { difficulty: 3, minNotes: 4, maxNotes: 5, delayMs: 400, rhythmVar: false, maxMidi: 67 },
      { difficulty: 4, minNotes: 4, maxNotes: 5, delayMs: 700, rhythmVar: true, maxMidi: 69 },
      { difficulty: 5, minNotes: 5, maxNotes: 6, delayMs: 1100, rhythmVar: true, maxMidi: 72 },
    ];

    for (const check of stageChecks) {
      const baseCfg = createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: 'melody-imitation',
        seed: 500 + check.difficulty,
        difficulty: check.difficulty,
      });
      assert.ok(baseCfg);

      const cfg = {
        ...baseCfg!,
        difficulty: check.difficulty,
        constraints: {
          ...baseCfg!.constraints,
          minMidi: 60,
          maxMidi: 72,
          allowAccidentals: check.difficulty >= 5,
        },
      };

      const resA = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      const resB = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(resA.ok, true, `Generation failed at difficulty ${check.difficulty}`);
      assert.equal(resB.ok, true);
      if (!resA.ok || !resB.ok) continue;

      // Determinism
      assert.equal(resA.exercise.fingerprint, resB.exercise.fingerprint);
      assert.deepEqual(resA.exercise.answerPayload, resB.exercise.answerPayload);

      const payload = resA.exercise.answerPayload;
      assert.equal(payload.kind, 'melody-imitation');
      if (payload.kind !== 'melody-imitation') continue;

      assert.equal(payload.stage, check.difficulty);
      assert.equal(payload.memoryDelayMs, check.delayMs);
      assert.equal(payload.hasRhythmVariation, check.rhythmVar);
      assert.ok(
        payload.notes.length >= check.minNotes && payload.notes.length <= check.maxNotes,
        `Stage ${check.difficulty} note count ${payload.notes.length} out of bounds`
      );
      assert.ok(new Set(payload.expectedMidis).size >= 2);

      // Canonical playback-to-answer synchronization check
      const msPerBeat = 60000 / payload.tempoBpm;
      for (let i = 0; i < payload.notes.length; i++) {
        const item: MelodyImitationNoteItem = payload.notes[i];
        assert.equal(item.midi, payload.expectedMidis[i]);
        assert.equal(item.durationBeats, payload.expectedDurationsBeats[i]);
        assert.equal(item.midi, payload.expectedNotes[i].midi);
        assert.equal(item.startBeat, payload.expectedNotes[i].startBeat);
        assert.equal(item.durationBeats, payload.expectedNotes[i].durationBeats);
        assert.equal(item.onsetMs, Math.round(item.startBeat * msPerBeat));
        assert.equal(item.durationMs, Math.round(item.durationBeats * msPerBeat));
      }

      if (!check.rhythmVar) {
        assert.ok(payload.expectedDurationsBeats.every((d) => d === 1));
      }
      if (check.difficulty <= 3 && payload.keyId === 'c-major') {
        assert.ok(payload.expectedMidis.every((m) => m <= check.maxMidi));
      }
    }

    // Verify sound-to-note ear-to-notation mode produces 4 unique choices matching expectedMidis
    const choiceCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      seed: 88,
      difficulty: 3,
    });
    assert.ok(choiceCfg);
    const choiceRes = defaultExerciseRegistry.generate(choiceCfg!);
    assert.equal(choiceRes.ok, true);
    if (choiceRes.ok && choiceRes.exercise.answerPayload.kind === 'melody-imitation') {
      const p = choiceRes.exercise.answerPayload;
      assert.equal(p.mode, 'identify-notation');
      assert.equal(p.choices?.length, 4);
      const uniqueSequences = new Set(p.choices?.map((c) => c.midis.join(',')));
      assert.equal(uniqueSequences.size, 4);
      const expectedChoice = p.choices?.find((c) => c.id === p.expectedChoiceId);
      assert.ok(expectedChoice);
      assert.deepEqual(expectedChoice!.midis, p.expectedMidis);
    }

    // 50-seed sweep across both exercise types and stages 1..5
    for (let d = 1; d <= 5; d++) {
      for (let s = 1; s <= 5; s++) {
        for (const exerciseType of ['melody-imitation', 'sound-to-note'] as const) {
          const base = createDefaultGeneratorConfig({
            skillId: 'melody-imitation-memory',
            exerciseType,
            seed: s * 29 + d,
            difficulty: d,
          });
          assert.ok(base);
          const sweepRes = defaultExerciseRegistry.generate({
            ...base!,
            difficulty: d,
            constraints: {
              ...base!.constraints,
              allowAccidentals: d >= 5,
            },
          });
          assert.equal(
            sweepRes.ok,
            true,
            `Sweep failed for ${exerciseType} d=${d}, s=${s}`
          );
        }
      }
    }
  });

  test('validator rejects corrupted playback/answer mismatches, disallowed accidentals, invalid memory pauses, and duplicate choices', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      seed: 71,
      difficulty: 2,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate({
      ...cfg!,
      difficulty: 2,
      constraints: {
        ...cfg!.constraints,
        allowAccidentals: false,
      },
    });
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'melody-imitation') return;

    const validEx = res.exercise;
    const validPayload = res.exercise.answerPayload;

    // 1. Mismatched expectedMidis vs canonical notes
    const mismatchedMidis = validateGeneratedExercise({
      ...validEx,
      answerPayload: {
        ...validPayload,
        expectedMidis: validPayload.expectedMidis.map((m, i) => (i === 0 ? m + 1 : m)),
      },
    });
    assert.equal(mismatchedMidis.valid, false);

    // 2. Negative memoryDelayMs
    const negativeDelay = validateGeneratedExercise({
      ...validEx,
      answerPayload: {
        ...validPayload,
        memoryDelayMs: -100,
      },
    });
    assert.equal(negativeDelay.valid, false);

    // 3. Disallowed accidental when allowAccidentals is false
    const accidentalLeak = validateGeneratedExercise({
      ...validEx,
      answerPayload: {
        ...validPayload,
        notes: validPayload.notes.map((n, i) =>
          i === 0 ? { ...n, midi: 61, noteName: 'C#4', accidental: '#' } : n
        ),
        expectedMidis: validPayload.expectedMidis.map((m, i) => (i === 0 ? 61 : m)),
      },
    });
    assert.equal(accidentalLeak.valid, false);

    // 4. Stage <= 3 claiming uniform rhythm but containing mixed beat lengths
    const badUniformRhythm = validateGeneratedExercise({
      ...validEx,
      answerPayload: {
        ...validPayload,
        hasRhythmVariation: false,
        expectedDurationsBeats: validPayload.expectedDurationsBeats.map((_, i) =>
          i === 0 ? 0.5 : 1
        ),
      },
    });
    assert.equal(badUniformRhythm.valid, false);

    // 5. Duplicate choice pitch sequence in sound-to-note mode
    const duplicateChoices = validateGeneratedExercise({
      ...validEx,
      answerPayload: {
        ...validPayload,
        choices: validPayload.choices?.map((c) => ({
          ...c,
          midis: [...validPayload.expectedMidis],
        })),
      },
    });
    assert.equal(duplicateChoices.valid, false);
  });

  test('evaluator distinguishes pitch, order, octave, missed-note, and rhythm errors across reproduce and sound-to-note modes', () => {
    // Reproduce mode (Stage 4 with rhythm variation)
    const cfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'melody-imitation',
      seed: 33,
      difficulty: 4,
    });
    assert.ok(cfg);
    const res = defaultExerciseRegistry.generate({
      ...cfg!,
      difficulty: 4,
    });
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'melody-imitation') return;

    const ex = res.exercise;
    const payload = res.exercise.answerPayload;
    const expected = payload.expectedMidis;

    // 1. Exact reproduction with proportional rhythmic intervals -> correct
    const proportionalIntervals = payload.expectedDurationsBeats
      .slice(0, expected.length - 1)
      .map((beats) => beats * 600);
    const exactOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: expected,
      playedIntervalsMs: proportionalIntervals,
      responseMs: 2400,
    });
    assert.equal(exactOutcome.correct, true);
    assert.equal(exactOutcome.accuracy, 1);
    assert.deepEqual(exactOutcome.errorCategories, []);

    // 2. Incomplete phrase -> missed-note
    const missedOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: expected.slice(0, expected.length - 1),
    });
    assert.equal(missedOutcome.correct, false);
    assert.ok(missedOutcome.errorCategories.includes('missed-note'));

    // 3. Exact same pitch multiset, reordered -> wrong-order
    const swapIdx = expected.findIndex((m, idx) => idx < expected.length - 1 && m !== expected[idx + 1]);
    assert.ok(swapIdx >= 0, 'Expected at least two adjacent distinct pitches');
    const reordered = [...expected];
    [reordered[swapIdx], reordered[swapIdx + 1]] = [reordered[swapIdx + 1], reordered[swapIdx]];
    const orderOutcome: MelodyImitationEvaluationOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: reordered,
    });
    assert.equal(orderOutcome.correct, false);
    assert.ok(orderOutcome.errorCategories.includes('wrong-order'));
    assert.ok(orderOutcome.orderErrorCount >= 2);
    assert.equal(orderOutcome.pitchErrorCount, 0);
    assert.equal(orderOutcome.octaveErrorCount, 0);

    // 4. Shifted up one octave -> wrong-octave
    const octaveShifted = expected.map((m) => m + 12);
    const octaveOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: octaveShifted,
    });
    assert.equal(octaveOutcome.correct, false);
    assert.ok(octaveOutcome.errorCategories.includes('wrong-octave'));
    assert.equal(octaveOutcome.octaveErrorCount, expected.length);
    assert.equal(octaveOutcome.pitchErrorCount, 0);

    // 5. Wrong pitch substituted -> wrong-pitch
    const wrongPitch = [...expected];
    const maxExp = Math.max(...expected);
    wrongPitch[1] = maxExp + 5; // Distinct non-octave pitch not in expected multiset
    const pitchOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: wrongPitch,
    });
    assert.equal(pitchOutcome.correct, false);
    assert.ok(pitchOutcome.errorCategories.includes('wrong-pitch'));
    assert.ok(pitchOutcome.pitchErrorCount >= 1);

    // 6. Right pitches & order, severely distorted rhythm -> rhythm-mismatch
    const distortedIntervals = expected.slice(0, -1).map((_, idx) => (idx === 0 ? 40 : 2500));
    const rhythmOutcome = evaluateMelodyImitationAnswer(ex, {
      playedMidis: expected,
      playedIntervalsMs: distortedIntervals,
    });
    assert.equal(rhythmOutcome.correct, false);
    assert.ok(rhythmOutcome.errorCategories.includes('rhythm-mismatch'));
    assert.ok(rhythmOutcome.rhythmErrorCount >= 1);

    // 7. Sound-to-note multiple-choice evaluation (correct + order distractor)
    const choiceCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      seed: 44,
      difficulty: 3,
    });
    assert.ok(choiceCfg);
    const choiceRes = defaultExerciseRegistry.generate(choiceCfg!);
    assert.equal(choiceRes.ok, true);
    if (choiceRes.ok && choiceRes.exercise.answerPayload.kind === 'melody-imitation') {
      const cp = choiceRes.exercise.answerPayload;
      const rightChoiceOutcome = evaluateMelodyImitationAnswer(choiceRes.exercise, {
        selectedChoiceId: cp.expectedChoiceId,
        responseMs: 1100,
      });
      assert.equal(rightChoiceOutcome.correct, true);
      assert.equal(rightChoiceOutcome.accuracy, 1);

      const orderDistractor = cp.choices?.find((c) => c.distractorKind === 'wrong-order');
      if (orderDistractor) {
        const orderChoiceOutcome = evaluateMelodyImitationAnswer(choiceRes.exercise, {
          selectedChoiceId: orderDistractor.id,
          responseMs: 1300,
        });
        assert.equal(orderChoiceOutcome.correct, false);
        assert.ok(orderChoiceOutcome.errorCategories.includes('wrong-order'));
        assert.equal(orderChoiceOutcome.orderErrorCount, 1);
      }
    }
  });

  test('integrates cleanly with adaptive recommendations and MelodicMemoryExerciseView / ExerciseRunner SSR', () => {
    const t0 = 1_700_000_000_000;
    const completed = ['lesson-middle-c', 'lesson-treble-clef'];
    const state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      completedLessonIds: completed,
      preferredSkillId: 'melody-imitation-memory',
    });

    assert.equal(plan.unavailableOverrideReason, undefined);
    const item = plan.items.find((i) => i.skillId === 'melody-imitation-memory');
    assert.ok(item, 'Expected adaptive plan to schedule melody-imitation-memory');

    // SSR test 1: Keyboard reproduction view
    const reproCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'melody-imitation',
      seed: 202,
      difficulty: 3,
    });
    assert.ok(reproCfg);
    const reproRes = defaultExerciseRegistry.generate(reproCfg!);
    assert.equal(reproRes.ok, true);
    if (reproRes.ok && reproRes.exercise.answerPayload.kind === 'melody-imitation') {
      const viewHtml = renderToStaticMarkup(
        React.createElement(MelodicMemoryExerciseView, {
          exercise: reproRes.exercise,
          payload: reproRes.exercise.answerPayload,
          activeMidiNotes: new Set<number>(),
          playedMidis: [],
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onSelectChoice: () => {},
          onClearPlayed: () => {},
          onSubmitPlayed: () => {},
        })
      );
      assert.match(viewHtml, /Hear Phrase/);
      assert.match(viewHtml, /Memory pause: 0\.4s/);
      assert.match(viewHtml, /Check Phrase/);

      const runnerHtml = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: reproRes.exercise,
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
      assert.match(runnerHtml, /Hear Phrase/);
      assert.match(runnerHtml, /Clear Notes/);
    }

    // SSR test 2: Ear-to-notation choice view
    const choiceCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      seed: 205,
      difficulty: 2,
    });
    assert.ok(choiceCfg);
    const choiceRes = defaultExerciseRegistry.generate(choiceCfg!);
    assert.equal(choiceRes.ok, true);
    if (choiceRes.ok && choiceRes.exercise.answerPayload.kind === 'melody-imitation') {
      const choiceHtml = renderToStaticMarkup(
        React.createElement(MelodicMemoryExerciseView, {
          exercise: choiceRes.exercise,
          payload: choiceRes.exercise.answerPayload,
          activeMidiNotes: new Set<number>(),
          playedMidis: [],
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onSelectChoice: () => {},
          onClearPlayed: () => {},
          onSubmitPlayed: () => {},
        })
      );
      assert.match(choiceHtml, /Select the note sequence that matches what you heard/);
    }
  });
});
