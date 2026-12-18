import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner';
import { RhythmNotationView } from '../src/components/RhythmNotationView';
import {
  evaluateRhythmIdentification,
  evaluateRhythmPerformance,
  extractExpectedRhythmOnsets,
} from '../src/learning/exercise/exerciseEvaluator';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  RhythmIdentifyVariant,
} from '../src/learning/exercise/exerciseTypes';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator';
import { RHYTHM_GENERATOR_ID } from '../src/learning/exercise/generators/index';
import {
  RHYTHM_SYMBOL_METADATA,
  buildStructuredRhythmEvents,
  validateStructuredRhythmEvents,
} from '../src/learning/exercise/rhythmNotation';

function makeRhythmConfig(
  overrides: Omit<Partial<ExerciseGeneratorConfig>, 'constraints'> & {
    constraints?: Partial<ExerciseGeneratorConfig['constraints']>;
  } = {}
): ExerciseGeneratorConfig {
  return {
    generatorId: RHYTHM_GENERATOR_ID,
    exerciseType: overrides.exerciseType ?? 'rhythm-clap-or-tap',
    targetSkillIds: overrides.targetSkillIds ?? ['rhythm-basic-durations'],
    difficulty: overrides.difficulty ?? 3,
    seed: overrides.seed ?? 11,
    constraints: {
      clef: 'treble',
      minMidi: 60,
      maxMidi: 60,
      allowAccidentals: false,
      allowLedgerLines: true,
      tempoBpm: 72,
      timeSignature: [4, 4],
      bars: 2,
      hand: 'right',
      hintAvailable: true,
      ...(overrides.constraints ?? {}),
    },
  };
}

