import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { CURRICULUM_EDGES, validateCurriculumGraph } from '../src/learning/curriculumGraph.ts';
import { LESSON_SKILL_MAPPINGS, SKILL_CATALOG, validateSkillCatalog } from '../src/learning/skillCatalog.ts';
import {
  createDefaultGeneratorConfig,
  registerCoreGenerators,
} from '../src/learning/exercise/generators/index.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import {
  clearAllSessions,
  exportProgressJson,
  importProgressJson,
  loadCreativePortfolio,
  loadCustomPieces,
  loadLearningState,
  resetLearningProgress,
  resetLessonProgress,
  saveCreativePortfolioArtifact,
  saveCustomPiece,
  saveLearningState,
  saveSession,
} from '../src/storage/progressStore.ts';
import { validatePiecePlayability } from '../src/learning/playabilityValidator.ts';
import { detectMidiDuplicateNotes, reassignNoteHand } from '../src/utils/scoreImporters.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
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

function makeAttempt(overrides: Partial<ExerciseAttemptSummary> = {}): ExerciseAttemptSummary {
  const id = overrides.id ?? `att-reg-${Math.random()}`;
  return {
    id,
    exerciseId: 'ex-reg-1',
    fingerprint: overrides.fingerprint ?? `fp-${id}`,
    generatorId: 'note-recognition-v1',
    generatorVersion: 1,
    seed: 1,
    exerciseType: 'staff-note-identification',
    targetSkillIds: ['treble-clef-lines-spaces'],
    supportingSkillIds: [],
    difficulty: 2,
    correct: true,
    accuracy: 1,
    usedHint: false,
    responseMs: 1100,
    timingStability: null,
    errorCategories: [],
    timestampMs: 1_700_000_000_000,
    ...overrides,
  };
}

