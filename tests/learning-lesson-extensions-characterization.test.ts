import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { LESSON_PEDAGOGICAL_EXTENSIONS } from '../src/data/lessonExtensions.ts';

const EXPECTED_ORDERED_KEYS = [
  'lesson-middle-c',
  'lesson-lh-bass',
  'lesson-two-hands-unison',
  'lesson-treble-clef',
  'lesson-bass-clef',
  'lesson-rhythm-pulse',
  'lesson-triads',
  'lesson-pop-progression',
  'lesson-alberti-bass',
  'lesson-thumb-under',
  'lesson-accidentals',
  'lesson-repertoire-bridge',
  'lesson-inversions',
  'lesson-waltz-feel',
  'lesson-syncopation',
  'lesson-pedaling',
  'lesson-harmonic-minor',
  'lesson-seventh-chords',
  'lesson-blues-swing',
  'lesson-counterpoint',
];

const EXPECTED_SHA256 = '5d3320184a544a6daa4363c814ac5dd650b5c35a57dd5e289a3bcff3b4ae59d4';

describe('Task 5 Characterization: lessonExtensions data integrity', () => {
  it('preserves exact lesson count, key ordering, and serialized SHA-256 content', () => {
    const keys = Object.keys(LESSON_PEDAGOGICAL_EXTENSIONS);
    assert.equal(keys.length, 20);
    assert.deepEqual(keys, EXPECTED_ORDERED_KEYS);

    const sha = crypto
      .createHash('sha256')
      .update(JSON.stringify(LESSON_PEDAGOGICAL_EXTENSIONS))
      .digest('hex');
    assert.equal(sha, EXPECTED_SHA256);
  });
});
