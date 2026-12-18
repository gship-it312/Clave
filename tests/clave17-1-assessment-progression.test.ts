import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { CURRICULUM_MANIFEST } from '../src/data/curriculumManifest.ts';
import { createActiveSustainInputRegistry } from '../src/learning/activeNoteInput.ts';
import { validateCurriculumConsistency } from '../src/learning/curriculumConsistency.ts';
import {
  evaluateChordProgressionAnswer,
  evaluatePedalingPerformance,
  evaluateSeventhChordAnswer,
  resolveOutcomeTransferEvidence,
} from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import type { GeneratedExercise } from '../src/learning/exercise/exerciseTypes.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import {
  pedalingExerciseGenerator,
  PEDALING_GENERATOR_ID,
} from '../src/learning/exercise/generators/pedalingExerciseGenerator.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { getSkillCapability } from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import {
  ExerciseAttemptSummary,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
} from '../src/learning/skillTracker.ts';
import {
  AURAL_STAGE_CATALOG,
  SIGHT_READING_STAGE_CATALOG,
  STAGE_ADVANCEMENT_POLICY,
  selectAdaptiveStageForSkill,
} from '../src/learning/stageProgression.ts';
import {
  MidiInputTracker,
  getNormalizedInputTimestampMs,
  parseMidiMessage,
  type SustainChangeEvent,
} from '../src/midi/midiEventNormalizer.ts';
import {
  exportProgressJson,
  importProgressJson,
  saveCustomPiece,
  saveLearningState,
} from '../src/storage/progressStore.ts';
import {
  detectMidiDuplicateNotes,
  parseMidiFile,
  removeDuplicateMidiNotes,
} from '../src/utils/scoreImporters.ts';

function generateExercise(params: Parameters<typeof createDefaultGeneratorConfig>[0]): GeneratedExercise {
  const cfg = createDefaultGeneratorConfig(params);
  assert.ok(cfg, `Failed to build config for ${params.skillId}`);
  const res = defaultExerciseRegistry.generate(cfg!, 1_700_000_000_000);
  if (!res.ok) {
    assert.fail(res.errors.join('; '));
  }
  return res.exercise;
}

