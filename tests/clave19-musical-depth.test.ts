import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { CURRICULUM_MANIFEST } from '../src/data/curriculumManifest.ts';
import {
  CURATED_UNREHEARSED_REPERTOIRE_POOL,
  computeExcerptFingerprint,
  extractEligibleCustomRepertoireExcerpts,
  selectUnrehearsedSightReadingExcerpt,
} from '../src/data/unrehearsedSightReadingPool.ts';
import { validateCurriculumConsistency } from '../src/learning/curriculumConsistency.ts';
import {
  evaluateMelodyImitationAnswer,
  evaluateSightReadingPerformance,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import {
  AuralStageId,
  AuralTaskMode,
  ExerciseGeneratorConfig,
  GeneratedExercise,
} from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  createDefaultGeneratorConfig,
  melodyImitationGenerator,
  sightReadingExerciseGenerator,
} from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { getSkillCapability } from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG, normalizeSkillEvidence } from '../src/learning/skillCatalog.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import {
  STAGE_REQUIRED_TASK_FAMILIES,
  selectAdaptiveStageForSkill,
} from '../src/learning/stageProgression.ts';
import {
  exportProgressJson,
  importProgressJson,
  loadLearningState,
  saveLearningState,
} from '../src/storage/progressStore.ts';
import { NoteAttempt, Piece } from '../src/types/music.ts';

