import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { LESSONS_CURRICULUM } from '../src/data/lessons.ts';
import {
  SKILL_CATALOG,
  SKILL_CATALOG_VERSION,
  LESSON_SKILL_MAPPINGS,
  createEmptySkillEvidence,
  getLessonSkillMapping,
  getLessonsForSkill,
  getSkillDefinition,
  getSkillPrerequisites,
  getSkillsByDomain,
  isKnownSkillId,
  normalizeSkillEvidence,
  sanitizeSkillEvidenceMap,
  validateSkillCatalog,
} from '../src/learning/skillCatalog.ts';

describe('Learning Phase 1: Skill Catalog, Prerequisites & Lesson Mappings', () => {
  test('keeps all src/learning modules free of React and UI component imports', () => {
    const learningDir = path.resolve(process.cwd(), 'src/learning');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(learningDir);
    assert.ok(files.length >= 2);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(content),
        false,
        `Learning module ${path.relative(process.cwd(), file)} must not depend on React or UI`
      );
    }
  });

  test('validates acyclic prerequisite DAG, difficulty ranges, and all lesson mappings', () => {
    assert.equal(SKILL_CATALOG_VERSION, 1);
    assert.ok(LESSONS_CURRICULUM.length >= 33);
    assert.equal(LESSON_SKILL_MAPPINGS.length, LESSONS_CURRICULUM.length);

    const validation = validateSkillCatalog(LESSONS_CURRICULUM);
    assert.deepEqual(validation, { valid: true, errors: [] });

    for (const lesson of LESSONS_CURRICULUM) {
      const mapping = getLessonSkillMapping(lesson.id);
      assert.ok(mapping, `Expected skill mapping for ${lesson.id}`);
      assert.ok(mapping.primarySkillIds.length >= 1);
      for (const sid of [...mapping.primarySkillIds, ...mapping.supportingSkillIds]) {
        assert.equal(isKnownSkillId(sid), true, `Unknown skill ${sid} mapped to ${lesson.id}`);
      }
    }

    assert.ok(getSkillsByDomain('treble-reading').some((s) => s.id === 'treble-clef-lines-spaces'));
    assert.ok(getLessonsForSkill('keyboard-black-key-groups').some((l) => l.id === 'lesson-middle-c'));
    assert.deepEqual(
      getSkillPrerequisites('grand-staff-middle-c-bridge').map((s) => s.id),
      ['treble-clef-lines-spaces', 'bass-clef-lines-spaces']
    );
    assert.ok(getSkillDefinition('treble-clef-lines-spaces'));
    assert.ok(SKILL_CATALOG.some((s) => s.availableAtLaunch));
  });

  test('gracefully filters unknown or retired skill IDs without corrupting valid evidence', () => {
    const empty = createEmptySkillEvidence('treble-clef-lines-spaces');
    assert.equal(empty.estimatedStatus, 'not-introduced');
    assert.equal(empty.confidence, 'low');

    assert.equal(normalizeSkillEvidence(null), null);
    assert.equal(
      normalizeSkillEvidence({
        skillId: 'retired-legacy-skill-xyz',
        attempts: 10,
        correctAttempts: 8,
      }),
      null
    );

    const sanitized = sanitizeSkillEvidenceMap({
      'retired-legacy-skill-xyz': {
        skillId: 'retired-legacy-skill-xyz',
        attempts: 12,
        correctAttempts: 10,
      },
      'treble-clef-lines-spaces': {
        skillId: 'treble-clef-lines-spaces',
        attempts: 8,
        correctAttempts: 12, // clamped to attempts (8)
        recentAccuracy: 1.5, // clamped to 1
        timingStability: 0.85,
        medianResponseMs: 620,
        hintRate: 0.25,
        lastPracticedAt: 1700000000000,
        exerciseVarietyCount: 2,
        errorCounts: {
          'wrong-pitch': 2,
          'retired-error-type': 99,
        },
        estimatedStatus: 'developing',
        confidence: 'medium',
      },
    });

    assert.deepEqual(Object.keys(sanitized), ['treble-clef-lines-spaces']);
    const validEntry = sanitized['treble-clef-lines-spaces'];
    assert.equal(validEntry.attempts, 8);
    assert.equal(validEntry.correctAttempts, 8);
    assert.equal(validEntry.recentAccuracy, 1);
    assert.equal(validEntry.estimatedStatus, 'developing');
    assert.equal(validEntry.confidence, 'medium');
    assert.deepEqual(validEntry.errorCounts, { 'wrong-pitch': 2 });
  });
});
