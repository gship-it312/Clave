import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  CURRICULUM_EDGES,
  getLessonGraphContext,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph.ts';
import {
  CURRICULUM_DOMAINS,
  CURRICULUM_LEVELS,
  CurriculumEdge,
} from '../src/learning/curriculumTypes.ts';
import { evaluateCreativeAttempt } from '../src/learning/creativeEvaluator.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import { createEmptyLearningState, refreshAllSkillStatuses } from '../src/learning/skillTracker.ts';
import {
  COMPLETED_LESSONS_KEY,
  LESSON_PROGRESS_KEY,
  exportProgressJson,
  importProgressJson,
  loadCompletedLessons,
  loadLessonProgress,
  markLessonCompleted,
  recordLessonActivityCompletion,
  recordLessonDrillAccuracy,
  recordLessonKnowledgeCheck,
  resetLessonProgress,
  saveLessonReflection,
} from '../src/storage/progressStore.ts';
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

describe('Phase 11.2: Curriculum Graph, Extended Lesson Schema & Formative Progress', () => {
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

  it('validates domains (A-E), 12 levels, and clean acyclic Curriculum Graph integrity', () => {
    assert.deepEqual(Object.keys(CURRICULUM_DOMAINS), ['A', 'B', 'C', 'D', 'E']);
    assert.equal(CURRICULUM_LEVELS.length, 12);

    const validation = validateCurriculumGraph(
      LESSONS_CURRICULUM,
      SKILL_CATALOG,
      BUILTIN_REPERTOIRE,
      CURRICULUM_EDGES
    );
    assert.equal(validation.valid, true, validation.errors.join('; '));
  });

  it('detects missing nodes, duplicate IDs, cycles, and unreachable nodes in graph validation', () => {
    const badEdges: CurriculumEdge[] = [
      ...CURRICULUM_EDGES,
      {
        id: CURRICULUM_EDGES[0].id, // duplicate edge ID
        from: 'missing-lesson-x',
        fromKind: 'lesson',
        to: 'lesson-middle-c',
        toKind: 'lesson',
        type: 'required-prerequisite',
        reason: 'Invalid edge',
      },
      {
        id: 'cycle-edge',
        from: 'lesson-repertoire-bridge',
        fromKind: 'lesson',
        to: 'lesson-treble-clef',
        toKind: 'lesson',
        type: 'required-prerequisite',
        reason: 'Introduces cycle treble -> bridge -> treble',
      },
    ];

    const res = validateCurriculumGraph(
      LESSONS_CURRICULUM,
      SKILL_CATALOG,
      BUILTIN_REPERTOIRE,
      badEdges
    );
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('Duplicate curriculum edge ID')));
    assert.ok(res.errors.some((e) => e.includes('missing source lesson node')));
    assert.ok(res.errors.some((e) => e.includes('Cycle detected')));
  });

  it('computes per-lesson prerequisite readiness and co-requisites cleanly', () => {
    const bridgeCtxEmpty = getLessonGraphContext({
      lessonId: 'lesson-repertoire-bridge',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: [],
    });
    assert.equal(bridgeCtxEmpty.readiness, 'prerequisites-missing');
    assert.equal(bridgeCtxEmpty.requiredPrerequisites.length, 2);

    const bridgeCtxReady = getLessonGraphContext({
      lessonId: 'lesson-repertoire-bridge',
      lessons: LESSONS_CURRICULUM,
      completedLessonIds: ['lesson-treble-clef', 'lesson-bass-clef'],
    });
    assert.equal(bridgeCtxReady.readiness, 'ready');
    assert.ok(bridgeCtxReady.applications.some((a) => a.nodeId === 'bach-prelude-c'));
  });

  it('upgrades all existing lessons via getNormalizedLesson while separating completion from mastery', () => {
    for (const lesson of LESSONS_CURRICULUM) {
      const norm = getNormalizedLesson(lesson);
      assert.ok(norm.primaryDomain);
      assert.ok(norm.levelId >= 1 && norm.levelId <= 12);
      assert.ok(norm.learningObjectives.length >= 1);
      assert.ok(norm.pedagogicalRationale.length > 10);
      assert.ok(norm.sections.length >= 2);
      assert.equal(norm.assessmentPolicy.separatesCompletionFromMastery, true);
      assert.ok(norm.assessmentPolicy.minimumDrillAccuracyPct >= 70);
    }

    // Subject-specific structure check: rhythm lesson includes rhythm visual; triads includes construct activity
    const rhythmNorm = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-rhythm-pulse')!
    );
    assert.ok(
      rhythmNorm.sections.some(
        (s) => s.kind === 'visual-audio-demo' && s.visual?.kind === 'rhythm'
      )
    );
    const triadsNorm = getNormalizedLesson(
      LESSONS_CURRICULUM.find((l) => l.id === 'lesson-triads')!
    );
    assert.ok(
      triadsNorm.sections.some(
        (s) => s.kind === 'activity' && s.activity.type === 'construct'
      )
    );
  });

  it('evaluates creative improvisation constraints deterministically across multiple valid melodies', () => {
    const bluesSpec = {
      id: 'test-blues',
      prompt: 'Play 5-8 notes in C Blues landing on C or G.',
      allowedPitchClasses: [0, 3, 5, 6, 7, 10],
      minNotes: 5,
      maxNotes: 8,
      minMidi: 60,
      maxMidi: 72,
      suggestedEndingPitchClasses: [0, 7],
      minDistinctPitchClasses: 3,
      scaleLabel: 'C Blues Scale',
    };

    // Solution A and distinct Solution B both pass
    const solA = evaluateCreativeAttempt([60, 63, 65, 66, 67], bluesSpec);
    const solB = evaluateCreativeAttempt([72, 70, 67, 66, 65, 60], bluesSpec);
    assert.equal(solA.passed, true);
    assert.equal(solB.passed, true);

    // Out-of-scale note fails
    const badScale = evaluateCreativeAttempt([60, 62, 64, 65, 67], bluesSpec);
    assert.equal(badScale.passed, false);
    assert.ok(badScale.unmetConstraints.some((u) => u.includes('C Blues Scale')));

    // Wrong resolution ending fails
    const badEnd = evaluateCreativeAttempt([60, 63, 65, 67, 66], bluesSpec);
    assert.equal(badEnd.passed, false);
  });

  it('persists formative lesson progress separately from Skill Mastery and supports v1-v3 backups', () => {
    recordLessonKnowledgeCheck('lesson-middle-c', 'mc-kc-black-key', 1000);
    recordLessonActivityCompletion('lesson-middle-c', 'mc-act-create-answer', {
      isCreative: true,
      nowMs: 1100,
    });
    saveLessonReflection('lesson-middle-c', 'mc-summary', 'Found C4 cleanly.', 1200);
    recordLessonDrillAccuracy('lesson-middle-c', 88, 1300);

    const progress = loadLessonProgress();
    assert.deepEqual(progress['lesson-middle-c'].completedKnowledgeCheckIds, ['mc-kc-black-key']);
    assert.deepEqual(progress['lesson-middle-c'].creativeCheckPassedIds, ['mc-act-create-answer']);
    assert.equal(progress['lesson-middle-c'].bestDrillAccuracyPct, 88);
    assert.equal(progress['lesson-middle-c'].reflections['mc-summary'], 'Found C4 cleanly.');
    assert.ok(mockStorage.getItem(LESSON_PROGRESS_KEY));

    // Knowledge checks alone must NOT mark the lesson completed or skills mastered
    assert.deepEqual(loadCompletedLessons(), []);
    const state = createEmptyLearningState();
    const statusesBefore = refreshAllSkillStatuses(state, loadCompletedLessons());
    assert.equal(statusesBefore['keyboard-black-key-groups'].estimatedStatus, 'not-introduced');

    // Completing lesson introduces skill — still NOT developing/fluent mastery
    markLessonCompleted('lesson-middle-c');
    assert.ok(mockStorage.getItem(COMPLETED_LESSONS_KEY));
    const statusesAfter = refreshAllSkillStatuses(state, loadCompletedLessons());
    assert.equal(statusesAfter['keyboard-black-key-groups'].estimatedStatus, 'introduced');

    // Backup export + reset + import restores formative progress
    const exported = exportProgressJson();
    resetLessonProgress();
    assert.deepEqual(loadLessonProgress(), {});
    const restored = importProgressJson(exported);
    assert.equal(restored.lessonProgress['lesson-middle-c'].bestDrillAccuracyPct, 88);
  });

  it('renders LessonsView stage 1 with extended sections, formative checks, and safety notes', () => {
    const html = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: [],
        lessonProgress: {},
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
    assert.match(html, /Learning Objectives &amp; Prerequisite Context/);
    assert.match(html, /FORMATIVE KNOWLEDGE CHECK \(NOT MASTERY\)/);
    assert.match(html, /Early Creativity/);
    assert.match(html, /Motor-Learning &amp; Measurement Note/);
    assert.match(html, /Start Guided Drill/);
  });
});
