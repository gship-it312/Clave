import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExerciseRunner } from '../src/components/ExerciseRunner.tsx';
import { GrandStaffExerciseView } from '../src/components/GrandStaffExerciseView.tsx';
import { buildPracticeSteps } from '../src/engine/practiceEngine.ts';
import {
  evaluateGrandStaffAnswer,
  summarizeSequencePerformanceExercise,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  GRAND_STAFF_GENERATOR_ID,
  NOTE_RECOGNITION_GENERATOR_ID,
  createDefaultGeneratorConfig,
  grandStaffReadingGenerator,
} from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import {
  getEnabledExerciseTypesForSkill,
  getSkillCapability,
  isSkillEnabledForLearning,
} from '../src/learning/skillCapabilityMatrix.ts';
import { createEmptyLearningState, syncLessonIntroductions } from '../src/learning/skillTracker.ts';
import { NoteAttempt } from '../src/types/music.ts';

describe('Phase 10 WP 10.3: Genuine Grand-Staff Reading, Middle C Bridge & Cross-Staff Exercises', () => {
  test('capability matrix routes grand-staff-middle-c-bridge to grand-staff-v1 and note-recognition-v1 refuses grand-staff requests', () => {
    const cap = getSkillCapability('grand-staff-middle-c-bridge');
    assert.ok(cap);
    assert.equal(cap.capabilityState, 'enabled');
    assert.deepEqual(cap.generatorIds, [GRAND_STAFF_GENERATOR_ID]);
    assert.equal(isSkillEnabledForLearning('grand-staff-middle-c-bridge'), true);
    assert.deepEqual(
      getEnabledExerciseTypesForSkill('grand-staff-middle-c-bridge'),
      ['staff-note-identification']
    );

    const cfg = createDefaultGeneratorConfig({
      skillId: 'grand-staff-middle-c-bridge',
      seed: 101,
      difficulty: 2,
    });
    assert.ok(cfg);
    assert.equal(cfg!.generatorId, GRAND_STAFF_GENERATOR_ID);
    assert.equal(cfg!.constraints.clef, 'grand');
    assert.equal(cfg!.constraints.hand, 'both');
    assert.equal(cfg!.constraints.requireBothStaves, true);

    // Single-staff note-recognition-v1 must explicitly refuse grand-staff-middle-c-bridge or requireBothStaves=true
    const rejectedByNrSkill = defaultExerciseRegistry.generate({
      generatorId: NOTE_RECOGNITION_GENERATOR_ID,
      exerciseType: 'staff-note-identification',
      targetSkillIds: ['grand-staff-middle-c-bridge'],
      difficulty: 2,
      seed: 11,
      constraints: {
        clef: 'grand',
        minMidi: 55,
        maxMidi: 67,
        allowAccidentals: false,
        allowLedgerLines: true,
        tempoBpm: 72,
        timeSignature: [4, 4],
        bars: 1,
        hand: 'both',
        hintAvailable: true,
      },
    });
    assert.equal(rejectedByNrSkill.ok, false);

    const rejectedByNrFlag = defaultExerciseRegistry.generate({
      generatorId: NOTE_RECOGNITION_GENERATOR_ID,
      exerciseType: 'staff-note-identification',
      targetSkillIds: ['treble-clef-lines-spaces'],
      difficulty: 2,
      seed: 12,
      constraints: {
        clef: 'grand',
        minMidi: 48,
        maxMidi: 72,
        allowAccidentals: false,
        allowLedgerLines: true,
        requireBothStaves: true,
        tempoBpm: 72,
        timeSignature: [4, 4],
        bars: 1,
        hand: 'both',
        hintAvailable: true,
      },
    });
    assert.equal(rejectedByNrFlag.ok, false);

    // WP 10.6 is now enabled while WP 10.8 follow-ups remain gated
    assert.equal(isSkillEnabledForLearning('two-hand-melody-accompaniment'), true);
    assert.equal(isSkillEnabledForLearning('pedaling-syncopated-legato'), false);
  });

  test('non-preparatory grand-staff exercises genuinely span BOTH treble and bass staves across every seed and stage', () => {
    for (let difficulty = 2; difficulty <= 5; difficulty++) {
      for (let seed = 1; seed <= 18; seed++) {
        const cfg = createDefaultGeneratorConfig({
          skillId: 'grand-staff-middle-c-bridge',
          seed: seed * 17 + difficulty,
          difficulty,
        });
        assert.ok(cfg);
        const res = defaultExerciseRegistry.generate(cfg!);
        assert.equal(res.ok, true, `Generation failed for d=${difficulty}, seed=${seed}`);
        if (!res.ok) continue;

        const payload = res.exercise.answerPayload;
        assert.equal(payload.kind, 'grand-staff');
        if (payload.kind !== 'grand-staff') continue;

        assert.equal(payload.isPreparatorySingleStaff, false);
        assert.equal(payload.stavesIncluded.includes('treble'), true);
        assert.equal(payload.stavesIncluded.includes('bass'), true);
        assert.equal(payload.notes.some((n) => n.clef === 'treble' && n.hand === 'right'), true);
        assert.equal(payload.notes.some((n) => n.clef === 'bass' && n.hand === 'left'), true);
        assert.ok(payload.crossingsCount >= 1);
      }
    }
  });

  test('Middle C and ledger-line placement follow treble/bass geometric symmetry', () => {
    let sawTrebleMiddleC = false;
    let sawBassMiddleC = false;

    for (let seed = 1; seed <= 40; seed++) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'grand-staff-middle-c-bridge',
        seed,
        difficulty: 2,
      })!;
      const res = defaultExerciseRegistry.generate(cfg);
      assert.equal(res.ok, true);
      if (!res.ok || res.exercise.answerPayload.kind !== 'grand-staff') continue;

      const payload = res.exercise.answerPayload;
      assert.equal(payload.mode, 'middle-c-bridge');
      assert.equal(payload.includesMiddleCRegion, true);

      for (const n of payload.notes) {
        if (n.midi === 60 && n.clef === 'treble') {
          sawTrebleMiddleC = true;
          assert.equal(n.staffStepFromBottomLine, -2);
          assert.equal(n.ledgerLines, 1);
          assert.equal(n.hand, 'right');
          assert.equal(n.isMiddleC, true);
          assert.equal(n.isLedgerLineNote, true);
        }
        if (n.midi === 60 && n.clef === 'bass') {
          sawBassMiddleC = true;
          assert.equal(n.staffStepFromBottomLine, 10);
          assert.equal(n.ledgerLines, 1);
          assert.equal(n.hand, 'left');
          assert.equal(n.isMiddleC, true);
          assert.equal(n.isLedgerLineNote, true);
        }
        if (n.midi === 59 && n.clef === 'bass') {
          assert.equal(n.staffStepFromBottomLine, 9);
          assert.equal(n.ledgerLines, 0);
        }
        if (n.midi === 62 && n.clef === 'treble') {
          assert.equal(n.staffStepFromBottomLine, -1);
          assert.equal(n.ledgerLines, 0);
        }
      }
    }

    assert.equal(sawTrebleMiddleC, true, 'Expected Middle C on treble ledger-below across seeds');
    assert.equal(sawBassMiddleC, true, 'Expected Middle C on bass ledger-above across seeds');
  });

  test('pedagogical stages cover cross-staff-sequence, two-hand-reading, and explicit preparatory-single-staff mode', () => {
    const baseCfg = createDefaultGeneratorConfig({
      skillId: 'grand-staff-middle-c-bridge',
      seed: 33,
      difficulty: 3,
    })!;

    // Explicit cross-staff sequence
    const crossRes = defaultExerciseRegistry.generate({
      ...baseCfg,
      difficulty: 4,
      constraints: { ...baseCfg.constraints, grandStaffMode: 'cross-staff-sequence' },
    });
    assert.equal(crossRes.ok, true);
    if (crossRes.ok && crossRes.exercise.answerPayload.kind === 'grand-staff') {
      assert.equal(crossRes.exercise.answerPayload.mode, 'cross-staff-sequence');
      assert.equal(crossRes.exercise.answerPayload.notes.length, 8);
      assert.ok(crossRes.exercise.answerPayload.crossingsCount >= 1);
      const steps = buildPracticeSteps(crossRes.exercise.piece!, 'both', null);
      assert.equal(steps.length, 8);
    }

    // Explicit two-hand reading with simultaneous LH bass + RH treble beats
    const twoHandRes = defaultExerciseRegistry.generate({
      ...baseCfg,
      difficulty: 5,
      constraints: { ...baseCfg.constraints, grandStaffMode: 'two-hand-reading', bars: 2 },
    });
    assert.equal(twoHandRes.ok, true);
    if (twoHandRes.ok && twoHandRes.exercise.answerPayload.kind === 'grand-staff') {
      assert.equal(twoHandRes.exercise.answerPayload.mode, 'two-hand-reading');
      const steps = buildPracticeSteps(twoHandRes.exercise.piece!, 'both', null);
      const simultaneousSteps = steps.filter(
        (s) => s.notes.some((n) => n.hand === 'left') && s.notes.some((n) => n.hand === 'right')
      );
      assert.ok(simultaneousSteps.length >= 2, 'Expected simultaneous LH+RH steps on beat anchors');
    }

    // Explicit preparatory single-staff mode MUST identify itself explicitly
    const prepRes = defaultExerciseRegistry.generate({
      ...baseCfg,
      seed: 44,
      constraints: {
        ...baseCfg.constraints,
        grandStaffMode: 'preparatory-single-staff',
        preparatoryClef: 'bass',
        requireBothStaves: false,
      },
    });
    assert.equal(prepRes.ok, true);
    if (prepRes.ok && prepRes.exercise.answerPayload.kind === 'grand-staff') {
      assert.equal(prepRes.exercise.answerPayload.isPreparatorySingleStaff, true);
      assert.deepEqual(prepRes.exercise.answerPayload.stavesIncluded, ['bass']);
      assert.match(prepRes.exercise.title, /Preparatory Single-Staff Reading \(Bass Clef\)/);
    }
  });

  test('determinism, config validation, and validator rejection of single-staff tampering', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'grand-staff-middle-c-bridge',
      seed: 2026,
      difficulty: 2,
    })!;

    const a = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
    const b = defaultExerciseRegistry.generate(cfg, 1_700_000_000_000);
    assert.deepEqual(a, b);

    // Reject single-staff treble-only MIDI range when not preparatory
    const trebleOnlyRange = defaultExerciseRegistry.generate({
      ...cfg,
      constraints: { ...cfg.constraints, minMidi: 64, maxMidi: 76 },
    });
    assert.equal(trebleOnlyRange.ok, false);

    // Reject single-hand filter when not preparatory
    const singleHandErr = defaultExerciseRegistry.generate({
      ...cfg,
      constraints: { ...cfg.constraints, hand: 'right' },
    });
    assert.equal(singleHandErr.ok, false);

    // Validator rejects tampered non-preparatory payload whose notes only use treble
    const validSample = grandStaffReadingGenerator.generate(cfg, 1_700_000_000_000);
    if (validSample.answerPayload.kind !== 'grand-staff') throw new Error('unexpected kind');
    const tampered = {
      ...validSample,
      answerPayload: {
        ...validSample.answerPayload,
        notes: validSample.answerPayload.notes.map((n) => ({
          ...n,
          clef: 'treble' as const,
          hand: 'right' as const,
        })),
      },
    };
    const tamperCheck = validateGeneratedExercise(tampered);
    assert.equal(tamperCheck.valid, false);
    assert.ok(tamperCheck.errors.some((e) => e.includes('BOTH treble and bass staves')));
  });

  test('evaluateGrandStaffAnswer classifies exact, wrong-octave, wrong-hand/clef, and wrong-pitch outcomes', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'grand-staff-middle-c-bridge',
      seed: 77,
      difficulty: 4,
    })!;
    const res = defaultExerciseRegistry.generate({
      ...cfg,
      constraints: { ...cfg.constraints, grandStaffMode: 'identify-on-grand-staff' },
    });
    assert.equal(res.ok, true);
    if (!res.ok || res.exercise.answerPayload.kind !== 'grand-staff') return;

    const ex = res.exercise;
    const gsPayload = ex.answerPayload;
    if (gsPayload.kind !== 'grand-staff') return;
    const expectedMidi = gsPayload.expectedMidi!;
    const expectedChoiceId = gsPayload.expectedChoiceId!;

    // Correct choice
    const choiceOk = evaluateGrandStaffAnswer(ex, { selectedChoiceId: expectedChoiceId, responseMs: 900 });
    assert.equal(choiceOk.correct, true);
    assert.equal(choiceOk.completed, true);

    // Correct played MIDI
    const midiOk = evaluateGrandStaffAnswer(ex, { playedMidi: expectedMidi, responseMs: 850 });
    assert.equal(midiOk.correct, true);
    assert.equal(midiOk.completed, true);

    // Wrong octave (same pitch class +/- 12)
    const octaveShift = expectedMidi >= 60 ? expectedMidi - 12 : expectedMidi + 12;
    const octaveErr = evaluateGrandStaffAnswer(ex, { playedMidi: octaveShift });
    assert.equal(octaveErr.correct, false);
    assert.equal(octaveErr.errorCategories.includes('wrong-octave'), true);

    // Wrong staff/hand register when target is clearly on one staff
    const oppositeRegisterMidi = gsPayload.expectedClef === 'treble' ? 48 : 72;
    if (
      (gsPayload.expectedClef === 'treble' && expectedMidi >= 62) ||
      (gsPayload.expectedClef === 'bass' && expectedMidi <= 57)
    ) {
      const handErr = evaluateGrandStaffAnswer(ex, { playedMidi: oppositeRegisterMidi });
      assert.equal(handErr.correct, false);
      assert.equal(handErr.errorCategories.includes('wrong-hand'), true);
    }

    // Sequence summary feedback for cross-staff-sequence
    const seqRes = defaultExerciseRegistry.generate({
      ...cfg,
      constraints: { ...cfg.constraints, grandStaffMode: 'cross-staff-sequence' },
    });
    assert.equal(seqRes.ok, true);
    if (seqRes.ok) {
      const attempts: NoteAttempt[] = seqRes.exercise.expectedNotes!.map((n, idx) => ({
        noteId: n.id,
        expectedMidi: n.midi,
        playedMidi: n.midi,
        judgment: 'perfect',
        timingOffsetMs: 0,
        timestamp: 1000 + idx * 400,
      }));
      const summary = summarizeSequencePerformanceExercise({
        exercise: seqRes.exercise,
        attempts,
        maxStreak: attempts.length,
        durationSec: 4,
      });
      assert.equal(summary.correct, true);
      assert.match(summary.feedback, /Middle C bridge/);
    }
  });

  test('GrandStaffExerciseView and ExerciseRunner render identification and sequence grand-staff UI cleanly via SSR', () => {
    const bridgeCfg = createDefaultGeneratorConfig({
      skillId: 'grand-staff-middle-c-bridge',
      seed: 12,
      difficulty: 2,
    })!;
    const bridgeRes = defaultExerciseRegistry.generate({
      ...bridgeCfg,
      constraints: { ...bridgeCfg.constraints, grandStaffMode: 'middle-c-bridge' },
    });
    assert.equal(bridgeRes.ok, true);
    if (!bridgeRes.ok || bridgeRes.exercise.answerPayload.kind !== 'grand-staff') return;

    const viewHtml = renderToStaticMarkup(
      React.createElement(GrandStaffExerciseView, {
        exercise: bridgeRes.exercise,
        payload: bridgeRes.exercise.answerPayload,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        completedOutcome: null,
        wrongMidis: new Set<number>(),
        onSelectChoice: () => {},
        onDetailedSequenceComplete: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(viewHtml, /Grand staff notation/);
    assert.match(viewHtml, /Grand Staff \(Treble \+ Bass\)/);
    assert.match(viewHtml, /Middle C Bridge Guide/);

    const runnerHtml = renderToStaticMarkup(
      React.createElement(ExerciseRunner, {
        exercise: bridgeRes.exercise,
        activeMidiNotes: new Set<number>(),
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
      })
    );
    assert.match(runnerHtml, /Middle C \(C4\) Bridge/);

    // Cross-staff sequence delegates to PracticeWorkspace with sheet music & labels hidden by default
    const crossRes = defaultExerciseRegistry.generate({
      ...bridgeCfg,
      difficulty: 3,
      constraints: { ...bridgeCfg.constraints, grandStaffMode: 'cross-staff-sequence' },
    });
    assert.equal(crossRes.ok, true);
    if (crossRes.ok) {
      const seqRunnerHtml = renderToStaticMarkup(
        React.createElement(ExerciseRunner, {
          exercise: crossRes.exercise,
          activeMidiNotes: new Set<number>(),
          sustainActive: false,
          onSustainToggle: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          registerPracticeNoteHandler: () => {},
          onAttemptRecorded: () => {},
          onSessionComplete: () => {},
          onOpenLibrary: () => {},
        })
      );
      assert.match(seqRunnerHtml, /Cross-Staff Sequence Reading/);
      assert.match(seqRunnerHtml, /Treble = RH · Bass = LH/);
      assert.match(seqRunnerHtml, /Grand staff notation/);
    }
  });

  test('buildAdaptivePracticePlan can recommend grand-staff-middle-c-bridge when introduced', () => {
    const t0 = 1_700_000_000_000;
    const completed = [
      'lesson-middle-c',
      'lesson-lh-bass',
      'lesson-treble-clef',
      'lesson-bass-clef',
    ];
    const state = syncLessonIntroductions(createEmptyLearningState(), completed, t0);
    const plan = buildAdaptivePracticePlan(state, {
      nowMs: t0,
      sessionMinutes: 15,
      completedLessonIds: completed,
      preferredSkillId: 'grand-staff-middle-c-bridge',
    });

    assert.equal(plan.unavailableOverrideReason, undefined);
    assert.ok(plan.items.length >= 1);
    assert.equal(plan.items[0].skillId, 'grand-staff-middle-c-bridge');
    assert.ok(plan.items[0].generatorConfig);
    assert.equal(plan.items[0].generatorConfig!.generatorId, GRAND_STAFF_GENERATOR_ID);
    const generated = defaultExerciseRegistry.generate(plan.items[0].generatorConfig!);
    assert.equal(generated.ok, true);
    if (generated.ok) {
      assert.equal(generated.exercise.answerPayload.kind, 'grand-staff');
    }
  });
});
