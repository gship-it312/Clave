import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { PHASE11_NEW_LESSONS } from '../src/data/phase11NewLessons.ts';

const EXPECTED_ORDERED_IDS = [
  'lesson-keyboard-octaves',
  'lesson-rhythm-subdivisions-rests',
  'lesson-intervals-foundations',
  'lesson-major-keys-circle-of-fifths',
  'lesson-minor-pentatonic-modes',
  'lesson-harmonic-functions-cadences',
  'lesson-finger-independence-articulation',
  'lesson-sight-reading-fluency',
  'lesson-ear-training-audiation',
  'lesson-accompaniment-arranging',
  'lesson-improvisation-motifs',
  'lesson-composition-aba-form',
  'lesson-musical-analysis-independence',
];

const EXPECTED_SHA256 = 'ba26e187d46e0daec6d5f457ce6092dc7e294dbbf84300e608112a269562beb6';

describe('Task 5 Characterization: phase11NewLessons data integrity', () => {
  it('preserves exact lesson count, ordered IDs, and serialized SHA-256 content', () => {
    const ids = PHASE11_NEW_LESSONS.map((l) => l.id);
    assert.equal(ids.length, 13);
    assert.deepEqual(ids, EXPECTED_ORDERED_IDS);

    const sha = crypto
      .createHash('sha256')
      .update(JSON.stringify(PHASE11_NEW_LESSONS))
      .digest('hex');
    assert.equal(sha, EXPECTED_SHA256);
  });
});