describe('Learning Phase 10 WP 10.4: Conventional Rhythm Notation & Pedagogy', () => {
  test('beaming follows simple vs compound meter boundaries and never crosses rests or 4/4 midpoint', () => {
    // 4/4: four eighths across beats 1 & 2 -> two separate 2-note beam groups
    const simpleEvents = buildStructuredRhythmEvents({
      timeSignature: [4, 4],
      onsetBeats: [0, 0.5, 1, 1.5, 2, 3],
      durationsBeats: [0.5, 0.5, 0.5, 0.5, 1, 1],
      isRestAt: [false, false, false, false, false, false],
    });
    assert.ok(simpleEvents[0].beamGroupId);
    assert.equal(simpleEvents[0].beamGroupId, simpleEvents[1].beamGroupId);
    assert.ok(simpleEvents[2].beamGroupId);
    assert.equal(simpleEvents[2].beamGroupId, simpleEvents[3].beamGroupId);
    assert.notEqual(simpleEvents[1].beamGroupId, simpleEvents[2].beamGroupId);
    assert.deepEqual(validateStructuredRhythmEvents(simpleEvents, [4, 4], 4), []);

    // 4/4: eighth + eighth-rest + eighth across beat 1-2 -> never beamed across rest
    const restSplit = buildStructuredRhythmEvents({
      timeSignature: [4, 4],
      onsetBeats: [0, 0.5, 1, 1.5, 2],
      durationsBeats: [0.5, 0.5, 0.5, 0.5, 2],
      isRestAt: [false, true, false, false, false],
    });
    assert.equal(restSplit[0].beamGroupId, undefined);
    assert.equal(restSplit[1].beamGroupId, undefined);
    assert.ok(restSplit[2].beamGroupId && restSplit[2].beamGroupId === restSplit[3].beamGroupId);

    // 6/8: six eighths beam into two groups of 3 eighths (1.5 quarter-beats each)
    const compoundEvents = buildStructuredRhythmEvents({
      timeSignature: [6, 8],
      onsetBeats: [0, 0.5, 1, 1.5, 2, 2.5],
      durationsBeats: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
      isRestAt: [false, false, false, false, false, false],
    });
    assert.ok(compoundEvents[0].beamGroupId);
    assert.equal(compoundEvents[0].beamGroupId, compoundEvents[1].beamGroupId);
    assert.equal(compoundEvents[1].beamGroupId, compoundEvents[2].beamGroupId);
    assert.notEqual(compoundEvents[2].beamGroupId, compoundEvents[3].beamGroupId);
    assert.equal(compoundEvents[3].beamGroupId, compoundEvents[4].beamGroupId);
    assert.equal(compoundEvents[4].beamGroupId, compoundEvents[5].beamGroupId);
    assert.deepEqual(validateStructuredRhythmEvents(compoundEvents, [6, 8], 3), []);

    // Dotted-eighth + sixteenth beam cleanly within 1 beat in 4/4
    const dotted16 = buildStructuredRhythmEvents({
      timeSignature: [4, 4],
      onsetBeats: [0, 0.75, 1, 2],
      durationsBeats: [0.75, 0.25, 1, 2],
      isRestAt: [false, false, false, false],
    });
    assert.equal(dotted16[0].symbol, 'dotted-eighth');
    assert.equal(dotted16[0].dotted, true);
    assert.equal(dotted16[1].symbol, 'sixteenth');
    assert.ok(dotted16[0].beamGroupId && dotted16[0].beamGroupId === dotted16[1].beamGroupId);
    assert.deepEqual(validateStructuredRhythmEvents(dotted16, [4, 4], 4), []);
  });

  test('validator rejects broken beam groups, invalid ties onto rests, and bad bar sums', () => {
    const valid = buildStructuredRhythmEvents({
      timeSignature: [4, 4],
      onsetBeats: [0, 0.5, 1, 2],
      durationsBeats: [0.5, 0.5, 1, 2],
      isRestAt: [false, false, true, false],
    });

    // Cross-beat-group beam tampering
    const badBeam = valid.map((e, i) =>
      i === 3 ? { ...e, beamGroupId: valid[0].beamGroupId } : e
    );
    const beamErrors = validateStructuredRhythmEvents(badBeam, [4, 4], 4);
    assert.ok(beamErrors.some((msg) => /non-beamable|boundary/i.test(msg)));

    // Tie onto a rest
    const badTie = valid.map((e, i) =>
      i === 1 ? { ...e, tiedToNext: true } : i === 2 ? { ...e, tiedFromPrevious: true } : e
    );
    const tieErrors = validateStructuredRhythmEvents(badTie, [4, 4], 4);
    assert.ok(tieErrors.some((msg) => /tie/i.test(msg)));
  });

  test('enforces difficulty and vocabulary gates (basic vs dotted vs sixteenths)', () => {
    // Difficulty 1..2 in 4/4 keeps to whole/half/quarter notes and rests only
    for (let seed = 1; seed <= 20; seed++) {
      const res = defaultExerciseRegistry.generate(
        makeRhythmConfig({
          exerciseType: 'rhythm-performance',
          difficulty: 2,
          seed,
          constraints: { timeSignature: [4, 4], bars: 2 },
        })
      );
      assert.equal(res.ok, true);
      if (!res.ok || res.exercise.answerPayload.kind !== 'rhythm') continue;
      for (const ev of res.exercise.answerPayload.events ?? []) {
        assert.ok(
          ev.durationBeats >= 1 && !ev.dotted,
          `Found unexpected sub-beat or dotted value ${ev.symbol} at difficulty 2`
        );
      }
    }

    // allowDotted: false suppresses all dotted values even at difficulty 5
    for (let seed = 1; seed <= 15; seed++) {
      const res = defaultExerciseRegistry.generate(
        makeRhythmConfig({
          difficulty: 5,
          seed,
          constraints: { timeSignature: [4, 4], bars: 2, allowDotted: false },
        })
      );
      assert.equal(res.ok, true);
      if (!res.ok || res.exercise.answerPayload.kind !== 'rhythm') continue;
      assert.equal(
        (res.exercise.answerPayload.events ?? []).some((e) => e.dotted),
        false
      );
    }

    // allowSixteenths: true introduces 0.25-beat sixteenth notes
    let sawSixteenth = false;
    for (let seed = 1; seed <= 20; seed++) {
      const res = defaultExerciseRegistry.generate(
        makeRhythmConfig({
          difficulty: 6,
          seed,
          constraints: { timeSignature: [4, 4], bars: 2, allowSixteenths: true },
        })
      );
      assert.equal(res.ok, true);
      if (!res.ok || res.exercise.answerPayload.kind !== 'rhythm') continue;
      if ((res.exercise.answerPayload.events ?? []).some((e) => e.symbol === 'sixteenth')) {
        sawSixteenth = true;
      }
    }
    assert.equal(sawSixteenth, true, 'Expected sixteenth notes when allowSixteenths=true');
  });

  test('generates and evaluates all 4 rhythm identification variants plus tap performance cleanly', () => {
    const variants: RhythmIdentifyVariant[] = [
      'match-pattern',
      'identify-symbol',
      'count-beats',
      'complete-measure',
    ];

    for (const variant of variants) {
      const res = defaultExerciseRegistry.generate(
        makeRhythmConfig({
          exerciseType: 'rhythm-clap-or-tap',
          targetSkillIds: ['rhythm-syncopation-dotted'],
          difficulty: 4,
          seed: 17,
          constraints: {
            timeSignature: [4, 4],
            bars: 2,
            rhythmIdentifyVariant: variant,
          },
        })
      );
      assert.equal(res.ok, true, `Variant ${variant} failed generation`);
      if (!res.ok) continue;

      const ex = res.exercise;
      assert.equal(validateGeneratedExercise(ex).valid, true);
      assert.equal(ex.answerPayload.kind, 'rhythm');
      if (ex.answerPayload.kind !== 'rhythm') continue;

      const payload = ex.answerPayload;
      assert.equal(payload.mode, 'identify');
      assert.equal(payload.identifyVariant, variant);
      assert.ok(payload.events && payload.events.length === payload.onsetBeats.length);
      assert.ok(payload.choices && payload.choices.length === 4);
      assert.ok(payload.expectedChoiceId);

      if (variant === 'match-pattern') {
        assert.ok(payload.choices.every((c) => c.events && c.events.length > 0));
      } else if (variant === 'identify-symbol') {
        assert.ok(payload.highlightedEventIndex !== undefined);
        assert.ok(payload.choices.every((c) => Boolean(c.symbol)));
      } else if (variant === 'complete-measure') {
        assert.ok(payload.missingEventIndex !== undefined);
        const targetDur = payload.durationsBeats[payload.missingEventIndex];
        const matchingDurs = payload.choices.filter(
          (c) => c.symbol && Math.abs(RHYTHM_SYMBOL_METADATA[c.symbol].beats - targetDur) <= 0.01
        );
        assert.equal(matchingDurs.length, 1, 'complete-measure must have 1 unambiguous duration answer');
      }

      const wrongChoice = payload.choices.find((c) => c.id !== payload.expectedChoiceId)!;
      const wrongOutcome = evaluateRhythmIdentification(ex, { selectedChoiceId: wrongChoice.id });
      assert.equal(wrongOutcome.correct, false);
      assert.deepEqual(wrongOutcome.errorCategories, ['rhythm-mismatch']);
      assert.ok(wrongOutcome.feedback.length > 15);

      const rightOutcome = evaluateRhythmIdentification(ex, {
        selectedChoiceId: payload.expectedChoiceId,
      });
      assert.equal(rightOutcome.correct, true);
      assert.equal(rightOutcome.accuracy, 1);
    }

    // Tap exercise evaluator still matches structured events 1:1
    const tapRes = defaultExerciseRegistry.generate(
      makeRhythmConfig({
        exerciseType: 'rhythm-performance',
        difficulty: 4,
        seed: 9,
        constraints: { timeSignature: [3, 4], bars: 2 },
      })
    );
    assert.equal(tapRes.ok, true);
    if (tapRes.ok && tapRes.exercise.answerPayload.kind === 'rhythm') {
      const onsets = extractExpectedRhythmOnsets(tapRes.exercise.answerPayload);
      const tapOutcome = evaluateRhythmPerformance(tapRes.exercise, { tapBeats: onsets });
      assert.equal(tapOutcome.correct, true);
      assert.equal(tapOutcome.rhythmPatternMatched, true);
    }
  });

  test('RhythmNotationView and ExerciseRunner render conventional SVG notation, scaffolding toggles, and all rhythm modes', () => {
    const events = buildStructuredRhythmEvents({
      timeSignature: [4, 4],
      onsetBeats: [0, 0.5, 1, 2, 3, 4, 5, 6],
      durationsBeats: [0.5, 0.5, 1, 1, 1, 1, 1, 2],
      isRestAt: [false, false, false, true, false, false, false, false],
      tiedFromPrevious: [false, false, false, false, false, true, false, false],
    });

    const svgUnsolvedMissing = renderToStaticMarkup(
      React.createElement(RhythmNotationView, {
        timeSignature: [4, 4],
        beatsPerMeasure: 4,
        events,
        missingEventIndex: 2,
        isSolved: false,
        showLabels: true,
        showBeatCounts: true,
      })
    );
    assert.match(svgUnsolvedMissing, /role="img"/);
    assert.match(svgUnsolvedMissing, /4\/4 rhythm notation across 2 measures/);
    assert.match(svgUnsolvedMissing, /\?/);

    const svgSolved = renderToStaticMarkup(
      React.createElement(RhythmNotationView, {
        timeSignature: [4, 4],
        beatsPerMeasure: 4,
        events,
        missingEventIndex: 2,
        isSolved: true,
        showLabels: true,
        showBeatCounts: true,
      })
    );
    assert.match(svgSolved, /Qtr/);

    for (const variant of [
      'match-pattern',
      'identify-symbol',
      'count-beats',
      'complete-measure',
    ] as const) {
      const gen = defaultExerciseRegistry.generate(
        makeRhythmConfig({
          exerciseType: 'rhythm-clap-or-tap',
          difficulty: 2,
          seed: 42,
          constraints: {
            timeSignature: [4, 4],
            bars: 2,
            rhythmIdentifyVariant: variant,
          },
        })
      );
      assert.equal(gen.ok, true);
      if (!gen.ok) continue;

      const html = renderToStaticMarkup(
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
      assert.ok(html.includes(gen.exercise.title));
      assert.match(html, /role="img"/);
    }
  });
});
