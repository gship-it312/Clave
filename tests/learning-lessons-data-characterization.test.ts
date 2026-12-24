import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { LESSON_TRACKS, LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons.ts';

const EXPECTED_LESSONS_SHA256 = '4534ddf9c43a705f4f6690c2d20045c825b29e4b7aa156812dcd06ae958d4cd1';
const EXPECTED_TRACKS_SHA256 = 'f93df0afb1f128e567ade791ee8037b4982cb83f77c2968c8643a3fccbc2c8df';

describe('Task 5 Characterization: lessons.ts data integrity', () => {
  it('preserves exact lesson count, track count, ordering, and serialized SHA-256 hashes', () => {
    assert.equal(LESSONS_CURRICULUM.length, 61);
    assert.equal(LESSON_TRACKS.length, 6);
    assert.equal(LESSONS_CURRICULUM[0]?.id, 'lesson-middle-c');
    assert.equal(LESSONS_CURRICULUM[LESSONS_CURRICULUM.length - 1]?.id, 'lesson-final-musicianship-capstone');

    const shaLessons = crypto
      .createHash('sha256')
      .update(JSON.stringify(LESSONS_CURRICULUM))
      .digest('hex');
    const shaTracks = crypto
      .createHash('sha256')
      .update(JSON.stringify(LESSON_TRACKS))
      .digest('hex');

    assert.equal(shaLessons, EXPECTED_LESSONS_SHA256);
    assert.equal(shaTracks, EXPECTED_TRACKS_SHA256);

    const normalized = getNormalizedLesson(LESSONS_CURRICULUM[0]!);
    assert.equal(normalized.id, 'lesson-middle-c');
    assert.equal(normalized.levelId, 1);
  });
});
