import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  MelodyImitationEvaluationOutcome,
  SightReadingEvaluationOutcome,
  evaluateMelodyImitationAnswer,
  evaluateSightReadingPerformance,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { ExerciseGeneratorConfig } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  MELODY_IMITATION_GENERATOR_ID,
  SIGHT_READING_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import { midiToNoteName } from '../src/utils/musicTheory.ts';
import { NoteAttempt } from '../src/types/music.ts';

function makeSightReadingConfig(
  overrides: Omit<Partial<ExerciseGeneratorConfig>, 'constraints'> & {
    constraints?: Partial<ExerciseGeneratorConfig['constraints']>;
  } = {}
): ExerciseGeneratorConfig {
  const base = createDefaultGeneratorConfig({
    skillId: 'sight-reading-elementary',
    seed: overrides.seed ?? 303,
    difficulty: overrides.difficulty ?? 7,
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

describe('Clave 17 WP-H: Sight-Reading Stages 1-6 & Continuity Metrics', () => {
  test('generates and validates Stages 1 through 6 including alternating staves, grand-staff two-hand, unfamiliar continuity, and repertoire transfer', () => {
    const stageChecks: Array<{
      stage: 1 | 2 | 3 | 4 | 5 | 6;
      dimension?: ExerciseGeneratorConfig['constraints']['sightReadingDimension'];
      difficulty: number;
      expectedClef: 'treble' | 'bass' | 'grand';
      expectedHand: 'right' | 'left' | 'both';
      expectedTransfer?: boolean;
    }> = [
      { stage: 1, difficulty: 2, expectedClef: 'treble', expectedHand: 'right' },
      {
        stage: 2,
        dimension: 'alternating-staves',
        difficulty: 3,
        expectedClef: 'grand',
        expectedHand: 'both',
      },
      {
        stage: 3,
        dimension: 'two-hand-simple',
        difficulty: 5,
        expectedClef: 'grand',
        expectedHand: 'both',
      },
      {
        stage: 4,
        dimension: 'two-hand-independent',
        difficulty: 7,
        expectedClef: 'grand',
        expectedHand: 'both',
      },
      {
        stage: 5,
        dimension: 'unfamiliar-continuity',
        difficulty: 8,
        expectedClef: 'grand',
        expectedHand: 'both',
        expectedTransfer: true,
      },
      {
        stage: 6,
        dimension: 'repertoire-transfer',
        difficulty: 9,
        expectedClef: 'grand',
        expectedHand: 'both',
        expectedTransfer: true,
      },
    ];

    for (const check of stageChecks) {
      const cfg = makeSightReadingConfig({
        difficulty: check.difficulty,
        seed: 700 + check.stage,
        constraints: {
          sightReadingStage: check.stage,
          ...(check.dimension ? { sightReadingDimension: check.dimension } : {}),
          ...(check.expectedClef === 'grand' ? { clef: 'grand', hand: 'both', minMidi: 48, maxMidi: 72 } : {}),
        },
      });
      const resA = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      const resB = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
      assert.equal(resA.ok, true, `Failed stage ${check.stage}: ${!resA.ok ? resA.errors.join('; ') : ''}`);
      assert.equal(resB.ok, true);
      if (!resA.ok || !resB.ok) continue;

      assert.equal(resA.exercise.generatorId, SIGHT_READING_GENERATOR_ID);
      assert.deepEqual(resA.exercise.answerPayload, resB.exercise.answerPayload);
      assert.equal(validateGeneratedExercise(resA.exercise).valid, true);

      const p = resA.exercise.answerPayload;
      assert.equal(p.kind, 'sight-reading');
      if (p.kind !== 'sight-reading') continue;

      assert.equal(p.curriculumStage, check.stage);
      assert.equal(p.clef, check.expectedClef);
      assert.equal(p.hand, check.expectedHand);
      if (check.expectedTransfer) {
        assert.equal(p.isUnfamiliarTransfer, true);
      }
      if (check.stage >= 3) {
        assert.equal(p.notes.some((n) => n.hand === 'left'), true);
        assert.equal(p.notes.some((n) => n.hand === 'right'), true);
      }
    }
  });

  test('evaluateSightReadingPerformance separates pitch, rhythm, continuity, pause, and recovery metrics and enforces continuity gate on Stage 5-6', () => {
    const cfg = makeSightReadingConfig({
      difficulty: 8,
      seed: 912,
      constraints: {
        sightReadingStage: 5,
        sightReadingDimension: 'unfamiliar-continuity',
        clef: 'grand',
        hand: 'both',
        minMidi: 48,
        maxMidi: 72,
        pauseThresholdMs: 1400,
      },
    });
    const res = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'sight-reading') return;

    const ex = res.exercise;
    const payload = res.exercise.answerPayload;
    const notes = payload.notes;
    const msPerBeat = 60000 / payload.tempoBpm;

    // 1. Steady continuous performance with one recovered pitch slip -> passes continuity gate
    const continuousWithRecovery: NoteAttempt[] = notes.map((n, idx) => ({
      noteId: `sr-n${idx + 1}`,
      expectedMidi: n.midi,
      playedMidi: idx === 2 ? n.midi + 2 : n.midi,
      judgment: idx === 2 ? 'miss' : 'perfect',
      timingOffsetMs: 0,
      timestamp: 1000 + Math.round(n.startBeat * msPerBeat),
    }));
    const steadyOutcome: SightReadingEvaluationOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: continuousWithRecovery,
      maxStreak: Math.max(1, notes.length - 3),
      durationSec: 6,
    });
    assert.equal(steadyOutcome.pauseCount, 0);
    assert.ok(steadyOutcome.recoveredAfterErrorCount >= 1);
    assert.ok(steadyOutcome.continuityScore >= 0.7);
    assert.equal(steadyOutcome.correct, true);
    assert.ok(steadyOutcome.pitchAccuracy < 1 && steadyOutcome.pitchAccuracy >= 0.8);
    assert.equal(steadyOutcome.rhythmAccuracy, 1);

    // 2. Stopping repeatedly (> pauseThresholdMs between notes) -> pauses trigger continuity failure even if pitches hit
    const hesitantAttempts: NoteAttempt[] = notes.map((n, idx) => ({
      noteId: `sr-n${idx + 1}`,
      expectedMidi: n.midi,
      playedMidi: n.midi,
      judgment: 'perfect',
      timingOffsetMs: 0,
      // Inject 3 large 3500ms stops
      timestamp: 1000 + Math.round(n.startBeat * msPerBeat) + (idx >= 1 ? Math.min(idx, 3) * 3500 : 0),
    }));
    const hesitantOutcome = evaluateSightReadingPerformance({
      exercise: ex,
      attempts: hesitantAttempts,
      maxStreak: notes.length,
      durationSec: 18,
    });
    assert.ok(hesitantOutcome.pauseCount >= 3);
    assert.ok(hesitantOutcome.maxPauseMs >= 3500);
    assert.ok(hesitantOutcome.continuityScore < 0.7);
    assert.equal(hesitantOutcome.correct, false);
    assert.match(hesitantOutcome.feedback, /paused|continuity/i);
  });
});

