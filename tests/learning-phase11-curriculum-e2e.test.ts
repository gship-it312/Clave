import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LESSONS_CURRICULUM,
  LESSON_TRACKS,
  getNormalizedLesson,
} from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  CURRICULUM_EDGES,
  filterLessonsByDomain,
  filterLessonsByLevel,
  getCurriculumOverviewStats,
  getLessonGraphContext,
  getRecommendedNextLessons,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph.ts';
import {
  CURRICULUM_LEVELS,
  CurriculumDomainId,
  CurriculumLevelId,
} from '../src/learning/curriculumTypes.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  SKILL_CATALOG,
  getLessonSkillMapping,
} from '../src/learning/skillCatalog.ts';
import { isSkillEnabledForLearning } from '../src/learning/skillCapabilityMatrix.ts';
import {
  createEmptyLearningState,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import {
  importProgressJson,
  loadCompletedLessons,
  loadLearningState,
  loadLessonProgress,
} from '../src/storage/progressStore.ts';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { LessonsView } from '../src/components/LessonsView.tsx';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

describe('Phase 11.3 & 11.4: Complete Curriculum Coverage, Graph Integration & Academy UX', () => {
  let mockStorage: MockStorage;

  beforeEach(() => {
    mockStorage = new MockStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('covers all 5 Domains (A-E) and all 12 Progression Levels (1-12) with complete graph integrity', () => {
    assert.equal(LESSONS_CURRICULUM.length, 61);
    assert.equal(LESSON_TRACKS.length, 6);

    const validation = validateCurriculumGraph(
      LESSONS_CURRICULUM,
      SKILL_CATALOG,
      BUILTIN_REPERTOIRE,
      CURRICULUM_EDGES
    );
    assert.equal(validation.valid, true, validation.errors.join('; '));
    assert.deepEqual(validation.warnings, []);

    for (const domainId of ['A', 'B', 'C', 'D', 'E'] as CurriculumDomainId[]) {
      const domainLessons = filterLessonsByDomain(LESSONS_CURRICULUM, domainId);
      assert.ok(
        domainLessons.length >= 4,
        `Expected >= 4 lessons covering Domain ${domainId}, found ${domainLessons.length}`
      );
    }

    for (const lvl of CURRICULUM_LEVELS) {
      const levelLessons = filterLessonsByLevel(LESSONS_CURRICULUM, lvl.id as CurriculumLevelId);
      assert.ok(
        levelLessons.length >= 1,
        `Expected >= 1 lesson in Level ${lvl.id} (${lvl.title})`
      );
    }
  });

  it('connects all 14 built-in repertoire pieces via application-transfer curriculum edges', () => {
    const linkedPieceIds = new Set(
      CURRICULUM_EDGES.filter((e) => e.toKind === 'repertoire').map((e) => e.to)
    );
    for (const piece of BUILTIN_REPERTOIRE) {
      assert.ok(
        linkedPieceIds.has(piece.id),
        `Built-in repertoire piece "${piece.id}" must be connected in CURRICULUM_EDGES`
      );
    }
  });

  it('enforces pedagogical depth across all Level 4-12 lessons (no superficial placeholders)', () => {
    for (const lesson of LESSONS_CURRICULUM) {
      const norm = getNormalizedLesson(lesson);
      assert.ok(lesson.concepts.length >= 2, `${lesson.id} should have >= 2 concepts`);
      assert.ok(norm.learningObjectives.length >= 2, `${lesson.id} should have >= 2 objectives`);
      assert.ok(norm.sections.length >= 3, `${lesson.id} should have >= 3 sections`);
      assert.ok(
        norm.sections.some((s) => s.kind === 'knowledge-check' || s.kind === 'activity'),
        `${lesson.id} missing formative check or interactive activity`
      );
      assert.ok(norm.sections.some((s) => s.kind === 'summary-reflection'), `${lesson.id} missing reflection`);
      assert.ok(
        norm.assessmentPolicy.measurementNote.length > 15 &&
          norm.assessmentPolicy.separatesCompletionFromMastery,
        `${lesson.id} must define an honest MIDI measurement note`
      );

      if (norm.disciplineStyle === 'technique') {
        assert.ok(
          norm.sections.some((s) => s.kind === 'common-mistakes' && Boolean(s.motorSafetyNote)),
          `Technique lesson ${lesson.id} must include a common-mistakes section with motorSafetyNote`
        );
      }

      const mapping = getLessonSkillMapping(lesson.id);
      assert.ok(mapping && mapping.primarySkillIds.length >= 1, `${lesson.id} missing primary skill mapping`);
    }
  });

  it('computes overview stats and deterministic next-lesson guidance across learner states', () => {
    // 1. Blank slate learner
    const emptyOverview = getCurriculumOverviewStats({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [],
    });
    assert.equal(emptyOverview.totalLessons, 61);
    assert.equal(emptyOverview.completedLessons, 0);
    assert.equal(emptyOverview.currentLevelId, 1);
    assert.equal(emptyOverview.domains.length, 5);
    assert.equal(emptyOverview.levels.length, 12);

    const blankNext = getRecommendedNextLessons({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [],
      limit: 3,
    });
    assert.equal(blankNext.length, 3);
    assert.equal(blankNext[0].levelId, 1);

    // 2. Learner who completed Treble + Bass clefs unlocks Repertoire Bridge
    const midCompleted = ['lesson-middle-c', 'lesson-treble-clef', 'lesson-bass-clef'];
    const bridgeCtx = getLessonGraphContext({
      lessonId: 'lesson-repertoire-bridge',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: midCompleted,
    });
    assert.equal(bridgeCtx.readiness, 'ready');

    const midNext = getRecommendedNextLessons({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: midCompleted,
      focusSkillId: 'grand-staff-middle-c-bridge',
      limit: 3,
    });
    assert.ok(midNext.some((r) => r.lessonId === 'lesson-repertoire-bridge'));
  });

  it('wires curriculum graph next steps & prerequisite notices into buildAdaptivePracticePlan without breaking blank-slate contract', () => {
    const t0 = 1_700_000_000_000;
    const emptyPlan = buildAdaptivePracticePlan(createEmptyLearningState(), {
      nowMs: t0,
      completedLessonIds: [],
    });
    assert.equal(emptyPlan.items.length, 1);
    assert.equal(emptyPlan.items[0].skillId, 'keyboard-black-key-groups');
    assert.ok(emptyPlan.recommendedLessonNextSteps && emptyPlan.recommendedLessonNextSteps.length > 0);
    assert.equal(emptyPlan.recommendedLessonNextSteps![0].levelId, 1);

    // Explicit override to an enabled advanced skill works cleanly and provides helpful non-blocking Academy notice
    assert.equal(isSkillEnabledForLearning('triad-inversions-voice-leading'), true);
    const overridePlan = buildAdaptivePracticePlan(createEmptyLearningState(), {
      nowMs: t0,
      completedLessonIds: [],
      preferredSkillId: 'triad-inversions-voice-leading',
    });
    assert.equal(overridePlan.items[0].skillId, 'triad-inversions-voice-leading');
    assert.equal(overridePlan.items[0].role, 'learner-choice');
    assert.ok(overridePlan.curriculumNotice && overridePlan.curriculumNotice.includes('optional Academy prep'));
  });

  it('migrates legacy v1/v2 backup JSON seamlessly while preserving existing completed lessons and skills', () => {
    const legacyV2Backup = JSON.stringify({
      version: 2,
      exportedAt: '2026-01-01T00:00:00.000Z',
      completedLessons: ['lesson-middle-c', 'lesson-triads'],
      sessions: [],
      customPieces: [],
      preferences: { theme: 'light', activePieceId: 'scale-c-major-1' },
      learningState: syncLessonIntroductions(
        createEmptyLearningState(),
        ['lesson-middle-c', 'lesson-triads'],
        1_700_000_000_000
      ),
    });

    const imported = importProgressJson(legacyV2Backup);
    assert.deepEqual(imported.completedLessons, ['lesson-middle-c', 'lesson-triads']);
    assert.deepEqual(loadCompletedLessons(), ['lesson-middle-c', 'lesson-triads']);
    assert.deepEqual(loadLessonProgress(), {});
    assert.equal(
      loadLearningState().skillEvidence['keyboard-black-key-groups']?.estimatedStatus,
      'introduced'
    );

    const overview = getCurriculumOverviewStats({
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: imported.completedLessons,
      evidenceMap: imported.learningState.skillEvidence,
    });
    assert.equal(overview.completedLessons, 2);
    assert.equal(overview.completionPct, Math.round((2 / 61) * 100));
  });

  it('renders upgraded Academy Hub and Practice Bridge cleanly in SSR', () => {
    const completed = ['lesson-middle-c'];
    const state = syncLessonIntroductions(createEmptyLearningState(), completed, 1_700_000_000_000);

    const academyHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: completed,
        lessonProgress: {},
        learningState: state,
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

    assert.match(academyHtml, /Academy: Guided Piano Curriculum/);
    assert.match(academyHtml, /Curriculum Map/);
    assert.match(academyHtml, /By Level \(1–12\)/);
    assert.match(academyHtml, /By Domain \(A–E\)/);
    assert.match(academyHtml, /By Pathway \(1–6\)/);
    assert.match(academyHtml, /By Track \(01–06\)/);
    assert.match(academyHtml, /Suggested Next in Curriculum/);
    assert.match(academyHtml, /Domain A/);
    assert.match(academyHtml, /Domain E/);
    assert.match(academyHtml, /Middle C/);
    assert.match(academyHtml, /Lesson 61/);

    const practiceHtml = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: state,
        completedLessonIds: completed,
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: () => {},
        preferredSkillId: null,
        onClearPreferredSkill: () => {},
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onUpdatePreferences: () => {},
        onOpenLesson: () => {},
        onOpenAcademy: () => {},
      })
    );

    assert.match(practiceHtml, /Your practice for today/);
    assert.match(practiceHtml, /Next in Academy/);
    assert.match(practiceHtml, /Open Lesson/);
  });
});
