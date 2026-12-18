import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LessonsView } from '../src/components/LessonsView.tsx';
import {
  CURRICULUM_MANIFEST,
  CURRICULUM_PATHWAYS,
  MANIFEST_BY_LESSON_ID,
} from '../src/data/curriculumManifest.ts';
import { LESSON_CURRICULUM_METADATA, LESSON_METADATA_BY_ID } from '../src/data/lessonMetadata.ts';
import { LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  evaluateCreativeAttempt,
  evaluateTimedCreativeAttempt,
} from '../src/learning/creativeEvaluator.ts';
import '../src/learning/exercise/generators/index.ts';
import {
  CURRICULUM_EDGES,
  filterLessonsByPathway,
  getCurriculumOverviewStats,
  getPathwaysForLesson,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph.ts';
import type { TimedCreativeConstraintSpec } from '../src/learning/curriculumTypes.ts';
import {
  evaluateLessonCompletionEligibility,
  getOptionalActivityIds,
  getRequiredActivities,
  getRequiredKnowledgeChecks,
} from '../src/learning/lessonCompletion.ts';
import { isSkillEnabledForLearning } from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG, validateSkillCatalog } from '../src/learning/skillCatalog.ts';
import { createEmptyLearningState } from '../src/learning/skillTracker.ts';