function makeAttempt(
  overrides: Partial<ExerciseAttemptSummary> = {}
): ExerciseAttemptSummary {
  return {
    id: overrides.id ?? `att-${Math.random().toString(36).slice(2, 8)}`,
    exerciseId: overrides.exerciseId ?? 'ex-1',
    fingerprint: overrides.fingerprint ?? `fp-${Math.random().toString(36).slice(2, 8)}`,
    generatorId: overrides.generatorId ?? 'sight-reading-v1',
    generatorVersion: 1,
    seed: overrides.seed ?? 1,
    exerciseType: overrides.exerciseType ?? 'simple-sight-reading',
    targetSkillIds: overrides.targetSkillIds ?? ['sight-reading-elementary'],
    supportingSkillIds: overrides.supportingSkillIds ?? [],
    difficulty: overrides.difficulty ?? 2,
    correct: overrides.correct ?? true,
    accuracy: overrides.accuracy ?? 1,
    usedHint: overrides.usedHint ?? false,
    responseMs: overrides.responseMs ?? 900,
    timingStability: overrides.timingStability ?? 0.9,
    errorCategories: overrides.errorCategories ?? [],
    timestampMs: overrides.timestampMs ?? 1_700_000_000_000,
    ...overrides,
  };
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

function encodeVlq(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function buildTrackChunk(events: Array<{ delta: number; bytes: number[] }>): number[] {
  const body: number[] = [];
  for (const ev of events) {
    body.push(...encodeVlq(ev.delta), ...ev.bytes);
  }
  body.push(0x00, 0xff, 0x2f, 0x00);
  const len = body.length;
  return [
    0x4d, 0x54, 0x72, 0x6b,
    (len >>> 24) & 0xff,
    (len >>> 16) & 0xff,
    (len >>> 8) & 0xff,
    len & 0xff,
    ...body,
  ];
}

function buildMultiTrackSmfWithUnisonDuplicate(): ArrayBuffer {
  const trackName0 = Array.from('Piano RH').map((c) => c.charCodeAt(0));
  const trackName1 = Array.from('Layer Double').map((c) => c.charCodeAt(0));
  const trk0 = buildTrackChunk([
    { delta: 0, bytes: [0xff, 0x03, trackName0.length, ...trackName0] },
    { delta: 0, bytes: [0x90, 60, 90] },
    { delta: 480, bytes: [0x80, 60, 0] },
  ]);
  const trk1 = buildTrackChunk([
    { delta: 0, bytes: [0xff, 0x03, trackName1.length, ...trackName1] },
    { delta: 0, bytes: [0x90, 60, 82] },
    { delta: 240, bytes: [0x80, 60, 0] },
  ]);
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x01,
    0x00, 0x02,
    0x01, 0xe0,
  ];
  return new Uint8Array([...header, ...trk0, ...trk1]).buffer;
}

describe('WP-17.1A: Sustain Pedal Input Routing, Ordering, Cleanup & Missing-Device Handling', () => {
  test('registers single consumer, replaces duplicate subscriptions safely, orders events, and cleans up', () => {
    const registry = createActiveSustainInputRegistry();
    const firstLog: SustainChangeEvent[] = [];
    const secondLog: SustainChangeEvent[] = [];
    const consumerStates: boolean[] = [];

    const unsubObserver = registry.subscribeConsumerChange((active) => consumerStates.push(active));

    const unsub1 = registry.registerSustainConsumer((ev) => firstLog.push(ev));
    assert.equal(registry.getConsumerCount(), 1);
    assert.equal(registry.hasActiveConsumer(), true);

    const unsub2 = registry.registerSustainConsumer((ev) => secondLog.push(ev));
    assert.equal(registry.getConsumerCount(), 1);

    const t1 = getNormalizedInputTimestampMs(1000);
    const t2 = getNormalizedInputTimestampMs(1420);
    registry.dispatch({
      eventType: 'sustain-change',
      active: true,
      state: 'down',
      value: 127,
      threshold: 64,
      channel: 0,
      deviceId: 'pedal-usb',
      timestampMs: t1,
      source: 'midi',
    });
    registry.dispatch({
      eventType: 'sustain-change',
      active: false,
      state: 'up',
      value: 12,
      threshold: 64,
      channel: 0,
      deviceId: 'pedal-usb',
      timestampMs: t2,
      source: 'midi',
    });

    assert.equal(firstLog.length, 0);
    assert.equal(secondLog.length, 2);
    assert.ok((secondLog[0].eventSeq ?? 0) < (secondLog[1].eventSeq ?? 0));

    unsub1();
    assert.equal(registry.hasActiveConsumer(), true);

    unsub2();
    assert.equal(registry.hasActiveConsumer(), false);
    assert.equal(registry.getConsumerCount(), 0);
    assert.equal(
      registry.dispatch({
        eventType: 'sustain-change',
        active: true,
        state: 'down',
        value: 127,
        threshold: 64,
        channel: 0,
        deviceId: 'pedal-usb',
        timestampMs: 1500,
        source: 'midi',
      }),
      false
    );
    assert.equal(consumerStates[consumerStates.length - 1], false);
    unsubObserver();
  });

  test('enforces binary CC64 threshold parity, deduplicates repeated identical CC64 states, and handles disconnects gracefully', () => {
    const tracker = new MidiInputTracker(64);
    assert.deepEqual(parseMidiMessage([0xb0, 64, 63], 64), {
      type: 'cc64',
      channel: 0,
      value: 63,
      active: false,
    });
    assert.deepEqual(parseMidiMessage([0xb0, 64, 64], 64), {
      type: 'cc64',
      channel: 0,
      value: 64,
      active: true,
    });

    const d1 = tracker.handleMessage('dev-a', [0xb0, 64, 100], 'all', 200);
    const d2 = tracker.handleMessage('dev-a', [0xb0, 64, 127], 'all', 250);
    const d3 = tracker.handleMessage('dev-a', [0xb0, 64, 90], 'all', 300);
    assert.equal(d1.sustainEvent?.state, 'down');
    assert.equal(d2.sustainEvent, null);
    assert.equal(d3.sustainEvent, null);

    const noteBase = getNormalizedInputTimestampMs(500);
    const sustainBase = getNormalizedInputTimestampMs(550);
    assert.equal(sustainBase - noteBase, 50);

    const ex = pedalingExerciseGenerator.generate(
      {
        generatorId: PEDALING_GENERATOR_ID,
        exerciseType: 'hand-coordination',
        targetSkillIds: ['pedaling-syncopated-legato'],
        difficulty: 5,
        seed: 7,
        constraints: {
          ...pedalingExerciseGenerator.defaultConstraints,
          tempoBpm: 60,
          bars: 4,
        },
      },
      1_700_000_000_000
    );
    const disconnectOutcome = evaluatePedalingPerformance(ex, {
      timelineStartMs: 1000,
      tempoBpm: 60,
      sustainEvents: [
        {
          eventType: 'sustain-change',
          active: true,
          state: 'down',
          value: 127,
          threshold: 64,
          channel: 0,
          deviceId: 'dev-a',
          timestampMs: 1300,
          source: 'midi',
        },
        {
          eventType: 'sustain-change',
          active: false,
          state: 'up',
          value: 0,
          threshold: 64,
          channel: 0,
          deviceId: 'dev-a',
          timestampMs: 2500,
          source: 'system-disconnect',
        },
      ],
    });
    assert.equal(disconnectOutcome.disconnectedMidExercise, true);
    assert.equal(disconnectOutcome.correct, false);
    assert.ok(disconnectOutcome.errorCategories.includes('unsupported-input'));
  });

  test('ExerciseRunner registers sustain consumer solely for pedaling exercises and cleans up on unmount/exit', () => {
    const runnerPath = path.join(process.cwd(), 'src/components/ExerciseRunner.tsx');
    const source = fs.readFileSync(runnerPath, 'utf8');
    assert.match(source, /exercise\.answerPayload\.kind !== 'pedaling'/);
    assert.match(source, /registerSustainConsumer\(/);
    assert.match(source, /pedalingPhase !== 'active'/);
  });
});

describe('WP-17.1B: Explicit Transfer Evidence Pipeline & Anti-Inflation Safeguards', () => {
  test('propagates transfer flags cleanly on completed valid tasks and excludes invalid/abandoned tasks', () => {
    const stage6Sr = generateExercise({
      skillId: 'sight-reading-elementary',
      exerciseType: 'simple-sight-reading',
      difficulty: 2,
      seed: 42,
      pedagogicalStage: 6,
    });
    assert.ok(stage6Sr.transferEvidence?.isTransferAttempt);
    assert.equal(stage6Sr.transferEvidence?.unfamiliarContext, true);

    const validTransfer = resolveOutcomeTransferEvidence(stage6Sr, {
      completed: true,
      errorCategories: [],
    });
    assert.equal(validTransfer?.verified, true);
    assert.equal(validTransfer?.isTransferAttempt, true);

    const unsupportedTransfer = resolveOutcomeTransferEvidence(stage6Sr, {
      completed: true,
      errorCategories: ['unsupported-input'],
    });
    assert.equal(unsupportedTransfer?.verified, false);

    const incompleteTransfer = resolveOutcomeTransferEvidence(stage6Sr, {
      completed: false,
      errorCategories: [],
    });
    assert.equal(incompleteTransfer?.verified, false);
  });

  test('never infers transferCount from exercise-type diversity and enforces skill scoping', () => {
    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;
    const variedTypes = [
      'interval-identification',
      'chord-identification',
      'sound-to-note',
      'melody-imitation',
    ] as const;

    for (let i = 0; i < 12; i++) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: `div-${i}`,
          exerciseType: variedTypes[i % variedTypes.length],
          targetSkillIds: ['harmony-seventh-chords-jazz'],
          fingerprint: `div-fp-${i}`,
          sessionId: `div-sess-${Math.floor(i / 3)}`,
          timestampMs: t0 + Math.floor(i / 3) * 2 * DAY_MS + (i % 3) * 15_000,
        }),
        ['lesson-seventh-chords']
      );
    }

    const noTransferEv = state.skillEvidence['harmony-seventh-chords-jazz'];
    assert.ok(noTransferEv);
    assert.equal(noTransferEv.transferCount, 0);
    assert.equal(noTransferEv.unfamiliarContextCount, 0);
    assert.ok(noTransferEv.exerciseVarietyCount >= 4);
    assert.equal(noTransferEv.estimatedStatus, 'consistent');
    assert.notEqual(noTransferEv.estimatedStatus, 'fluent');

    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'scoped-transfer-1',
        exerciseType: 'chord-identification',
        targetSkillIds: ['harmony-seventh-chords-jazz', 'chord-progressions-diatonic'],
        fingerprint: 'scoped-fp-1',
        sessionId: 'div-sess-4',
        timestampMs: t0 + 10 * DAY_MS,
        transferEvidence: {
          isTransferAttempt: true,
          unfamiliarContext: true,
          verified: true,
          contextId: 'unfamiliar-voicing',
          eligibleSkillIds: ['harmony-seventh-chords-jazz'],
        },
      }),
      ['lesson-seventh-chords', 'lesson-cadences-i-iv-v-i']
    );

    assert.equal(state.skillEvidence['harmony-seventh-chords-jazz'].transferCount, 1);
    assert.equal(state.skillEvidence['harmony-seventh-chords-jazz'].estimatedStatus, 'fluent');
    assert.equal(state.skillEvidence['chord-progressions-diatonic'].transferCount, 0);
  });

  test('allows single-exercise-type skills to reach fluent via genuine verified unfamiliar transfer', () => {
    let state = createEmptyLearningState();
    const t0 = 1_700_000_000_000;

    for (let s = 0; s < 3; s++) {
      for (let i = 0; i < 3; i++) {
        state = recordExerciseAttempt(
          state,
          makeAttempt({
            id: `single-type-${s}-${i}`,
            generatorId: 'chord-progression-v1',
            exerciseType: 'chord-identification',
            targetSkillIds: ['chord-progressions-diatonic'],
            fingerprint: `cp-fp-${s}-${i}`,
            sessionId: `cp-sess-${s}`,
            timestampMs: t0 + s * 2 * DAY_MS + i * 20_000,
          }),
          ['lesson-cadences-i-iv-v-i']
        );
      }
    }

    assert.equal(state.skillEvidence['chord-progressions-diatonic'].estimatedStatus, 'consistent');

    state = recordExerciseAttempt(
      state,
      makeAttempt({
        id: 'single-type-transfer',
        generatorId: 'chord-progression-v1',
        exerciseType: 'chord-identification',
        targetSkillIds: ['chord-progressions-diatonic'],
        fingerprint: 'cp-fp-transfer',
        sessionId: 'cp-sess-3',
        timestampMs: t0 + 8 * DAY_MS,
        transferEvidence: {
          isTransferAttempt: true,
          unfamiliarContext: true,
          verified: true,
          contextId: 'unfamiliar-key-transposition',
        },
      }),
      ['lesson-cadences-i-iv-v-i']
    );

    assert.equal(state.skillEvidence['chord-progressions-diatonic'].transferCount, 1);
    assert.equal(state.skillEvidence['chord-progressions-diatonic'].estimatedStatus, 'fluent');
  });

  test('separates legacy inferred transferCount from new verified transferCount', () => {
    const normalized = normalizeLearningState({
      catalogVersion: 1,
      skillEvidence: {
        'chord-progressions-diatonic': {
          skillId: 'chord-progressions-diatonic',
          attempts: 8,
          correctAttempts: 8,
          recentAccuracy: 0.95,
          timingStability: 0.9,
          medianResponseMs: 900,
          hintRate: 0,
          lastPracticedAt: 1_700_000_000_000,
          lastSuccessfulDelayedReviewAt: 1_700_000_000_000,
          exerciseVarietyCount: 4,
          errorCounts: {},
          estimatedStatus: 'fluent',
          confidence: 'high',
          transferCount: 2,
        },
      },
      reviewStates: {},
      attemptSummaries: [],
      recentFingerprints: [],
      preferences: { dailyGoalMinutes: 10, hintsEnabledByDefault: true },
    });

    const updated = recordExerciseAttempt(
      normalized,
      makeAttempt({
        id: 'post-upgrade-regular',
        exerciseType: 'chord-identification',
        targetSkillIds: ['chord-progressions-diatonic'],
        timestampMs: 1_700_000_000_000 + DAY_MS,
      }),
      ['lesson-cadences-i-iv-v-i']
    );

    const ev = updated.skillEvidence['chord-progressions-diatonic'];
    assert.equal(ev.transferCount, 0);
    assert.equal(ev.legacyInferredTransferCount, 2);
    assert.equal(ev.transferSchemaVersion, 2);
  });
});