function generateOrFail(config: ExerciseGeneratorConfig | null): GeneratedExercise {
  assert.ok(config, 'Expected non-null ExerciseGeneratorConfig');
  const res = defaultExerciseRegistry.generate(config!, 1_700_000_000_000);
  if (!res.ok) {
    assert.fail(`Generator failed: ${res.errors.join('; ')}`);
  }
  const validation = validateGeneratedExercise(res.exercise);
  assert.equal(
    validation.valid,
    true,
    `Validator rejected ${res.exercise.id}: ${validation.errors.join('; ')}`
  );
  return res.exercise;
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeAttemptSummary(
  overrides: Partial<ExerciseAttemptSummary> = {}
): ExerciseAttemptSummary {
  return {
    id: overrides.id ?? `att-${Math.random().toString(36).slice(2, 9)}`,
    exerciseId: overrides.exerciseId ?? 'ex-1',
    fingerprint: overrides.fingerprint ?? `fp-${Math.random().toString(36).slice(2, 9)}`,
    generatorId: overrides.generatorId ?? 'melody-imitation-v1',
    generatorVersion: 1,
    seed: overrides.seed ?? 1,
    exerciseType: overrides.exerciseType ?? 'sound-to-note',
    targetSkillIds: overrides.targetSkillIds ?? ['melody-imitation-memory'],
    supportingSkillIds: overrides.supportingSkillIds ?? [],
    difficulty: overrides.difficulty ?? 4,
    correct: overrides.correct ?? true,
    accuracy: overrides.accuracy ?? 1,
    usedHint: overrides.usedHint ?? false,
    responseMs: overrides.responseMs ?? 1200,
    timingStability: overrides.timingStability ?? 0.9,
    errorCategories: overrides.errorCategories ?? [],
    timestampMs: overrides.timestampMs ?? 1_700_000_000_000,
    ...overrides,
  };
}

function makeSightReadingAttempts(
  exercise: GeneratedExercise,
  options: {
    startTs?: number;
    stepMs?: number;
    missIndices?: number[];
    earlyIndices?: number[];
    lateIndices?: number[];
  } = {}
): NoteAttempt[] {
  const startTs = options.startTs ?? 1_700_000_000_000;
  const stepMs = options.stepMs ?? 450;
  const misses = new Set(options.missIndices ?? []);
  const earlies = new Set(options.earlyIndices ?? []);
  const lates = new Set(options.lateIndices ?? []);

  return (exercise.expectedNotes ?? []).map((note, idx) => {
    const isMiss = misses.has(idx);
    const isEarly = earlies.has(idx);
    const isLate = lates.has(idx);
    const judgment = isMiss
      ? 'miss'
      : isEarly
        ? 'early'
        : isLate
          ? 'late'
          : 'perfect';
    return {
      noteId: note.id,
      expectedMidi: note.midi,
      playedMidi: isMiss ? null : note.midi,
      judgment,
      timingOffsetMs: isEarly ? -95 : isLate ? 95 : 8,
      timestamp: startTs + idx * stepMs,
    };
  });
}

describe('Clave 19 — Musical Content Depth: Aural Skills & Sight-Reading Transfer', () => {
  test('WP-19A: Aural Stages A–G resolve to distinct typed taskModes, channels, instructions, and payloads', () => {
    const expectedStages: Array<{
      stage: AuralStageId;
      exerciseType: 'sound-to-note' | 'melody-imitation';
      taskMode: AuralTaskMode;
      channel: 'recognition' | 'reproduction' | 'transcription' | 'creation';
      subPayloadKey:
        | 'stageATask'
        | 'stageCTask'
        | 'stageDTask'
        | 'stageEDictation'
        | 'stageGCreative'
        | null;
    }> = [
      {
        stage: 'A',
        exerciseType: 'sound-to-note',
        taskMode: 'pitch-register-contour',
        channel: 'recognition',
        subPayloadKey: 'stageATask',
      },
      {
        stage: 'B',
        exerciseType: 'melody-imitation',
        taskMode: 'echo-memory',
        channel: 'reproduction',
        subPayloadKey: null,
      },
      {
        stage: 'C',
        exerciseType: 'sound-to-note',
        taskMode: 'interval-tonal-center',
        channel: 'recognition',
        subPayloadKey: 'stageCTask',
      },
      {
        stage: 'D',
        exerciseType: 'sound-to-note',
        taskMode: 'chord-quality-recognition',
        channel: 'recognition',
        subPayloadKey: 'stageDTask',
      },
      {
        stage: 'D',
        exerciseType: 'sound-to-note',
        taskMode: 'bass-motion-recognition',
        channel: 'recognition',
        subPayloadKey: 'stageDTask',
      },
      {
        stage: 'E',
        exerciseType: 'sound-to-note',
        taskMode: 'melodic-dictation',
        channel: 'transcription',
        subPayloadKey: 'stageEDictation',
      },
      {
        stage: 'E',
        exerciseType: 'sound-to-note',
        taskMode: 'harmonic-dictation',
        channel: 'transcription',
        subPayloadKey: 'stageEDictation',
      },
      {
        stage: 'F',
        exerciseType: 'melody-imitation',
        taskMode: 'unfamiliar-ear-pickup',
        channel: 'reproduction',
        subPayloadKey: null,
      },
      {
        stage: 'G',
        exerciseType: 'melody-imitation',
        taskMode: 'harmonize-by-ear',
        channel: 'creation',
        subPayloadKey: 'stageGCreative',
      },
      {
        stage: 'G',
        exerciseType: 'melody-imitation',
        taskMode: 'improvise-by-ear',
        channel: 'creation',
        subPayloadKey: 'stageGCreative',
      },
    ];

    for (const spec of expectedStages) {
      const cfg = createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: spec.exerciseType,
        pedagogicalStage: spec.stage,
        auralTaskMode: spec.taskMode,
        difficulty: spec.stage === 'A' ? 1 : spec.stage === 'G' ? 6 : 4,
        seed: 101,
      });
      const ex = generateOrFail(cfg);
      assert.equal(ex.pedagogicalStage, spec.stage);
      assert.equal(ex.taskMode, spec.taskMode);
      assert.ok((ex.assessedDimensions?.length ?? 0) >= 1);
      assert.ok(ex.instructions.length > 20);
      assert.equal(ex.answerPayload.kind, 'melody-imitation');
      if (ex.answerPayload.kind === 'melody-imitation') {
        assert.equal(ex.answerPayload.auralStage, spec.stage);
        assert.equal(ex.answerPayload.taskMode, spec.taskMode);
        assert.equal(ex.answerPayload.evidenceChannel, spec.channel);
        assert.deepEqual(ex.answerPayload.targetSkillIds, ['melody-imitation-memory']);
        assert.ok(ex.answerPayload.expectedResponseStructure);
        if (spec.subPayloadKey) {
          assert.ok(
            ex.answerPayload[spec.subPayloadKey],
            `Expected ${spec.subPayloadKey} on Stage ${spec.stage} (${spec.taskMode})`
          );
        }
      }
    }
  });

  test('WP-19B Stage D: chord quality and bass motion are separately generated, answered, gated for inversions, and scored independently', () => {
    // 1. Chord quality with inversions disabled vs enabled
    const rootOnlyEx = generateOrFail({
      generatorId: melodyImitationGenerator.generatorId,
      exerciseType: 'sound-to-note',
      targetSkillIds: ['melody-imitation-memory'],
      difficulty: 4,
      seed: 14,
      constraints: {
        ...melodyImitationGenerator.defaultConstraints,
        auralStage: 'D',
        pedagogicalStage: 'D',
        auralTaskMode: 'chord-quality-recognition',
        allowInversions: false,
        auralResponseFormat: 'multiple-choice',
      },
    });
    assert.equal(rootOnlyEx.answerPayload.kind, 'melody-imitation');
    if (rootOnlyEx.answerPayload.kind === 'melody-imitation') {
      const taskD = rootOnlyEx.answerPayload.stageDTask!;
      assert.equal(taskD.subFamily, 'chord-quality');
      assert.equal(taskD.inversionsTested, false);
      assert.equal(taskD.inversion, 0);

      const ok = evaluateMelodyImitationAnswer(rootOnlyEx, {
        selectedOptionId: taskD.expectedOptionId,
        responseMs: 900,
      });
      assert.equal(ok.correct, true);
      assert.equal(ok.chordQualityCorrect, true);
      assert.equal(ok.inversionCorrect, undefined);
      assert.equal(ok.dimensionResults?.some((d) => d.dimension === 'chord-quality' && d.passed), true);

      const wrong = evaluateMelodyImitationAnswer(rootOnlyEx, {
        selectedOptionId: taskD.options.find((o) => o.id !== taskD.expectedOptionId)!.id,
      });
      assert.equal(wrong.correct, false);
      assert.equal(wrong.chordQualityCorrect, false);
    }

    // With allowInversions: true and seed producing an inversion, test keyboard-construct quality-right / inversion-wrong split
    let invertedEx: GeneratedExercise | null = null;
    for (let s = 1; s <= 12; s++) {
      const candidate = generateOrFail({
        generatorId: melodyImitationGenerator.generatorId,
        exerciseType: 'sound-to-note',
        targetSkillIds: ['melody-imitation-memory'],
        difficulty: 5,
        seed: s,
        constraints: {
          ...melodyImitationGenerator.defaultConstraints,
          auralStage: 'D',
          pedagogicalStage: 'D',
          auralTaskMode: 'chord-quality-recognition',
          allowInversions: true,
          auralResponseFormat: 'keyboard-construct',
        },
      });
      if (
        candidate.answerPayload.kind === 'melody-imitation' &&
        candidate.answerPayload.stageDTask?.inversionsTested &&
        (candidate.answerPayload.stageDTask.inversion ?? 0) > 0
      ) {
        invertedEx = candidate;
        break;
      }
    }
    assert.ok(invertedEx, 'Expected an inverted chord task when allowInversions is enabled');
    if (invertedEx && invertedEx.answerPayload.kind === 'melody-imitation') {
      const taskD = invertedEx.answerPayload.stageDTask!;
      const targetMidis = [...(taskD.chordMidis ?? [])].sort((a, b) => a - b);
      // Play exact inverted voicing -> quality AND inversion pass
      const invPass = evaluateMelodyImitationAnswer(invertedEx, {
        playedChordMidis: targetMidis,
      });
      assert.equal(invPass.correct, true);
      assert.equal(invPass.chordQualityCorrect, true);
      assert.equal(invPass.inversionCorrect, true);

      // Put original middle pitch below bass pitch (same pitch classes, wrong bass note) -> quality passes, inversion fails!
      const wrongBassMidis = [targetMidis[1] - 12, targetMidis[0], targetMidis[2]];
      const invFail = evaluateMelodyImitationAnswer(invertedEx, {
        playedChordMidis: wrongBassMidis,
      });
      assert.equal(invFail.correct, false);
      assert.equal(invFail.chordQualityCorrect, true);
      assert.equal(invFail.inversionCorrect, false);
      assert.equal(
        invFail.dimensionResults?.find((d) => d.dimension === 'chord-inversion')?.passed,
        false
      );
    }

    // 2. Bass-motion recognition task (independent dimension from chord quality)
    const bassEx = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: 'sound-to-note',
        pedagogicalStage: 'D',
        auralTaskMode: 'bass-motion-recognition',
        difficulty: 4,
        seed: 31,
      })
    );
    assert.equal(bassEx.answerPayload.kind, 'melody-imitation');
    if (bassEx.answerPayload.kind === 'melody-imitation') {
      const taskD = bassEx.answerPayload.stageDTask!;
      assert.equal(taskD.subFamily, 'bass-motion');
      assert.ok((taskD.bassSequenceMidis?.length ?? 0) >= 2);
      const bassOk = evaluateMelodyImitationAnswer(bassEx, {
        selectedOptionId: taskD.expectedOptionId,
      });
      assert.equal(bassOk.correct, true);
      assert.equal(bassOk.bassMovementCorrect, true);
      assert.equal(bassOk.chordQualityCorrect, undefined);
      assert.equal(bassOk.dimensionResults?.[0].dimension, 'bass-movement');

      // Keyboard-construct evaluation on bass sequence
      const kbBassOk = evaluateMelodyImitationAnswer(bassEx, {
        playedMidis: taskD.bassSequenceMidis!,
      });
      assert.equal(kbBassOk.correct, true);
      assert.equal(kbBassOk.bassMovementCorrect, true);
    }
  });

  test('WP-19B Stage E: melodic dictation hides answer before submit, enforces constructed entry, and scores pitch vs rhythm separately', () => {
    const cfg = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      exerciseType: 'sound-to-note',
      pedagogicalStage: 'E',
      auralTaskMode: 'melodic-dictation',
      difficulty: 4,
      seed: 42,
    });
    const ex = generateOrFail(cfg);
    assert.equal(ex.hintText, undefined);
    assert.equal(ex.answerPayload.kind, 'melody-imitation');
    if (ex.answerPayload.kind !== 'melody-imitation') return;

    assert.equal(ex.answerPayload.revealBeforeSubmit, false);
    assert.equal(ex.answerPayload.stageEDictation?.subFamily, 'melodic-dictation');
    assert.equal(ex.answerPayload.stageEDictation?.revealBeforeSubmit, false);

    // Prewritten MC selection MUST NOT satisfy dictation
    if (ex.answerPayload.expectedChoiceId) {
      const mcAttempt = evaluateMelodyImitationAnswer(ex, {
        selectedChoiceId: ex.answerPayload.expectedChoiceId,
      });
      assert.equal(mcAttempt.completed, false);
      assert.equal(mcAttempt.correct, false);
      assert.ok(mcAttempt.invalidationReason);
    }

    const events = ex.answerPayload.stageEDictation!.melodicEvents!;
    // Correct pitches + wrong rhythm -> pitch dimension passes, rhythm dimension fails
    const pitchOnlyRight = evaluateMelodyImitationAnswer(ex, {
      transcribedEvents: events.map((ev) => ({
        pitchName: ev.noteName,
        durationBeats: ev.durationBeats === 1 ? 2 : 1,
      })),
    });
    assert.equal(pitchOnlyRight.completed, true);
    assert.equal(pitchOnlyRight.correct, false);
    assert.equal(pitchOnlyRight.pitchScore, 1);
    assert.equal(pitchOnlyRight.rhythmScore, 0);
    assert.equal(
      pitchOnlyRight.dimensionResults?.find((d) => d.dimension === 'dictation-pitch')?.passed,
      true
    );
    assert.equal(
      pitchOnlyRight.dimensionResults?.find((d) => d.dimension === 'dictation-rhythm')?.passed,
      false
    );

    // Full pitch + rhythm match passes cleanly
    const fullDictationPass = evaluateMelodyImitationAnswer(ex, {
      transcribedEvents: events.map((ev) => ({
        pitchName: ev.noteName,
        durationBeats: ev.durationBeats,
      })),
    });
    assert.equal(fullDictationPass.completed, true);
    assert.equal(fullDictationPass.correct, true);
    assert.equal(fullDictationPass.accuracy, 1);

    // Pitch-only remediation focus ignores duration mismatch
    const pitchFocusEx = generateOrFail({
      ...cfg!,
      seed: 43,
      constraints: {
        ...cfg!.constraints,
        dictationFocus: 'pitch-only',
      },
    });
    if (pitchFocusEx.answerPayload.kind === 'melody-imitation') {
      const evs = pitchFocusEx.answerPayload.stageEDictation!.melodicEvents!;
      const remPitchPass = evaluateMelodyImitationAnswer(pitchFocusEx, {
        transcribedEvents: evs.map((ev) => ({
          pitchName: ev.noteName,
          durationBeats: ev.durationBeats === 1 ? 2 : 1,
        })),
      });
      assert.equal(remPitchPass.correct, true);
      assert.equal(
        remPitchPass.dimensionResults?.find((d) => d.dimension === 'dictation-pitch')?.required,
        true
      );
      assert.equal(
        remPitchPass.dimensionResults?.find((d) => d.dimension === 'dictation-rhythm')?.required,
        false
      );
    }
  });

  test('WP-19B Stage E: harmonic dictation evaluates bass, root, quality, and Roman numeral independently with partial credit', () => {
    const ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: 'sound-to-note',
        pedagogicalStage: 'E',
        auralTaskMode: 'harmonic-dictation',
        difficulty: 5,
        seed: 55,
      })
    );
    assert.equal(ex.answerPayload.kind, 'melody-imitation');
    if (ex.answerPayload.kind !== 'melody-imitation') return;
    const hEvents = ex.answerPayload.stageEDictation?.harmonicEvents ?? [];
    assert.ok(hEvents.length >= 3);

    // Exact constructed answer across all 4 dimensions passes 100%
    const fullPass = evaluateMelodyImitationAnswer(ex, {
      harmonicAnswers: hEvents.map((ev) => ({
        eventIndex: ev.eventIndex,
        bassNoteName: ev.bassNoteName,
        rootLabel: ev.rootLabel,
        quality: ev.quality,
        romanNumeral: ev.romanNumeral,
      })),
    });
    assert.equal(fullPass.completed, true);
    assert.equal(fullPass.correct, true);
    assert.equal(fullPass.accuracy, 1);
    assert.equal(fullPass.dimensionResults?.length, 4);
    assert.equal(fullPass.dimensionResults?.every((d) => d.passed), true);

    // Partial-credit answer: right bass & root, wrong Roman numeral on event 0
    const partial = evaluateMelodyImitationAnswer(ex, {
      harmonicAnswers: hEvents.map((ev, idx) => ({
        eventIndex: ev.eventIndex,
        bassNoteName: ev.bassNoteName,
        rootLabel: ev.rootLabel,
        quality: ev.quality,
        romanNumeral: idx === 0 ? 'vii°' : ev.romanNumeral,
      })),
    });
    assert.equal(partial.completed, true);
    assert.equal(partial.correct, false);
    assert.ok(partial.accuracy > 0.7 && partial.accuracy < 1);
    assert.equal(
      partial.dimensionResults?.find((d) => d.dimension === 'harmonic-bass')?.passed,
      true
    );
    assert.equal(
      partial.dimensionResults?.find((d) => d.dimension === 'harmonic-roman')?.passed,
      false
    );
  });

  test('WP-19C Stage G: harmonize-by-ear accepts multiple valid answers and rejects clashes without artistic scoring', () => {
    const ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: 'melody-imitation',
        pedagogicalStage: 'G',
        auralTaskMode: 'harmonize-by-ear',
        difficulty: 6,
        seed: 70,
      })
    );
    assert.equal(ex.answerPayload.kind, 'melody-imitation');
    if (ex.answerPayload.kind !== 'melody-imitation') return;
    const gTask = ex.answerPayload.stageGCreative!;
    assert.equal(gTask.subFamily, 'harmonize-by-ear');

    const validOpts = (gTask.harmonizationOptions ?? []).filter((o) => o.isValid);
    const invalidOpts = (gTask.harmonizationOptions ?? []).filter((o) => !o.isValid);
    assert.ok(validOpts.length >= 2, 'Expected at least 2 valid harmonization options');
    assert.ok(invalidOpts.length >= 1, 'Expected at least 1 invalid/clashing option');

    // Both valid progression options must be accepted
    for (const opt of validOpts) {
      const res = evaluateMelodyImitationAnswer(ex, { selectedHarmonizationId: opt.id });
      assert.equal(res.correct, true, `Expected valid option ${opt.label} to pass`);
      assert.equal(res.creativeResolutionAccepted, true);
      assert.equal(
        res.dimensionResults?.some((d) => d.dimension.includes('artistic') || d.dimension.includes('originality')),
        false
      );
    }

    // Clashing progression is rejected
    const clashRes = evaluateMelodyImitationAnswer(ex, {
      selectedHarmonizationId: invalidOpts[0].id,
    });
    assert.equal(clashRes.correct, false);
    assert.equal(clashRes.creativeResolutionAccepted, false);

    // Keyboard-constructed alternative chords containing each bar's downbeat melody tone + key diatonic tones + tonic ending
    const scaleArr = gTask.allowedScalePitchClasses;
    const barCount = gTask.backingChords.length;
    const playedChords = Array.from({ length: barCount }, (_, b) => {
      const melPc = ((gTask.promptMelodyMidis[b * 2] ?? gTask.promptMelodyMidis[0]) % 12 + 12) % 12;
      const otherScalePc = scaleArr.find((pc) => pc !== melPc && pc !== gTask.tonicPitchClass) ?? scaleArr[0];
      const finalOrThirdPc = b === barCount - 1 ? gTask.tonicPitchClass : scaleArr[2];
      const set = Array.from(new Set([melPc, otherScalePc, finalOrThirdPc]));
      while (set.length < 3) {
        const extra = scaleArr.find((pc) => !set.includes(pc));
        if (extra === undefined) break;
        set.push(extra);
      }
      return { measureIndex: b, chordPitchClasses: set };
    });
    const kbValid = evaluateMelodyImitationAnswer(ex, {
      harmonizationChordsPlayed: playedChords,
    });
    assert.equal(kbValid.correct, true);
  });

  test('WP-19C Stage G: improvise-by-ear evaluates constrained musical rubric deterministically (non-template valid phrases pass, out-of-key/unresolved fail)', () => {
    const ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'melody-imitation-memory',
        exerciseType: 'melody-imitation',
        pedagogicalStage: 'G',
        auralTaskMode: 'improvise-by-ear',
        difficulty: 6,
        seed: 75,
      })
    );
    assert.equal(ex.answerPayload.kind, 'melody-imitation');
    if (ex.answerPayload.kind !== 'melody-imitation') return;
    const gTask = ex.answerPayload.stageGCreative!;
    assert.equal(gTask.subFamily, 'improvise-by-ear');
    const rubric = gTask.improvisationConstraints!;

    // Build a novel original phrase (differing from ex.answerPayload.expectedMidis) in key & resolving on tonic
    const tonicPc = gTask.tonicPitchClass;
    const scaleMidis = gTask.allowedScalePitchClasses.map((pc) => 60 + pc);
    const tonicMidi = scaleMidis.find((m) => m % 12 === tonicPc) ?? 60;
    const originalPhrase = [
      scaleMidis[2] ?? tonicMidi + 4,
      scaleMidis[1] ?? tonicMidi + 2,
      scaleMidis[4] ?? tonicMidi + 7,
      scaleMidis[2] ?? tonicMidi + 4,
      tonicMidi,
    ];
    assert.notDeepEqual(originalPhrase, ex.answerPayload.expectedMidis);

    const validImprov = evaluateMelodyImitationAnswer(ex, { playedMidis: originalPhrase });
    assert.equal(validImprov.completed, true);
    assert.equal(validImprov.correct, true);
    assert.equal(validImprov.creativeResolutionAccepted, true);
    assert.ok((validImprov.constraintChecks?.length ?? 0) >= 4);
    assert.equal(validImprov.constraintChecks?.every((c) => c.passed), true);

    // Out-of-key + non-resolving ending violates scale-membership & tonal-resolution constraints
    const nonScalePc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find(
      (pc) => !gTask.allowedScalePitchClasses.includes(pc) && !rubric.requiredEndPitchClasses.includes(pc)
    )!;
    const nonScaleMidi = 60 + nonScalePc;
    const invalidImprov = evaluateMelodyImitationAnswer(ex, {
      playedMidis: [nonScaleMidi, nonScaleMidi + 1, nonScaleMidi, nonScaleMidi + 1, nonScaleMidi],
    });
    assert.equal(invalidImprov.completed, true);
    assert.equal(invalidImprov.correct, false);
    assert.equal(
      invalidImprov.dimensionResults?.find((d) => d.dimension === 'scale-membership')?.passed,
      false
    );
    assert.equal(
      invalidImprov.dimensionResults?.find((d) => d.dimension === 'tonal-resolution')?.passed,
      false
    );
  });

  test('WP-19D Sight-Reading Stage 5: evaluates continuity and slip recovery separately from Stage 6 repertoire novelty', () => {
    const stage5Ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 5,
        difficulty: 4,
        seed: 500,
      })
    );
    assert.equal(stage5Ex.pedagogicalStage, 5);
    assert.equal(stage5Ex.stimulusSourceCategory, 'unfamiliar-generated');
    assert.equal(stage5Ex.answerPayload.kind, 'sight-reading');
    if (stage5Ex.answerPayload.kind === 'sight-reading') {
      assert.equal(stage5Ex.answerPayload.curriculumStage, 5);
      assert.equal(stage5Ex.answerPayload.transferKind, 'unfamiliar-pattern');
      assert.equal(stage5Ex.answerPayload.stimulusSource, 'generated');
    }

    // One missed note in the middle followed immediately by steady recovery timestamps
    const attemptsWithSlipAndRecovery = makeSightReadingAttempts(stage5Ex, {
      stepMs: 420,
      missIndices: [1],
    });
    const outcome = evaluateSightReadingPerformance({
      exercise: stage5Ex,
      attempts: attemptsWithSlipAndRecovery,
      maxStreak: 6,
      durationSec: 6,
    });
    assert.equal(outcome.recoveredAfterErrorCount >= 1, true);
    assert.ok(outcome.continuityScore >= 0.7);
    assert.equal(
      outcome.dimensionResults?.find((d) => d.dimension === 'slip-recovery')?.passed,
      true
    );
    assert.equal(
      outcome.dimensionResults?.some((d) => d.dimension === 'repertoire-transfer'),
      false
    );
  });

  test('WP-19D Sight-Reading Stage 6: selects curated/custom unrehearsed repertoire, rejects previously seen excerpts, isolates first attempt, and separates generated fallback', () => {
    assert.ok(CURATED_UNREHEARSED_REPERTOIRE_POOL.length >= 6);

    // 1. Fresh unseen selection from curated pool
    const stage6Ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 5,
        seed: 601,
      })
    );
    assert.equal(stage6Ex.answerPayload.kind, 'sight-reading');
    if (stage6Ex.answerPayload.kind !== 'sight-reading') return;
    assert.equal(stage6Ex.answerPayload.stimulusSource, 'repertoire');
    assert.equal(stage6Ex.answerPayload.stimulusSourceCategory, 'unfamiliar-repertoire');
    assert.equal(stage6Ex.answerPayload.transferKind, 'unrehearsed-repertoire');
    assert.equal(stage6Ex.answerPayload.hiddenBeforeStart, true);
    assert.equal(stage6Ex.answerPayload.hintsDisabled, true);
    assert.equal(stage6Ex.answerPayload.noveltyCheckPassed, true);
    assert.equal(stage6Ex.answerPayload.isFirstAttempt, true);
    assert.ok(stage6Ex.answerPayload.repertoireSourceMeta?.sourceTitle);
    assert.ok(stage6Ex.answerPayload.repertoireSourceMeta?.rightsStatus);

    const firstId = stage6Ex.answerPayload.stimulusId!;
    const firstFp = stage6Ex.answerPayload.repertoireSourceMeta!.excerptFingerprint;

    // 2. Previously seen stimulusId / fingerprint MUST NOT be selected again as unrehearsed
    const nextStage6Ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 5,
        seed: 601,
        seenStimulusIds: [firstId, firstFp],
      })
    );
    assert.equal(nextStage6Ex.answerPayload.kind, 'sight-reading');
    if (nextStage6Ex.answerPayload.kind === 'sight-reading') {
      assert.notEqual(nextStage6Ex.answerPayload.stimulusId, firstId);
      assert.equal(nextStage6Ex.answerPayload.stimulusSourceCategory, 'unfamiliar-repertoire');
    }

    // 3. Exhausting ALL curated repertoire IDs falls back transparently to Generated Unfamiliar-Pattern Reading
    const allCuratedIds = CURATED_UNREHEARSED_REPERTOIRE_POOL.flatMap((e) => [
      e.stimulusId,
      e.meta.excerptFingerprint,
    ]);
    const fallbackEx = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 5,
        seed: 602,
        seenStimulusIds: allCuratedIds,
      })
    );
    assert.match(fallbackEx.title, /Generated Unfamiliar-Pattern Reading/);
    assert.equal(fallbackEx.stimulusSource, 'generated');
    assert.equal(fallbackEx.stimulusSourceCategory, 'unfamiliar-generated');
    assert.equal(fallbackEx.answerPayload.kind, 'sight-reading');
    if (fallbackEx.answerPayload.kind === 'sight-reading') {
      assert.equal(fallbackEx.answerPayload.stimulusSource, 'generated');
      assert.equal(fallbackEx.answerPayload.stimulusSourceCategory, 'unfamiliar-generated');
      assert.equal(fallbackEx.answerPayload.transferKind, 'unfamiliar-pattern');
      assert.match(
        fallbackEx.answerPayload.unfamiliarContextReason ?? '',
        /Not Unrehearsed Repertoire/
      );
    }

    // 4. Custom user piece extraction excludes BUILTIN_REPERTOIRE and succeeds when curated pool is seen
    const customPiece: Piece = {
      id: 'user-minuet-study',
      title: 'User Imported Minuet Sketch',
      composer: 'Learner Import',
      category: 'custom',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 72,
      defaultHand: 'both',
      totalBeats: 8,
      description: 'Personal import',
      notes: [
        { id: 'u1', midi: 48, startBeat: 0, durationBeats: 2, hand: 'left' },
        { id: 'u2', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
        { id: 'u3', midi: 62, startBeat: 1, durationBeats: 1, hand: 'right' },
        { id: 'u4', midi: 64, startBeat: 2, durationBeats: 2, hand: 'right' },
        { id: 'u5', midi: 55, startBeat: 4, durationBeats: 4, hand: 'left' },
        { id: 'u6', midi: 60, startBeat: 4, durationBeats: 4, hand: 'right' },
      ],
    };
    const extracted = extractEligibleCustomRepertoireExcerpts([
      BUILTIN_REPERTOIRE[0],
      customPiece,
    ]);
    assert.equal(extracted.length, 1);
    assert.equal(extracted[0].meta.rightsStatus, 'user-supplied');

    const userStage6Ex = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 5,
        seed: 603,
        seenStimulusIds: allCuratedIds,
        customRepertoirePieces: [customPiece],
      })
    );
    assert.equal(userStage6Ex.stimulusSource, 'repertoire');
    assert.equal(userStage6Ex.stimulusSourceCategory, 'unfamiliar-repertoire');
    if (userStage6Ex.answerPayload.kind === 'sight-reading') {
      assert.equal(userStage6Ex.answerPayload.repertoireSourceMeta?.rightsStatus, 'user-supplied');
    }

    // 5. Using a hint OR repeat attempt invalidates first-attempt repertoire transfer
    const cleanAttempts = makeSightReadingAttempts(stage6Ex, { stepMs: 420 });
    const hintedOutcome = evaluateSightReadingPerformance({
      exercise: stage6Ex,
      attempts: cleanAttempts,
      maxStreak: cleanAttempts.length,
      durationSec: 8,
      usedHint: true,
    });
    assert.ok(hintedOutcome.invalidationReason);
    assert.equal(hintedOutcome.transferEvidence?.verified, false);

    // Explicitly check novelty helper rejects re-selecting when seen by fingerprint
    const fp = computeExcerptFingerprint(customPiece.notes, extracted[0].meta.sourceId);
    assert.equal(fp, extracted[0].meta.excerptFingerprint);
    const blockedSel = selectUnrehearsedSightReadingExcerpt({
      seenStimulusIds: [...allCuratedIds, fp],
      customPieces: [customPiece],
      seed: 1,
    });
    assert.equal(blockedSel.excerpt, null);
    assert.equal(blockedSel.stimulusSourceCategory, 'unfamiliar-generated');
    assert.equal(blockedSel.noveltyCheckPassed, false);
  });

  test('WP-19E Transfer, multi-family mastery gating, and end-to-end adaptive progression hold Stages D/E/G until required families complete', () => {
    const t0 = 1_700_000_000_000;
    let state = syncLessonIntroductions(
      createEmptyLearningState(),
      ['lesson-middle-c', 'lesson-treble-clef'],
      t0
    );

    // Pre-complete Stages A, B, C cleanly across two sessions + delayed review to enter Stage D cleanly
    const priorStages: Array<{
      stage: 'A' | 'B' | 'C';
      taskMode: AuralTaskMode;
      exType: 'sound-to-note' | 'melody-imitation';
    }> = [
      { stage: 'A', taskMode: 'pitch-register-contour', exType: 'sound-to-note' },
      { stage: 'B', taskMode: 'echo-memory', exType: 'melody-imitation' },
      { stage: 'C', taskMode: 'interval-tonal-center', exType: 'sound-to-note' },
    ];
    let cursorTs = t0;
    for (const s of priorStages) {
      for (let i = 0; i < 3; i++) {
        cursorTs += DAY_MS;
        state = recordExerciseAttempt(
          state,
          makeAttemptSummary({
            id: `pre-${s.stage}-${i}`,
            exerciseType: s.exType,
            pedagogicalStage: s.stage,
            taskMode: s.taskMode,
            timestampMs: cursorTs,
          })
        );
      }
    }

    // Verify adaptive progression now recommends Stage D
    const selD0 = selectAdaptiveStageForSkill({
      skillId: 'melody-imitation-memory',
      evidence: state.skillEvidence['melody-imitation-memory'],
      reviewState: state.reviewStates['melody-imitation-memory'],
      attemptSummaries: state.attemptSummaries,
      evidenceMap: state.skillEvidence,
      nowMs: cursorTs + DAY_MS,
    });
    assert.ok(selD0);
    assert.equal(selD0.selectedStage, 'D');
    assert.deepEqual(STAGE_REQUIRED_TASK_FAMILIES.D, [
      'chord-quality-recognition',
      'bass-motion-recognition',
    ]);

    // Complete 3 clean attempts of ONLY chord-quality-recognition (even across 3 days) -> MUST stay on Stage D and recommend bass-motion-recognition!
    for (let i = 0; i < 3; i++) {
      cursorTs += DAY_MS;
      const exD = generateOrFail(
        createDefaultGeneratorConfig({
          skillId: 'melody-imitation-memory',
          exerciseType: 'sound-to-note',
          pedagogicalStage: 'D',
          auralTaskMode: 'chord-quality-recognition',
          difficulty: 4,
          seed: 300 + i,
        })
      );
      if (exD.answerPayload.kind === 'melody-imitation') {
        const evalRes = evaluateMelodyImitationAnswer(exD, {
          selectedOptionId: exD.answerPayload.stageDTask!.expectedOptionId,
        });
        assert.equal(evalRes.correct, true);
        state = recordExerciseAttempt(
          state,
          makeAttemptSummary({
            id: `stageD-cq-${i}`,
            exerciseId: exD.id,
            fingerprint: exD.fingerprint,
            pedagogicalStage: 'D',
            taskMode: 'chord-quality-recognition',
            stimulusId: exD.stimulusId,
            stimulusSource: exD.stimulusSource,
            assessedDimensions: exD.assessedDimensions,
            dimensionResults: evalRes.dimensionResults,
            timestampMs: cursorTs,
          })
        );
      }
    }

    const selDAfterCq = selectAdaptiveStageForSkill({
      skillId: 'melody-imitation-memory',
      evidence: state.skillEvidence['melody-imitation-memory'],
      reviewState: state.reviewStates['melody-imitation-memory'],
      attemptSummaries: state.attemptSummaries,
      evidenceMap: state.skillEvidence,
      nowMs: cursorTs + DAY_MS,
    });
    assert.ok(selDAfterCq);
    assert.equal(
      selDAfterCq.selectedStage,
      'D',
      'Stage D must NOT advance to E while bass-motion-recognition is missing'
    );
    assert.equal(selDAfterCq.recommendedTaskMode, 'bass-motion-recognition');
    assert.deepEqual(selDAfterCq.missingTaskFamilies, ['bass-motion-recognition']);

    // Now build adaptive plan — confirm adaptive route recommends Stage D + bass-motion-recognition!
    const planD = buildAdaptivePracticePlan(state, {
      nowMs: cursorTs + DAY_MS,
      sessionMinutes: 15,
      preferredSkillId: 'melody-imitation-memory',
    });
    const planItemD = planD.items.find((it) => it.skillId === 'melody-imitation-memory');
    assert.ok(planItemD);
    assert.equal(planItemD?.pedagogicalStage, 'D');
    assert.equal(planItemD?.recommendedTaskMode, 'bass-motion-recognition');
    assert.ok(planItemD?.generatorConfig);
    const planGeneratedD = generateOrFail(planItemD!.generatorConfig);
    assert.equal(planGeneratedD.taskMode, 'bass-motion-recognition');

    // Complete bass-motion-recognition -> unlocks Stage E!
    cursorTs += DAY_MS;
    state = recordExerciseAttempt(
      state,
      makeAttemptSummary({
        id: 'stageD-bm-0',
        pedagogicalStage: 'D',
        taskMode: 'bass-motion-recognition',
        timestampMs: cursorTs,
      })
    );
    const selE = selectAdaptiveStageForSkill({
      skillId: 'melody-imitation-memory',
      evidence: state.skillEvidence['melody-imitation-memory'],
      reviewState: state.reviewStates['melody-imitation-memory'],
      attemptSummaries: state.attemptSummaries,
      evidenceMap: state.skillEvidence,
      nowMs: cursorTs + DAY_MS,
    });
    assert.ok(selE);
    assert.equal(selE.selectedStage, 'E');
    assert.equal(selE.recommendedTaskMode, 'melodic-dictation');

    // Verify duplicate Stage 6 repertoire stimulusId does NOT double-count transferCount
    const srEx = generateOrFail(
      createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 5,
        seed: 700,
      })
    );
    const stimId = srEx.stimulusId!;
    const fp1 = `${srEx.fingerprint}-1`;
    const fp2 = `${srEx.fingerprint}-2`;
    let srState = createEmptyLearningState();
    srState = recordExerciseAttempt(
      srState,
      makeAttemptSummary({
        id: 'sr-t-1',
        exerciseType: 'simple-sight-reading',
        generatorId: sightReadingExerciseGenerator.generatorId,
        targetSkillIds: ['sight-reading-elementary'],
        pedagogicalStage: 6,
        fingerprint: fp1,
        stimulusId: stimId,
        stimulusSource: 'repertoire',
        stimulusSourceCategory: 'unfamiliar-repertoire',
        isFirstAttempt: true,
        isTransferAttempt: true,
        unfamiliarContext: true,
        transferEvidence: {
          isTransferAttempt: true,
          unfamiliarContext: true,
          transferKind: 'unrehearsed-repertoire',
          stimulusSourceCategory: 'unfamiliar-repertoire',
          verified: true,
          eligibleSkillIds: ['sight-reading-elementary'],
        },
        timestampMs: t0 + DAY_MS,
      })
    );
    // Repeat attempt on same repertoire stimulusId (subsequent practice attempt)
    srState = recordExerciseAttempt(
      srState,
      makeAttemptSummary({
        id: 'sr-t-2',
        exerciseType: 'simple-sight-reading',
        generatorId: sightReadingExerciseGenerator.generatorId,
        targetSkillIds: ['sight-reading-elementary'],
        pedagogicalStage: 6,
        fingerprint: fp2,
        stimulusId: stimId,
        stimulusSource: 'repertoire',
        stimulusSourceCategory: 'unfamiliar-repertoire',
        isFirstAttempt: false,
        isTransferAttempt: true,
        unfamiliarContext: true,
        transferEvidence: {
          isTransferAttempt: true,
          unfamiliarContext: true,
          transferKind: 'unrehearsed-repertoire',
          stimulusSourceCategory: 'unfamiliar-repertoire',
          verified: true,
          eligibleSkillIds: ['sight-reading-elementary'],
        },
        timestampMs: t0 + 2 * DAY_MS,
      })
    );
    assert.equal(
      srState.skillEvidence['sight-reading-elementary'].transferCount,
      1,
      'Repeat attempt on identical repertoire stimulusId must not double-count transferCount'
    );
  });

  test('WP-19E & WP-19F Persistence: Clave 19 metadata survives reload & backup round-trip and legacy backups remain compatible', () => {
    const prevStorage = (globalThis as unknown as { localStorage?: Storage }).localStorage;
    const memStorage = createMemoryStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = memStorage;

    try {
      let state = createEmptyLearningState();
      state = recordExerciseAttempt(
        state,
        makeAttemptSummary({
          id: 'persist-1',
          pedagogicalStage: 'E',
          pedagogicalStageLabel: 'Stage E: Melodic & Harmonic Dictation',
          taskMode: 'harmonic-dictation',
          stimulusId: 'aural-E-harmonic-dictation-c-major-9',
          stimulusSource: 'generated',
          stimulusSourceCategory: 'unfamiliar-generated',
          unfamiliarContextReason: 'Constructed harmonic dictation',
          isFirstAttempt: true,
          assessedDimensions: ['harmonic-bass', 'harmonic-root'],
          dimensionResults: [
            { dimension: 'harmonic-bass', label: 'Bass Line Pitch', passed: true, score: 1, required: true },
            { dimension: 'harmonic-root', label: 'Chord Roots', passed: false, score: 0.5, required: true },
          ],
          timestampMs: 1_700_100_000_000,
        })
      );

      saveLearningState(state);
      const reloaded = loadLearningState();
      assert.equal(reloaded.attemptSummaries[0].taskMode, 'harmonic-dictation');
      assert.equal(
        reloaded.attemptSummaries[0].stimulusId,
        'aural-E-harmonic-dictation-c-major-9'
      );
      assert.equal(reloaded.attemptSummaries[0].dimensionResults?.length, 2);
      assert.equal(
        reloaded.skillEvidence['melody-imitation-memory'].completedTaskModes?.includes('harmonic-dictation'),
        true
      );
      assert.equal(
        reloaded.skillEvidence['melody-imitation-memory'].dimensionAccuracy?.['harmonic-bass']?.attempts,
        1
      );

      const exported = exportProgressJson();
      memStorage.clear();
      const imported = importProgressJson(exported);
      assert.equal(imported.learningState.attemptSummaries[0].taskMode, 'harmonic-dictation');
      const afterRoundTrip = loadLearningState();
      assert.equal(afterRoundTrip.attemptSummaries[0].taskMode, 'harmonic-dictation');
      assert.equal(afterRoundTrip.attemptSummaries[0].dimensionResults?.[1].passed, false);

      // Legacy backup without Clave 19 fields must still import cleanly
      memStorage.clear();
      const legacyPayload = JSON.stringify({
        version: 2,
        sessions: [],
        customPieces: [],
        completedLessons: ['lesson-treble-clef'],
        learningState: {
          catalogVersion: 1,
          skillEvidence: {
            'treble-clef-lines-spaces': {
              skillId: 'treble-clef-lines-spaces',
              estimatedStatus: 'fluent',
              attempts: 12,
              correctAttempts: 11,
              introducedAt: 1_690_000_000_000,
              lastPracticedAt: 1_695_000_000_000,
            },
          },
          attemptSummaries: [
            {
              id: 'legacy-att-1',
              exerciseId: 'legacy-ex',
              fingerprint: 'legacy-fp',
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
              responseMs: 800,
              timingStability: 0.9,
              errorCategories: [],
              timestampMs: 1_695_000_000_000,
            },
          ],
          reviewStates: {},
          recentFingerprints: [],
        },
      });
      const legacyRes = importProgressJson(legacyPayload);
      assert.deepEqual(legacyRes.completedLessons, ['lesson-treble-clef']);
      const normalizedLegacy = normalizeLearningState(JSON.parse(legacyPayload).learningState);
      assert.equal(normalizedLegacy.attemptSummaries.length, 1);
      assert.equal(normalizedLegacy.attemptSummaries[0].taskMode, undefined);
      const normEv = normalizeSkillEvidence({ skillId: 'treble-clef-lines-spaces', attempts: 4 });
      assert.equal(normEv?.completedTaskModes, undefined);
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
      } else {
        (globalThis as unknown as { localStorage: Storage }).localStorage = prevStorage;
      }
    }
  });

  test('WP-19F Regression: 61 lessons, 12 levels, 5 domains, 6 pathways, 26 skills, 17 repertoire items, and pedaling-syncopated-legato gating preserved', () => {
    const consistency = validateCurriculumConsistency();
    assert.equal(consistency.valid, true, consistency.errors.join('; '));
    assert.equal(CURRICULUM_MANIFEST.length, 61);
    assert.equal(new Set(CURRICULUM_MANIFEST.map((s) => s.levelId)).size, 12);
    assert.equal(new Set(CURRICULUM_MANIFEST.flatMap((s) => s.domains)).size, 5);
    assert.equal(consistency.summary.pathwayCount, 6);
    assert.equal(SKILL_CATALOG.length, 26);
    assert.equal(BUILTIN_REPERTOIRE.length, 17);
    assert.equal(getSkillCapability('pedaling-syncopated-legato')?.capabilityState, 'planned');
  });
});