describe('Clave 17 WP-I: Cumulative Aural Progression Stages A-G', () => {
  test('generates and validates Stages A-G with separated channels and transfer flags', () => {
    const stages: Array<{
      auralStage: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
      exerciseType: 'sound-to-note' | 'melody-imitation';
      difficulty: number;
      expectedChannel: 'listening' | 'recognition' | 'reproduction' | 'transcription';
      expectedTransfer: boolean;
    }> = [
      { auralStage: 'A', exerciseType: 'sound-to-note', difficulty: 1, expectedChannel: 'recognition', expectedTransfer: false },
      { auralStage: 'B', exerciseType: 'melody-imitation', difficulty: 2, expectedChannel: 'reproduction', expectedTransfer: false },
      { auralStage: 'C', exerciseType: 'sound-to-note', difficulty: 3, expectedChannel: 'recognition', expectedTransfer: false },
      { auralStage: 'D', exerciseType: 'sound-to-note', difficulty: 4, expectedChannel: 'recognition', expectedTransfer: false },
      { auralStage: 'E', exerciseType: 'sound-to-note', difficulty: 5, expectedChannel: 'transcription', expectedTransfer: false },
      { auralStage: 'F', exerciseType: 'melody-imitation', difficulty: 6, expectedChannel: 'reproduction', expectedTransfer: true },
      { auralStage: 'G', exerciseType: 'melody-imitation', difficulty: 7, expectedChannel: 'reproduction', expectedTransfer: true },
    ];

    for (const check of stages) {
      const base = createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: check.exerciseType,
        seed: 400 + check.difficulty,
        difficulty: check.difficulty,
      });
      assert.ok(base);
      const res = defaultExerciseRegistry.generate({
        ...base!,
        constraints: {
          ...base!.constraints,
          auralStage: check.auralStage,
          allowAccidentals: check.difficulty >= 5,
        },
      });
      assert.equal(res.ok, true, `Failed aural stage ${check.auralStage}`);
      if (!res.ok || res.exercise.answerPayload.kind !== 'melody-imitation') continue;

      assert.equal(res.exercise.generatorId, MELODY_IMITATION_GENERATOR_ID);
      assert.equal(validateGeneratedExercise(res.exercise).valid, true);
      assert.equal(res.exercise.answerPayload.auralStage, check.auralStage);
      assert.equal(res.exercise.answerPayload.evidenceChannel, check.expectedChannel);
      assert.equal(res.exercise.answerPayload.isTransferTask, check.expectedTransfer);
    }
  });

  test('supports transcription enharmonic checks and Stage G by-ear musical resolution', () => {
    const base = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      seed: 1205,
      difficulty: 5,
    });
    assert.ok(base);

    // 1. Transcription mode with acceptEnharmonicPitchClass = true vs false
    const gMajorRes = defaultExerciseRegistry.generate({
      ...base!,
      constraints: {
        ...base!.constraints,
        auralStage: 'E',
        evidenceChannel: 'transcription',
        allowAccidentals: true,
        scaleKeyId: 'g-major',
        acceptEnharmonicPitchClass: true,
      },
    });
    assert.equal(gMajorRes.ok, true);
    if (!gMajorRes.ok || gMajorRes.exercise.answerPayload.kind !== 'melody-imitation') return;

    const ex = gMajorRes.exercise;
    const payload = gMajorRes.exercise.answerPayload;
    const enharmonicNames = payload.notes.map((n) => {
      if (n.midi % 12 === 6) return midiToNoteName(n.midi, true); // Gb instead of F#
      return n.noteName;
    });

    // Ensure F# appeared or force an enharmonic equivalent on C->B# or F#->Gb
    const forcedNames = payload.notes.map((n, idx) =>
      idx === 0 && n.letter === 'C'
        ? `B#${n.octave - 1}`
        : idx === 0 && n.letter === 'F' && n.accidental === ''
          ? `E#${n.octave}`
          : n.midi % 12 === 6
            ? midiToNoteName(n.midi, true)
            : idx === 0 && n.midi % 12 === 4
              ? `Fb${n.octave}`
              : n.noteName
    );
    const hasDiffSpelling = forcedNames.some((name, idx) => name !== payload.notes[idx].noteName);
    if (hasDiffSpelling) {
      const looseOutcome: MelodyImitationEvaluationOutcome = evaluateMelodyImitationAnswer(ex, {
        transcribedPitchNames: forcedNames,
      });
      assert.equal(looseOutcome.correct, true);
      assert.equal(looseOutcome.enharmonicAccepted, true);
    }

    // Strict spelling rejection when acceptEnharmonicPitchClass === false
    const strictEx = {
      ...ex,
      answerPayload: {
        ...payload,
        acceptEnharmonicPitchClass: false,
      },
    };
    const strictForcedNames = payload.notes.map((n, idx) => {
      if (idx === 0) {
        if (n.midi % 12 === 0) return `B#${n.octave - 1}`;
        if (n.midi % 12 === 4) return `Fb${n.octave}`;
        if (n.midi % 12 === 5) return `E#${n.octave}`;
        if (n.midi % 12 === 11) return `Cb${n.octave + 1}`;
        return midiToNoteName(n.midi, !payload.preferFlats);
      }
      return n.noteName;
    });
    const strictOutcome = evaluateMelodyImitationAnswer(strictEx, {
      transcribedPitchNames: strictForcedNames.length === enharmonicNames.length ? strictForcedNames : enharmonicNames,
    });
    // If spelling actually differed from canonical spelling, strict check rejects it
    if (strictForcedNames[0] !== payload.notes[0].noteName) {
      assert.equal(strictOutcome.correct, false);
      assert.equal(strictOutcome.enharmonicAccepted, false);
      assert.match(strictOutcome.feedback, /notation spells it/i);
    }

    // 2. Stage G by-ear resolution acceptance
    const stageGCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'melody-imitation',
      seed: 1301,
      difficulty: 7,
    })!;
    const stageGRes = defaultExerciseRegistry.generate({
      ...stageGCfg,
      constraints: {
        ...stageGCfg.constraints,
        auralStage: 'G',
        allowAccidentals: false,
      },
    });
    assert.equal(stageGRes.ok, true);
    if (!stageGRes.ok || stageGRes.exercise.answerPayload.kind !== 'melody-imitation') return;

    // Play a valid C-major musical continuation ending on tonic C5 (even though distinct from prompt)
    const creativeOutcome = evaluateMelodyImitationAnswer(stageGRes.exercise, {
      playedMidis: [60, 64, 67, 65, 64, 62, 60],
    });
    assert.equal(creativeOutcome.correct, true);
    assert.equal(creativeOutcome.creativeResolutionAccepted, true);
    assert.equal(creativeOutcome.auralStage, 'G');
  });
});
