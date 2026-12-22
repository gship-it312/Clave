import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CURRICULUM_EDGES,
  CURRICULUM_PATHWAYS,
  filterLessonsByDomain,
  filterLessonsByLevel,
  filterLessonsByPathway,
  getCurriculumOverviewStats,
  getLessonGraphContext,
  getPathwaysForLesson,
  getRecommendedNextLessons,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph.ts';
import { LESSONS_CURRICULUM } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';

describe('Task 5 Characterization: curriculumGraph public contract', () => {
  it('preserves CURRICULUM_EDGES count, unique IDs, and key anchor edges', () => {
    assert.ok(CURRICULUM_EDGES.length > 80, `Expected >80 curriculum edges, got ${CURRICULUM_EDGES.length}`);
    const ids = CURRICULUM_EDGES.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'Edge IDs must be unique');
    assert.equal(CURRICULUM_EDGES[0]?.id, 'edge-mc-to-lh');
    assert.equal(CURRICULUM_EDGES[CURRICULUM_EDGES.length - 1]?.id, 'edge-sthr-transfer-etude-l3');
    assert.ok(CURRICULUM_PATHWAYS.length > 0);
  });

  it('validates the live curriculum graph cleanly with zero errors', () => {
    const result = validateCurriculumGraph(LESSONS_CURRICULUM, SKILL_CATALOG, BUILTIN_REPERTOIRE, CURRICULUM_EDGES);
    assert.equal(result.valid, true, `Graph validation errors: ${result.errors.join('; ')}`);
    assert.deepEqual(result.errors, []);
  });

  it('preserves lesson context, filters, overview stats, and recommendations', () => {
    const unisonCtx = getLessonGraphContext({
      lessonId: 'lesson-two-hands-unison',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-middle-c'],
    });
    assert.equal(unisonCtx.readiness, 'prerequisites-missing');
    assert.ok(unisonCtx.requiredPrerequisites.some((p) => p.nodeId === 'lesson-middle-c' && p.satisfied));
    assert.ok(unisonCtx.requiredPrerequisites.some((p) => p.nodeId === 'lesson-lh-bass' && !p.satisfied));

    const recReviewUnisonCtx = getLessonGraphContext({
      lessonId: 'lesson-two-hands-unison',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-middle-c', 'lesson-lh-bass'],
    });
    assert.equal(recReviewUnisonCtx.readiness, 'recommended-review');

    const readyUnisonCtx = getLessonGraphContext({
      lessonId: 'lesson-two-hands-unison',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-middle-c', 'lesson-lh-bass', 'lesson-rh-five-finger'],
    });
    assert.equal(readyUnisonCtx.readiness, 'ready');

    assert.ok(filterLessonsByDomain(LESSONS_CURRICULUM, 'A').length > 0);
    assert.ok(filterLessonsByLevel(LESSONS_CURRICULUM, 1).length > 0);
    assert.ok(getPathwaysForLesson('lesson-middle-c').length > 0);
    const readingPathway = filterLessonsByPathway(LESSONS_CURRICULUM, 'reading');
    assert.ok(readingPathway.length > 0);

    const overview = getCurriculumOverviewStats({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-middle-c'],
    });
    assert.equal(overview.totalLessons, LESSONS_CURRICULUM.length);
    assert.equal(overview.completedLessons, 1);
    assert.equal(overview.domains.length, 5);
    assert.equal(overview.currentLevelId, 1);

    const recs = getRecommendedNextLessons({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-middle-c'],
      limit: 3,
    });
    assert.equal(recs.length, 3);
    assert.ok(recs.every((r) => r.lessonId !== 'lesson-middle-c'));
  });
});