describe('WP-17.2: Reachable Adaptive Stage Progression (Sight-Reading 1–6 & Aural A–G)', () => {
  test('generates all sight-reading stages 1–6 via default config at constant generic difficulty', () => {
    for (const def of SIGHT_READING_STAGE_CATALOG) {
      const ex = generateExercise({
        skillId: 'sight-reading-elementary',
        exerciseType: def.recommendedExerciseType,
        difficulty: 2,
        seed: 200 + def.order,
        pedagogicalStage: def.stageId,
      });
      const val = validateGeneratedExercise(ex);
      assert.equal(val.valid, true, `SR stage ${def.stageId} invalid: ${val.errors.join('; ')}`);
      assert.equal(ex.pedagogicalStage, def.stageId);
      assert.equal(ex.answerPayload.kind, 'sight-reading');
      if (ex.answerPayload.kind === 'sight-reading') {
        assert.equal(ex.answerPayload.curriculumStage, def.stageId);
      }
    }
  });

  test('reaches all sight-reading stages 1–6 sequentially through normal buildAdaptivePracticePlan without overrides', () => {
    let state = createEmptyLearningState();
    const completedLessons = [
      'lesson-treble-clef',
      'lesson-bass-clef',
      'lesson-grand-staff',
      'lesson-rhythm-quarters-halves',
      'lesson-sight-reading-elementary',
    ];
    for (const prereq of ['treble-clef-lines-spaces', 'bass-clef-lines-spaces', 'grand-staff-note-reading', 'quarter-half-whole-beats']) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({ id: `pre-${prereq}-1`, targetSkillIds: [prereq], sessionId: 'pre-s1', timestampMs: 1_699_000_000_000 }),
        completedLessons
      );
      state = recordExerciseAttempt(
        state,
        makeAttempt({ id: `pre-${prereq}-2`, targetSkillIds: [prereq], sessionId: 'pre-s2', timestampMs: 1_699_100_000_000 }),
        completedLessons
      );
    }

    const reachedStages: Array<string | number> = [];
    let cursorMs = 1_700_000_000_000;

    for (let idx = 0; idx < SIGHT_READING_STAGE_CATALOG.length; idx++) {
      const plan = buildAdaptivePracticePlan(state, {
        nowMs: cursorMs + 1000,
        completedLessonIds: completedLessons,
        preferredSkillId: 'sight-reading-elementary',
      });
      const item = plan.items.find((i) => i.skillId === 'sight-reading-elementary');
      assert.ok(item, `Missing sight-reading plan item at stage step ${idx + 1}`);
      assert.ok(item!.generatorConfig, 'Missing generatorConfig on sight-reading item');
      const genRes = defaultExerciseRegistry.generate(item!.generatorConfig!, cursorMs);
      assert.equal(genRes.ok, true);
      if (!genRes.ok) return;
      const generated = genRes.exercise;
      assert.equal(generated.pedagogicalStage, idx + 1);
      reachedStages.push(generated.pedagogicalStage!);

      for (let rep = 0; rep < STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage; rep++) {
        cursorMs += rep * (STAGE_ADVANCEMENT_POLICY.delayedReviewWindowMs + 60_000);
        const isTransferStage = generated.pedagogicalStage === 5 || generated.pedagogicalStage === 6;
        state = recordExerciseAttempt(
          state,
          makeAttempt({
            id: `sr-prog-${idx}-${rep}`,
            exerciseId: generated.id,
            fingerprint: generated.fingerprint,
            exerciseType: generated.exerciseType,
            targetSkillIds: ['sight-reading-elementary'],
            difficulty: generated.difficulty,
            pedagogicalStage: generated.pedagogicalStage,
            pedagogicalStageLabel: generated.pedagogicalStageLabel,
            sessionId: `sr-prog-sess-${idx}-${rep}`,
            timestampMs: cursorMs,
            ...(isTransferStage
              ? {
                  isTransferAttempt: true,
                  unfamiliarContext: true,
                  transferEvidence: {
                    isTransferAttempt: true,
                    unfamiliarContext: true,
                    verified: true,
                    contextId: `sr-stage-${generated.pedagogicalStage}`,
                    eligibleSkillIds: ['sight-reading-elementary'],
                  },
                }
              : {}),
          }),
          completedLessons
        );
      }
      cursorMs += DAY_MS;
    }

    assert.deepEqual(reachedStages, [1, 2, 3, 4, 5, 6]);
  });

  test('generates and reaches all aural stages A–G sequentially through normal adaptive progression', () => {
    for (const def of AURAL_STAGE_CATALOG) {
      const ex = generateExercise({
        skillId: 'melody-imitation-memory',
        exerciseType: def.recommendedExerciseType,
        difficulty: 2,
        seed: 500 + def.order,
        pedagogicalStage: def.stageId,
      });
      const val = validateGeneratedExercise(ex);
      assert.equal(val.valid, true, `Aural stage ${def.stageId} invalid: ${val.errors.join('; ')}`);
      assert.equal(ex.pedagogicalStage, def.stageId);
      assert.equal(ex.exerciseType, def.recommendedExerciseType);
    }

    let state = createEmptyLearningState();
    const completedLessons = [
      'lesson-pitch-register-high-low',
      'lesson-melody-echo-ear',
    ];
    for (const prereq of ['aural-pitch-direction', 'interval-recognition-basic']) {
      state = recordExerciseAttempt(
        state,
        makeAttempt({ id: `au-pre-${prereq}-1`, targetSkillIds: [prereq], sessionId: `au-p1-${prereq}`, timestampMs: 1_699_000_000_000 }),
        completedLessons
      );
      state = recordExerciseAttempt(
        state,
        makeAttempt({ id: `au-pre-${prereq}-2`, targetSkillIds: [prereq], sessionId: `au-p2-${prereq}`, timestampMs: 1_699_100_000_000 }),
        completedLessons
      );
    }

    const reachedAural: Array<string | number> = [];
    let cursorMs = 1_700_000_000_000;

    for (let idx = 0; idx < AURAL_STAGE_CATALOG.length; idx++) {
      const plan = buildAdaptivePracticePlan(state, {
        nowMs: cursorMs + 1000,
        completedLessonIds: completedLessons,
        preferredSkillId: 'melody-imitation-memory',
      });
      const item = plan.items.find((i) => i.skillId === 'melody-imitation-memory');
      assert.ok(item?.generatorConfig, `Missing aural plan item at index ${idx}`);
      const genRes = defaultExerciseRegistry.generate(item!.generatorConfig!, cursorMs);
      assert.equal(genRes.ok, true);
      if (!genRes.ok) return;
      const generated = genRes.exercise;
      assert.equal(generated.pedagogicalStage, AURAL_STAGE_CATALOG[idx].stageId);
      reachedAural.push(generated.pedagogicalStage!);

      for (let rep = 0; rep < STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage; rep++) {
        cursorMs += rep * (STAGE_ADVANCEMENT_POLICY.delayedReviewWindowMs + 60_000);
        const stageId = String(generated.pedagogicalStage);
        const isTransfer = stageId === 'F' || stageId === 'G';
        state = recordExerciseAttempt(
          state,
          makeAttempt({
            id: `au-prog-${idx}-${rep}`,
            exerciseId: generated.id,
            fingerprint: generated.fingerprint,
            exerciseType: generated.exerciseType,
            targetSkillIds: ['melody-imitation-memory'],
            difficulty: generated.difficulty,
            pedagogicalStage: generated.pedagogicalStage,
            pedagogicalStageLabel: generated.pedagogicalStageLabel,
            sessionId: `au-sess-${idx}-${rep}`,
            timestampMs: cursorMs,
            ...(isTransfer
              ? {
                  isTransferAttempt: true,
                  unfamiliarContext: true,
                  transferEvidence: {
                    isTransferAttempt: true,
                    unfamiliarContext: true,
                    verified: true,
                    contextId: `aural-${stageId}`,
                    eligibleSkillIds: ['melody-imitation-memory'],
                  },
                }
              : {}),
          }),
          completedLessons
        );
      }
      cursorMs += DAY_MS;
    }

    assert.deepEqual(reachedAural, ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  });

  test('enforces single-attempt hold, in-stage remediation, transfer gate for Stage 6/G, and optional overrides', () => {
    const t0 = 1_700_000_000_000;

    const afterOne = selectAdaptiveStageForSkill({
      skillId: 'sight-reading-elementary',
      attemptSummaries: [
        makeAttempt({ id: 'one-1', pedagogicalStage: 1, sessionId: 's1', timestampMs: t0 }),
      ],
      nowMs: t0 + 1000,
    });
    assert.equal(afterOne?.selectedStage, 1);
    assert.equal(afterOne?.status, 'consolidating');

    const remediating = selectAdaptiveStageForSkill({
      skillId: 'sight-reading-elementary',
      attemptSummaries: [
        makeAttempt({ id: 'r-1a', pedagogicalStage: 1, sessionId: 's1', timestampMs: t0 }),
        makeAttempt({ id: 'r-1b', pedagogicalStage: 1, sessionId: 's2', timestampMs: t0 + DAY_MS }),
        makeAttempt({ id: 'r-2a', pedagogicalStage: 2, sessionId: 's3', timestampMs: t0 + 2 * DAY_MS, correct: false, accuracy: 0.4 }),
        makeAttempt({ id: 'r-2b', pedagogicalStage: 2, sessionId: 's3', timestampMs: t0 + 2 * DAY_MS + 1000, correct: false, accuracy: 0.5 }),
      ],
      nowMs: t0 + 2 * DAY_MS + 5000,
    });
    assert.equal(remediating?.selectedStage, 2);
    assert.equal(remediating?.status, 'remediating');

    const overridden = selectAdaptiveStageForSkill({
      skillId: 'melody-imitation-memory',
      attemptSummaries: [],
      explicitStageOverride: 'E',
    });
    assert.equal(overridden?.selectedStage, 'E');
    assert.equal(overridden?.status, 'stage-override');
  });
});

