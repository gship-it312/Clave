import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  CURRICULUM_MANIFEST,
  CURRICULUM_PATHWAYS,
  MANIFEST_BY_LESSON_ID,
  MANIFEST_BY_SLOT_CODE,
} from '../src/data/curriculumManifest.ts';

const EXPECTED_MANIFEST_SHA256 = 'ab4c45ea6e17c5861d1508d2b27741771434edbd723c5a3b1b66e7ed6499144c';
const EXPECTED_PATHWAYS_SHA256 = 'c6917d14e2084710209cbbbe974bff9e1c3aaa60acaf933da361e377be77030d';

describe('Task 5 Characterization: curriculumManifest data integrity', () => {
  it('preserves exact manifest slots, pathways, lookup maps, and SHA-256 hashes', () => {
    assert.equal(CURRICULUM_MANIFEST.length, 61);
    assert.equal(CURRICULUM_PATHWAYS.length, 6);
    assert.equal(CURRICULUM_MANIFEST[0]?.lessonId, 'lesson-middle-c');
    assert.equal(CURRICULUM_MANIFEST[CURRICULUM_MANIFEST.length - 1]?.lessonId, 'lesson-final-musicianship-capstone');
    assert.equal(MANIFEST_BY_LESSON_ID.size, 61);
    assert.equal(MANIFEST_BY_SLOT_CODE.size, 61);

    const shaManifest = crypto
      .createHash('sha256')
      .update(JSON.stringify(CURRICULUM_MANIFEST))
      .digest('hex');
    const shaPathways = crypto
      .createHash('sha256')
      .update(JSON.stringify(CURRICULUM_PATHWAYS))
      .digest('hex');

    assert.equal(shaManifest, EXPECTED_MANIFEST_SHA256);
    assert.equal(shaPathways, EXPECTED_PATHWAYS_SHA256);
  });
});