describe('WP 21.7: Regression validation of existing learning system', () => {
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MockStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorage !== undefined) {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it('preserves exact 61-lesson curriculum, 26-skill catalog, graph consistency, and generator registrations', () => {
    assert.equal(LESSONS_CURRICULUM.length, 61);
    assert.equal(SKILL_CATALOG.length, 26);

    const graphReport = validateCurriculumGraph(
      LESSONS_CURRICULUM,
      SKILL_CATALOG,
      BUILTIN_REPERTOIRE,
      CURRICULUM_EDGES
    );
    assert.equal(graphReport.valid, true, graphReport.errors.join('; '));

    const skillReport = validateSkillCatalog(LESSONS_CURRICULUM);
    assert.equal(skillReport.valid, true, skillReport.errors.join('; '));

    registerCoreGenerators(defaultExerciseRegistry);
    for (const lesson of LESSONS_CURRICULUM) {
      const normalized = getNormalizedLesson(lesson);
      assert.ok(normalized.sections.length >= 3);
      const mapping = LESSON_SKILL_MAPPINGS.find((m) => m.lessonId === lesson.id);
      assert.ok(mapping, `Missing skill mapping for ${lesson.id}`);
      for (const skillId of mapping.primarySkillIds) {
        assert.ok(
          SKILL_CATALOG.some((s) => s.id === skillId),
          `Missing skill ${skillId} referenced by ${lesson.id}`
        );
      }
    }

    for (const skill of SKILL_CATALOG) {
      const config = createDefaultGeneratorConfig({ skillId: skill.id, seed: 42 });
      // Planned skills (if any) deliberately return null; all enabled skills resolve a registered generator
      if (config) {
        const gen = defaultExerciseRegistry.getById(config.generatorId);
        assert.ok(gen !== undefined, `Expected registered generator ${config.generatorId}`);
      }
    }
  });

  it('does not inflate mastery from duplicate/replayed fingerprints or narrow single-session attempts', () => {
    const t0 = 1_700_000_000_000;
    let state = syncLessonIntroductions(createEmptyLearningState(), ['lesson-treble-clef'], t0);

    // Replay exact same fingerprint 6 times inside one session
    for (let i = 0; i < 6; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `dup-att-${i}`,
          fingerprint: 'identical-treble-c4-fp',
          evidenceCategory: 'acquisition',
          assistanceLevel: 'none',
          timestampMs: t0 + i * 30_000,
        }),
        ['lesson-treble-clef']
      );
    }

    const ev = state.skillEvidence['treble-clef-lines-spaces'];
    assert.ok(ev);
    assert.notEqual(ev.estimatedStatus, 'fluent');
    assert.notEqual(ev.estimatedStatus, 'consistent');
  });

  it('keeps spaced-review due state stable across storage save/load and backup export/import', () => {
    const t0 = 1_700_000_000_000;
    let state = syncLessonIntroductions(createEmptyLearningState(), ['lesson-treble-clef'], t0);
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'sr-1',
        fingerprint: 'fp-sr-1',
        evidenceCategory: 'acquisition',
        timestampMs: t0,
      }),
      ['lesson-treble-clef']
    );
    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'sr-2',
        fingerprint: 'fp-sr-2',
        evidenceCategory: 'retention',
        timestampMs: t0 + 2 * DAY_MS,
      }),
      ['lesson-treble-clef']
    );

    const beforeReviewDue = state.reviewStates['treble-clef-lines-spaces']?.dueAt;
    assert.ok(typeof beforeReviewDue === 'number' && Number.isFinite(beforeReviewDue));

    assert.equal(saveLearningState(state), true);
    const reloaded = loadLearningState();
    assert.equal(reloaded.reviewStates['treble-clef-lines-spaces']?.dueAt, beforeReviewDue);

    const backup = exportProgressJson();
    localStorage.clear();
    const restored = importProgressJson(backup);
    assert.equal(
      restored.learningState.reviewStates['treble-clef-lines-spaces']?.dueAt,
      beforeReviewDue
    );
  });

  it('preserves creative portfolio artifacts and custom pieces across reset contracts and keeps MIDI checks non-destructive', () => {
    saveCreativePortfolioArtifact({
      id: 'reg-portfolio-1',
      lessonId: 'lesson-motif-writing',
      activityId: 'act-1',
      title: 'Preserved Motif',
      prompt: 'Motif prompt',
      constraintsSummary: ['4 notes'],
      notes: [{ midi: 60 }, { midi: 62 }, { midi: 64 }, { midi: 60 }],
      reflection: 'Kept safe',
      selfRatings: {
        coherence: 4,
        motifUse: 4,
        contrast: 3,
        phraseShape: 4,
        harmonicFit: 4,
        revisionEffort: 4,
      },
    });
    saveCustomPiece({
      ...BUILTIN_REPERTOIRE[0],
      id: 'reg-custom-piece-1',
      title: 'Preserved Custom Study',
      category: 'custom',
    });
    saveSession({
      id: 'reg-sess-1',
      pieceId: 'scale-c-major-1',
      pieceTitle: 'C Major Scale',
      category: 'scale',
      mode: 'wait',
      handFilter: 'right',
      tempoBpm: 80,
      accuracyPct: 95,
      perfectCount: 10,
      earlyCount: 0,
      lateCount: 0,
      missCount: 0,
      avgTimingOffsetMs: 0,
      maxStreak: 10,
      durationSec: 20,
      completedAt: '2026-12-01T00:00:00.000Z',
      weakNotes: {},
    });

    resetLearningProgress();
    resetLessonProgress();
    clearAllSessions();

    assert.equal(loadCreativePortfolio().length, 1);
    assert.equal(loadCustomPieces().length, 1);

    // Non-destructive duplicate & playability & hand reassignment verification
    const notes = BUILTIN_REPERTOIRE[0].notes;
    const beforeSnapshot = JSON.stringify(notes);
    detectMidiDuplicateNotes(notes);
    validatePiecePlayability(BUILTIN_REPERTOIRE[0]);
    const overridden = reassignNoteHand(notes, notes[0].id, 'left');
    assert.equal(JSON.stringify(notes), beforeSnapshot);
    assert.equal(overridden.length, notes.length);
  });
});