describe('Comprehensive 12-Level / 61-Lesson Curriculum Redesign Verification', () => {
  it('aligns CURRICULUM_MANIFEST, LESSONS_CURRICULUM, and LESSON_CURRICULUM_METADATA 1:1 across 61 lessons', () => {
    assert.equal(CURRICULUM_MANIFEST.length, 61);
    assert.equal(LESSONS_CURRICULUM.length, 61);
    assert.equal(LESSON_CURRICULUM_METADATA.length, 61);
    assert.equal(BUILTIN_REPERTOIRE.length, 17);

    const levelCounts = new Map<number, number>();

    CURRICULUM_MANIFEST.forEach((slot, idx) => {
      const lesson = LESSONS_CURRICULUM[idx];
      const norm = getNormalizedLesson(lesson);
      const meta = LESSON_METADATA_BY_ID.get(slot.lessonId);

      assert.equal(lesson.id, slot.lessonId, `Order index ${idx} mismatch`);
      assert.equal(lesson.order, idx + 1);
      assert.equal(lesson.title, slot.title, `Title mismatch for ${slot.lessonId}`);
      assert.equal(norm.levelId, slot.levelId, `Level mismatch for ${slot.lessonId}`);
      assert.equal(
        norm.primaryDomain,
        slot.primaryDomain,
        `Primary domain mismatch for ${slot.lessonId}`
      );
      assert.deepEqual(
        [...norm.domains].sort(),
        [...slot.domains].sort(),
        `Domains mismatch for ${slot.lessonId}`
      );

      assert.ok(meta, `Missing LESSON_CURRICULUM_METADATA for ${slot.lessonId}`);
      assert.equal(meta.order, lesson.order);
      assert.equal(meta.title, lesson.title);
      assert.equal(meta.levelId, norm.levelId);
      assert.equal(meta.primaryDomain, norm.primaryDomain);

      levelCounts.set(slot.levelId, (levelCounts.get(slot.levelId) ?? 0) + 1);
    });

    for (let lvl = 1; lvl <= 12; lvl++) {
      const expected = lvl === 10 ? 6 : 5;
      assert.equal(
        levelCounts.get(lvl),
        expected,
        `Level ${lvl} should have ${expected} lessons, got ${levelCounts.get(lvl)}`
      );
    }
  });

  it('maintains valid graph edges, all 17 linked repertoire pieces, 6 pathways, and 25 enabled / 1 planned skills', () => {
    const graphValidation = validateCurriculumGraph(
      LESSONS_CURRICULUM,
      SKILL_CATALOG,
      BUILTIN_REPERTOIRE,
      CURRICULUM_EDGES
    );
    assert.equal(graphValidation.valid, true, graphValidation.errors.join('; '));
    assert.deepEqual(graphValidation.warnings, []);

    const linkedRepertoire = new Set(
      CURRICULUM_EDGES.filter(
        (e) => e.type === 'application-transfer' && e.toKind === 'repertoire'
      ).map((e) => e.to)
    );
    for (const piece of BUILTIN_REPERTOIRE) {
      assert.ok(
        linkedRepertoire.has(piece.id),
        `Repertoire piece ${piece.id} must have an application-transfer edge`
      );
    }

    assert.equal(CURRICULUM_PATHWAYS.length, 6);
    for (const pathway of CURRICULUM_PATHWAYS) {
      const filtered = filterLessonsByPathway(LESSONS_CURRICULUM, pathway.id);
      assert.equal(
        filtered.length,
        pathway.lessonIds.length,
        `Pathway ${pathway.id} lesson count mismatch`
      );
      assert.ok(filtered.length >= 8, `Pathway ${pathway.id} unexpectedly small`);
      for (const lesson of filtered) {
        const pathwaysForLesson = getPathwaysForLesson(lesson.id);
        assert.ok(pathwaysForLesson.some((p) => p.id === pathway.id));
      }
    }

    const catalogValidation = validateSkillCatalog(LESSONS_CURRICULUM);
    assert.equal(catalogValidation.valid, true, catalogValidation.errors.join('; '));
    assert.equal(SKILL_CATALOG.length, 26);
    assert.equal(SKILL_CATALOG.filter((s) => isSkillEnabledForLearning(s.id)).length, 25);
    assert.equal(SKILL_CATALOG.filter((s) => !isSkillEnabledForLearning(s.id)).length, 1);

    const overview = getCurriculumOverviewStats({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [],
    });
    assert.equal(overview.totalLessons, 61);
  });

  it('gates lesson completion on required checks, required activities, and drill accuracy while keeping optional extensions non-blocking', () => {
    const lessonWithOptional = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-middle-c')!
    );
    const reqChecks = getRequiredKnowledgeChecks(lessonWithOptional);
    const reqActs = getRequiredActivities(lessonWithOptional);
    const optActs = getOptionalActivityIds(lessonWithOptional);

    assert.ok(reqChecks.length >= 1, 'Expected required knowledge check');
    assert.ok(optActs.length >= 1, 'lesson-middle-c should expose at least one optional extension');

    const minAccuracy = lessonWithOptional.assessmentPolicy.minimumDrillAccuracyPct;

    // Case 1: High drill accuracy alone fails when required Stage 1 items are missing
    const drillOnly = evaluateLessonCompletionEligibility({
      lesson: lessonWithOptional,
      progressEntry: {
        lessonId: lessonWithOptional.id,
        completedKnowledgeCheckIds: [],
        completedActivityIds: [],
        creativeCheckPassedIds: [],
        reflections: {},
        bestDrillAccuracyPct: 100,
        lastVisitedAt: 1000,
      },
      prerequisitesBlocked: false,
      sessionAccuracyPct: 100,
    });
    assert.equal(drillOnly.eligible, false);
    assert.equal(drillOnly.missingCheckIds.length, reqChecks.length);
    assert.equal(drillOnly.missingActivityIds.length, reqActs.length);

    // Case 2: Required Stage 1 items complete, drill accuracy below target -> blocked
    const lowDrill = evaluateLessonCompletionEligibility({
      lesson: lessonWithOptional,
      progressEntry: {
        lessonId: lessonWithOptional.id,
        completedKnowledgeCheckIds: reqChecks.map((c) => c.id),
        completedActivityIds: reqActs.map((a) => a.id),
        creativeCheckPassedIds: [],
        reflections: {},
        bestDrillAccuracyPct: minAccuracy - 5,
        lastVisitedAt: 1000,
      },
      prerequisitesBlocked: false,
      sessionAccuracyPct: minAccuracy - 5,
    });
    assert.equal(lowDrill.eligible, false);
    assert.equal(lowDrill.drillPassed, false);

    // Case 3: Required Stage 1 items + drill >= minAccuracy passes EVEN WITHOUT completing optional extension
    const passWithoutOptional = evaluateLessonCompletionEligibility({
      lesson: lessonWithOptional,
      progressEntry: {
        lessonId: lessonWithOptional.id,
        completedKnowledgeCheckIds: reqChecks.map((c) => c.id),
        completedActivityIds: reqActs.map((a) => a.id),
        creativeCheckPassedIds: [],
        reflections: {},
        bestDrillAccuracyPct: null,
        lastVisitedAt: 1000,
      },
      prerequisitesBlocked: false,
      sessionAccuracyPct: minAccuracy,
    });
    assert.equal(passWithoutOptional.eligible, true);
    assert.deepEqual(passWithoutOptional.blockers, []);
  });

  it('requires real creative activities on all Level 11-12 lessons and passes realistic sample constraints', () => {
    const level11And12 = LESSONS_CURRICULUM.filter((l) => {
      const slot = MANIFEST_BY_LESSON_ID.get(l.id);
      return slot && (slot.levelId === 11 || slot.levelId === 12);
    });
    assert.equal(level11And12.length, 10);

    for (const lesson of level11And12) {
      const norm = getNormalizedLesson(lesson);
      const requiredActs = getRequiredActivities(norm);
      const createActs = norm.sections.filter(
        (s) => s.kind === 'activity' && s.activity.type === 'create'
      );
      assert.ok(createActs.length >= 1, `${lesson.id} must include a create activity`);
      assert.ok(
        createActs.some(
          (s) =>
            s.kind === 'activity' && requiredActs.some((ra) => ra.id === s.activity.id)
        ),
        `${lesson.id} create activity must be required for completion`
      );
    }

    // Evaluate L4.4 pitch-only creative constraint
    const l44 = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-motifs-steps-skips')!
    );
    const l44Act = l44.sections.find(
      (s) => s.kind === 'activity' && s.activity.type === 'create'
    );
    assert.ok(l44Act && l44Act.kind === 'activity' && l44Act.activity.creativeConstraints);
    const l44Res = evaluateCreativeAttempt([60, 62, 64, 67], l44Act.activity.creativeConstraints);
    assert.equal(l44Res.passed, true, l44Res.unmetConstraints.join('; '));

    // Evaluate L11.2 timed motif repetition creative constraint
    const l112 = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-motif-variation')!
    );
    const l112Act = l112.sections.find(
      (s) => s.kind === 'activity' && s.activity.type === 'create'
    );
    assert.ok(l112Act && l112Act.kind === 'activity' && l112Act.activity.creativeConstraints);
    const l112Res = evaluateTimedCreativeAttempt(
      [
        { midi: 60, onsetMs: 0, durationMs: 250 },
        { midi: 62, onsetMs: 300, durationMs: 250 },
        { midi: 64, onsetMs: 600, durationMs: 250 },
        { midi: 60, onsetMs: 900, durationMs: 250 },
        { midi: 62, onsetMs: 1200, durationMs: 250 },
        { midi: 64, onsetMs: 1500, durationMs: 250 },
        { midi: 67, onsetMs: 1800, durationMs: 400 },
      ],
      l112Act.activity.creativeConstraints as TimedCreativeConstraintSpec
    );
    assert.equal(l112Res.passed, true, l112Res.unmetConstraints.join('; '));

    // Evaluate L12.5 capstone coda creative constraint
    const l125 = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-final-musicianship-capstone')!
    );
    const l125Act = l125.sections.find(
      (s) => s.kind === 'activity' && s.activity.type === 'create'
    );
    assert.ok(l125Act && l125Act.kind === 'activity' && l125Act.activity.creativeConstraints);
    const l125Res = evaluateTimedCreativeAttempt(
      [
        { midi: 60, onsetMs: 0, durationMs: 250 },
        { midi: 62, onsetMs: 300, durationMs: 250 },
        { midi: 64, onsetMs: 600, durationMs: 250 },
        { midi: 67, onsetMs: 900, durationMs: 250 },
        { midi: 60, onsetMs: 1200, durationMs: 250 },
        { midi: 62, onsetMs: 1500, durationMs: 250 },
        { midi: 64, onsetMs: 1800, durationMs: 250 },
        { midi: 72, onsetMs: 2100, durationMs: 450 },
      ],
      l125Act.activity.creativeConstraints as TimedCreativeConstraintSpec
    );
    assert.equal(l125Res.passed, true, l125Res.unmetConstraints.join('; '));
  });

  it('renders pathway browsing, slot codes, required/optional tags, and honest assessment metadata in LessonsView SSR', () => {
    const hubHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
        lessonProgress: {},
        learningState: createEmptyLearningState(),
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onSessionComplete: () => {},
        onCompleteLesson: () => {},
        onOpenPieceInStudio: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(hubHtml, /By Pathway \(1–6\)/);
    assert.match(hubHtml, /L1\.1/);
    assert.match(hubHtml, /L10\.6/);
    assert.match(hubHtml, /L12\.5/);

    const detailHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
        lessonProgress: {},
        learningState: createEmptyLearningState(),
        initialLessonId: 'lesson-middle-c',
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onSessionComplete: () => {},
        onCompleteLesson: () => {},
        onOpenPieceInStudio: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(detailHtml, /Assessment Basis/);
    assert.match(detailHtml, /Independent Practice &amp; Transfer:/);
    assert.match(detailHtml, /Required/);
    assert.match(detailHtml, /Optional extension/);
    assert.match(detailHtml, /Completion requirements:/);
  });
});
