import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS_CURRICULUM, LESSON_TRACKS } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import { getSkillDefinition, validateSkillCatalog } from '../src/learning/skillCatalog.ts';
import { getBeatsPerMeasure, midiToNoteName } from '../src/utils/musicTheory.ts';

const EXPECTED_LESSON_IDS = [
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

describe('Phase 8: Curriculum Repair, Musical Consistency & Generated Follow-Ups', () => {
  it('preserves all 6 tracks and all 20 legacy lesson IDs with sequential order', () => {
    assert.equal(LESSON_TRACKS.length, 6);
    assert.ok(LESSONS_CURRICULUM.length >= 33);
    const idSet = new Set(LESSONS_CURRICULUM.map((l) => l.id));
    for (const expectedId of EXPECTED_LESSON_IDS) {
      assert.ok(idSet.has(expectedId), `Legacy lesson ID "${expectedId}" must remain preserved`);
    }
    LESSONS_CURRICULUM.forEach((l, idx) => {
      assert.equal(l.order, idx + 1);
    });
  });

  it('aligns every lesson drill totalBeats to complete measures without trailing empty bars or collisions', () => {
    for (const lesson of LESSONS_CURRICULUM) {
      const piece = lesson.drillPiece;
      const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
      assert.ok(piece.totalBeats > 0, `${lesson.id} totalBeats must be > 0`);
      assert.equal(
        piece.totalBeats % beatsPerMeasure,
        0,
        `${lesson.id} totalBeats (${piece.totalBeats}) should fill complete ${piece.timeSignature.join('/')} measures`
      );

      let maxEndBeat = 0;
      const seenKeys = new Set<string>();
      for (const note of piece.notes) {
        assert.ok(note.midi >= 21 && note.midi <= 108, `${lesson.id} invalid midi ${note.midi}`);
        assert.ok(note.durationBeats > 0, `${lesson.id} invalid duration ${note.durationBeats}`);
        assert.ok(note.startBeat >= 0, `${lesson.id} negative startBeat ${note.startBeat}`);
        if (note.finger !== undefined) {
          assert.ok(note.finger >= 1 && note.finger <= 5, `${lesson.id} invalid finger ${note.finger}`);
        }
        const key = `${note.hand}:${note.startBeat}:${note.midi}`;
        assert.equal(seenKeys.has(key), false, `${lesson.id} duplicate note at ${key}`);
        seenKeys.add(key);

        const end = note.startBeat + note.durationBeats;
        if (end > maxEndBeat) maxEndBeat = end;
      }

      assert.equal(
        maxEndBeat,
        piece.totalBeats,
        `${lesson.id} maxEndBeat (${maxEndBeat}) must equal totalBeats (${piece.totalBeats})`
      );
    }
  });

  it('repairs verified defects in accidentals, harmonic minor, triads, unison, and beginner explanations', () => {
    const byId = new Map(LESSONS_CURRICULUM.map((l) => [l.id, l]));

    // Lesson 3: Two hands unison complete 3 bars + plain language
    const unison = byId.get('lesson-two-hands-unison')!;
    assert.equal(unison.drillPiece.totalBeats, 12);
    assert.equal(unison.concepts[0].cue.toLowerCase().includes('flamming'), false);

    // Lesson 7: Triads has no trailing empty measure
    const triads = byId.get('lesson-triads')!;
    assert.equal(triads.drillPiece.totalBeats, 12);

    // Lesson 8: Pop progression explains Roman numerals for beginners
    const pop = byId.get('lesson-pop-progression')!;
    assert.ok(pop.concepts[0].body.includes('Roman numerals'));
    assert.ok(pop.concepts[0].body.includes('vi = A Minor'));

    // Lesson 11: Accidentals F#4 demo, Bb4 spelling, accurate description, full 3 bars
    const accidentals = byId.get('lesson-accidentals')!;
    assert.ok(accidentals.concepts[0].demoNotes?.includes(66), 'Concept 1 demo must play F#4 (66)');
    assert.equal(accidentals.concepts[1].demoPreferFlats, true);
    assert.equal(accidentals.drillPiece.description.includes('D#5'), false);
    const fSharp = accidentals.drillPiece.notes.find((n) => n.midi === 66);
    const bFlat = accidentals.drillPiece.notes.find((n) => n.midi === 70);
    assert.ok(fSharp && bFlat);
    assert.equal(midiToNoteName(fSharp.midi, fSharp.preferFlats ?? false), 'F#4');
    assert.equal(midiToNoteName(bFlat.midi, bFlat.preferFlats ?? false), 'Bb4');

    // Lesson 17: Harmonic minor beat 6 melodic notes are sequential (no E5+D5 clash)
    const harmonicMinor = byId.get('lesson-harmonic-minor')!;
    const beat6Rh = harmonicMinor.drillPiece.notes.filter(
      (n) => n.hand === 'right' && n.startBeat === 6
    );
    assert.equal(beat6Rh.length, 1, 'Beat 6 RH should play E5 before stepping to D5 at beat 6.5');
    assert.equal(beat6Rh[0].midi, 76);

    // Lesson 19: Blues F#4 blue note spells F#4 instead of Gb4 under -2 key signature
    const blues = byId.get('lesson-blues-swing')!;
    assert.ok(blues.concepts[0].demoNoteNames?.includes('F#4'));
    const bluesFSharp = blues.drillPiece.notes.filter((n) => n.midi === 66);
    assert.ok(bluesFSharp.length >= 2);
    for (const note of bluesFSharp) {
      assert.equal(midiToNoteName(note.midi, note.preferFlats ?? blues.drillPiece.sharpsOrFlats < 0), 'F#4');
    }
  });

  it('keeps skill catalog mappings valid and ensures all follow-up skills generate real exercises', () => {
    const validation = validateSkillCatalog(LESSONS_CURRICULUM);
    assert.equal(validation.valid, true, validation.errors.join('; '));

    const repertoireIds = new Set(BUILTIN_REPERTOIRE.map((p) => p.id));
    let followUpSkillCount = 0;

    for (const lesson of LESSONS_CURRICULUM) {
      if (lesson.followUpPieceId) {
        assert.ok(
          repertoireIds.has(lesson.followUpPieceId),
          `${lesson.id} unknown followUpPieceId ${lesson.followUpPieceId}`
        );
      }
      if (lesson.followUpSkillId) {
        followUpSkillCount += 1;
        const skill = getSkillDefinition(lesson.followUpSkillId);
        assert.ok(skill, `${lesson.id} unknown followUpSkillId ${lesson.followUpSkillId}`);
        const cfg = createDefaultGeneratorConfig({
          skillId: lesson.followUpSkillId,
          exerciseType: lesson.followUpExerciseType,
          seed: 42 + lesson.order,
        });
        assert.ok(cfg, `${lesson.id} followUpSkillId ${lesson.followUpSkillId} produced no generator config`);
        const generated = defaultExerciseRegistry.generate(cfg);
        assert.equal(
          generated.ok,
          true,
          `${lesson.id} generated follow-up failed: ${generated.ok ? '' : generated.errors.join('; ')}`
        );
      }
    }

    assert.ok(followUpSkillCount >= 10, `Expected at least 10 generated follow-ups, found ${followUpSkillCount}`);
  });
});
