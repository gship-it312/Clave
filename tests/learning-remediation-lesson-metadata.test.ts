import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LESSON_CURRICULUM_METADATA,
  LESSON_METADATA_BY_ID,
} from '../src/data/lessonMetadata';
import { getNormalizedLesson, LESSONS_CURRICULUM } from '../src/data/lessons';

test('WP 12.11: lessonMetadata matches LESSONS_CURRICULUM 1:1 without pulling lesson bodies into entry', () => {
  const normalized = LESSONS_CURRICULUM.map(getNormalizedLesson);
  assert.equal(LESSON_CURRICULUM_METADATA.length, normalized.length);

  for (let i = 0; i < normalized.length; i++) {
    const lesson = normalized[i];
    const meta = LESSON_CURRICULUM_METADATA[i];
    assert.equal(meta.id, lesson.id);
    assert.equal(meta.order, lesson.order);
    assert.equal(meta.title, lesson.title);
    assert.equal(meta.primaryDomain, lesson.primaryDomain);
    assert.deepEqual(meta.domains, lesson.domains);
    assert.equal(meta.levelId, lesson.levelId);
    assert.equal(LESSON_METADATA_BY_ID.get(lesson.id), meta);
  }
});
