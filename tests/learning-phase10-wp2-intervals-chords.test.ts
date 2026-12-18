import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChordExerciseView } from '../src/components/ChordExerciseView.tsx';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { IntervalExerciseView } from '../src/components/IntervalExerciseView.tsx';
import {
  evaluateChordAnswer,
  evaluateIntervalAnswer,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  CHORD_EXERCISE_GENERATOR_ID,
  INTERVAL_EXERCISE_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import {
  INTERVAL_DEFINITIONS,
  analyzeWrittenInterval,
  analyzeWrittenTriad,
  buildTriadWrittenPitches,
  computeWrittenIntervalTarget,
  createWrittenPitch,
  getIntervalDefinitionById,
  parseWrittenNoteName,
} from '../src/learning/exercise/harmonyTheory.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  SKILL_CAPABILITY_MATRIX,
  getEnabledExerciseTypesForSkill,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import {
  createEmptyLearningState,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';

describe('Phase 10 WP 10.2: Intervals, Triads & Chord Foundations', () => {
  test('harmonyTheory verifies interval spelling across all stages and rejects mis-spelled intervals/triads', () => {
    const c4 = createWrittenPitch('C', '', 4, 'treble');
    assert.equal(c4.midi, 60);
    assert.equal(c4.noteName, 'C4');

    // Every interval in INTERVAL_DEFINITIONS computes cleanly from C4 and round-trips through analyzeWrittenInterval
    for (const def of INTERVAL_DEFINITIONS) {
      const targetUp = computeWrittenIntervalTarget(c4, def, 'ascending');
      assert.ok(targetUp, `Expected clean ascending spelling for ${def.id} from C4`);
      assert.equal(targetUp!.midi, 60 + def.semitones);
      const analyzed = analyzeWrittenInterval(c4, targetUp!);
      assert.ok(analyzed);
      assert.equal(analyzed!.interval.id, def.id);
      assert.equal(analyzed!.semitones, def.semitones);
      assert.equal(analyzed!.genericSize, def.genericSize);
      assert.equal(analyzed!.direction, def.semitones === 0 ? 'unison' : 'ascending');
    }

    // Enharmonic distinction: C4 -> Eb4 is a minor 3rd, whereas C4 -> D#4 is NOT a valid minor 3rd (generic 2nd, 3st)
    const eb4 = parseWrittenNoteName('Eb4', 'treble')!;
    const dSharp4 = parseWrittenNoteName('D#4', 'treble')!;
    const validM3 = analyzeWrittenInterval(c4, eb4);
    assert.ok(validM3);
    assert.equal(validM3!.interval.id, 'm3');
    assert.equal(analyzeWrittenInterval(c4, dSharp4), null);

    // Double accidental guard rejects A#4 ascending M3 (= C##5) by default
    const aSharp4 = parseWrittenNoteName('A#4', 'treble')!;
    const m3Def = getIntervalDefinitionById('M3')!;
    assert.equal(computeWrittenIntervalTarget(aSharp4, m3Def, 'ascending', false), null);

    // Triad construction & analysis across Root, 1st, 2nd inversions
    for (const quality of ['major', 'minor'] as const) {
      for (const inversion of [0, 1, 2] as const) {
        const built = buildTriadWrittenPitches({
          rootLetter: 'C',
          rootAccidental: '',
          quality,
          inversion,
          rootOctave: 4,
          clef: 'treble',
        });
        assert.ok(built);
        const analysis = analyzeWrittenTriad(built!.notes);
        assert.equal(analysis.valid, true, `Failed C ${quality} inv ${inversion}: ${analysis.errors.join('; ')}`);
        assert.equal(analysis.quality, quality);
        assert.equal(analysis.inversion, inversion);
        assert.equal(analysis.rootLabel, 'C');
      }
    }

    // Reject non-tertian enharmonic spelling: C4 - D#4 - G4 shares pitch classes with Cm (C-Eb-G),
    // yet diatonic letter steps (C->D = 1, D->G = 3) do NOT form stacked thirds!
    const g4 = parseWrittenNoteName('G4', 'treble')!;
    const invalidCm = analyzeWrittenTriad([c4, dSharp4, g4]);
    assert.equal(invalidCm.valid, false);
    assert.match(invalidCm.errors[0], /stacked triad/i);

    const validCm = analyzeWrittenTriad([c4, eb4, g4]);
    assert.equal(validCm.valid, true);
    assert.equal(validCm.quality, 'minor');
    assert.equal(validCm.inversion, 0);
    assert.equal(validCm.chordSymbol, 'Cm');
  });

  test('intervalExerciseGenerator produces deterministic staged exercises across modes, directions, and presentations', () => {
    const base = createDefaultGeneratorConfig({
      skillId: 'intervals-basic-recognition',
      exerciseType: 'interval-identification',
      seed: 42,
      difficulty: 2,
    })!;
    assert.ok(base);

    const genA = defaultExerciseRegistry.generate(base, 1_700_000_000_000);
    const genB = defaultExerciseRegistry.generate(base, 1_700_000_000_000);
    assert.equal(genA.ok, true);
    assert.equal(genB.ok, true);
    if (genA.ok && genB.ok) {
      assert.deepEqual(genA.exercise, genB.exercise);
      assert.equal(genA.exercise.generatorId, INTERVAL_EXERCISE_GENERATOR_ID);
    }

    // Stage 1 (difficulty 1): Unison & Octave only (semitones 0 or 12), ascending/unison
    for (let seed = 1; seed <= 15; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'intervals-basic-recognition',
        exerciseType: 'interval-identification',
        seed,
        difficulty: 1,
      })!;
      const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      assert.equal(validateGeneratedExercise(res.exercise).valid, true);
      assert.equal(res.exercise.answerPayload.kind, 'interval');
      if (res.exercise.answerPayload.kind !== 'interval') continue;
      assert.ok(
        res.exercise.answerPayload.semitones === 0 || res.exercise.answerPayload.semitones === 12
      );
      assert.notEqual(res.exercise.answerPayload.direction, 'descending');
    }

    // Difficulty 5: reaches compound 9ths/10ths, descending, melodic & harmonic, and all 3 modes
    const seenModes = new Set<string>();
    const seenDirections = new Set<string>();
    const seenPresentations = new Set<string>();
    const seenStages = new Set<number>();

    for (let seed = 1; seed <= 50; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'intervals-basic-recognition',
        exerciseType: 'interval-identification',
        seed,
        difficulty: 5,
      })!;
      const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      const val = validateGeneratedExercise(res.exercise);
      assert.equal(val.valid, true, `Seed ${seed} failed validation: ${val.errors.join('; ')}`);
      if (res.exercise.answerPayload.kind === 'interval') {
        seenModes.add(res.exercise.answerPayload.mode);
        seenDirections.add(res.exercise.answerPayload.direction);
        seenPresentations.add(res.exercise.answerPayload.presentation);
        seenStages.add(res.exercise.answerPayload.stage);
      }
    }

    assert.ok(seenModes.has('identify-notation'));
    assert.ok(seenModes.has('identify-by-ear'));
    assert.ok(seenModes.has('build-on-keyboard'));
    assert.ok(seenDirections.has('ascending') && seenDirections.has('descending'));
    assert.ok(seenPresentations.has('melodic') && seenPresentations.has('harmonic'));
    assert.ok(seenStages.has(5), 'Expected difficulty 5 to include stage 5 compound intervals (9ths/10ths)');

    // allowedIntervals filtering & impossible range rejection
    const restricted = defaultExerciseRegistry.generate({
      ...base,
      constraints: { ...base.constraints, allowedIntervals: [7] },
    });
    assert.equal(restricted.ok, true);
    if (restricted.ok && restricted.exercise.answerPayload.kind === 'interval') {
      assert.equal(restricted.exercise.answerPayload.intervalId, 'P5');
    }

    const impossibleRange = defaultExerciseRegistry.generate({
      ...base,
      constraints: { ...base.constraints, minMidi: 60, maxMidi: 64, allowedIntervals: [12] },
    });
    assert.equal(impossibleRange.ok, false);
  });

  test('chordExerciseGenerator produces deterministic Major/Minor triads across root and inversions while respecting constraints', () => {
    // Root-position skill strictly enforces inversion === 0
    for (let seed = 1; seed <= 25; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'triads-major-minor-root',
        exerciseType: 'chord-identification',
        seed,
        difficulty: 3,
      })!;
      const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      assert.equal(res.exercise.generatorId, CHORD_EXERCISE_GENERATOR_ID);
      const val = validateGeneratedExercise(res.exercise);
      assert.equal(val.valid, true, `Root triad seed ${seed} failed: ${val.errors.join('; ')}`);
      assert.equal(res.exercise.answerPayload.kind, 'chord');
      if (res.exercise.answerPayload.kind !== 'chord') continue;
      assert.equal(res.exercise.answerPayload.inversion, 0);
      assert.ok(
        res.exercise.answerPayload.quality === 'major' ||
          res.exercise.answerPayload.quality === 'minor'
      );
    }

    // Inversion skill produces root, 1st, and 2nd inversions across all 3 modes
    const seenInversions = new Set<number>();
    const seenQualities = new Set<string>();
    const seenModes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'triad-inversions-voice-leading',
        exerciseType: 'chord-identification',
        seed,
        difficulty: 4,
      })!;
      const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(res.ok, true);
      if (!res.ok) continue;
      const val = validateGeneratedExercise(res.exercise);
      assert.equal(val.valid, true, `Inversion seed ${seed} failed: ${val.errors.join('; ')}`);
      if (res.exercise.answerPayload.kind === 'chord') {
        seenInversions.add(res.exercise.answerPayload.inversion);
        seenQualities.add(res.exercise.answerPayload.quality);
        seenModes.add(res.exercise.answerPayload.mode);
      }
    }

    assert.ok(seenInversions.has(0) && seenInversions.has(1) && seenInversions.has(2));
    assert.ok(seenQualities.has('major') && seenQualities.has('minor'));
    assert.ok(seenModes.has('identify-quality'));
    assert.ok(seenModes.has('identify-inversion'));
    assert.ok(seenModes.has('build-triad'));

    // Determinism & incompatible constraint rejection
    const invCfg = createDefaultGeneratorConfig({
      skillId: 'triad-inversions-voice-leading',
      exerciseType: 'chord-identification',
      seed: 9,
      difficulty: 4,
    })!;
    const d1 = defaultExerciseRegistry.generate(invCfg, 1_700_000_000_000);
    const d2 = defaultExerciseRegistry.generate(invCfg, 1_700_000_000_000);
    assert.deepEqual(d1, d2);

    const invalidCombo = defaultExerciseRegistry.generate({
      ...invCfg,
      constraints: {
        ...invCfg.constraints,
        chordMode: 'identify-inversion',
        allowInversions: false,
      },
    });
    assert.equal(invalidCombo.ok, false);
  });

  test('validateGeneratedExercise catches mutated interval/chord labels and non-tertian pitch tampering', () => {
    const intRes = defaultExerciseRegistry.generate(
      createDefaultGeneratorConfig({
        skillId: 'intervals-basic-recognition',
        exerciseType: 'interval-identification',
        seed: 5,
        difficulty: 2,
      })!,
      1_700_000_000_000
    );
    assert.equal(intRes.ok, true);
    if (intRes.ok && intRes.exercise.answerPayload.kind === 'interval') {
      const tamperedInterval = structuredClone(intRes.exercise);
      if (tamperedInterval.answerPayload.kind === 'interval') {
        tamperedInterval.answerPayload.semitones = 99;
      }
      const check = validateGeneratedExercise(tamperedInterval);
      assert.equal(check.valid, false);
      assert.ok(check.errors.some((e) => e.includes('semitones') || e.includes('pitch analysis')));
    }

    const chordRes = defaultExerciseRegistry.generate(
      createDefaultGeneratorConfig({
        skillId: 'triads-major-minor-root',
        exerciseType: 'chord-identification',
        seed: 5,
        difficulty: 2,
      })!,
      1_700_000_000_000
    );
    assert.equal(chordRes.ok, true);
    if (chordRes.ok && chordRes.exercise.answerPayload.kind === 'chord') {
      // Tamper quality label
      const wrongQuality = structuredClone(chordRes.exercise);
      if (wrongQuality.answerPayload.kind === 'chord') {
        wrongQuality.answerPayload.quality =
          wrongQuality.answerPayload.quality === 'major' ? 'minor' : 'major';
      }
      assert.equal(validateGeneratedExercise(wrongQuality).valid, false);

      // Tamper middle note spelling to C4-D#4-G4 (enharmonic pitch-class trap)
      const nonTertian = structuredClone(chordRes.exercise);
      if (nonTertian.answerPayload.kind === 'chord') {
        nonTertian.answerPayload.notes = [
          {
            index: 0,
            midi: 60,
            noteName: 'C4',
            letter: 'C',
            accidental: '',
            octave: 4,
            diatonicFromC4: 0,
            staffStepFromBottomLine: -2,
            ledgerLines: 1,
            chordToneRole: 'root',
            finger: 1,
          },
          {
            index: 1,
            midi: 63,
            noteName: 'D#4',
            letter: 'D',
            accidental: '#',
            octave: 4,
            diatonicFromC4: 1,
            staffStepFromBottomLine: -1,
            ledgerLines: 0,
            chordToneRole: 'third',
            finger: 3,
          },
          {
            index: 2,
            midi: 67,
            noteName: 'G4',
            letter: 'G',
            accidental: '',
            octave: 4,
            diatonicFromC4: 4,
            staffStepFromBottomLine: 2,
            ledgerLines: 0,
            chordToneRole: 'fifth',
            finger: 5,
          },
        ];
        nonTertian.answerPayload.expectedMidis = [60, 63, 67];
        nonTertian.answerPayload.quality = 'minor';
        nonTertian.answerPayload.rootLabel = 'C';
        nonTertian.answerPayload.chordSymbol = 'Cm';
      }
      const checkNonTertian = validateGeneratedExercise(nonTertian);
      assert.equal(checkNonTertian.valid, false);
      assert.ok(checkNonTertian.errors.some((e) => /stacked triad/i.test(e)));
    }
  });

  test('evaluateIntervalAnswer, evaluateChordAnswer, and UI views handle notation, ear, and build modes accurately', () => {
    // Interval: build-on-keyboard
    const intCfg = createDefaultGeneratorConfig({
      skillId: 'intervals-basic-recognition',
      exerciseType: 'interval-identification',
      seed: 8,
      difficulty: 3,
    })!;
    const buildIntRes = defaultExerciseRegistry.generate(
      {
        ...intCfg,
        constraints: { ...intCfg.constraints, intervalMode: 'build-on-keyboard' },
      },
      1_700_000_000_000
    );
    assert.equal(buildIntRes.ok, true);
    if (buildIntRes.ok && buildIntRes.exercise.answerPayload.kind === 'interval') {
      const ex = buildIntRes.exercise;
      const p = ex.answerPayload;
      if (p.kind !== 'interval') throw new Error('Expected interval payload');

      // Exact hit
      const okOutcome = evaluateIntervalAnswer(ex, { playedMidi: p.expectedMidi, responseMs: 650 });
      assert.equal(okOutcome.correct, true);
      assert.equal(okOutcome.completed, true);

      // Wrong octave (if non-unison or shifted +12)
      const octOutcome = evaluateIntervalAnswer(ex, { playedMidi: p.expectedMidi + 12 });
      assert.equal(octOutcome.correct, false);
      assert.deepEqual(octOutcome.errorCategories, ['wrong-octave']);

      // Wrong pitch
      const wrongOutcome = evaluateIntervalAnswer(ex, { playedMidi: p.expectedMidi + 1 });
      assert.equal(wrongOutcome.correct, false);
      assert.deepEqual(wrongOutcome.errorCategories, ['wrong-pitch']);

      const ssrRunner = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: ex,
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
      assert.match(ssrRunner, /Anchor Note/);
      assert.match(ssrRunner, /Interval Distance/);
    }

    // Interval: identify-by-ear masks notation before solve
    const earIntRes = defaultExerciseRegistry.generate(
      {
        ...intCfg,
        constraints: { ...intCfg.constraints, intervalMode: 'identify-by-ear' },
      },
      1_700_000_000_000
    );
    assert.equal(earIntRes.ok, true);
    if (earIntRes.ok && earIntRes.exercise.answerPayload.kind === 'interval') {
      const ex = earIntRes.exercise;
      const p = ex.answerPayload;
      if (p.kind !== 'interval') throw new Error('Expected interval payload');
      const wrongChoice = p.choices!.find((c) => c.id !== p.expectedChoiceId)!;
      assert.equal(evaluateIntervalAnswer(ex, { selectedChoiceId: wrongChoice.id }).correct, false);
      assert.equal(evaluateIntervalAnswer(ex, { selectedChoiceId: p.expectedChoiceId }).correct, true);

      const earHtml = renderToStaticMarkup(
        React.createElement(IntervalExerciseView, {
          exercise: ex,
          payload: p,
          activeMidiNotes: new Set<number>(),
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onSelectChoice: () => {},
        })
      );
      assert.match(earHtml, /Listen carefully and choose the matching interval/);
      // Staff notation (GrandStaffView) must be hidden prior to answering in ear mode, then revealed once solved
      assert.equal(earHtml.includes('Grand staff notation'), false);

      const solvedOutcome = evaluateIntervalAnswer(ex, { selectedChoiceId: p.expectedChoiceId });
      const earSolvedHtml = renderToStaticMarkup(
        React.createElement(IntervalExerciseView, {
          exercise: ex,
          payload: p,
          activeMidiNotes: new Set<number>(),
          wrongMidis: new Set<number>(),
          completedOutcome: solvedOutcome,
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onSelectChoice: () => {},
        })
      );
      assert.equal(earSolvedHtml.includes('Grand staff notation'), true);
    }

    // Chord: build-triad & identify-inversion
    const chordCfg = createDefaultGeneratorConfig({
      skillId: 'triad-inversions-voice-leading',
      exerciseType: 'chord-identification',
      seed: 12,
      difficulty: 4,
    })!;
    const buildChordRes = defaultExerciseRegistry.generate(
      {
        ...chordCfg,
        constraints: { ...chordCfg.constraints, chordMode: 'build-triad' },
      },
      1_700_000_000_000
    );
    assert.equal(buildChordRes.ok, true);
    if (buildChordRes.ok && buildChordRes.exercise.answerPayload.kind === 'chord') {
      const ex = buildChordRes.exercise;
      const p = ex.answerPayload;
      if (p.kind !== 'chord') throw new Error('Expected chord payload');

      // Incomplete chord (<3 notes)
      const incOutcome = evaluateChordAnswer(ex, { playedMidis: [p.expectedMidis[0], p.expectedMidis[1]] });
      assert.equal(incOutcome.correct, false);
      assert.deepEqual(incOutcome.errorCategories, ['incomplete-chord']);

      // Same pitch classes, wrong octave/voicing -> wrong-octave
      const shiftedVoicing = [p.expectedMidis[0] + 12, p.expectedMidis[1], p.expectedMidis[2]];
      const octOutcome = evaluateChordAnswer(ex, { playedMidis: shiftedVoicing });
      assert.equal(octOutcome.correct, false);
      assert.deepEqual(octOutcome.errorCategories, ['wrong-octave']);

      // Exact match (even if passed unsorted)
      const exactOutcome = evaluateChordAnswer(ex, {
        playedMidis: [p.expectedMidis[2], p.expectedMidis[0], p.expectedMidis[1]],
      });
      assert.equal(exactOutcome.correct, true);
      assert.equal(exactOutcome.completed, true);

      const chordHtml = renderToStaticMarkup(
        React.createElement(ChordExerciseView, {
          exercise: ex,
          payload: p,
          activeMidiNotes: new Set<number>(),
          selectedBuildMidis: [p.expectedMidis[0]],
          wrongMidis: new Set<number>(),
          completedOutcome: null,
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onSelectChoice: () => {},
          onClearBuildMidis: () => {},
          onSubmitBuildMidis: () => {},
        })
      );
      assert.match(chordHtml, /Check Triad/);
      assert.match(chordHtml, /Selected keys \(1\/3\)/);
    }

    const invChordRes = defaultExerciseRegistry.generate(
      {
        ...chordCfg,
        constraints: { ...chordCfg.constraints, chordMode: 'identify-inversion' },
      },
      1_700_000_000_000
    );
    assert.equal(invChordRes.ok, true);
    if (invChordRes.ok && invChordRes.exercise.answerPayload.kind === 'chord') {
      const ex = invChordRes.exercise;
      const p = ex.answerPayload;
      if (p.kind !== 'chord') throw new Error('Expected chord payload');
      assert.equal(evaluateChordAnswer(ex, { selectedChoiceId: p.expectedChoiceId }).correct, true);
      const wrongChoice = p.choices!.find((c) => c.id !== p.expectedChoiceId)!;
      assert.equal(evaluateChordAnswer(ex, { selectedChoiceId: wrongChoice.id }).correct, false);
    }
  });

  test('capability matrix enables WP 10.2 skills while keeping chord progressions and 7th chords gated', () => {
    assert.equal(isSkillEnabledForLearning('intervals-basic-recognition', defaultExerciseRegistry), true);
    assert.deepEqual(
      getEnabledExerciseTypesForSkill('intervals-basic-recognition', defaultExerciseRegistry),
      ['interval-identification']
    );

    assert.equal(isSkillEnabledForLearning('triads-major-minor-root', defaultExerciseRegistry), true);
    assert.deepEqual(
      getEnabledExerciseTypesForSkill('triads-major-minor-root', defaultExerciseRegistry),
      ['chord-identification']
    );

    assert.equal(isSkillEnabledForLearning('triad-inversions-voice-leading', defaultExerciseRegistry), true);
    assert.deepEqual(
      getEnabledExerciseTypesForSkill('triad-inversions-voice-leading', defaultExerciseRegistry),
      ['chord-identification']
    );

    // Graduated in Clave 17 WP-C / WP-E; pedaling remains gated until physical CC64 QA
    assert.equal(SKILL_CAPABILITY_MATRIX['chord-progressions-diatonic'].capabilityState, 'enabled');
    assert.equal(isSkillEnabledForLearning('chord-progressions-diatonic', defaultExerciseRegistry), true);
    assert.equal(SKILL_CAPABILITY_MATRIX['harmony-seventh-chords-jazz'].capabilityState, 'enabled');
    assert.equal(isSkillEnabledForLearning('harmony-seventh-chords-jazz', defaultExerciseRegistry), true);
    assert.equal(SKILL_CAPABILITY_MATRIX['pedaling-syncopated-legato'].capabilityState, 'planned');
    assert.equal(isSkillEnabledForLearning('pedaling-syncopated-legato', defaultExerciseRegistry), false);

    // Adaptive practice plan can target enabled WP 10.2 skills cleanly
    const t0 = 1_700_000_000_000;
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef', 'lesson-triads', 'lesson-inversions'],
      t0
    );
    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef', 'lesson-triads', 'lesson-inversions'],
      preferredSkillId: 'triads-major-minor-root',
    });
    assert.equal(plan.unavailableOverrideReason, undefined);
    assert.ok(plan.items.some((i) => i.skillId === 'triads-major-minor-root'));
  });
});
