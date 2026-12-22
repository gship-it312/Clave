import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  SKILL_CATALOG_VERSION,
  SKILL_DOMAIN_LABELS,
  SKILL_STATUS_LABELS,
  createEmptySkillEvidence,
  getLessonSkillMapping,
  getLessonsForSkill,
  getSkillDefinition,
  getSkillPrerequisites,
  isKnownSkillId,
  normalizeSkillEvidence,
  sanitizeSkillEvidenceMap,
  validateSkillCatalog,
} from '../src/learning/skillCatalog.ts';

describe('Task 5 Characterization: skillCatalog public contract', () => {
  it('preserves catalog version, labels, skill IDs, and lesson mappings', () => {
    assert.equal(SKILL_CATALOG_VERSION, 1);
    assert.equal(SKILL_STATUS_LABELS.fluent, 'Fluent');
    assert.equal(SKILL_DOMAIN_LABELS['keyboard-geography'], 'Keyboard Geography');
    assert.ok(SKILL_CATALOG.length >= 25);
    assert.equal(SKILL_CATALOG[0]?.id, 'keyboard-black-key-groups');
    assert.equal(SKILL_CATALOG[SKILL_CATALOG.length - 1]?.id, 'melody-imitation-memory');
    assert.ok(LESSON_SKILL_MAPPINGS.length >= 50);
    assert.equal(LESSON_SKILL_MAPPINGS[0]?.lessonId, 'lesson-middle-c');
    assert.equal(
      LESSON_SKILL_MAPPINGS[LESSON_SKILL_MAPPINGS.length - 1]?.lessonId,
      'lesson-final-musicianship-capstone'
    );
  });

  it('validates catalog integrity, DAG acyclicity, and lesson mappings cleanly', () => {
    const result = validateSkillCatalog();
    assert.equal(result.valid, true, `Catalog validation errors: ${result.errors.join('; ')}`);
    assert.deepEqual(result.errors, []);

    assert.equal(isKnownSkillId('keyboard-black-key-groups'), true);
    assert.equal(isKnownSkillId('retired-nonexistent-skill'), false);
    assert.equal(getSkillDefinition('treble-clef-lines-spaces')?.domain, 'treble-reading');
    assert.ok(getSkillPrerequisites('grand-staff-middle-c-bridge').length === 2);
    assert.ok(getLessonSkillMapping('lesson-middle-c')?.primarySkillIds.includes('keyboard-black-key-groups'));
    assert.ok(getLessonsForSkill('keyboard-black-key-groups').length > 0);
  });

  it('creates empty evidence, normalizes stored entries, and drops unknown/retired skills', () => {
    const empty = createEmptySkillEvidence('keyboard-black-key-groups');
    assert.equal(empty.attempts, 0);
    assert.equal(empty.estimatedStatus, 'not-introduced');

    const normalized = normalizeSkillEvidence({
      skillId: 'keyboard-black-key-groups',
      attempts: 10,
      correctAttempts: 12,
      recentAccuracy: 1.5,
      errorCounts: { 'wrong-pitch': 2, 'bogus-error': 9 },
      estimatedStatus: 'consistent',
      confidence: 'high',
      lastPracticedAt: 1_700_000_000_000,
    });
    assert.ok(normalized);
    assert.equal(normalized.correctAttempts, 10);
    assert.equal(normalized.recentAccuracy, 1);
    assert.deepEqual(normalized.errorCounts, { 'wrong-pitch': 2 });

    assert.equal(normalizeSkillEvidence({ skillId: 'unknown-retired-id', attempts: 5 }), null);

    const sanitized = sanitizeSkillEvidenceMap({
      good: normalized,
      bad: { skillId: 'unknown-retired-id', attempts: 5 },
    });
    assert.deepEqual(Object.keys(sanitized), ['keyboard-black-key-groups']);
  });
});
