import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateMelodyImitationChoiceAnswer,
  evaluateMelodyImitationPitchMatch,
  evaluateMelodyImitationRhythmMatch,
} from '../src/learning/exercise/evaluators/melodyImitationEvaluator';
import { buildMelodyImitationBaseContext } from '../src/learning/exercise/evaluators/melodyImitationTypes';
import {
  MELODY_IMITATION_GENERATOR_ID,
  melodyImitationGenerator,
} from '../src/learning/exercise/generators/melodyImitationGenerator';

test('Melody imitation pitch/rhythm/choice helpers are independently testable', async (t) => {
  await t.test('evaluateMelodyImitationPitchMatch distinguishes exact, order, octave, and mixed errors', () => {
    const expected = [60, 62, 64, 65];

    const exact = evaluateMelodyImitationPitchMatch(expected, [60, 62, 64, 65]);
    assert.equal(exact.exactPitchAndOrder, true);
    assert.equal(exact.classification, 'exact');
    assert.equal(exact.matchedCount, 4);

    const wrongOrder = evaluateMelodyImitationPitchMatch(expected, [60, 64, 62, 65]);
    assert.equal(wrongOrder.exactPitchAndOrder, false);
    assert.equal(wrongOrder.classification, 'wrong-order');
    assert.equal(wrongOrder.orderErrorCount, 2);
    assert.equal(wrongOrder.pitchErrorCount, 0);

    const wrongOctave = evaluateMelodyImitationPitchMatch(expected, [72, 74, 76, 77]);
    assert.equal(wrongOctave.classification, 'wrong-octave');
    assert.equal(wrongOctave.octaveErrorCount, 4);
    assert.equal(wrongOctave.pitchErrorCount, 0);

    const mixed = evaluateMelodyImitationPitchMatch(expected, [60, 64, 61, 65]);
    assert.equal(mixed.classification, 'mixed');
    assert.equal(mixed.pitchErrorCount, 1);
    assert.equal(mixed.orderErrorCount, 1);
    assert.equal(mixed.firstMismatchIdx, 1);
  });

  await t.test('evaluateMelodyImitationRhythmMatch detects proportional timing mismatches beyond 2.2x ratio', () => {
    const steady = evaluateMelodyImitationRhythmMatch([1, 2, 1], [300, 600, 300], 4, true);
    assert.equal(steady.rhythmErrorCount, 0);

    const skewed = evaluateMelodyImitationRhythmMatch([1, 2, 1], [1200, 200, 1200], 4, true);
    assert.ok(skewed.rhythmErrorCount >= 1);

    const disabled = evaluateMelodyImitationRhythmMatch([1, 2, 1], [1200, 200, 1200], 4, false);
    assert.equal(disabled.rhythmErrorCount, 0);
  });

  await t.test('evaluateMelodyImitationChoiceAnswer scores correct selection and order distractors cleanly', () => {
    const ex = melodyImitationGenerator.generate(
      {
        generatorId: MELODY_IMITATION_GENERATOR_ID,
        exerciseType: 'sound-to-note',
        targetSkillIds: ['melodic-memory'],
        difficulty: 2,
        seed: 17,
        constraints: { ...melodyImitationGenerator.defaultConstraints },
      },
      1_700_000_000_000
    );
    assert.equal(ex.answerPayload.kind, 'melody-imitation');
    if (ex.answerPayload.kind !== 'melody-imitation') return;

    const base = buildMelodyImitationBaseContext(ex, ex.answerPayload, { responseMs: 850 });
    const right = evaluateMelodyImitationChoiceAnswer(
      ex.answerPayload,
      ex.answerPayload.expectedChoiceId,
      base
    );
    assert.equal(right.correct, true);
    assert.equal(right.accuracy, 1);

    const orderDistractor = ex.answerPayload.choices?.find((c) => c.distractorKind === 'wrong-order');
    if (orderDistractor) {
      const wrong = evaluateMelodyImitationChoiceAnswer(ex.answerPayload, orderDistractor.id, base);
      assert.equal(wrong.correct, false);
      assert.ok(wrong.errorCategories.includes('wrong-order'));
      assert.equal(wrong.orderErrorCount, 1);
    }
  });
});
