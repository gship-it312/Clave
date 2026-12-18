import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { evaluateWaitStepInput } from '../src/engine/practiceEngine.ts';
import {
  evaluateScaleAnswer,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import {
  defaultExerciseRegistry,
  exerciseToPracticeInput,
} from '../src/learning/exercise/exerciseRegistry.ts';
import {
  SCALE_EXERCISE_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import {
  SCALE_PATTERN_DEFINITIONS,
  lookupScalePattern,
  validateScalePatternDefinition,
} from '../src/learning/exercise/scaleDefinitions.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  getEnabledExerciseTypesForSkill,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import {
  createEmptyLearningState,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';

describe('Phase 10 WP 10.1: Ordered Scale Exercises & Explicit Piano Fingering', () => {
  test('all explicit scale definitions pass pitch, diatonic spelling, and crossing validation', () => {
    assert.ok(SCALE_PATTERN_DEFINITIONS.length >= 20);
    for (const def of SCALE_PATTERN_DEFINITIONS) {
      const res = validateScalePatternDefinition(def);
      assert.equal(res.valid, true, `Scale ${def.id} failed validation: ${res.errors.join('; ')}`);
    }

    // C Major ascending & descending both hands
    const cRhUp = lookupScalePattern({
      keyId: 'c-major',
      mode: 'major',
      hand: 'right',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.deepEqual(cRhUp.pitches, [60, 62, 64, 65, 67, 69, 71, 72]);
    assert.deepEqual(cRhUp.fingers, [1, 2, 3, 1, 2, 3, 4, 5]);
    assert.deepEqual(cRhUp.crossingIndices, [3]);
    assert.equal(cRhUp.transitions[3], 'thumb-under');

    const cRhDown = lookupScalePattern({
      keyId: 'c-major',
      mode: 'major',
      hand: 'right',
      direction: 'descending',
      octaves: 1,
    })!;
    assert.deepEqual(cRhDown.pitches, [72, 71, 69, 67, 65, 64, 62, 60]);
    assert.deepEqual(cRhDown.fingers, [5, 4, 3, 2, 1, 3, 2, 1]);
    assert.deepEqual(cRhDown.crossingIndices, [5]);
    assert.equal(cRhDown.transitions[5], 'finger-over');

    const cLhUp = lookupScalePattern({
      keyId: 'c-major',
      mode: 'major',
      hand: 'left',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.deepEqual(cLhUp.pitches, [48, 50, 52, 53, 55, 57, 59, 60]);
    assert.deepEqual(cLhUp.fingers, [5, 4, 3, 2, 1, 3, 2, 1]);
    assert.deepEqual(cLhUp.crossingIndices, [5]);
    assert.equal(cLhUp.transitions[5], 'finger-over');

    const cLhDown = lookupScalePattern({
      keyId: 'c-major',
      mode: 'major',
      hand: 'left',
      direction: 'descending',
      octaves: 1,
    })!;
    assert.deepEqual(cLhDown.pitches, [60, 59, 57, 55, 53, 52, 50, 48]);
    assert.deepEqual(cLhDown.fingers, [1, 2, 3, 1, 2, 3, 4, 5]);
    assert.deepEqual(cLhDown.crossingIndices, [3]);
    assert.equal(cLhDown.transitions[3], 'thumb-under');

    // F Major RH uses non-C fingering 1-2-3-4-1-2-3-4 so thumb avoids Bb4
    const fRhUp = lookupScalePattern({
      keyId: 'f-major',
      mode: 'major',
      hand: 'right',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.deepEqual(fRhUp.spellings, ['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5']);
    assert.deepEqual(fRhUp.fingers, [1, 2, 3, 4, 1, 2, 3, 4]);
    assert.deepEqual(fRhUp.crossingIndices, [4]);

    // A Harmonic Minor spells G#5 properly
    const aHarmRhUp = lookupScalePattern({
      keyId: 'a-minor',
      mode: 'harmonic-minor',
      hand: 'right',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.deepEqual(aHarmRhUp.spellings, ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5']);
    assert.deepEqual(aHarmRhUp.fingers, [1, 2, 3, 1, 2, 3, 4, 5]);
  });

  test('rejects undefined or unverified scale requests instead of falling back to modulo cycling', () => {
    const base = createDefaultGeneratorConfig({
      skillId: 'scale-major-crossover',
      exerciseType: 'scale-practice',
      seed: 1,
      difficulty: 4,
    })!;

    // Unknown key without explicit fingering definition
    const unknownKey = defaultExerciseRegistry.generate({
      ...base,
      constraints: { ...base.constraints, scaleKeyId: 'eb-major' },
    });
    assert.equal(unknownKey.ok, false);

    // Unsupported 2-octave F Major
    const unverifiedOctaves = defaultExerciseRegistry.generate({
      ...base,
      constraints: { ...base.constraints, scaleKeyId: 'f-major', scaleOctaves: 2 },
    });
    assert.equal(unverifiedOctaves.ok, false);

    // Unsupported two-hand simultaneous scale in WP 10.1
    const bothHands = defaultExerciseRegistry.generate({
      ...base,
      constraints: { ...base.constraints, hand: 'both' },
    });
    assert.equal(bothHands.ok, false);
  });

  test('generates deterministic, staged scale exercises across all 4 modes and harmonic minor', () => {
    // Determinism check for identical seed
    const cfg1 = createDefaultGeneratorConfig({
      skillId: 'scale-major-crossover',
      exerciseType: 'scale-practice',
      seed: 14,
      difficulty: 2,
    })!;
    const a = defaultExerciseRegistry.generate(cfg1, 1_700_000_000_000);
    const b = defaultExerciseRegistry.generate(cfg1, 1_700_000_000_000);
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    if (a.ok && b.ok) {
      assert.deepEqual(a.exercise, b.exercise);
      assert.equal(a.exercise.generatorId, SCALE_EXERCISE_GENERATOR_ID);
    }

    // Stage 1 (difficulty 2) stays strictly C Major 1-octave RH ascending
    for (let seed = 1; seed <= 20; seed++) {
      const res = defaultExerciseRegistry.generate(
        createDefaultGeneratorConfig({
          skillId: 'scale-major-crossover',
          exerciseType: 'scale-practice',
          seed,
          difficulty: 2,
        })!,
        1_700_000_000_000
      );
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      assert.equal(validateGeneratedExercise(res.exercise).valid, true);
      assert.equal(res.exercise.answerPayload.kind, 'scale');
      if (res.exercise.answerPayload.kind !== 'scale') continue;
      assert.equal(res.exercise.answerPayload.keyId, 'c-major');
      assert.equal(res.exercise.answerPayload.hand, 'right');
      assert.equal(res.exercise.answerPayload.direction, 'ascending');
      assert.equal(res.exercise.answerPayload.octaves, 1);
    }

    // Stage 5 (difficulty 6) reaches additional keys (G, F, D) and 2-octave C Major across both hands
    const seenKeys = new Set<string>();
    const seenHands = new Set<string>();
    const seenModes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const res = defaultExerciseRegistry.generate(
        createDefaultGeneratorConfig({
          skillId: 'scale-major-crossover',
          exerciseType: 'scale-practice',
          seed,
          difficulty: 6,
        })!,
        1_700_000_000_000
      );
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      assert.equal(validateGeneratedExercise(res.exercise).valid, true);
      if (res.exercise.answerPayload.kind === 'scale') {
        seenKeys.add(res.exercise.answerPayload.keyId);
        seenHands.add(res.exercise.answerPayload.hand);
        seenModes.add(res.exercise.answerPayload.mode);
      }
    }
    assert.ok(seenKeys.has('c-major'));
    assert.ok(seenKeys.has('g-major') || seenKeys.has('f-major') || seenKeys.has('d-major'));
    assert.ok(seenHands.has('right') && seenHands.has('left'));
    assert.ok(seenModes.has('next-note'));
    assert.ok(seenModes.has('select-fingering'));
    assert.ok(seenModes.has('identify-crossing'));
    assert.ok(seenModes.has('play-scale'));

    // Harmonic minor generation across seeds
    for (let seed = 1; seed <= 12; seed++) {
      const hm = defaultExerciseRegistry.generate(
        createDefaultGeneratorConfig({
          skillId: 'scale-harmonic-minor',
          exerciseType: 'scale-practice',
          seed,
          difficulty: 5,
        })!,
        1_700_000_000_000
      );
      assert.equal(hm.ok, true);
      if (hm.ok && hm.exercise.answerPayload.kind === 'scale') {
        assert.equal(hm.exercise.answerPayload.scaleMode, 'harmonic-minor');
        assert.ok(hm.exercise.answerPayload.notes.some((n) => n.noteName.startsWith('G#')));
      }
    }
  });

  test('evaluates all 4 scale modes accurately with instructional feedback and Practice Engine compatibility', () => {
    const baseCfg = createDefaultGeneratorConfig({
      skillId: 'scale-major-crossover',
      exerciseType: 'scale-practice',
      seed: 3,
      difficulty: 2,
    })!;

    // 1. next-note (supports both choice buttons AND MIDI/keyboard input)
    const nextNoteGen = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: { ...baseCfg.constraints, scaleExerciseMode: 'next-note' },
    });
    assert.equal(nextNoteGen.ok, true);
    if (nextNoteGen.ok && nextNoteGen.exercise.answerPayload.kind === 'scale') {
      const ex = nextNoteGen.exercise;
      const payload = ex.answerPayload;
      if (payload.kind === 'scale') {
        const wrongOctave = evaluateScaleAnswer(ex, {
          playedMidi: (payload.expectedMidi ?? 65) - 12,
        });
        assert.equal(wrongOctave.correct, false);
        assert.deepEqual(wrongOctave.errorCategories, ['wrong-octave']);

        const rightMidi = evaluateScaleAnswer(ex, {
          playedMidi: payload.expectedMidi!,
          usedHint: true,
        });
        assert.equal(rightMidi.correct, true);
        assert.equal(rightMidi.completed, true);
      }
    }

    // 2. select-fingering
    const fingerGen = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: { ...baseCfg.constraints, scaleExerciseMode: 'select-fingering' },
    });
    assert.equal(fingerGen.ok, true);
    if (fingerGen.ok && fingerGen.exercise.answerPayload.kind === 'scale') {
      const ex = fingerGen.exercise;
      const payload = ex.answerPayload;
      if (payload.kind === 'scale') {
        const rightFinger = evaluateScaleAnswer(ex, {
          selectedChoiceId: payload.expectedChoiceId,
        });
        assert.equal(rightFinger.correct, true);
        assert.match(rightFinger.feedback, /finger \d/i);
      }
    }

    // 3. identify-crossing (choice labels must NOT spoil finger numbers before submission)
    const crossGen = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: { ...baseCfg.constraints, scaleExerciseMode: 'identify-crossing' },
    });
    assert.equal(crossGen.ok, true);
    if (crossGen.ok && crossGen.exercise.answerPayload.kind === 'scale') {
      const ex = crossGen.exercise;
      const payload = ex.answerPayload;
      if (payload.kind === 'scale') {
        for (const c of payload.choices ?? []) {
          assert.equal(/\(\d\)/.test(c.label), false, `Choice label "${c.label}" leaked finger hint`);
        }
        const wrongCross = evaluateScaleAnswer(ex, {
          selectedChoiceId: payload.choices!.find((c) => c.id !== payload.expectedChoiceId)!.id,
        });
        assert.equal(wrongCross.correct, false);
        assert.match(wrongCross.feedback, /E4 \(3\) → F4 \(1\)/);

        const rightCross = evaluateScaleAnswer(ex, {
          selectedChoiceId: payload.expectedChoiceId,
        });
        assert.equal(rightCross.correct, true);
      }
    }

    // 4. play-scale via Practice Engine Wait Mode
    const playGen = defaultExerciseRegistry.generate({
      ...baseCfg,
      constraints: { ...baseCfg.constraints, scaleExerciseMode: 'play-scale' },
    });
    assert.equal(playGen.ok, true);
    if (playGen.ok) {
      const input = exerciseToPracticeInput(playGen.exercise)!;
      assert.equal(input.steps.length, 8);
      const attempts = [];
      let seq = 1;
      for (const step of input.steps) {
        const stepRes = evaluateWaitStepInput({
          step,
          playedMidi: step.notes[0].midi,
          activeHeldMidis: new Set([step.notes[0].midi]),
          satisfiedNoteIds: new Set(),
          recordedNoteIds: new Set(),
          timestampMs: 1000 + seq * 400,
          attemptSeq: seq++,
        });
        assert.equal(stepRes.outcome, 'matched');
        attempts.push(...stepRes.newAttempts);
      }
      const summary = summarizeSequencePerformanceExercise({
        exercise: playGen.exercise,
        attempts,
        maxStreak: 8,
        durationSec: 5,
      });
      assert.equal(summary.correct, true);
      assert.equal(summary.accuracy, 1);

      // Renders cleanly via ExerciseRunner & ScaleExerciseView
      const html = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: playGen.exercise,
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
      assert.match(html, /Fingering pattern/);
      assert.match(html, /Thumb-under: E4 \(3\) → F4 \(1\)/);
    }
  });

  test('enables scale skills in capability matrix and adaptive recommendations strictly via scale-practice', () => {
    assert.equal(isSkillEnabledForLearning('scale-major-crossover'), true);
    assert.equal(isSkillEnabledForLearning('scale-harmonic-minor'), true);
    assert.deepEqual(getEnabledExerciseTypesForSkill('scale-major-crossover'), ['scale-practice']);
    assert.deepEqual(getEnabledExerciseTypesForSkill('scale-harmonic-minor'), ['scale-practice']);

    const t0 = 1_700_000_000_000;
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef', 'lesson-thumb-under'],
      t0
    );
    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef', 'lesson-thumb-under'],
      preferredSkillId: 'scale-major-crossover',
    });

    assert.equal(plan.unavailableOverrideReason, undefined);
    const scaleItem = plan.items.find((i) => i.skillId === 'scale-major-crossover');
    assert.ok(scaleItem);
    assert.equal(scaleItem.exerciseType, 'scale-practice');
    assert.equal(scaleItem.generatorConfig?.generatorId, SCALE_EXERCISE_GENERATOR_ID);
  });

  test('WP 10.9.3: verifies all 28 registered scale definitions against an independent table-driven musical & fingering oracle', () => {
    interface IndependentScaleExpectation {
      id: string;
      keyId: string;
      mode: 'major' | 'harmonic-minor';
      hand: 'right' | 'left';
      direction: 'ascending' | 'descending' | 'ascending-descending';
      octaves: number;
      clef: 'treble' | 'bass';
      sharpsOrFlats: number;
      preferFlats: boolean;
      pitches: number[];
      spellings: string[];
      fingers: number[];
      crossingIndices: number[];
      crossingTransitions: ('thumb-under' | 'finger-over')[];
    }

    const EXPECTED_SCALE_TABLE: IndependentScaleExpectation[] = [
      // C Major 1-octave (6)
      {
        id: 'c-major:major:right:ascending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [60, 62, 64, 65, 67, 69, 71, 72],
        spellings: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'c-major:major:right:descending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'right',
        direction: 'descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [72, 71, 69, 67, 65, 64, 62, 60],
        spellings: ['C5', 'B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'c-major:major:right:ascending-descending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending-descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60],
        spellings: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [3, 12],
        crossingTransitions: ['thumb-under', 'finger-over'],
      },
      {
        id: 'c-major:major:left:ascending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [48, 50, 52, 53, 55, 57, 59, 60],
        spellings: ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'c-major:major:left:descending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'left',
        direction: 'descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [60, 59, 57, 55, 53, 52, 50, 48],
        spellings: ['C4', 'B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'c-major:major:left:ascending-descending:oct1',
        keyId: 'c-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending-descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [48, 50, 52, 53, 55, 57, 59, 60, 59, 57, 55, 53, 52, 50, 48],
        spellings: ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [5, 10],
        crossingTransitions: ['finger-over', 'thumb-under'],
      },
      // C Major 2-octave (4)
      {
        id: 'c-major:major:right:ascending:oct2',
        keyId: 'c-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending',
        octaves: 2,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84],
        spellings: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3, 7, 10],
        crossingTransitions: ['thumb-under', 'thumb-under', 'thumb-under'],
      },
      {
        id: 'c-major:major:right:descending:oct2',
        keyId: 'c-major',
        mode: 'major',
        hand: 'right',
        direction: 'descending',
        octaves: 2,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [84, 83, 81, 79, 77, 76, 74, 72, 71, 69, 67, 65, 64, 62, 60],
        spellings: ['C6', 'B5', 'A5', 'G5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5, 8, 12],
        crossingTransitions: ['finger-over', 'finger-over', 'finger-over'],
      },
      {
        id: 'c-major:major:left:ascending:oct2',
        keyId: 'c-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending',
        octaves: 2,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [36, 38, 40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
        spellings: ['C2', 'D2', 'E2', 'F2', 'G2', 'A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5, 8, 12],
        crossingTransitions: ['finger-over', 'finger-over', 'finger-over'],
      },
      {
        id: 'c-major:major:left:descending:oct2',
        keyId: 'c-major',
        mode: 'major',
        hand: 'left',
        direction: 'descending',
        octaves: 2,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [60, 59, 57, 55, 53, 52, 50, 48, 47, 45, 43, 41, 40, 38, 36],
        spellings: ['C4', 'B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3', 'B2', 'A2', 'G2', 'F2', 'E2', 'D2', 'C2'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3, 7, 10],
        crossingTransitions: ['thumb-under', 'thumb-under', 'thumb-under'],
      },
      // G Major 1-octave (4)
      {
        id: 'g-major:major:right:ascending:oct1',
        keyId: 'g-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 1,
        preferFlats: false,
        pitches: [67, 69, 71, 72, 74, 76, 78, 79],
        spellings: ['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'g-major:major:right:descending:oct1',
        keyId: 'g-major',
        mode: 'major',
        hand: 'right',
        direction: 'descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 1,
        preferFlats: false,
        pitches: [79, 78, 76, 74, 72, 71, 69, 67],
        spellings: ['G5', 'F#5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'g-major:major:left:ascending:oct1',
        keyId: 'g-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 1,
        preferFlats: false,
        pitches: [43, 45, 47, 48, 50, 52, 54, 55],
        spellings: ['G2', 'A2', 'B2', 'C3', 'D3', 'E3', 'F#3', 'G3'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'g-major:major:left:descending:oct1',
        keyId: 'g-major',
        mode: 'major',
        hand: 'left',
        direction: 'descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 1,
        preferFlats: false,
        pitches: [55, 54, 52, 50, 48, 47, 45, 43],
        spellings: ['G3', 'F#3', 'E3', 'D3', 'C3', 'B2', 'A2', 'G2'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      // F Major 1-octave (4)
      {
        id: 'f-major:major:right:ascending:oct1',
        keyId: 'f-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: -1,
        preferFlats: true,
        pitches: [65, 67, 69, 70, 72, 74, 76, 77],
        spellings: ['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5'],
        fingers: [1, 2, 3, 4, 1, 2, 3, 4],
        crossingIndices: [4],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'f-major:major:right:descending:oct1',
        keyId: 'f-major',
        mode: 'major',
        hand: 'right',
        direction: 'descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: -1,
        preferFlats: true,
        pitches: [77, 76, 74, 72, 70, 69, 67, 65],
        spellings: ['F5', 'E5', 'D5', 'C5', 'Bb4', 'A4', 'G4', 'F4'],
        fingers: [4, 3, 2, 1, 4, 3, 2, 1],
        crossingIndices: [4],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'f-major:major:left:ascending:oct1',
        keyId: 'f-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: -1,
        preferFlats: true,
        pitches: [41, 43, 45, 46, 48, 50, 52, 53],
        spellings: ['F2', 'G2', 'A2', 'Bb2', 'C3', 'D3', 'E3', 'F3'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'f-major:major:left:descending:oct1',
        keyId: 'f-major',
        mode: 'major',
        hand: 'left',
        direction: 'descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: -1,
        preferFlats: true,
        pitches: [53, 52, 50, 48, 46, 45, 43, 41],
        spellings: ['F3', 'E3', 'D3', 'C3', 'Bb2', 'A2', 'G2', 'F2'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      // D Major 1-octave (4)
      {
        id: 'd-major:major:right:ascending:oct1',
        keyId: 'd-major',
        mode: 'major',
        hand: 'right',
        direction: 'ascending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 2,
        preferFlats: false,
        pitches: [62, 64, 66, 67, 69, 71, 73, 74],
        spellings: ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'd-major:major:right:descending:oct1',
        keyId: 'd-major',
        mode: 'major',
        hand: 'right',
        direction: 'descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 2,
        preferFlats: false,
        pitches: [74, 73, 71, 69, 67, 66, 64, 62],
        spellings: ['D5', 'C#5', 'B4', 'A4', 'G4', 'F#4', 'E4', 'D4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'd-major:major:left:ascending:oct1',
        keyId: 'd-major',
        mode: 'major',
        hand: 'left',
        direction: 'ascending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 2,
        preferFlats: false,
        pitches: [50, 52, 54, 55, 57, 59, 61, 62],
        spellings: ['D3', 'E3', 'F#3', 'G3', 'A3', 'B3', 'C#4', 'D4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'd-major:major:left:descending:oct1',
        keyId: 'd-major',
        mode: 'major',
        hand: 'left',
        direction: 'descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 2,
        preferFlats: false,
        pitches: [62, 61, 59, 57, 55, 54, 52, 50],
        spellings: ['D4', 'C#4', 'B3', 'A3', 'G3', 'F#3', 'E3', 'D3'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      // A Harmonic Minor 1-octave (6)
      {
        id: 'a-minor:harmonic-minor:right:ascending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'right',
        direction: 'ascending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [69, 71, 72, 74, 76, 77, 80, 81],
        spellings: ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'a-minor:harmonic-minor:right:descending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'right',
        direction: 'descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [81, 80, 77, 76, 74, 72, 71, 69],
        spellings: ['A5', 'G#5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'a-minor:harmonic-minor:right:ascending-descending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'right',
        direction: 'ascending-descending',
        octaves: 1,
        clef: 'treble',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [69, 71, 72, 74, 76, 77, 80, 81, 80, 77, 76, 74, 72, 71, 69],
        spellings: ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5', 'G#5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [3, 12],
        crossingTransitions: ['thumb-under', 'finger-over'],
      },
      {
        id: 'a-minor:harmonic-minor:left:ascending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'left',
        direction: 'ascending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [45, 47, 48, 50, 52, 53, 56, 57],
        spellings: ['A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G#3', 'A3'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1],
        crossingIndices: [5],
        crossingTransitions: ['finger-over'],
      },
      {
        id: 'a-minor:harmonic-minor:left:descending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'left',
        direction: 'descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [57, 56, 53, 52, 50, 48, 47, 45],
        spellings: ['A3', 'G#3', 'F3', 'E3', 'D3', 'C3', 'B2', 'A2'],
        fingers: [1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [3],
        crossingTransitions: ['thumb-under'],
      },
      {
        id: 'a-minor:harmonic-minor:left:ascending-descending:oct1',
        keyId: 'a-minor',
        mode: 'harmonic-minor',
        hand: 'left',
        direction: 'ascending-descending',
        octaves: 1,
        clef: 'bass',
        sharpsOrFlats: 0,
        preferFlats: false,
        pitches: [45, 47, 48, 50, 52, 53, 56, 57, 56, 53, 52, 50, 48, 47, 45],
        spellings: ['A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G#3', 'A3', 'G#3', 'F3', 'E3', 'D3', 'C3', 'B2', 'A2'],
        fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
        crossingIndices: [5, 10],
        crossingTransitions: ['finger-over', 'thumb-under'],
      },
    ];

    assert.equal(
      SCALE_PATTERN_DEFINITIONS.length,
      EXPECTED_SCALE_TABLE.length,
      'Expected table must enumerate every registered scale definition 1:1'
    );

    for (const expected of EXPECTED_SCALE_TABLE) {
      const actual = lookupScalePattern({
        keyId: expected.keyId,
        mode: expected.mode,
        hand: expected.hand,
        direction: expected.direction,
        octaves: expected.octaves,
      });
      assert.ok(actual, `Missing scale pattern ${expected.id}`);
      assert.equal(actual!.id, expected.id);
      assert.equal(actual!.clef, expected.clef);
      assert.equal(actual!.sharpsOrFlats, expected.sharpsOrFlats);
      assert.equal(actual!.preferFlats, expected.preferFlats);
      assert.deepEqual([...actual!.pitches], expected.pitches, `${expected.id} pitches mismatch`);
      assert.deepEqual([...actual!.spellings], expected.spellings, `${expected.id} spellings mismatch`);
      assert.deepEqual([...actual!.fingers], expected.fingers, `${expected.id} fingers mismatch`);
      assert.deepEqual(
        [...actual!.crossingIndices],
        expected.crossingIndices,
        `${expected.id} crossingIndices mismatch`
      );
      const actualTransitions = expected.crossingIndices.map((idx) => actual!.transitions[idx]);
      assert.deepEqual(
        actualTransitions,
        expected.crossingTransitions,
        `${expected.id} crossing transitions mismatch`
      );
      assert.equal(validateScalePatternDefinition(actual!).valid, true);
    }

    // Validator must reject corrupted fingers, crossings, spellings, or unverified IDs
    const cDef = lookupScalePattern({
      keyId: 'c-major',
      mode: 'major',
      hand: 'right',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.equal(
      validateScalePatternDefinition({
        ...cDef,
        fingers: [1, 2, 3, 4, 1, 2, 3, 4],
      }).valid,
      false
    );
    assert.equal(
      validateScalePatternDefinition({
        ...cDef,
        crossingIndices: [4],
      }).valid,
      false
    );
    assert.equal(
      validateScalePatternDefinition({
        ...cDef,
        id: 'unverified-key:major:right:ascending:oct1',
      }).valid,
      false
    );

    const aMinorDef = lookupScalePattern({
      keyId: 'a-minor',
      mode: 'harmonic-minor',
      hand: 'right',
      direction: 'ascending',
      octaves: 1,
    })!;
    assert.equal(
      validateScalePatternDefinition({
        ...aMinorDef,
        spellings: ['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'Ab5', 'A5'],
      }).valid,
      false
    );

    // Unsupported key/direction/octave combinations must reject explicitly (no fallback)
    const majorBase = createDefaultGeneratorConfig({
      skillId: 'scale-major-crossover',
      exerciseType: 'scale-practice',
      seed: 5,
      difficulty: 6,
    })!;
    const unsupportedMajorSpecs = [
      { scaleKeyId: 'g-major', scaleDirection: 'ascending-descending' as const, scaleOctaves: 1 },
      { scaleKeyId: 'f-major', scaleDirection: 'ascending-descending' as const, scaleOctaves: 1 },
      { scaleKeyId: 'd-major', scaleDirection: 'ascending-descending' as const, scaleOctaves: 1 },
      { scaleKeyId: 'g-major', scaleDirection: 'ascending' as const, scaleOctaves: 2 },
      { scaleKeyId: 'd-major', scaleDirection: 'ascending' as const, scaleOctaves: 2 },
      { scaleKeyId: 'c-major', scaleDirection: 'ascending-descending' as const, scaleOctaves: 2 },
      { scaleKeyId: 'bb-major', scaleDirection: 'ascending' as const, scaleOctaves: 1 },
    ];
    for (const spec of unsupportedMajorSpecs) {
      const res = defaultExerciseRegistry.generate({
        ...majorBase,
        constraints: { ...majorBase.constraints, ...spec },
      });
      assert.equal(res.ok, false, `Expected unsupported scale ${JSON.stringify(spec)} to be rejected`);
    }
  });
});