describe('WP-17.3: Pedagogical Accuracy, Musical Edge Cases & MIDI Duplicate Safeguards', () => {
  test('corrects half/full pedal wording in curriculumManifest and keeps pedaling-syncopated-legato planned', () => {
    const pedalingLesson = CURRICULUM_MANIFEST.find((l) => l.lessonId === 'lesson-pedaling');
    assert.ok(pedalingLesson);
    const serialized = JSON.stringify(pedalingLesson);
    assert.equal(/half\/full/i.test(serialized), false);
    assert.ok(
      serialized.includes('Coordinate damper-pedal press and release timing with the musical phrase and harmonic changes.')
    );
    assert.equal(getSkillCapability('pedaling-syncopated-legato')?.capabilityState, 'planned');
  });

  test('validates deterministic musical edge cases across all 5 advanced pipelines and rejects musical defects', () => {
    const specs: Array<{ skillId: string; exerciseType?: ExerciseAttemptSummary['exerciseType']; difficulty: number; seed: number }> = [
      { skillId: 'chord-progressions-diatonic', exerciseType: 'chord-identification', difficulty: 6, seed: 301 },
      { skillId: 'arpeggio-alberti-patterns', exerciseType: 'note-sequence-performance', difficulty: 6, seed: 302 },
      { skillId: 'harmony-seventh-chords-jazz', exerciseType: 'chord-identification', difficulty: 7, seed: 303 },
      { skillId: 'harmony-blues-scale-groove', difficulty: 6, seed: 304 },
      { skillId: 'two-hand-polyphonic-counterpoint', exerciseType: 'hand-coordination', difficulty: 7, seed: 305 },
    ];

    const exercises = specs.map((spec) => generateExercise(spec));

    for (const ex of exercises) {
      const res = validateGeneratedExercise(ex);
      assert.equal(res.valid, true, `${ex.generatorId} failed validation: ${res.errors.join('; ')}`);
      if (ex.piece) {
        for (const n of ex.piece.notes) {
          assert.ok(n.midi >= 21 && n.midi <= 108, `Out of 88-key range MIDI ${n.midi}`);
        }
      }
    }

    const cpEx = generateExercise({
      skillId: 'chord-progressions-diatonic',
      exerciseType: 'hand-coordination',
      difficulty: 6,
      seed: 311,
    });
    if (cpEx.answerPayload.kind === 'chord-progression' && cpEx.answerPayload.steps[0]) {
      const broken = structuredClone(cpEx);
      if (broken.answerPayload.kind === 'chord-progression') {
        broken.answerPayload.steps[0].chordSymbol = 'F/A';
        broken.answerPayload.steps[0].inversion = 0;
        const brokenCheck = validateGeneratedExercise(broken);
        assert.equal(brokenCheck.valid, false);
      }
      const cpEval = evaluateChordProgressionAnswer(cpEx, {
        playedBarsMidis: cpEx.answerPayload.steps.map((s) => [s.bassMidi, ...s.rhMidis]),
      });
      assert.equal(cpEval.correct, true);
    }

    for (let s = 1; s <= 30; s++) {
      const seventh = generateExercise({
        skillId: 'harmony-seventh-chords-jazz',
        exerciseType: 'chord-identification',
        difficulty: 7,
        seed: s,
      });
      assert.equal(validateGeneratedExercise(seventh).valid, true);
      if (seventh.answerPayload.kind === 'seventh-chord-harmony') {
        if (seventh.answerPayload.mode === 'build-shell') {
          for (const chord of seventh.answerPayload.chords) {
            assert.notEqual(chord.quality, 'm7b5');
          }
        }
        const sevEval = evaluateSeventhChordAnswer(
          seventh,
          seventh.answerPayload.mode === 'identify-seventh'
            ? { selectedChoiceId: seventh.answerPayload.expectedChoiceId }
            : seventh.answerPayload.mode === 'perform-ii-v-i'
              ? { playedBarsMidis: seventh.answerPayload.chords.map((c) => c.allMidis) }
              : { playedMidis: seventh.answerPayload.expectedMidis }
        );
        assert.equal(sevEval.correct, true);
      }
    }
  });

  test('enriches MidiDuplicateCluster details from multi-track MIDI without silent deletion', () => {
    const ab = buildMultiTrackSmfWithUnisonDuplicate();
    const piece = parseMidiFile(ab, 'Unison Test');
    assert.equal(piece.notes.length, 2);
    assert.equal(piece.notes[0].sourceTrackName, 'Piano RH');
    assert.equal(piece.notes[1].sourceTrackName, 'Layer Double');

    const clusters = detectMidiDuplicateNotes(piece.notes);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].midi, 60);
    assert.equal(clusters[0].noteName, 'C4');
    assert.deepEqual(clusters[0].trackLabels, ['Piano RH', 'Layer Double']);
    assert.deepEqual(clusters[0].durationsBeats, [1, 0.5]);
    assert.match(clusters[0].reason, /tracks/i);

    assert.equal(piece.notes.length, 2);
    const removed = removeDuplicateMidiNotes(piece.notes);
    assert.equal(removed.length, 1);
    assert.equal(removed[0].durationBeats, 1);
  });
});

