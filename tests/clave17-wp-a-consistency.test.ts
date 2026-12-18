import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURRICULUM_MANIFEST } from '../src/data/curriculumManifest.ts';
import { LESSONS_CURRICULUM } from '../src/data/lessons.ts';
import '../src/learning/exercise/generators/index.ts';
import {
  buildCurriculumCoverageMatrix,
  describeCurriculumSkillCoverage,
  validateCurriculumConsistency,
} from '../src/learning/curriculumConsistency.ts';

describe('WP-A: Deterministic Curriculum Consistency & Coverage Matrix', () => {
  it('validates the full 61-lesson, 12-level, 5-domain, 26-skill curriculum with zero structural errors', () => {
    const result = validateCurriculumConsistency();
    assert.equal(result.valid, true, result.errors.join('\n'));
    assert.deepEqual(result.errors, []);
    assert.equal(result.summary.manifestCount, 61);
    assert.equal(result.summary.lessonCount, 61);
    assert.equal(result.summary.skillCount, 26);
    assert.equal(result.summary.pathwayCount, 6);
    assert.equal(result.summary.repertoireCount, 17);
  });

  it('builds a complete 61-row curriculum-to-capability coverage matrix', () => {
    const rows = buildCurriculumCoverageMatrix();
    assert.equal(rows.length, 61);
    for (const row of rows) {
      assert.ok(row.slotCode.startsWith('L'));
      assert.ok(row.primarySkillIds.length >= 1, `${row.lessonId} missing primary skills`);
      assert.ok(row.evidenceChannels.includes('guided-drill'));
    }

    const pedalingInfo = describeCurriculumSkillCoverage('pedaling-syncopated-legato');
    assert.ok(pedalingInfo.skill);
    assert.equal(pedalingInfo.capability?.capabilityState, 'planned');
    assert.ok(pedalingInfo.mappedLessons.includes('lesson-pedaling'));
  });

  it('fails deterministically on synthetic manifest/skill/exercise-type drift', () => {
    const brokenManifest = CURRICULUM_MANIFEST.map((slot, idx) =>
      idx === 0
        ? {
            ...slot,
            primarySkillIds: ['non-existent-skill-id'],
            compatibleExerciseTypes: ['scale-practice' as const],
          }
        : slot
    );

    const check = validateCurriculumConsistency({
      manifest: brokenManifest,
      lessons: LESSONS_CURRICULUM,
    });
    assert.equal(check.valid, false);
    assert.ok(
      check.errors.some((e) => e.includes('non-existent-skill-id')),
      `Expected unknown skill error, got: ${check.errors.join('; ')}`
    );
    assert.ok(
      check.errors.some((e) => e.includes('scale-practice')),
      `Expected incompatible exerciseType error, got: ${check.errors.join('; ')}`
    );
  });
});
