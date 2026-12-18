import assert from 'node:assert/strict';
import test, { afterEach, beforeEach, describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LessonsView } from '../src/components/LessonsView';
import { LessonSectionRenderer } from '../src/components/LessonSectionRenderer';
import { LESSONS_CURRICULUM, getNormalizedLesson } from '../src/data/lessons';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import {
  applyLessonActivityNoteInput,
  createActiveNoteInputRegistry,
  evaluateLessonKeyboardPick,
} from '../src/learning/activeNoteInput';
import {
  evaluateCreativeAttempt,
  evaluateTimedCreativeAttempt,
} from '../src/learning/creativeEvaluator';
import {
  CURRICULUM_EDGES,
  getLessonGraphContext,
  getRecommendedNextLessons,
  validateCurriculumGraph,
} from '../src/learning/curriculumGraph';
import type {
  CreativeConstraintSpec,
  CurriculumEdge,
  TimedCreativeConstraintSpec,
  TimedCreativeNoteEvent,
} from '../src/learning/curriculumTypes';
import { SKILL_CATALOG } from '../src/learning/skillCatalog';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker';
import {
  COMPLETED_LESSONS_KEY,
  CUSTOM_PIECES_KEY,
  LEARNING_STATE_KEY,
  LESSON_PROGRESS_KEY,
  SESSIONS_KEY,
  exportProgressJson,
  importProgressJson,
  loadCompletedLessons,
  loadCustomPieces,
  loadLearningState,
  loadLessonProgress,
  loadSessions,
  markLessonCompleted,
  recordLessonActivityCompletion,
  recordLessonDrillAccuracy,
  recordLessonKnowledgeCheck,
  resetLearningProgress,
  saveCustomPiece,
  saveLearningState,
  saveLessonReflection,
  saveSession,
} from '../src/storage/progressStore';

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

