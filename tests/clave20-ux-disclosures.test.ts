import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAvailabilityLabel,
  resolveEquivalentInputGuide,
  resolveMeasuredTargetsSummary,
  resolveProvenanceLabel,
  resolveTargetSkillTitle,
} from '../src/learning/exerciseDisclosures.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import {
  CREATIVE_TASK_GENERATOR_ID,
  createDefaultGeneratorConfig,
  pedalingExerciseGenerator,
  registerCoreGenerators,
} from '../src/learning/exercise/generators/index.ts';
import { sightReadingExerciseGenerator } from '../src/learning/exercise/generators/sightReadingExerciseGenerator.ts';
import { CURATED_UNREHEARSED_REPERTOIRE_POOL } from '../src/data/unrehearsedSightReadingPool.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import type { Piece } from '../src/types/music.ts';

registerCoreGenerators(defaultExerciseRegistry);

describe('WP-20F UX Disclosures & Input Guides', () => {
  it('resolves distinct provenance labels for lesson, synthetic, curated repertoire, and user import', () => {
    const lessonCfg = createDefaultGeneratorConfig({
      skillId: 'treble-clef-lines-spaces',
      exerciseType: 'staff-note-identification',
      difficulty: 2,
      seed: 101,
    });
    assert.ok(lessonCfg);
    const lessonRes = defaultExerciseRegistry.generate(lessonCfg);
    assert.equal(lessonRes.ok, true);
    if (lessonRes.ok) {
      assert.equal(resolveProvenanceLabel(lessonRes.exercise), 'Lesson Exercise');
      assert.ok(resolveTargetSkillTitle(lessonRes.exercise));
    }

    const curatedCfg = createDefaultGeneratorConfig({
      skillId: 'sight-reading-elementary',
      exerciseType: 'simple-sight-reading',
      difficulty: 7,
      seed: 202,
      pedagogicalStage: 6,
    });
    assert.ok(curatedCfg);
    const curatedEx = sightReadingExerciseGenerator.generate(curatedCfg);
    assert.equal(resolveProvenanceLabel(curatedEx), 'Curated Repertoire');

    const syntheticCfg = createDefaultGeneratorConfig({
      skillId: 'sight-reading-elementary',
      exerciseType: 'simple-sight-reading',
      difficulty: 7,
      seed: 303,
      pedagogicalStage: 6,
    });
    assert.ok(syntheticCfg);
    syntheticCfg.constraints.forceGeneratedFallback = true;
    const syntheticEx = sightReadingExerciseGenerator.generate(syntheticCfg);
    assert.equal(resolveProvenanceLabel(syntheticEx), 'Synthetic Pattern');

    const basePiece = BUILTIN_REPERTOIRE[0];
    const customPiece: Piece = {
      ...basePiece,
      id: 'user-custom-ux-test',
      title: 'User UX Test',
      category: 'custom',
    };
    const allCuratedIds = CURATED_UNREHEARSED_REPERTOIRE_POOL.map((e) => e.stimulusId);
    const userCfg = createDefaultGeneratorConfig({
      skillId: 'sight-reading-elementary',
      exerciseType: 'simple-sight-reading',
      difficulty: 7,
      seed: 404,
      pedagogicalStage: 6,
      seenStimulusIds: allCuratedIds,
      customRepertoirePieces: [customPiece],
    });
    assert.ok(userCfg);
    const userEx = sightReadingExerciseGenerator.generate(userCfg);
    if (
      userEx.answerPayload.kind === 'sight-reading' &&
      userEx.answerPayload.repertoireSourceMeta?.rightsStatus === 'user-supplied'
    ) {
      assert.equal(resolveProvenanceLabel(userEx), 'User Import');
    }
  });

  it('resolves pre-task measured targets and equivalent keyboard/touch/MIDI instructions per family', () => {
    const pedalingEx = pedalingExerciseGenerator.generate({
      generatorId: pedalingExerciseGenerator.generatorId,
      exerciseType: 'hand-coordination',
      targetSkillIds: ['pedaling-syncopated-legato'],
      difficulty: 4,
      seed: 12,
      constraints: pedalingExerciseGenerator.defaultConstraints,
    });
    assert.ok(resolveMeasuredTargetsSummary(pedalingEx).some((t) => /pedal|CC64/i.test(t)));
    assert.ok(resolveEquivalentInputGuide(pedalingEx).includes('CC64'));
    assert.ok(resolveEquivalentInputGuide(pedalingEx).includes('Spacebar'));

    const creativeCfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      difficulty: 6,
      seed: 55,
      pedagogicalStage: 'C6',
    });
    assert.ok(creativeCfg);
    creativeCfg.generatorId = CREATIVE_TASK_GENERATOR_ID;
    const creativeRes = defaultExerciseRegistry.generate(creativeCfg);
    assert.equal(creativeRes.ok, true);
    if (creativeRes.ok) {
      const creativeTargets = resolveMeasuredTargetsSummary(creativeRes.exercise);
      assert.ok(creativeTargets.includes('Creative constraints'));
      assert.ok(creativeTargets.includes('Form structure (A–B–A)'));
      assert.ok(resolveEquivalentInputGuide(creativeRes.exercise).includes('MIDI'));
      assert.ok(resolveEquivalentInputGuide(creativeRes.exercise).includes('QWERTY'));
    }

    const rhythmCfg = createDefaultGeneratorConfig({
      skillId: 'rhythm-basic-durations',
      exerciseType: 'rhythm-clap-or-tap',
      difficulty: 2,
      seed: 22,
    });
    assert.ok(rhythmCfg);
    const rhythmRes = defaultExerciseRegistry.generate(rhythmCfg);
    assert.equal(rhythmRes.ok, true);
    if (
      rhythmRes.ok &&
      rhythmRes.exercise.answerPayload.kind === 'rhythm' &&
      rhythmRes.exercise.answerPayload.mode === 'tap'
    ) {
      assert.ok(resolveEquivalentInputGuide(rhythmRes.exercise).includes('Spacebar'));
    }

    assert.equal(formatAvailabilityLabel('directly-measurable'), 'Measured');
    assert.equal(formatAvailabilityLabel('estimated'), 'Estimated');
    assert.equal(formatAvailabilityLabel('unavailable'), 'Unavailable');
  });
});
