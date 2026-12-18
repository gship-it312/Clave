import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  ExerciseGeneratorRegistry,
  computeExerciseFingerprint,
  computeExerciseId,
  exerciseToPracticeInput,
  recordRecentFingerprint,
} from '../src/learning/exercise/exerciseRegistry.ts';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
} from '../src/learning/exercise/exerciseTypes.ts';
import {
  validateGeneratedExercise,
  validateGeneratorConfig,
} from '../src/learning/exercise/exerciseValidator.ts';
import {
  createSeededRng,
  deriveSeed,
  hashStringToSeed,
} from '../src/learning/exercise/seededRandom.ts';
import { midiToNoteName } from '../src/utils/musicTheory.ts';

function collectLearningFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectLearningFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) results.push(full);
  }
  return results;
}

function makeSampleStubGenerator(): ExerciseGeneratorDefinition {
  return {
    generatorId: 'stub-sequence',
    generatorVersion: 1,
    supportedTypes: ['note-sequence-performance'],
    defaultConstraints: {
      clef: 'treble',
      minMidi: 60,
      maxMidi: 67,
      allowAccidentals: false,
      allowLedgerLines: false,
      tempoBpm: 72,
      timeSignature: [4, 4],
      bars: 1,
      hand: 'right',
      hintAvailable: true,
    },
    validateConfig: () => ({ valid: true, errors: [] }),
    generate: (config, createdAt = 1700000000000) => {
      const rng = createSeededRng(config.seed);
      const pool = [60, 62, 64, 65, 67];
      const notes = [0, 1, 2, 3].map((beat) => {
        const midi = rng.pick(pool);
        return {
          id: `stub-n-${beat}`,
          midi,
          startBeat: beat,
          durationBeats: 1,
          hand: 'right' as const,
          finger: 1,
          velocity: 84,
        };
      });
      const piece = {
        id: computeExerciseId({
          generatorId: 'stub-sequence',
          generatorVersion: 1,
          exerciseType: config.exerciseType,
          seed: config.seed,
        }),
        title: 'Stub Sequence Drill',
        composer: 'Clave Generator',
        category: 'etude' as const,
        difficulty: 'Foundational' as const,
        keySignature: 'C Major',
        sharpsOrFlats: 0,
        timeSignature: config.constraints.timeSignature,
        defaultTempo: config.constraints.tempoBpm,
        defaultHand: config.constraints.hand,
        totalBeats: 4,
        notes,
        description: 'Generated stub sequence.',
      };
      const answerPayload = {
        kind: 'sequence-performance' as const,
        expectedNotes: notes,
        recommendedMode: 'wait' as const,
        handFilter: config.constraints.hand,
      };
      return {
        id: piece.id,
        fingerprint: computeExerciseFingerprint({
          exerciseType: config.exerciseType,
          answerPayload,
          piece,
        }),
        generatorId: 'stub-sequence',
        generatorVersion: 1,
        seed: config.seed,
        exerciseType: config.exerciseType,
        targetSkillIds: config.targetSkillIds,
        supportingSkillIds: config.supportingSkillIds ?? [],
        difficulty: config.difficulty,
        difficultyLabel: 'Foundational',
        title: piece.title,
        instructions: 'Play the 4 quarter notes in Wait Mode.',
        piece,
        expectedNotes: notes,
        answerPayload,
        evaluationProfile: 'wait-sequence-v1',
        practiceMode: 'wait',
        constraints: config.constraints,
        createdAt,
      };
    },
  };
}