describe('Phase 11.2.1 Regression Suite: Stabilization & Integration', () => {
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

  describe('1. Unified Physical MIDI, QWERTY & Virtual Lesson Input Routing', () => {
    test('routes midi, qwerty, and mouse note-on events exclusively to active lesson consumer exactly once', () => {
      const registry = createActiveNoteInputRegistry();
      const practiceCalls: Array<{ midi: number; source: string }> = [];
      const activeCalls: Array<{ midi: number; velocity: number; source: string }> = [];

      registry.registerPracticeFallback((midi, _velocity, source) => {
        practiceCalls.push({ midi, source });
      });

      // Without an active lesson consumer, PracticeWorkspace fallback receives note-on
      assert.equal(registry.hasActiveConsumer(), false);
      assert.equal(registry.dispatch(60, 96, 'midi'), 'practice');
      assert.equal(practiceCalls.length, 1);

      // Register an active lesson interactive consumer -> suppresses practice fallback
      const unregisterA = registry.registerActiveInput((midi, velocity, source) => {
        activeCalls.push({ midi, velocity, source });
      });
      assert.equal(registry.hasActiveConsumer(), true);

      assert.equal(registry.dispatch(60, 100, 'midi'), 'active');
      assert.equal(registry.dispatch(62, 88, 'qwerty'), 'active');
      assert.equal(registry.dispatch(64, 96, 'mouse'), 'active');

      assert.equal(activeCalls.length, 3);
      assert.deepEqual(activeCalls, [
        { midi: 60, velocity: 100, source: 'midi' },
        { midi: 62, velocity: 88, source: 'qwerty' },
        { midi: 64, velocity: 96, source: 'mouse' },
      ]);
      // Practice fallback was NOT triggered while lesson section owned input
      assert.equal(practiceCalls.length, 1);

      // Token-checked cleanup: stale unregisterA does NOT clear a newer consumer B
      const bCalls: number[] = [];
      const unregisterB = registry.registerActiveInput((midi) => {
        bCalls.push(midi);
      });
      unregisterA();
      assert.equal(registry.hasActiveConsumer(), true);
      assert.equal(registry.dispatch(67, 90, 'midi'), 'active');
      assert.deepEqual(bCalls, [67]);
      assert.equal(activeCalls.length, 3);

      // Unregistering B deterministically restores PracticeWorkspace fallback
      unregisterB();
      assert.equal(registry.hasActiveConsumer(), false);
      assert.equal(registry.dispatch(69, 90, 'midi'), 'practice');
      assert.deepEqual(practiceCalls, [
        { midi: 60, source: 'midi' },
        { midi: 69, source: 'midi' },
      ]);

      // Invalid/non-finite MIDI values are ignored cleanly without dispatching
      assert.equal(registry.dispatch(Number.NaN, 90, 'midi'), 'none');
      assert.equal(practiceCalls.length, 2);
    });

    test('evaluateLessonKeyboardPick matches exact MIDI and pitch-class checks identically across input sources', () => {
      assert.deepEqual(
        evaluateLessonKeyboardPick({ midi: 60, targetMidi: 60, acceptAnyOctave: false }),
        { hasTarget: true, isMatch: true }
      );
      assert.deepEqual(
        evaluateLessonKeyboardPick({ midi: 72, targetMidi: 60, acceptAnyOctave: false }),
        { hasTarget: true, isMatch: false }
      );
      assert.deepEqual(
        evaluateLessonKeyboardPick({ midi: 72, targetMidi: 60, acceptAnyOctave: true }),
        { hasTarget: true, isMatch: true }
      );
      assert.deepEqual(
        evaluateLessonKeyboardPick({ midi: 60, targetMidi: undefined }),
        { hasTarget: false, isMatch: false }
      );
    });

    test('applyLessonActivityNoteInput handles identify/construct toggles and create phrase accumulation', () => {
      // Construct C major triad (60, 64, 67) across physical MIDI + QWERTY
      const step1 = applyLessonActivityNoteInput({
        mode: 'construct',
        currentMidis: [],
        playedMidi: 60,
        targetMidis: [60, 64, 67],
        requireExactOctave: false,
      });
      assert.deepEqual(step1.nextMidis, [60]);
      assert.equal(step1.matchedTargets, false);

      const step2 = applyLessonActivityNoteInput({
        mode: 'construct',
        currentMidis: step1.nextMidis,
        playedMidi: 64,
        targetMidis: [60, 64, 67],
        requireExactOctave: false,
      });
      const step3 = applyLessonActivityNoteInput({
        mode: 'construct',
        currentMidis: step2.nextMidis,
        playedMidi: 67,
        targetMidis: [60, 64, 67],
        requireExactOctave: false,
      });
      assert.deepEqual(step3.nextMidis, [60, 64, 67]);
      assert.equal(step3.matchedTargets, true);

      // Clicking/playing same note again toggles it off for identify/construct
      const stepToggleOff = applyLessonActivityNoteInput({
        mode: 'construct',
        currentMidis: step3.nextMidis,
        playedMidi: 64,
        targetMidis: [60, 64, 67],
        requireExactOctave: false,
      });
      assert.deepEqual(stepToggleOff.nextMidis, [60, 67]);
      assert.equal(stepToggleOff.matchedTargets, false);

      // Exact-octave check rejects wrong octave
      const wrongOctave = applyLessonActivityNoteInput({
        mode: 'identify',
        currentMidis: [60, 64],
        playedMidi: 79,
        targetMidis: [60, 64, 67],
        requireExactOctave: true,
      });
      assert.equal(wrongOctave.matchedTargets, false);

      // Create mode appends chronologically up to maxCreateNotes + 2 without toggling off repeats
      let seq: number[] = [];
      for (const midi of [60, 62, 60, 64, 60]) {
        seq = applyLessonActivityNoteInput({
          mode: 'create',
          currentMidis: seq,
          playedMidi: midi,
          maxCreateNotes: 6,
        }).nextMidis;
      }
      assert.deepEqual(seq, [60, 62, 60, 64, 60]);
    });

    test('LessonSectionRenderer exposes active MIDI/QWERTY target indicators on Stage 1 cards and honors blocked gating', () => {
      const lesson1 = getNormalizedLesson(
        LESSONS_CURRICULUM.find((l) => l.id === 'lesson-middle-c')!
      );
      const kcSection = lesson1.sections.find((s) => s.kind === 'knowledge-check')!;
      const createSection = lesson1.sections.find((s) => s.kind === 'activity')!;

      const activeHtml = renderToStaticMarkup(
        React.createElement(LessonSectionRenderer, {
          lessonId: lesson1.id,
          section: kcSection,
          activeMidiNotes: new Set<number>(),
          playingAudioId: null,
          onPlayAudio: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onKnowledgeCheckPassed: () => {},
          onActivityCompleted: () => {},
          onSaveReflection: () => {},
          isInputListening: true,
          isPrerequisiteBlocked: false,
        })
      );
      assert.match(activeHtml, /Active MIDI, QWERTY, and on-screen keyboard target/);

      const inactiveCreateHtml = renderToStaticMarkup(
        React.createElement(LessonSectionRenderer, {
          lessonId: lesson1.id,
          section: createSection,
          activeMidiNotes: new Set<number>(),
          playingAudioId: null,
          onPlayAudio: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onKnowledgeCheckPassed: () => {},
          onActivityCompleted: () => {},
          onSaveReflection: () => {},
          isInputListening: false,
          onSelectAsInputTarget: () => {},
          isPrerequisiteBlocked: false,
        })
      );
      assert.match(inactiveCreateHtml, /Use MIDI Here/);
      assert.match(inactiveCreateHtml, /Check Musical Constraints/);

      const blockedHtml = renderToStaticMarkup(
        React.createElement(LessonSectionRenderer, {
          lessonId: lesson1.id,
          section: kcSection,
          activeMidiNotes: new Set<number>(),
          playingAudioId: null,
          onPlayAudio: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          onKnowledgeCheckPassed: () => {},
          onActivityCompleted: () => {},
          onSaveReflection: () => {},
          isInputListening: false,
          isPrerequisiteBlocked: true,
        })
      );
      assert.match(blockedHtml, /Locked until prerequisites completed/);
    });
  });

  describe('2. Creative Evaluation — Backward Compatibility & Additive Timed Constraints', () => {
    const baseSpec: CreativeConstraintSpec = {
      id: 'c-pentatonic-phrase',
      prompt: 'Play a 4-6 note phrase in C pentatonic ending on C or G.',
      allowedPitchClasses: [0, 2, 4, 7, 9],
      minNotes: 4,
      maxNotes: 6,
      minMidi: 60,
      maxMidi: 72,
      mustIncludePitchClasses: [4],
      suggestedEndingPitchClasses: [0, 7],
      minDistinctPitchClasses: 3,
      scaleLabel: 'C major pentatonic (C, D, E, G, A)',
    };

    test('preserves pitch-only evaluateCreativeAttempt behavior verbatim', () => {
      const valid = evaluateCreativeAttempt([60, 62, 64, 67], baseSpec);
      assert.equal(valid.passed, true);
      assert.equal(valid.unmetConstraints.length, 0);
      assert.equal(valid.distinctPitchClasses, 4);

      const badEnd = evaluateCreativeAttempt([60, 64, 67, 62], baseSpec);
      assert.equal(badEnd.passed, false);
      assert.ok(badEnd.unmetConstraints.some((u) => u.includes('End your phrase')));

      const outOfScale = evaluateCreativeAttempt([60, 61, 64, 67], baseSpec);
      assert.equal(outOfScale.passed, false);
      assert.ok(outOfScale.unmetConstraints.some((u) => u.includes('outside note(s)')));
    });

    test('distinguishes identical pitches by rhythmic contrast, rest spacing, and phrase duration when timingConstraints are specified', () => {
      const timedSpec: TimedCreativeConstraintSpec = {
        ...baseSpec,
        timingConstraints: {
          minPhraseDurationMs: 1400,
          maxPhraseDurationMs: 6000,
          minNoteDurationMs: 120,
          maxNoteDurationMs: 2500,
          minRestCount: 1,
          minRestGapMs: 200,
          minDurationContrastRatio: 2.0,
          contourDirection: 'ascending',
          maxStepOrLeapSemitones: 5,
        },
      };

      const validEvents: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 250 },
        { midi: 62, onsetMs: 300, durationMs: 250 },
        // 350ms breath rest between note 2 end (550) and note 3 onset (900)
        { midi: 64, onsetMs: 900, durationMs: 300 },
        // Long ending note: 750 / 250 = 3.0x duration contrast
        { midi: 67, onsetMs: 1250, durationMs: 750 },
      ];
      const passRes = evaluateTimedCreativeAttempt(validEvents, timedSpec);
      assert.equal(passRes.passed, true, `Unexpected failures: ${passRes.unmetConstraints.join('; ')}`);
      assert.equal(passRes.unmetConstraints.length, 0);
      assert.ok(passRes.satisfiedConstraints.some((s) => s.includes('duration contrast')));
      assert.ok(passRes.satisfiedConstraints.some((s) => s.includes('breath/rest gap')));
      assert.ok(passRes.satisfiedConstraints.some((s) => s.includes('ascending')));

      // Same exact pitches [60, 62, 64, 67], but metronomically flat, cramped, and zero rests
      const flatRushedEvents: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 150 },
        { midi: 62, onsetMs: 160, durationMs: 150 },
        { midi: 64, onsetMs: 320, durationMs: 150 },
        { midi: 67, onsetMs: 480, durationMs: 150 },
      ];
      const failRes = evaluateTimedCreativeAttempt(flatRushedEvents, timedSpec);
      assert.equal(failRes.passed, false);
      assert.ok(failRes.unmetConstraints.some((u) => u.includes('Extend the phrase')));
      assert.ok(failRes.unmetConstraints.some((u) => u.includes('Mix shorter and longer note durations')));
      assert.ok(failRes.unmetConstraints.some((u) => u.includes('Leave at least 1 rest gap')));

      // No subjective aesthetic words leaked in feedback
      for (const msg of [...passRes.satisfiedConstraints, ...failRes.unmetConstraints, failRes.feedback]) {
        assert.equal(/\b(bad|ugly|boring|unmusical)\b/i.test(msg), false);
      }
    });

    test('evaluates contourDirection arch/descending, motif repetition, repeated single pitch, and malformed events cleanly', () => {
      const motifSpec: TimedCreativeConstraintSpec = {
        ...baseSpec,
        maxNotes: 8,
        timingConstraints: {
          contourDirection: 'arch',
          requireMotifRepetition: true,
        },
      };

      // Up (+2, +2) then step down then transposed up (+2, +2) -> arch + repeated 3-note motif
      const motifEvents: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 250 },
        { midi: 62, onsetMs: 300, durationMs: 250 },
        { midi: 64, onsetMs: 600, durationMs: 250 },
        { midi: 62, onsetMs: 900, durationMs: 250 },
        { midi: 64, onsetMs: 1200, durationMs: 250 },
        { midi: 67, onsetMs: 1500, durationMs: 400 },
      ];
      // Wait: 60->62 (+2), 62->64 (+2) = sig '2:2'; 62->64 (+2), 64->67 (+3) = '2:3'. Use E4->F#? No, stay in C5 pent: D4->E4 (+2) vs G4->A4 (+2)->C5(+3).
      // Use sequence 60(+2)->62(+2)->64(-2)->62(+2)->64(+2)->66? Let's use valid notes ending on 67 with repeated (+2, +2) via 60,62,64,60,62,64,67 or [67,69,72] etc.
      const cleanMotifEvents: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 250 },
        { midi: 62, onsetMs: 300, durationMs: 250 },
        { midi: 64, onsetMs: 600, durationMs: 250 },
        { midi: 60, onsetMs: 900, durationMs: 250 },
        { midi: 62, onsetMs: 1200, durationMs: 250 },
        { midi: 64, onsetMs: 1500, durationMs: 250 },
        { midi: 67, onsetMs: 1800, durationMs: 400 },
      ];
      const motifOk = evaluateTimedCreativeAttempt(cleanMotifEvents, motifSpec);
      assert.equal(motifOk.passed, true, motifOk.unmetConstraints.join('; '));

      // Repeated single pitch fails distinct pitches + contour + motif cleanly
      const singleNoteRepeat: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 300 },
        { midi: 60, onsetMs: 400, durationMs: 300 },
        { midi: 60, onsetMs: 800, durationMs: 300 },
        { midi: 60, onsetMs: 1200, durationMs: 300 },
      ];
      const repeatRes = evaluateTimedCreativeAttempt(singleNoteRepeat, motifSpec);
      assert.equal(repeatRes.passed, false);
      assert.ok(repeatRes.unmetConstraints.some((u) => u.includes('different pitches')));
      assert.ok(repeatRes.unmetConstraints.some((u) => u.includes('contour')));
      assert.ok(repeatRes.unmetConstraints.some((u) => u.includes('motif')));

      // Malformed / non-positive timing events are rejected transparently
      const malformedEvents: TimedCreativeNoteEvent[] = [
        { midi: 60, onsetMs: 0, durationMs: 0 },
        { midi: 999, onsetMs: 300, durationMs: 200 },
        { midi: 62, onsetMs: -10, durationMs: 200 },
        { midi: 64, onsetMs: 400, durationMs: 300 },
      ];
      const badRes = evaluateTimedCreativeAttempt(malformedEvents, motifSpec);
      assert.equal(badRes.passed, false);
      assert.ok(badRes.unmetConstraints.some((u) => u.includes('invalid MIDI pitch or non-positive timing')));

      // When timingConstraints is omitted, evaluateTimedCreativeAttempt preserves pure pitch result
      const pitchOnlyFromTimed = evaluateTimedCreativeAttempt(motifEvents, baseSpec);
      const pitchOnlyDirect = evaluateCreativeAttempt(
        motifEvents.map((e) => e.midi),
        baseSpec
      );
      assert.deepEqual(pitchOnlyFromTimed, pitchOnlyDirect);
    });
  });

  describe('3. Required vs. Recommended Prerequisites, Graph Readiness & Gating', () => {
    test('separates required-prerequisite (prerequisites-missing) from recommended-prerequisite (recommended-review) and co-requisite', () => {
      // Lesson 12 (lesson-repertoire-bridge) requires lesson-treble-clef AND lesson-bass-clef
      const blockedCtx = getLessonGraphContext({
        lessonId: 'lesson-repertoire-bridge',
        lessons: LESSONS_CURRICULUM,
        completedLessonIds: [],
      });
      assert.equal(blockedCtx.readiness, 'prerequisites-missing');
      assert.equal(blockedCtx.requiredPrerequisites.filter((p) => !p.satisfied).length, 2);
      assert.deepEqual(
        blockedCtx.requiredPrerequisites.map((p) => p.nodeId),
        ['lesson-treble-clef', 'lesson-bass-clef']
      );

      // Partial completion still keeps it prerequisites-missing until ALL required are met
      const partialCtx = getLessonGraphContext({
        lessonId: 'lesson-repertoire-bridge',
        lessons: LESSONS_CURRICULUM,
        completedLessonIds: ['lesson-treble-clef'],
      });
      assert.equal(partialCtx.readiness, 'prerequisites-missing');
      assert.equal(partialCtx.requiredPrerequisites.filter((p) => !p.satisfied).length, 1);

      // Completing both required prerequisites flips readiness to 'ready'
      const readyCtx = getLessonGraphContext({
        lessonId: 'lesson-repertoire-bridge',
        lessons: LESSONS_CURRICULUM,
        completedLessonIds: ['lesson-treble-clef', 'lesson-bass-clef'],
      });
      assert.equal(readyCtx.readiness, 'ready');
      assert.equal(readyCtx.requiredPrerequisites.filter((p) => !p.satisfied).length, 0);

      // Lesson with only recommended-prerequisite unmet (lesson-treble-clef when Middle C not yet completed)
      const recCtx = getLessonGraphContext({
        lessonId: 'lesson-treble-clef',
        lessons: LESSONS_CURRICULUM,
        completedLessonIds: [],
      });
      assert.equal(recCtx.readiness, 'recommended-review');
      assert.equal(recCtx.requiredPrerequisites.filter((p) => !p.satisfied).length, 0);
      assert.equal(recCtx.recommendedPrerequisites.filter((p) => !p.satisfied).length, 1);
    });

    test('getRecommendedNextLessons excludes prerequisites-missing lessons whenever ready alternatives exist', () => {
      // Focus directly on a skill whose primary lesson is blocked (grand-staff-middle-c-bridge -> lesson-repertoire-bridge)
      const recs = getRecommendedNextLessons({
        lessons: LESSONS_CURRICULUM,
        completedLessonIds: [],
        focusSkillId: 'grand-staff-middle-c-bridge',
        limit: 8,
      });
      assert.ok(recs.length > 0);
      assert.ok(
        recs.every((r) => r.readiness !== 'prerequisites-missing'),
        `Found blocked lesson in recommendations: ${recs.map((r) => `${r.lessonId}:${r.readiness}`).join(', ')}`
      );
    });

    test('validateCurriculumGraph continues detecting cycles and missing references cleanly', () => {
      const valid = validateCurriculumGraph(
        LESSONS_CURRICULUM,
        SKILL_CATALOG,
        BUILTIN_REPERTOIRE,
        CURRICULUM_EDGES
      );
      assert.equal(valid.valid, true);

      const brokenEdges: CurriculumEdge[] = [
        ...CURRICULUM_EDGES,
        {
          id: 'test-cycle-1',
          from: 'lesson-middle-c',
          fromKind: 'lesson',
          to: 'lesson-repertoire-bridge',
          toKind: 'lesson',
          type: 'required-prerequisite',
          reason: 'synthetic test edge',
        },
        {
          id: 'test-cycle-2',
          from: 'lesson-repertoire-bridge',
          fromKind: 'lesson',
          to: 'lesson-treble-clef',
          toKind: 'lesson',
          type: 'required-prerequisite',
          reason: 'synthetic reverse cycle',
        },
        {
          id: 'test-missing-node',
          from: 'lesson-nonexistent',
          fromKind: 'lesson',
          to: 'lesson-middle-c',
          toKind: 'lesson',
          type: 'required-prerequisite',
          reason: 'missing target check',
        },
      ];
      const invalid = validateCurriculumGraph(
        LESSONS_CURRICULUM,
        SKILL_CATALOG,
        BUILTIN_REPERTOIRE,
        brokenEdges
      );
      assert.equal(invalid.valid, false);
      assert.ok(invalid.errors.some((e) => e.toLowerCase().includes('cycle')));
      assert.ok(invalid.errors.some((e) => e.includes('lesson-nonexistent')));
    });

    test('LessonsView renders Hub Preview/Not ready, Stage 1 Preview Gate, Stage 2 Lock, and unlocks cleanly on completion', () => {
      // Hub with 0 completed lessons: lesson-repertoire-bridge shows Not ready + Preview CTA, lesson-treble-clef shows Helpful prep + Start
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
      assert.match(hubHtml, /Not ready/);
      assert.match(hubHtml, /Requires:/);
      assert.match(hubHtml, /Helpful prep:/);

      // Opening blocked lesson directly shows read-only Stage 1 preview + locked drill CTA + foundation links
      const blockedDetailHtml = renderToStaticMarkup(
        React.createElement(LessonsView, {
          completedLessonIds: [],
          lessonProgress: {},
          learningState: createEmptyLearningState(),
          initialLessonId: 'lesson-repertoire-bridge',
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
      assert.match(blockedDetailHtml, /Not ready — Required prerequisites missing/);
      assert.match(blockedDetailHtml, /Locked Until Prerequisites Completed/);
      assert.match(blockedDetailHtml, /Locked until prerequisites completed/);
      assert.match(blockedDetailHtml, /Complete Treble Clef/);
      assert.match(blockedDetailHtml, /Complete Bass Clef/);
      // Preview explanations remain visible
      assert.match(blockedDetailHtml, /EXPLANATION|Key Concepts Preview|Shape the Top Note/);

      // Opening a recommended-only lesson (lesson-treble-clef with []) stays unlocked!
      const recommendedOpenHtml = renderToStaticMarkup(
        React.createElement(LessonsView, {
          completedLessonIds: [],
          lessonProgress: {},
          learningState: createEmptyLearningState(),
          initialLessonId: 'lesson-treble-clef',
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
      assert.match(recommendedOpenHtml, /Helpful prep \(non-blocking\):/);
      assert.match(recommendedOpenHtml, /Start Guided Drill/);
      assert.doesNotMatch(recommendedOpenHtml, /Locked Until Prerequisites Completed/);

      // Completing required prerequisites unlocks Stage 2 Guided Drill for lesson-repertoire-bridge immediately
      const unlockedDetailHtml = renderToStaticMarkup(
        React.createElement(LessonsView, {
          completedLessonIds: ['lesson-treble-clef', 'lesson-bass-clef'],
          lessonProgress: {},
          learningState: syncLessonIntroductions(
            createEmptyLearningState(),
            ['lesson-treble-clef', 'lesson-bass-clef'],
            1_700_000_000_000
          ),
          initialLessonId: 'lesson-repertoire-bridge',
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
      assert.match(unlockedDetailHtml, /Start Guided Drill/);
      assert.doesNotMatch(unlockedDetailHtml, /Not ready — Required prerequisites missing/);
    });
  });

  describe('4. Progress Reset Boundaries & Persistence Isolation', () => {
    test('resetLearningProgress clears adaptive skill state only and preserves completedLessons, lessonProgress, sessions, and customPieces', () => {
      // Populate completed lessons & detailed Stage 1 lesson progress
      markLessonCompleted('lesson-middle-c');
      markLessonCompleted('lesson-treble-clef');
      recordLessonKnowledgeCheck('lesson-middle-c', 'mc-kc-black-key', 1_700_000_000_100);
      recordLessonActivityCompletion('lesson-middle-c', 'mc-act-create-answer', {
        isCreative: true,
        nowMs: 1_700_000_000_200,
      });
      saveLessonReflection('lesson-middle-c', 'mc-reflection', 'Kept wrist relaxed and spot C4 fast.', 1_700_000_000_300);
      recordLessonDrillAccuracy('lesson-middle-c', 96, 1_700_000_000_400);

      // Populate adaptive learning evidence, review schedule, attempts & fingerprints
      let learning = syncLessonIntroductions(
        createEmptyLearningState(),
        ['lesson-middle-c', 'lesson-treble-clef'],
        1_700_000_000_500
      );
      learning = recordExerciseAttempt(
        learning,
        {
          id: 'att-reset-boundary-1',
          exerciseId: 'ex-1',
          fingerprint: 'fp-reset-1',
          generatorId: 'note-recognition-v1',
          generatorVersion: 1,
          seed: 42,
          exerciseType: 'staff-note-identification',
          targetSkillIds: ['treble-clef-lines-spaces'],
          supportingSkillIds: [],
          difficulty: 1,
          correct: true,
          accuracy: 1,
          usedHint: false,
          responseMs: 950,
          timingStability: null,
          errorCategories: [],
          timestampMs: 1_700_000_001_000,
        },
        ['lesson-middle-c', 'lesson-treble-clef']
      );
      saveLearningState(learning);

      // Populate practice sessions & custom pieces
      saveSession({
        id: 'sess-boundary-1',
        pieceId: 'drill-middle-c',
        pieceTitle: 'Lesson 1 Drill',
        category: 'etude',
        mode: 'wait',
        handFilter: 'right',
        tempoBpm: 72,
        accuracyPct: 96,
        perfectCount: 9,
        earlyCount: 0,
        lateCount: 0,
        missCount: 0,
        avgTimingOffsetMs: 12,
        maxStreak: 9,
        durationSec: 25,
        completedAt: '2026-06-01T12:00:00.000Z',
        weakNotes: {},
      });
      saveCustomPiece({
        ...BUILTIN_REPERTOIRE[0],
        id: 'custom-reset-isolation-1',
        title: 'User Custom Melody',
        category: 'custom',
      });

      // Execute Reset Skills
      const returnedEmpty = resetLearningProgress();
      assert.deepEqual(returnedEmpty.attemptSummaries, []);
      assert.deepEqual(returnedEmpty.reviewStates, {});
      assert.equal(mockStorage.getItem(LEARNING_STATE_KEY), null);

      // Completed lessons & Stage 1 lesson progress MUST remain untouched
      assert.deepEqual(loadCompletedLessons(), ['lesson-middle-c', 'lesson-treble-clef']);
      assert.ok(mockStorage.getItem(COMPLETED_LESSONS_KEY) !== null);
      assert.ok(mockStorage.getItem(LESSON_PROGRESS_KEY) !== null);

      const lessonProg = loadLessonProgress();
      assert.deepEqual(lessonProg['lesson-middle-c']?.completedKnowledgeCheckIds, ['mc-kc-black-key']);
      assert.deepEqual(lessonProg['lesson-middle-c']?.completedActivityIds, ['mc-act-create-answer']);
      assert.deepEqual(lessonProg['lesson-middle-c']?.creativeCheckPassedIds, ['mc-act-create-answer']);
      assert.equal(
        lessonProg['lesson-middle-c']?.reflections['mc-reflection'],
        'Kept wrist relaxed and spot C4 fast.'
      );
      assert.equal(lessonProg['lesson-middle-c']?.bestDrillAccuracyPct, 96);

      // Sessions & custom pieces MUST remain untouched
      assert.equal(loadSessions().length, 1);
      assert.equal(loadCustomPieces().length, 1);
      assert.ok(mockStorage.getItem(SESSIONS_KEY) !== null);
      assert.ok(mockStorage.getItem(CUSTOM_PIECES_KEY) !== null);

      // Reloading learningState re-syncs only lesson introductions (0 drill attempts, 0 reviews)
      const reloadedLearning = loadLearningState();
      assert.equal(reloadedLearning.attemptSummaries.length, 0);
      assert.deepEqual(reloadedLearning.reviewStates, {});
      assert.equal(reloadedLearning.skillEvidence['treble-clef-lines-spaces']?.attempts ?? 0, 0);
      assert.equal(reloadedLearning.skillEvidence['treble-clef-lines-spaces']?.estimatedStatus, 'introduced');

      // Export & Re-import round-trips cleanly after skill reset
      const backupJson = exportProgressJson();
      mockStorage.clear();
      const restored = importProgressJson(backupJson);
      assert.deepEqual(restored.completedLessons, ['lesson-middle-c', 'lesson-treble-clef']);
      assert.equal(
        restored.lessonProgress['lesson-middle-c']?.bestDrillAccuracyPct,
        96
      );
      assert.equal(restored.learningState.attemptSummaries.length, 0);
    });
  });
});
