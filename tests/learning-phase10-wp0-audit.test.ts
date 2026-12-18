import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { LessonsView } from '../src/components/LessonsView.tsx';
import { ReviewQueueView } from '../src/components/ReviewQueueView.tsx';
import { SkillMapView } from '../src/components/SkillMapView.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import {
  KEY_SIGNATURE_CATALOG,
  buildPitchSpelling,
  buildStaffPositionInfo,
  durationToRhythmDivision,
  toNoteEvent,
} from '../src/learning/exercise/musicalContracts.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  createInitialPracticeBlockState,
  createUniquePracticeBlockId,
  markPracticeBlockEnded,
  resolveBlockStateForExerciseStart,
} from '../src/learning/practiceBlock.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { evaluateSkillMastery } from '../src/learning/masteryRules.ts';
import {
  SKILL_CAPABILITY_MATRIX,
  getEnabledExerciseTypesForSkill,
  getEnabledSkills,
  getSkillCapability,
  isSkillEnabledForLearning,
  validateSkillCapabilityMatrix,
} from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';

describe('Phase 10 WP 10.0: Audit, Shared Musical Contracts, Capability Matrix & Practice Block Identity', () => {
  test('capability matrix covers all catalog skills validly and gates still-planned skills', () => {
    const validation = validateSkillCapabilityMatrix(SKILL_CATALOG);
    assert.deepEqual(validation, { valid: true, errors: [] });

    const hardwareGatedPlannedIds = ['pedaling-syncopated-legato'];
    const graduatedClave17Ids = [
      'chord-progressions-diatonic',
      'arpeggio-alberti-patterns',
      'harmony-seventh-chords-jazz',
      'harmony-blues-scale-groove',
      'two-hand-polyphonic-counterpoint',
    ];

    for (const sid of hardwareGatedPlannedIds) {
      const cap = getSkillCapability(sid);
      assert.ok(cap, `Missing capability entry for ${sid}`);
      assert.equal(cap.capabilityState, 'planned', `${sid} should remain planned`);
      assert.equal(isSkillEnabledForLearning(sid), false, `${sid} must not be enabled`);
      assert.deepEqual(getEnabledExerciseTypesForSkill(sid), []);
    }

    for (const sid of graduatedClave17Ids) {
      const cap = getSkillCapability(sid);
      assert.ok(cap, `Missing capability entry for ${sid}`);
      assert.equal(cap.capabilityState, 'enabled', `${sid} should be enabled in Clave 17`);
      assert.equal(isSkillEnabledForLearning(sid), true, `${sid} should be enabled`);
      assert.ok(getEnabledExerciseTypesForSkill(sid).length >= 1);
    }

    const enabledSkills = getEnabledSkills(SKILL_CATALOG, defaultExerciseRegistry);
    assert.ok(enabledSkills.length >= 10);
    for (const skill of enabledSkills) {
      assert.equal(SKILL_CAPABILITY_MATRIX[skill.id].capabilityState, 'enabled');
      const types = getEnabledExerciseTypesForSkill(skill.id);
      assert.ok(types.length >= 1);
      for (const t of types) {
        const cfg = createDefaultGeneratorConfig({
          skillId: skill.id,
          exerciseType: t,
          seed: 101,
        });
        assert.ok(cfg, `Expected generator config for ${skill.id} (${t})`);
        const gen = defaultExerciseRegistry.generate(cfg!);
        assert.equal(gen.ok, true, `Enabled skill ${skill.id} (${t}) failed generation`);
      }
    }
  });

  test('recommendations and due reviews exclude planned skills even when lessons and due entries exist', () => {
    const t0 = 1_700_000_000_000;
    const completed = [
      'lesson-middle-c',
      'lesson-lh-bass',
      'lesson-treble-clef',
      'lesson-bass-clef',
      'lesson-triads',
      'lesson-thumb-under',
      'lesson-harmonic-minor',
      'lesson-pedaling',
      'lesson-repertoire-bridge',
    ];
    let state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);
    state = {
      ...state,
      reviewStates: {
        ...state.reviewStates,
        'pedaling-syncopated-legato': {
          skillId: 'pedaling-syncopated-legato',
          dueAt: t0 - DAY_MS,
          intervalDays: 1,
          successfulReviews: 0,
          recentFailures: 1,
          lastReviewedAt: t0 - 2 * DAY_MS,
          lastOutcome: 'again',
        },
        'chord-progressions-diatonic': {
          skillId: 'chord-progressions-diatonic',
          dueAt: t0 - DAY_MS,
          intervalDays: 1,
          successfulReviews: 1,
          recentFailures: 0,
          lastReviewedAt: t0 - 2 * DAY_MS,
          lastOutcome: 'good',
        },
        'treble-clef-lines-spaces': {
          skillId: 'treble-clef-lines-spaces',
          dueAt: t0 - DAY_MS,
          intervalDays: 1,
          successfulReviews: 0,
          recentFailures: 0,
          lastReviewedAt: t0 - 2 * DAY_MS,
          lastOutcome: 'hard',
        },
      },
    };

    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 20,
      completedLessonIds: completed,
    });

    const recommendedSkillIds = plan.items.map((i) => i.skillId).filter(Boolean);
    assert.equal(recommendedSkillIds.includes('pedaling-syncopated-legato'), false);

    // Explicit override to a still-planned skill yields clear unavailableOverrideReason
    const pedalingOverride = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 10,
      completedLessonIds: completed,
      preferredSkillId: 'pedaling-syncopated-legato',
    });
    assert.ok(pedalingOverride.unavailableOverrideReason);
    assert.match(pedalingOverride.unavailableOverrideReason!, /Damper Pedaling & Legato Phrasing/);

    // ReviewQueueView filters out due planned skills while retaining enabled due reviews
    const reviewHtml = renderToStaticMarkup(
      React.createElement(ReviewQueueView, {
        learningState: state,
        completedLessonIds: completed,
        onPracticeSkill: () => {},
        onPostponeSkill: () => {},
        onOpenAdaptivePractice: () => {},
      })
    );
    assert.match(reviewHtml, /Due Today \(2\)/);
    assert.match(reviewHtml, /Treble-Clef Lines &amp; Spaces/);
    assert.match(reviewHtml, /Diatonic Chord Progressions/);
    assert.equal(reviewHtml.includes('Damper Pedaling &amp; Legato Phrasing'), false);
  });

  test('rotates practice-block IDs across consecutive blocks while keeping attempts within one block aligned', () => {
    const t0 = 1_700_000_000_000;
    // Same-millisecond IDs remain unique
    const sameMsA = createUniquePracticeBlockId(t0);
    const sameMsB = createUniquePracticeBlockId(t0);
    assert.notEqual(sameMsA, sameMsB);

    // Block 1 lifecycle
    const initial = createInitialPracticeBlockState(t0);
    const firstLaunch = resolveBlockStateForExerciseStart(initial, t0 + 100);
    assert.equal(firstLaunch.startedNewBlock, false);
    assert.equal(firstLaunch.nextState.blockId, initial.blockId);

    // Second activity within the SAME active block keeps the same blockId
    const secondActivitySameBlock = resolveBlockStateForExerciseStart(
      firstLaunch.nextState,
      t0 + 200
    );
    assert.equal(secondActivitySameBlock.startedNewBlock, false);
    assert.equal(secondActivitySameBlock.nextState.blockId, initial.blockId);

    // End Block 1, then start Block 2 (even in the same millisecond)
    const ended = markPracticeBlockEnded(secondActivitySameBlock.nextState);
    assert.equal(ended.blockEnded, true);
    const block2Start = resolveBlockStateForExerciseStart(ended, t0 + 200);
    assert.equal(block2Start.startedNewBlock, true);
    assert.notEqual(block2Start.nextState.blockId, initial.blockId);
    assert.equal(block2Start.nextState.blockEnded, false);

    // Verify distinct block IDs enable distinct session tracking even on the same day
    let learningState = createEmptyLearningState();
    learningState = recordExerciseAttempt(
      learningState,
      {
        id: 'blk-att-1',
        exerciseId: 'ex-1',
        fingerprint: 'fp-1',
        generatorId: 'note-recognition-v1',
        generatorVersion: 1,
        seed: 1,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['treble-clef-lines-spaces'],
        supportingSkillIds: [],
        difficulty: 1,
        correct: true,
        accuracy: 1,
        usedHint: false,
        responseMs: 900,
        timingStability: null,
        errorCategories: [],
        sessionId: initial.blockId,
        timestampMs: t0 + 100,
      },
      ['lesson-treble-clef']
    );
    learningState = recordExerciseAttempt(
      learningState,
      {
        id: 'blk-att-2',
        exerciseId: 'ex-2',
        fingerprint: 'fp-2',
        generatorId: 'note-recognition-v1',
        generatorVersion: 1,
        seed: 2,
        exerciseType: 'staff-note-identification',
        targetSkillIds: ['treble-clef-lines-spaces'],
        supportingSkillIds: [],
        difficulty: 1,
        correct: true,
        accuracy: 1,
        usedHint: false,
        responseMs: 850,
        timingStability: null,
        errorCategories: [],
        sessionId: block2Start.nextState.blockId,
        timestampMs: t0 + 500,
      },
      ['lesson-treble-clef']
    );

    const distinctBlockIds = new Set(
      learningState.attemptSummaries.map((a) => a.sessionId).filter(Boolean)
    );
    assert.equal(distinctBlockIds.size, 2);

    const evidenceWithDelayedReview = {
      ...learningState.skillEvidence['treble-clef-lines-spaces'],
      attempts: 5,
      correctAttempts: 5,
      recentAccuracy: 1,
      exerciseVarietyCount: 2,
      lastSuccessfulDelayedReviewAt: t0 + 500,
    };

    const masteryWithSingleReusedBlock = evaluateSkillMastery(evidenceWithDelayedReview, {
      isLessonIntroduced: true,
      distinctSessionsCount: 1,
      nowMs: t0 + 1000,
    });
    assert.equal(masteryWithSingleReusedBlock.status, 'developing');

    const masteryWithTwoBlocks = evaluateSkillMastery(evidenceWithDelayedReview, {
      isLessonIntroduced: true,
      distinctSessionsCount: distinctBlockIds.size,
      nowMs: t0 + 1000,
    });
    assert.equal(masteryWithTwoBlocks.status, 'consistent');
    assert.ok(masteryWithTwoBlocks.rationale.length > 0);
  });

  test('shared structured musical contracts represent pitch spelling, staff positions, and durations accurately', () => {
    const c4 = buildPitchSpelling(60);
    assert.equal(c4.letter, 'C');
    assert.equal(c4.octave, 4);
    assert.equal(c4.accidental, 'natural');
    assert.equal(c4.formattedName, 'C4');

    const fSharp4 = buildPitchSpelling(66, false);
    assert.equal(fSharp4.letter, 'F');
    assert.equal(fSharp4.accidental, 'sharp');
    assert.equal(fSharp4.accidentalSymbol, '#');
    assert.equal(fSharp4.formattedName, 'F#4');

    const bFlat4 = buildPitchSpelling(70, true);
    assert.equal(bFlat4.letter, 'B');
    assert.equal(bFlat4.accidental, 'flat');
    assert.equal(bFlat4.accidentalSymbol, 'b');
    assert.equal(bFlat4.formattedName, 'Bb4');

    // Middle C ledger-line symmetry across treble and bass staves
    const c4Treble = buildStaffPositionInfo(60, 'treble');
    assert.equal(c4Treble.diatonicFromC4, 0);
    assert.equal(c4Treble.staffStepFromBottomLine, -2);
    assert.equal(c4Treble.ledgerLines, 1);

    const c4Bass = buildStaffPositionInfo(60, 'bass');
    assert.equal(c4Bass.diatonicFromC4, 0);
    assert.equal(c4Bass.staffStepFromBottomLine, 10);
    assert.equal(c4Bass.ledgerLines, 1);

    const e4Treble = buildStaffPositionInfo(64, 'treble');
    assert.equal(e4Treble.staffStepFromBottomLine, 0);
    assert.equal(e4Treble.ledgerLines, 0);

    const g2Bass = buildStaffPositionInfo(43, 'bass');
    assert.equal(g2Bass.staffStepFromBottomLine, 0);
    assert.equal(g2Bass.ledgerLines, 0);

    const converted = toNoteEvent(
      {
        pitch: bFlat4,
        staff: buildStaffPositionInfo(70, 'treble', true),
        hand: 'right',
        finger: 3,
        fingerTransition: 'step',
        scaleDegree: 4,
        startBeat: 2,
        durationBeats: 1,
        velocity: 88,
      },
      'contract-n1'
    );
    assert.deepEqual(converted, {
      id: 'contract-n1',
      midi: 70,
      startBeat: 2,
      durationBeats: 1,
      hand: 'right',
      finger: 3,
      velocity: 88,
      preferFlats: true,
    });

    assert.equal(durationToRhythmDivision(3), 'dotted-half');
    assert.equal(durationToRhythmDivision(1.5), 'dotted-quarter');
    assert.equal(durationToRhythmDivision(0.25), 'sixteenth');
    assert.equal(KEY_SIGNATURE_CATALOG['f-major'].preferFlats, true);
    assert.equal(KEY_SIGNATURE_CATALOG['g-major'].sharpsOrFlats, 1);
  });

  test('LessonsView and AdaptivePracticeView hide unvalidated planned skills from learner drill CTAs', () => {
    const state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-pedaling'],
      1_700_000_000_000
    );

    // Still-planned lessons (e.g. lesson-pedaling) must NOT launch unvalidated independent drills
    const pedalingHtml = renderToStaticMarkup(
      React.createElement(LessonsView, {
        completedLessonIds: ['lesson-middle-c', 'lesson-pedaling'],
        learningState: state,
        initialLessonId: 'lesson-pedaling',
        onClearInitialLesson: () => {},
        onPracticeSkill: () => {},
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
    assert.equal(pedalingHtml.includes('Practice Independent Drills'), false);

    // AdaptivePracticeView custom generator dropdown only includes enabled skills
    const adaptiveHtml = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState: state,
        completedLessonIds: ['lesson-middle-c'],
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
      })
    );
    assert.equal(adaptiveHtml.includes('Damper Pedaling &amp; Legato Phrasing'), false);
    assert.match(adaptiveHtml, /Diatonic Chord Progressions/);
    assert.match(adaptiveHtml, /Grand Staff &amp; Middle C Bridge/);
    assert.match(adaptiveHtml, /Treble-Clef Lines &amp; Spaces/);
    assert.match(adaptiveHtml, /Major Scale Thumb-Under Crossovers/);
    assert.match(adaptiveHtml, /Intervals: Steps, Skips &amp; Harmony/);
    assert.match(adaptiveHtml, /Root-Position Major &amp; Minor Triads/);

    // SkillMapView renders cleanly
    const skillMapHtml = renderToStaticMarkup(
      React.createElement(SkillMapView, {
        learningState: state,
        completedLessonIds: ['lesson-middle-c'],
        onPracticeSkill: () => {},
        onOpenLesson: () => {},
        onResetLearning: () => {},
      })
    );
    assert.match(skillMapHtml, /Lesson drill only/);
  });
});