describe('WP-17.4: Persistence Round-Trip & Curriculum Baseline Regression', () => {
  test('preserves new transfer/stage metadata and imported track metadata across backup export/import and retains legacy backups', () => {
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    const mem = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mem,
      writable: true,
      configurable: true,
    });

    try {
      mem.clear();
      let state = createEmptyLearningState();
      state = recordExerciseAttempt(
        state,
        makeAttempt({
          id: 'persist-sr-6',
          exerciseId: 'ex-persist-6',
          targetSkillIds: ['sight-reading-elementary'],
          pedagogicalStage: 6,
          pedagogicalStageLabel: 'Stage 6: Unrehearsed Repertoire Transfer',
          transferEvidence: {
            isTransferAttempt: true,
            unfamiliarContext: true,
            verified: true,
            contextId: 'sr-stage-6',
          },
          sessionId: 'sess-p1',
        }),
        ['lesson-sight-reading-elementary']
      );
      saveLearningState(state);

      const smfPiece = parseMidiFile(buildMultiTrackSmfWithUnisonDuplicate(), 'Saved SMF');
      saveCustomPiece(smfPiece);

      const exported = exportProgressJson();
      mem.clear();
      const imported = importProgressJson(exported);

      assert.equal(imported.learningState.attemptSummaries[0].pedagogicalStage, 6);
      assert.equal(
        imported.learningState.attemptSummaries[0].transferEvidence?.verified,
        true
      );
      assert.equal(imported.customPieces[0].notes[0].sourceTrackName, 'Piano RH');

      mem.clear();
      const legacyJson = JSON.stringify({
        version: 2,
        sessions: [],
        customPieces: [],
        completedLessons: ['lesson-treble-clef'],
        learningState: {
          catalogVersion: 1,
          skillEvidence: {},
          reviewStates: {},
          attemptSummaries: [],
          recentFingerprints: [],
          preferences: { dailyGoalMinutes: 10, hintsEnabledByDefault: true },
        },
      });
      const legacyImported = importProgressJson(legacyJson);
      assert.deepEqual(legacyImported.completedLessons, ['lesson-treble-clef']);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevStorage,
        writable: true,
        configurable: true,
      });
    }
  });

  test('preserves Clave (17) baseline counts across curriculum, skills, domains, pathways, and repertoire', () => {
    const check = validateCurriculumConsistency();
    assert.equal(check.valid, true, check.errors.join('\n'));
    assert.equal(check.summary.manifestCount, 61);
    assert.equal(check.summary.lessonCount, 61);
    assert.equal(new Set(CURRICULUM_MANIFEST.map((s) => s.levelId)).size, 12);
    assert.equal(new Set(CURRICULUM_MANIFEST.flatMap((s) => s.domains)).size, 5);
    assert.equal(check.summary.pathwayCount, 6);
    assert.equal(SKILL_CATALOG.length, 26);
    assert.equal(BUILTIN_REPERTOIRE.length, 17);
  });
});