describe('Learning Phase 2: Exercise Framework, Seeded PRNG & Validation', () => {
  test('never calls Math.random() or imports React across src/learning', () => {
    const files = collectLearningFiles(path.resolve(process.cwd(), 'src/learning'));
    assert.ok(files.length >= 6);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(/Math\.random\s*\(/.test(content), false, `Found Math.random() in ${file}`);
      assert.equal(/from\s+['"]react['"]/.test(content), false, `Found React import in ${file}`);
    }
  });

  test('produces deterministic PRNG sequences, hashes, and shuffles', () => {
    const rngA = createSeededRng(42);
    const rngB = createSeededRng(42);
    const seqA = Array.from({ length: 12 }, () => rngA.nextInt(1, 100));
    const seqB = Array.from({ length: 12 }, () => rngB.nextInt(1, 100));
    assert.deepEqual(seqA, seqB);

    const items = [60, 62, 64, 65, 67];
    assert.deepEqual(
      createSeededRng(deriveSeed(42, 'shuffle')).shuffle(items),
      createSeededRng(deriveSeed(42, 'shuffle')).shuffle(items)
    );
    assert.deepEqual(items, [60, 62, 64, 65, 67]); // source unchanged
    assert.equal(hashStringToSeed('clave'), hashStringToSeed('clave'));
    assert.notEqual(hashStringToSeed('clave-a'), hashStringToSeed('clave-b'));
  });

  test('rejects invalid generator configurations with clear validation errors', () => {
    const invalidConfig: ExerciseGeneratorConfig = {
      generatorId: 'stub-sequence',
      exerciseType: 'note-sequence-performance',
      targetSkillIds: ['unknown-skill-id'],
      difficulty: 15,
      seed: Number.NaN,
      constraints: {
        minMidi: 72,
        maxMidi: 60,
        allowAccidentals: false,
        allowLedgerLines: false,
        tempoBpm: 500,
        timeSignature: [4, 7],
        bars: 0,
        hand: 'right',
        hintAvailable: true,
        choiceCount: 1,
      },
    };
    const res = validateGeneratorConfig(invalidConfig);
    assert.equal(res.valid, false);
    assert.ok(res.errors.length >= 6);

    const incompatibleSkill: ExerciseGeneratorConfig = {
      generatorId: 'stub-sequence',
      exerciseType: 'rhythm-clap-or-tap',
      targetSkillIds: ['keyboard-black-key-groups'], // does not support rhythm-clap-or-tap
      difficulty: 1,
      seed: 10,
      constraints: {
        minMidi: 60,
        maxMidi: 72,
        allowAccidentals: false,
        allowLedgerLines: false,
        tempoBpm: 72,
        timeSignature: [4, 4],
        bars: 1,
        hand: 'right',
        hintAvailable: true,
      },
    };
    const compatRes = validateGeneratorConfig(incompatibleSkill);
    assert.equal(compatRes.valid, false);
    assert.match(compatRes.errors[0], /does not support/);
  });

  test('validates domain invariants on GeneratedExercise across payloads', () => {
    const validRecognition: GeneratedExercise = {
      id: 'ex-nr-1',
      fingerprint: 'nr:treble:60:O',
      generatorId: 'note-rec',
      generatorVersion: 1,
      seed: 7,
      exerciseType: 'staff-note-identification',
      targetSkillIds: ['treble-clef-lines-spaces'],
      supportingSkillIds: [],
      difficulty: 1,
      difficultyLabel: 'Foundational',
      title: 'Identify Middle C',
      instructions: 'Select the matching note name.',
      answerPayload: {
        kind: 'note-recognition',
        promptMidi: 60,
        clef: 'treble',
        expectedNoteName: midiToNoteName(60),
        expectedLetter: 'C',
        acceptAnyOctave: false,
        choices: ['C4', 'D4', 'E4', 'F4'],
      },
      evaluationProfile: 'choice-v1',
      practiceMode: 'wait',
      constraints: {
        clef: 'treble',
        minMidi: 60,
        maxMidi: 77,
        allowAccidentals: false,
        allowLedgerLines: true,
        tempoBpm: 72,
        timeSignature: [4, 4],
        bars: 1,
        hand: 'right',
        hintAvailable: true,
      },
      createdAt: 1700000000000,
    };
    assert.equal(validateGeneratedExercise(validRecognition).valid, true);

    const brokenRhythm: GeneratedExercise = {
      ...validRecognition,
      id: 'ex-rhy-bad',
      fingerprint: 'rhy:4/4:tap:1-1',
      exerciseType: 'rhythm-clap-or-tap',
      targetSkillIds: ['rhythm-basic-durations'],
      answerPayload: {
        kind: 'rhythm',
        mode: 'tap',
        timeSignature: [4, 4],
        beatsPerMeasure: 4,
        totalBeats: 4,
        onsetBeats: [0, 1],
        durationsBeats: [1, 1], // only sums to 2 beats, invalid 4/4 bar
        isRestAt: [false, false],
      },
    };
    const rhythmCheck = validateGeneratedExercise(brokenRhythm);
    assert.equal(rhythmCheck.valid, false);
    assert.match(rhythmCheck.errors[0], /does not equal totalBeats/);
  });

  test('executes registry pipeline deterministically, avoids recent fingerprints, and adapts to Practice Engine', () => {
    const registry = new ExerciseGeneratorRegistry();
    registry.register(makeSampleStubGenerator());

    const baseConfig: ExerciseGeneratorConfig = {
      generatorId: 'stub-sequence',
      exerciseType: 'note-sequence-performance',
      targetSkillIds: ['rh-five-finger-c4'],
      supportingSkillIds: ['treble-clef-lines-spaces'],
      difficulty: 1,
      seed: 101,
      constraints: {
        clef: 'treble',
        minMidi: 60,
        maxMidi: 67,
        allowAccidentals: false,
        allowLedgerLines: false,
        tempoBpm: 72,
        timeSignature: [4, 4],
        bars: 1,
        hand: 'right',
        hintAvailable: true,
      },
    };

    const run1 = registry.generate(baseConfig, 1700000000000);
    const run2 = registry.generate(baseConfig, 1700000000000);
    assert.equal(run1.ok, true);
    assert.equal(run2.ok, true);
    if (!run1.ok || !run2.ok) return;

    assert.equal(run1.exercise.id, run2.exercise.id);
    assert.equal(run1.exercise.fingerprint, run2.exercise.fingerprint);
    assert.deepEqual(run1.exercise.expectedNotes, run2.exercise.expectedNotes);

    // Practice Engine integration via buildPracticeSteps
    const practiceInput = exerciseToPracticeInput(run1.exercise);
    assert.ok(practiceInput);
    assert.equal(practiceInput.steps.length, 4);
    assert.equal(practiceInput.piece.notes.length, 4);

    // Recent fingerprint avoidance deterministically picks a fresh retry seed
    const recent = recordRecentFingerprint([], run1.exercise.fingerprint);
    const run3 = registry.generate(
      {
        ...baseConfig,
        constraints: { ...baseConfig.constraints, recentFingerprints: recent },
      },
      1700000000000
    );
    assert.equal(run3.ok, true);
    if (run3.ok) {
      assert.notEqual(run3.exercise.fingerprint, run1.exercise.fingerprint);
    }

    // Generator emitting out-of-range MIDI is rejected cleanly
    registry.register({
      ...makeSampleStubGenerator(),
      generatorId: 'broken-gen',
      generate: (cfg) => {
        const ex = makeSampleStubGenerator().generate(cfg);
        ex.piece!.notes[0].midi = 120; // out of 88-key range
        return ex;
      },
    });
    const brokenRes = registry.generate({ ...baseConfig, generatorId: 'broken-gen' });
    assert.equal(brokenRes.ok, false);
  });
});
