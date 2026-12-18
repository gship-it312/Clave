import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  CURRICULUM_EDGES,
  getCurriculumOverviewStats,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph.ts';
import { CURRICULUM_DOMAINS, CURRICULUM_LEVELS } from '../src/learning/curriculumTypes.ts';
import { evaluateCreativeAttempt } from '../src/learning/creativeEvaluator.ts';
import '../src/learning/exercise/generators/index.ts';
import { isSkillEnabledForLearning } from '../src/learning/skillCapabilityMatrix.ts';
import { LESSON_SKILL_MAPPINGS, SKILL_CATALOG, validateSkillCatalog } from '../src/learning/skillCatalog.ts';
import { getBeatsPerMeasure } from '../src/utils/musicTheory.ts';

describe('Phase 11.3: Curriculum Depth, Playability & Pedagogical Integrity', () => {
  it('covers all 12 levels and all 5 domains across 61 uniquely ordered lessons', () => {
    assert.equal(LESSONS_CURRICULUM.length, 61);
    const seenIds = new Set<string>();
    const levelsRepresented = new Set<number>();
    const primaryDomainsRepresented = new Set<string>();

    LESSONS_CURRICULUM.forEach((lesson, idx) => {
      assert.equal(seenIds.has(lesson.id), false, `Duplicate lesson id ${lesson.id}`);
      seenIds.add(lesson.id);
      assert.equal(lesson.order, idx + 1);

      const normalized = getNormalizedLesson(lesson);
      assert.ok(
        normalized.levelId >= 1 && normalized.levelId <= CURRICULUM_LEVELS.length,
        `${lesson.id} invalid levelId ${normalized.levelId}`
      );
      assert.ok(
        normalized.primaryDomain in CURRICULUM_DOMAINS,
        `${lesson.id} invalid primaryDomain ${normalized.primaryDomain}`
      );
      assert.ok(normalized.domains.includes(normalized.primaryDomain));
      assert.ok(normalized.learningObjectives.length >= 2, `${lesson.id} needs >= 2 objectives`);
      assert.ok(normalized.sections.length >= 3, `${lesson.id} needs >= 3 sections`);
      levelsRepresented.add(normalized.levelId);
      primaryDomainsRepresented.add(normalized.primaryDomain);
    });

    assert.equal(levelsRepresented.size, 12, 'All 12 levels must contain at least one lesson');
    assert.equal(primaryDomainsRepresented.size, 5, 'All 5 domains must have primary lessons');
  });

  it('keeps single-hand chord voicings ergonomically playable (<= 12 semitones) in every lesson drill', () => {
    for (const lesson of LESSONS_CURRICULUM) {
      const dp = lesson.drillPiece;
      const bpb = getBeatsPerMeasure(dp.timeSignature);
      assert.equal(dp.totalBeats % bpb, 0, `${lesson.id} drillPiece must fill complete measures`);

      const chordsByBeatAndHand = new Map<string, number[]>();
      for (const note of dp.notes) {
        const key = `${note.hand}:${note.startBeat}`;
        if (!chordsByBeatAndHand.has(key)) {
          chordsByBeatAndHand.set(key, []);
        }
        chordsByBeatAndHand.get(key)!.push(note.midi);
      }

      for (const [key, midis] of chordsByBeatAndHand.entries()) {
        if (midis.length <= 1) continue;
        const span = Math.max(...midis) - Math.min(...midis);
        assert.ok(
          span <= 12,
          `${lesson.id} (${dp.id}) chord at ${key} spans ${span} semitones (> 12 octave max)`
        );
      }
    }

    // Specific regression check for Lesson 33 (Chopin Op. 28 No. 4 cantabile study)
    const capstone = LESSONS_CURRICULUM.find((l) => l.id === 'lesson-musical-analysis-independence');
    assert.ok(capstone);
    const bar1Lh = capstone.drillPiece.notes.filter((n) => n.hand === 'left' && n.startBeat === 0);
    const bar1Span = Math.max(...bar1Lh.map((n) => n.midi)) - Math.min(...bar1Lh.map((n) => n.midi));
    assert.ok(bar1Span <= 9, `Capstone Em/G LH chord should stay compact (<= 9 semitones, got ${bar1Span})`);
  });

  it('validates formative knowledge checks, interactive activities, and creative constraints in all 61 lessons', () => {
    const repertoireIds = new Set(BUILTIN_REPERTOIRE.map((p) => p.id));

    for (const lesson of LESSONS_CURRICULUM) {
      const normalized = getNormalizedLesson(lesson);
      let formativeCount = 0;

      for (const section of normalized.sections) {
        if (section.kind === 'knowledge-check') {
          formativeCount += 1;
          const kc = section.check;
          assert.equal(kc.isFormativeOnly, true, `${lesson.id}/${kc.id} must be formative-only`);
          if (kc.kind === 'keyboard-pick') {
            assert.ok(kc.targetMidi !== undefined, `${lesson.id}/${kc.id} keyboard-pick requires targetMidi`);
          } else {
            assert.ok(kc.options && kc.options.length >= 2, `${lesson.id}/${kc.id} needs >= 2 options`);
            assert.ok(
              kc.options.some((o) => o.id === kc.correctOptionId),
              `${lesson.id}/${kc.id} correctOptionId missing from options`
            );
          }
        }

        if (section.kind === 'activity') {
          formativeCount += 1;
          const act = section.activity;
          if (act.choices && act.choices.length > 0) {
            assert.ok(
              act.choices.some((c) => c.id === act.correctChoiceId),
              `${lesson.id}/${act.id} correctChoiceId missing from choices`
            );
          }
          if (act.type === 'create') {
            assert.ok(act.creativeConstraints, `${lesson.id}/${act.id} creative activity requires constraints`);
            const c = act.creativeConstraints;
            assert.ok(c.minNotes <= c.maxNotes, `${lesson.id}/${act.id} invalid note count bounds`);
            // Verify at least one valid in-range pitch exists inside allowedPitchClasses
            const minMidi = c.minMidi ?? 48;
            const maxMidi = c.maxMidi ?? 72;
            const playable = [];
            for (let m = minMidi; m <= maxMidi; m++) {
              if (c.allowedPitchClasses.includes(m % 12)) playable.push(m);
            }
            assert.ok(
              playable.length >= (c.minDistinctPitchClasses ?? 1),
              `${lesson.id}/${act.id} constraints are unsatisfiable inside [${minMidi}, ${maxMidi}]`
            );
            // Sanity-evaluate an empty attempt fails gracefully without throwing
            const emptyEval = evaluateCreativeAttempt([], c);
            assert.equal(emptyEval.passed, false);
          }
        }
      }

      assert.ok(formativeCount >= 1, `${lesson.id} must contain at least one formative check or activity`);

      for (const link of normalized.repertoireLinks) {
        assert.ok(repertoireIds.has(link.pieceId), `${lesson.id} links unknown repertoire piece ${link.pieceId}`);
      }
    }
  });

  it('maintains valid acyclic curriculum graph and skill catalog consistency', () => {
    const graphValidation = validateCurriculumGraph(LESSONS_CURRICULUM);
    assert.equal(graphValidation.valid, true, graphValidation.errors.join('; '));
    assert.equal(graphValidation.warnings.length, 0, graphValidation.warnings.join('; '));
    assert.ok(CURRICULUM_EDGES.length >= 50);

    const catalogValidation = validateSkillCatalog(LESSONS_CURRICULUM);
    assert.equal(catalogValidation.valid, true, catalogValidation.errors.join('; '));

    const stats = getCurriculumOverviewStats({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [],
      evidenceMap: {},
    });
    assert.equal(stats.totalLessons, 61);
    assert.equal(stats.completedLessons, 0);

    // Every skill in LESSON_SKILL_MAPPINGS exists in SKILL_CATALOG and planned/enabled split matches expectation
    const skillIds = new Set(SKILL_CATALOG.map((s) => s.id));
    for (const mapping of LESSON_SKILL_MAPPINGS) {
      for (const sid of [...mapping.primarySkillIds, ...(mapping.supportingSkillIds ?? [])]) {
        assert.ok(skillIds.has(sid), `Mapping for ${mapping.lessonId} references unknown skill ${sid}`);
      }
    }

    const enabledCount = SKILL_CATALOG.filter((s) => isSkillEnabledForLearning(s.id)).length;
    assert.equal(enabledCount, 25, '25 skills currently have enabled generator/evaluator pipelines');
  });
});
