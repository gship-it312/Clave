import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { getMetronomeTick, getMsPerBeat } from '../src/engine/timingEngine.ts';
import {
  evaluateRhythmIdentification,
  evaluateRhythmPerformance,
  extractExpectedRhythmOnsets,
  matchExpectedRhythmOnsets,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { ExerciseGeneratorConfig } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { RHYTHM_GENERATOR_ID } from '../src/learning/exercise/generators/index.ts';
import { getBeatsPerMeasure } from '../src/utils/musicTheory.ts';

describe('Learning Phase 4: Rhythm Generator & Timing Evaluation', () => {
  test('generates valid measures across 4/4, 3/4, 2/4, 6/8, and 3/8 with exact bar sums and synchronized Piece notes', () => {
    const meters: Array<{ ts: [number, number]; skillId: string; diff: number }> = [
      { ts: [4, 4], skillId: 'rhythm-basic-durations', diff: 2 },
      { ts: [3, 4], skillId: 'rhythm-triple-meter-3-4', diff: 3 },
      { ts: [2, 4], skillId: 'rhythm-basic-durations', diff: 3 },
      { ts: [6, 8], skillId: 'rhythm-syncopation-dotted', diff: 4 },
      { ts: [3, 8], skillId: 'rhythm-syncopation-dotted', diff: 5 },
    ];

    let sawRest = false;
    let sawDotted = false;
    let sawTie = false;
    let sawIdentifyMode = false;

    for (const m of meters) {
      const expectedBpm = getBeatsPerMeasure(m.ts);
      for (let seed = 1; seed <= 25; seed++) {
        const cfg: ExerciseGeneratorConfig = {
          generatorId: RHYTHM_GENERATOR_ID,
          exerciseType:
            m.skillId !== 'rhythm-triple-meter-3-4' && seed % 4 === 0
              ? 'rhythm-clap-or-tap'
              : 'rhythm-performance',
          targetSkillIds: [m.skillId],
          difficulty: m.diff,
          seed,
          constraints: {
            clef: 'treble',
            minMidi: 60,
            maxMidi: 60,
            allowAccidentals: false,
            allowLedgerLines: true,
            tempoBpm: 72,
            timeSignature: m.ts,
            bars: 3,
            hand: 'right',
            hintAvailable: true,
          },
        };

        const res = defaultExerciseRegistry.generate(cfg, 1700000000000);
        assert.equal(res.ok, true, `Meter ${m.ts.join('/')} seed=${seed} failed`);
        if (!res.ok) continue;

        const ex = res.exercise;
        assert.equal(validateGeneratedExercise(ex).valid, true);
        assert.equal(ex.answerPayload.kind, 'rhythm');
        if (ex.answerPayload.kind !== 'rhythm') continue;

        const payload = ex.answerPayload;
        assert.equal(payload.beatsPerMeasure, expectedBpm);
        assert.equal(Math.abs(payload.totalBeats - expectedBpm * 3) < 0.001, true);

        // Verify every bar sums individually to beatsPerMeasure without crossing bar boundaries untied
        const barSums = [0, 0, 0];
        for (let i = 0; i < payload.onsetBeats.length; i++) {
          const barIdx = Math.floor((payload.onsetBeats[i] + 1e-6) / expectedBpm);
          assert.ok(barIdx >= 0 && barIdx < 3);
          barSums[barIdx] = Math.round((barSums[barIdx] + payload.durationsBeats[i]) * 1000) / 1000;
          if (payload.isRestAt[i]) sawRest = true;
          if (payload.durationsBeats[i] === 1.5 || payload.durationsBeats[i] === 3) sawDotted = true;
          if (payload.tiedFromPrevious?.[i]) sawTie = true;
        }
        for (const sum of barSums) {
          assert.equal(Math.abs(sum - expectedBpm) < 0.001, true, `Bar sum ${sum} != ${expectedBpm}`);
        }

        // Notation and Piece notes agree 100%
        const expectedOnsets = extractExpectedRhythmOnsets(payload);
        assert.ok(ex.piece);
        assert.deepEqual(
          ex.piece.notes.map((n) => n.startBeat),
          expectedOnsets
        );

        // Metronome downbeats align with bar boundaries
        const downbeatTick = getMetronomeTick(expectedBpm, m.ts);
        assert.equal(downbeatTick.isDownbeat, true);

        if (payload.mode === 'identify') sawIdentifyMode = true;
      }
    }

    assert.equal(sawRest, true, 'Expected generated rhythms to include rests');
    assert.equal(sawDotted, true, 'Expected generated rhythms to include dotted values');
    assert.equal(sawTie, true, 'Expected multi-bar higher-difficulty rhythms to include ties');
    assert.equal(sawIdentifyMode, true, 'Expected identify mode exercises');

    // Unsupported meter rejected cleanly
    const badMeter = defaultExerciseRegistry.generate({
      generatorId: RHYTHM_GENERATOR_ID,
      exerciseType: 'rhythm-performance',
      targetSkillIds: ['rhythm-basic-durations'],
      difficulty: 1,
      seed: 1,
      constraints: {
        minMidi: 60,
        maxMidi: 60,
        allowAccidentals: false,
        allowLedgerLines: true,
        tempoBpm: 72,
        timeSignature: [5, 7],
        bars: 2,
        hand: 'right',
        hintAvailable: true,
      },
    });
    assert.equal(badMeter.ok, false);
  });

  test('distinguishes wrong rhythm from early/late pulse drift using timingEngine tolerances', () => {
    // Generate a 2-bar 4/4 rhythm at 60 BPM (1000ms per beat)
    const gen = defaultExerciseRegistry.generate(
      {
        generatorId: RHYTHM_GENERATOR_ID,
        exerciseType: 'rhythm-performance',
        targetSkillIds: ['rhythm-basic-durations'],
        difficulty: 2,
        seed: 5,
        constraints: {
          clef: 'treble',
          minMidi: 60,
          maxMidi: 60,
          allowAccidentals: false,
          allowLedgerLines: true,
          tempoBpm: 60,
          timeSignature: [4, 4],
          bars: 2,
          hand: 'right',
          hintAvailable: true,
        },
      },
      1700000000000
    );
    assert.equal(gen.ok, true);
    if (!gen.ok) return;
    const payload = gen.exercise.answerPayload;
    if (payload.kind !== 'rhythm') return;

    const ex = gen.exercise;
    const expectedOnsets = extractExpectedRhythmOnsets(payload);
    const msPerBeat = getMsPerBeat(60); // 1000ms
    const countIn = payload.countInBeats ?? 4;
    const startMs = 10_000;

    // 1. Steady accurate taps (with timestamps after 4-beat count-in)
    const exactTimestamps = expectedOnsets.map((b) => startMs + (b + countIn) * msPerBeat + 20);
    const perfectEval = evaluateRhythmPerformance(ex, {
      tapTimestampsMs: exactTimestamps,
      timelineStartMs: startMs,
      countInBeats: countIn,
      tempoBpm: 60,
      usedHint: true,
    });
    assert.equal(perfectEval.rhythmPatternMatched, true);
    assert.equal(perfectEval.correct, true);
    assert.equal(perfectEval.perfectCount, expectedOnsets.length);
    assert.deepEqual(perfectEval.errorCategories, []);
    assert.equal(perfectEval.usedHint, true);

    // 2. Right rhythm pattern, consistently late (+120ms -> beyond 65ms perfect, inside 320ms window)
    const lateTimestamps = expectedOnsets.map((b) => startMs + (b + countIn) * msPerBeat + 120);
    const lateEval = evaluateRhythmPerformance(ex, {
      tapTimestampsMs: lateTimestamps,
      timelineStartMs: startMs,
      countInBeats: countIn,
      tempoBpm: 60,
    });
    assert.equal(lateEval.rhythmPatternMatched, true);
    assert.equal(lateEval.lateCount, expectedOnsets.length);
    assert.equal(lateEval.missedCount, 0);
    assert.equal(lateEval.extraTapCount, 0);
    assert.deepEqual(lateEval.errorCategories, ['late-onset']);
    assert.match(lateEval.feedback, /rhythm pattern was right/i);

    // 3. Right rhythm pattern, consistently early (-110ms)
    const earlyBeats = expectedOnsets.map((b) => b - 0.11);
    const earlyEval = evaluateRhythmPerformance(ex, {
      tapBeats: earlyBeats,
      tempoBpm: 60,
    });
    assert.equal(earlyEval.rhythmPatternMatched, true);
    assert.equal(earlyEval.earlyCount, expectedOnsets.length);
    assert.deepEqual(earlyEval.errorCategories, ['early-onset']);

    // 4. Wrong rhythm: skip a beat and insert an off-beat extra tap
    const wrongBeats = [...expectedOnsets.slice(0, -1), expectedOnsets[expectedOnsets.length - 1] + 0.5];
    // Ensure last note misses outside hitWindow (0.5 beat at 60bpm = 500ms > 320ms)
    const wrongEval = evaluateRhythmPerformance(ex, {
      tapBeats: wrongBeats,
      tempoBpm: 60,
    });
    assert.equal(wrongEval.rhythmPatternMatched, false);
    assert.equal(wrongEval.correct, false);
    assert.ok(wrongEval.errorCategories.includes('rhythm-mismatch'));

    // 5. Configurable custom tolerance shifts early/late vs perfect boundary cleanly
    const strictEval = evaluateRhythmPerformance(ex, {
      tapBeats: expectedOnsets.map((b) => b + 0.04), // +40ms at 60bpm
      tempoBpm: 60,
      perfectWindowMs: 25,
      hitWindowMs: 200,
    });
    assert.equal(strictEval.lateCount, expectedOnsets.length);
  });

  test('evaluates rhythm identification choices and handles tied notes without extra expected taps', () => {
    // Find a tied rhythm exercise and an identify exercise
    let tiedEx = null;
    let identifyEx = null;
    for (let s = 1; s <= 50; s++) {
      const candidate = defaultExerciseRegistry.generate({
        generatorId: RHYTHM_GENERATOR_ID,
        exerciseType: 'rhythm-clap-or-tap',
        targetSkillIds: ['rhythm-syncopation-dotted'],
        difficulty: 5,
        seed: s,
        constraints: {
          minMidi: 60,
          maxMidi: 60,
          allowAccidentals: false,
          allowLedgerLines: true,
          tempoBpm: 72,
          timeSignature: [4, 4],
          bars: 2,
          hand: 'right',
          hintAvailable: true,
        },
      });
      if (!candidate.ok || candidate.exercise.answerPayload.kind !== 'rhythm') continue;
      if (!tiedEx && candidate.exercise.answerPayload.tiedFromPrevious?.some(Boolean)) {
        tiedEx = candidate.exercise;
      }
      if (!identifyEx && candidate.exercise.answerPayload.mode === 'identify') {
        identifyEx = candidate.exercise;
      }
      if (tiedEx && identifyEx) break;
    }

    assert.ok(tiedEx && tiedEx.answerPayload.kind === 'rhythm');
    const tiedOnsets = extractExpectedRhythmOnsets(tiedEx.answerPayload);
    assert.ok(tiedOnsets.length < tiedEx.answerPayload.onsetBeats.length);
    const tiedRes = evaluateRhythmPerformance(tiedEx, { tapBeats: tiedOnsets });
    assert.equal(tiedRes.rhythmPatternMatched, true);
    assert.equal(tiedRes.correct, true);

    assert.ok(identifyEx && identifyEx.answerPayload.kind === 'rhythm');
    const idPayload = identifyEx.answerPayload;
    assert.ok(idPayload.expectedChoiceId && idPayload.choices && idPayload.choices.length >= 2);
    const wrongChoice = idPayload.choices.find((c) => c.id !== idPayload.expectedChoiceId)!;
    const wrongRes = evaluateRhythmIdentification(identifyEx, { selectedChoiceId: wrongChoice.id });
    assert.equal(wrongRes.correct, false);
    assert.deepEqual(wrongRes.errorCategories, ['rhythm-mismatch']);

    const rightRes = evaluateRhythmIdentification(identifyEx, {
      selectedChoiceId: idPayload.expectedChoiceId,
      usedHint: true,
    });
    assert.equal(rightRes.correct, true);
    assert.equal(rightRes.usedHint, true);
  });

  test('CL-006: uses global min-cost bipartite matching so greedy nearest-first does not strand adjacent taps', () => {
    const direct = matchExpectedRhythmOnsets([0, 0.1], [0.1, 0.2], 0.1);
    assert.equal(direct.matchedExp.size, 2);
    assert.equal(direct.usedTaps.size, 2);

    const gen = defaultExerciseRegistry.generate(
      {
        generatorId: RHYTHM_GENERATOR_ID,
        exerciseType: 'rhythm-performance',
        targetSkillIds: ['rhythm-basic-durations'],
        difficulty: 2,
        seed: 5,
        constraints: {
          clef: 'treble',
          minMidi: 60,
          maxMidi: 60,
          allowAccidentals: false,
          allowLedgerLines: true,
          tempoBpm: 60,
          timeSignature: [4, 4],
          bars: 1,
          hand: 'right',
          hintAvailable: true,
        },
      },
      1700000000000
    );
    assert.equal(gen.ok, true);
    if (!gen.ok || gen.exercise.answerPayload.kind !== 'rhythm') return;

    const syntheticEx = {
      ...gen.exercise,
      answerPayload: {
        ...gen.exercise.answerPayload,
        onsetBeats: [0, 0.1, 2, 3],
        durationsBeats: [0.1, 1.9, 1, 1],
        isRestAt: [false, false, true, true],
        tiedFromPrevious: [false, false, false, false],
      },
    };
    const outcome = evaluateRhythmPerformance(syntheticEx, {
      tapBeats: [0.1, 0.2],
      tempoBpm: 60,
      hitWindowMs: 100, // 0.1 beats at 60 BPM
      perfectWindowMs: 50,
    });
    assert.equal(outcome.rhythmPatternMatched, true);
    assert.equal(outcome.missedCount, 0);
    assert.equal(outcome.extraTapCount, 0);
  });
});
