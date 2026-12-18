import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LESSONS_CURRICULUM, LESSON_TRACKS } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { buildPracticeSteps } from '../src/engine/practiceEngine.ts';
import {
  MIDI_TO_QWERTY_HINT,
  QWERTY_TO_MIDI,
  matchesSearchFields,
} from '../src/utils/musicTheory.ts';

describe('Phase 9: Architectural boundaries & shared music core', () => {
  it('keeps domain, engine, storage, data, and utility modules free of React or UI imports', () => {
    const coreDirs = ['types', 'engine', 'storage', 'utils', 'data'];
    const srcRoot = path.resolve(process.cwd(), 'src');

    for (const dir of coreDirs) {
      const fullDir = path.join(srcRoot, dir);
      const files = fs.readdirSync(fullDir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
      assert.ok(files.length > 0, `Expected files in src/${dir}`);
      for (const file of files) {
        const content = fs.readFileSync(path.join(fullDir, file), 'utf8');
        assert.equal(
          /from\s+['"]react['"]|from\s+['"]\.\.?\/components\//.test(content),
          false,
          `Core module src/${dir}/${file} must not depend on React or UI components`
        );
      }
    }
  });

  it('provides consistent shared QWERTY-to-MIDI mappings and case-sensitive search matching', () => {
    assert.equal(QWERTY_TO_MIDI['a'], 60); // C4
    assert.equal(QWERTY_TO_MIDI['A'], 72); // C5 (Shift + octave)
    assert.equal(QWERTY_TO_MIDI['z'], 48); // C3
    assert.equal(QWERTY_TO_MIDI['Z'], 60); // C4
    assert.equal(MIDI_TO_QWERTY_HINT[60], 'a'); // lowercase primary hint on overlap
    assert.equal(MIDI_TO_QWERTY_HINT[78], 'T'); // upper-octave F#5 hint

    for (const [key, midi] of Object.entries(QWERTY_TO_MIDI)) {
      assert.ok(midi >= 21 && midi <= 108, `Key ${key} mapped to out-of-range MIDI ${midi}`);
    }

    assert.equal(matchesSearchFields(['C Major Scale', 'Bach'], 'Major', true), true);
    assert.equal(matchesSearchFields(['C Major Scale', 'Bach'], 'major', true), false);
    assert.equal(matchesSearchFields(['C Major Scale', 'Bach'], 'major', false), true);
    assert.equal(matchesSearchFields(['C Major Scale'], '   ', true), true);
  });

  it('preserves all lessons across 6 tracks and shares buildPracticeSteps cleanly with Practice', () => {
    assert.equal(LESSON_TRACKS.length, 6);
    assert.ok(LESSONS_CURRICULUM.length >= 33);

    const repertoireIds = new Set(BUILTIN_REPERTOIRE.map((p) => p.id));

    for (const lesson of LESSONS_CURRICULUM) {
      assert.ok(lesson.id && lesson.title && lesson.drillGoal);
      assert.ok(lesson.concepts.length >= 1);
      assert.ok(lesson.drillPiece.notes.length > 0);
      for (const note of lesson.drillPiece.notes) {
        assert.ok(note.midi >= 21 && note.midi <= 108);
        assert.ok(note.durationBeats > 0);
      }
      const steps = buildPracticeSteps(lesson.drillPiece, lesson.recommendedHand, null);
      assert.ok(steps.length > 0, `Lesson ${lesson.id} produced 0 practice steps`);
      if (lesson.followUpPieceId) {
        assert.ok(
          repertoireIds.has(lesson.followUpPieceId),
          `Lesson ${lesson.id} followUpPieceId ${lesson.followUpPieceId} not found in repertoire`
        );
      }
    }
  });
});
