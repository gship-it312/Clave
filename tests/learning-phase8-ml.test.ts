import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExerciseAttemptSummary } from '../src/learning/skillTracker';
import type { PracticeSessionRecord } from '../src/types/music';
import {
  DEFAULT_BKT_PARAMS,
  ML_DATASET_SCHEMA_VERSION,
  ML_FEATURE_SCHEMA_VERSION,
  ML_MIN_ATTEMPTS_FOR_CLUSTERING,
  ML_MIN_ATTEMPTS_FOR_DIFFICULTY,
  ML_MIN_ATTEMPTS_FOR_EVALUATION,
  ML_MIN_SESSIONS_FOR_TIMING_STATS,
  buildAttemptDataset,
  clusterLearningPatterns,
  compareLogisticVsBaseline,
  computeCohenKappa,
  computeRobustTimingStats,
  evaluateBinaryPredictions,
  evaluateExpandingWindowLogistic,
  exportOptInDatasetJson,
  mapAttemptErrorLabels,
  predictLogisticProbability,
  recommendDifficultyBySkill,
  recommendNextDifficulty,
  splitByTimeAndUser,
  summarizeBktBySkill,
  trainLogisticRegression,
  updateBktMastery,
} from '../src/ml';

function makeAttempt(overrides: Partial<ExerciseAttemptSummary> & { id: string; timestampMs: number }): ExerciseAttemptSummary {
  return {
    exerciseId: `ex-${overrides.id}`,
    fingerprint: `fp-${overrides.id}`,
    generatorId: 'gen-test',
    generatorVersion: 1,
    seed: 42,
    exerciseType: 'interval-identification',
    targetSkillIds: ['intervals-basic'],
    supportingSkillIds: [],
    difficulty: 5,
    correct: true,
    accuracy: 1,
    usedHint: false,
    responseMs: 1200,
    timingStability: 0.85,
    errorCategories: [],
    ...overrides,
  };
}

function makeSession(overrides: Partial<PracticeSessionRecord> & { id: string }): PracticeSessionRecord {
  return {
    pieceId: 'piece-1',
    pieceTitle: 'Test Piece',
    category: 'composition',
    mode: 'wait',
    handFilter: 'both',
    tempoBpm: 90,
    accuracyPct: 88,
    perfectCount: 10,
    earlyCount: 2,
    lateCount: 3,
    missCount: 1,
    avgTimingOffsetMs: -14,
    maxStreak: 8,
    durationSec: 60,
    completedAt: '2026-12-01T12:00:00.000Z',
    weakNotes: {},
    ...overrides,
  };
}

describe('Phase 8 & v33 Remediation: Classical ML pipeline, leakage prevention, evaluation & cautious stats', () => {
  it('ML-001: proves past attempt features never change when future attempts or future sessions mutate', () => {
    const t1 = Date.parse('2026-12-01T10:00:00.000Z');
    const t2 = Date.parse('2026-12-01T11:00:00.000Z');
    const tFutureSession = '2026-12-01T12:00:00.000Z';
    const tPastSession = '2026-12-01T09:00:00.000Z';

    const pastSession = makeSession({
      id: 'sess-past',
      completedAt: tPastSession,
      avgTimingOffsetMs: -15,
    });
    const baseAttempts = [
      makeAttempt({ id: 'a1', timestampMs: t1, correct: true, sessionId: 'sess-future', difficulty: 3 }),
      makeAttempt({ id: 'a2', timestampMs: t2, correct: false, accuracy: 0.2, usedHint: true, sessionId: 'sess-future', difficulty: 7 }),
    ];

    const ds1 = buildAttemptDataset(
      baseAttempts,
      [pastSession, makeSession({ id: 'sess-future', completedAt: tFutureSession, perfectCount: 4, missCount: 2, avgTimingOffsetMs: -10 })],
      'learner-1'
    );

    const ds2 = buildAttemptDataset(
      [
        baseAttempts[0],
        makeAttempt({ id: 'a2', timestampMs: t2, correct: true, accuracy: 1, usedHint: false, sessionId: 'sess-future', difficulty: 10 }),
        makeAttempt({ id: 'a3', timestampMs: t2 + 5000, correct: false, accuracy: 0, difficulty: 9 }),
      ],
      [pastSession, makeSession({ id: 'sess-future', completedAt: tFutureSession, perfectCount: 99, missCount: 50, avgTimingOffsetMs: -250 })],
      'learner-1'
    );

    assert.equal(ds1.schemaVersion, ML_DATASET_SCHEMA_VERSION);
    assert.equal(ds1.featureSchemaVersion, ML_FEATURE_SCHEMA_VERSION);
    assert.deepEqual(ds1.records[0].features, ds2.records[0].features);
    assert.equal(ds1.records[0].features.priorCompletedSessionCount, 1);
    assert.equal(ds1.records[0].features.priorMeanAbsTimingOffsetMs, 15);
    assert.equal(ds1.records[0].features.priorSkillAttempts, 0);
    assert.equal(ds1.records[0].outcome.sessionAvgTimingOffsetMs, -10);
    assert.equal(ds2.records[0].outcome.sessionAvgTimingOffsetMs, -250);
    // Same-timestamp attempts do not leak into each other
    const sameTs = buildAttemptDataset([
      makeAttempt({ id: 's1', timestampMs: 5000, correct: true }),
      makeAttempt({ id: 's2', timestampMs: 5000, correct: false }),
    ]);
    assert.equal(sameTs.records[0].features.priorSkillAttempts, 0);
    assert.equal(sameTs.records[1].features.priorSkillAttempts, 0);
  });

  it('maps error categories to canonical ML error labels', () => {
    assert.deepEqual(mapAttemptErrorLabels(makeAttempt({ id: 'ok', timestampMs: 1, correct: true })), ['none']);
    assert.deepEqual(
      mapAttemptErrorLabels(
        makeAttempt({
          id: 'bad',
          timestampMs: 2,
          correct: false,
          errorCategories: [
            'wrong-note',
            'rhythm',
            'early-timing',
            'missed-note',
            'extra-note',
            'duration-hold',
            'sequence-order',
            'hand-coordination',
            'something-else',
          ] as unknown as ExerciseAttemptSummary['errorCategories'],
        })
      ),
      ['pitch', 'rhythm', 'timing', 'missed-note', 'extra-note', 'duration', 'sequence', 'coordination', 'uncertain']
    );
  });

  it('splits datasets by user when multi-user and chronologically when single-user', () => {
    const singleRecords = buildAttemptDataset(
      Array.from({ length: 8 }, (_, i) => makeAttempt({ id: `s-${i}`, timestampMs: (i + 1) * 100 })),
      [],
      'solo-user'
    ).records;
    const singleSplit = splitByTimeAndUser(singleRecords, 0.25);
    assert.equal(singleSplit.train.length, 6);
    assert.equal(singleSplit.test.length, 2);
    assert.ok(singleSplit.train[singleSplit.train.length - 1].timestampMs < singleSplit.test[0].timestampMs);

    const multiRecords = [
      ...buildAttemptDataset([makeAttempt({ id: 'u1-a', timestampMs: 100 })], [], 'u1').records,
      ...buildAttemptDataset([makeAttempt({ id: 'u2-a', timestampMs: 200 })], [], 'u2').records,
      ...buildAttemptDataset([makeAttempt({ id: 'u3-a', timestampMs: 300 })], [], 'u3').records,
      ...buildAttemptDataset([makeAttempt({ id: 'u4-a', timestampMs: 400 })], [], 'u4').records,
    ];
    const multiSplit = splitByTimeAndUser(multiRecords, 0.25);
    assert.equal(multiSplit.testUsers.length, 1);
    assert.equal(multiSplit.trainUsers.length, 3);
    assert.ok(!multiSplit.train.some((r) => multiSplit.testUsers.includes(r.userId)));
  });

  it('computes Cohen kappa inter-rater agreement and gates opt-in dataset export', () => {
    const empty = computeCohenKappa([], []);
    assert.equal(empty.interpretation, 'insufficient-data');

    const a = [
      { recordId: '1', annotatorId: 'A', label: 'pitch' as const, timestampMs: 1 },
      { recordId: '2', annotatorId: 'A', label: 'rhythm' as const, timestampMs: 2 },
    ];
    const perfect = computeCohenKappa(a, a);
    assert.equal(perfect.cohenKappa, 1);

    const dataset = buildAttemptDataset([makeAttempt({ id: 'x', timestampMs: 1 })]);
    assert.throws(() => exportOptInDatasetJson(dataset, false));
    const parsed = JSON.parse(exportOptInDatasetJson(dataset, true)) as { optInExported: boolean; localOnly: boolean };
    assert.equal(parsed.optInExported, true);
    assert.equal(parsed.localOnly, true);
  });

  it('ML-004: separates BKT latent mastery from heuristic sample coverage and marks insufficient evidence', () => {
    const up = updateBktMastery(DEFAULT_BKT_PARAMS.pInit, true);
    const down = updateBktMastery(0.75, false);
    assert.ok(up > DEFAULT_BKT_PARAMS.pInit);
    assert.ok(down < 0.75);

    const attempts = [
      makeAttempt({ id: 'b1', timestampMs: 1, targetSkillIds: ['chords'], correct: true }),
      makeAttempt({ id: 'b2', timestampMs: 2, targetSkillIds: ['chords'], correct: true }),
      makeAttempt({ id: 'b3', timestampMs: 3, targetSkillIds: ['chords'], correct: true }),
      makeAttempt({ id: 'b4', timestampMs: 4, targetSkillIds: ['chords'], correct: true }),
      makeAttempt({ id: 'b5', timestampMs: 5, targetSkillIds: ['sight-reading'], correct: false }),
      makeAttempt({ id: 'b6', timestampMs: 6, targetSkillIds: ['mixed'], correct: true }),
      makeAttempt({ id: 'b7', timestampMs: 7, targetSkillIds: ['mixed'], correct: false }),
      makeAttempt({ id: 'b8', timestampMs: 8, targetSkillIds: ['mixed'], correct: true }),
    ];
    const summaries = summarizeBktBySkill(buildAttemptDataset(attempts).records);
    const chords = summaries.find((s) => s.skillId === 'chords')!;
    const sight = summaries.find((s) => s.skillId === 'sight-reading')!;
    assert.equal(chords.confidenceIsHeuristic, true);
    assert.equal(chords.sufficientData, true);
    assert.equal(chords.sampleCoverageHeuristic, 0.4);
    assert.equal(sight.sufficientData, false);
    assert.equal(sight.evidenceLevel, 'insufficient');
  });

  it('ML-002 & ML-005: enforces multi-metric expanding-window evaluation, class balance, and SE margin gate', () => {
    const metrics = evaluateBinaryPredictions([1, 1, 0, 0], [0.9, 0.8, 0.2, 0.1]);
    assert.equal(metrics.accuracy, 1);
    assert.equal(metrics.macroF1, 1);
    assert.equal(metrics.rocAuc, 1);
    assert.ok(metrics.logLoss < 0.25);

    // Below minimum attempts -> fallback
    const small = buildAttemptDataset(
      Array.from({ length: ML_MIN_ATTEMPTS_FOR_EVALUATION - 2 }, (_, i) =>
        makeAttempt({ id: `sm-${i}`, timestampMs: i * 10, correct: i % 2 === 0 })
      )
    ).records;
    const smallSplit = splitByTimeAndUser(small, 0.25);
    assert.equal(compareLogisticVsBaseline(smallSplit.train, smallSplit.test).deployRecommended, false);
    assert.equal(evaluateExpandingWindowLogistic(small).validationStrategy, 'insufficient-data');

    // Single-class dataset -> fallback even when >= 20 attempts
    const singleClass = buildAttemptDataset(
      Array.from({ length: 30 }, (_, i) => makeAttempt({ id: `sc-${i}`, timestampMs: i * 10, correct: true }))
    ).records;
    const singleComp = evaluateExpandingWindowLogistic(singleClass);
    assert.equal(singleComp.deployRecommended, false);
    assert.ok(singleComp.fallbackReason?.includes('both'));

    // Strongly learnable dataset -> beats baseline beyond noise
    const learnable = buildAttemptDataset(
      Array.from({ length: 48 }, (_, i) => {
        const hard = i % 2 === 0;
        return makeAttempt({
          id: `lg-${i}`,
          timestampMs: (i + 1) * 100,
          difficulty: hard ? 9 : 2,
          usedHint: hard,
          correct: !hard,
          accuracy: hard ? 0.3 : 0.95,
        });
      })
    ).records;
    const split = splitByTimeAndUser(learnable, 0.3);
    const model = trainLogisticRegression(split.train);
    assert.ok(
      predictLogisticProbability(model, split.test.find((r) => r.correct)!) >
        predictLogisticProbability(model, split.test.find((r) => !r.correct)!)
    );

    const cvComp = evaluateExpandingWindowLogistic(learnable, 3);
    assert.equal(cvComp.validationStrategy, 'expanding-window-time');
    assert.ok(cvComp.foldCount >= 2);
    assert.equal(cvComp.deployRecommended, true);
    assert.ok(cvComp.brierImprovement > cvComp.brierImprovementSe);
  });

  it('ML-003: keeps adaptive difficulty strictly skill-specific and falls back on small skill history', () => {
    const records = buildAttemptDataset([
      ...Array.from({ length: 10 }, (_, i) =>
        makeAttempt({ id: `easy-${i}`, timestampMs: i * 10, targetSkillIds: ['skill-a'], difficulty: 5, correct: true })
      ),
      makeAttempt({ id: 'b-0', timestampMs: 200, targetSkillIds: ['skill-b'], difficulty: 5, correct: false }),
      makeAttempt({ id: 'b-1', timestampMs: 210, targetSkillIds: ['skill-b'], difficulty: 5, correct: false }),
    ]).records;

    const recA = recommendNextDifficulty(records, 0.78, 'skill-a');
    const recB = recommendNextDifficulty(records, 0.78, 'skill-b');
    assert.equal(recA.usedFallback, false);
    assert.ok(recA.recommendedDifficulty > 0.5);
    assert.equal(recB.usedFallback, true);
    assert.equal(recB.sampleCount, 2);
    assert.equal(recB.recommendedDifficulty, 0.4);
    assert.ok(recB.sampleCount < ML_MIN_ATTEMPTS_FOR_DIFFICULTY);

    const all = recommendDifficultyBySkill(records);
    assert.equal(all.length, 2);
  });

  it('ML-005 & ML-006: enforces clustering & timing sufficiency thresholds and handles degenerate data cautiously', () => {
    const fewTiming = computeRobustTimingStats([10, 12]);
    assert.equal(fewTiming.sufficientData, false);
    assert.ok(fewTiming.count < ML_MIN_SESSIONS_FOR_TIMING_STATS);

    const timing = computeRobustTimingStats([10, 12, 11, 9, 10, 11, 12, 480]);
    assert.equal(timing.sufficientData, true);
    assert.equal(timing.outlierCount, 1);
    assert.ok(timing.medianMs <= 12);

    // Below clustering threshold -> empty array
    const tooFew = buildAttemptDataset(
      Array.from({ length: ML_MIN_ATTEMPTS_FOR_CLUSTERING - 2 }, (_, i) =>
        makeAttempt({ id: `tf-${i}`, timestampMs: i })
      )
    ).records;
    assert.deepEqual(clusterLearningPatterns(tooFew, 3), []);

    // Identical/degenerate data -> single cautious summary
    const identical = buildAttemptDataset(
      Array.from({ length: 14 }, (_, i) =>
        makeAttempt({ id: `id-${i}`, timestampMs: i, accuracy: 0.8, difficulty: 5, usedHint: false })
      )
    ).records;
    const degen = clusterLearningPatterns(identical, 3);
    assert.equal(degen.length, 1);
    assert.equal(degen[0].isExploratory, true);
    assert.equal(degen[0].label, 'Uniform practice attempts');

    // Diverse dataset >= 12 -> deterministic normalized clusters
    const diverse = buildAttemptDataset([
      ...Array.from({ length: 4 }, (_, i) => makeAttempt({ id: `c1-${i}`, timestampMs: i, accuracy: 0.95, difficulty: 3, usedHint: false })),
      ...Array.from({ length: 4 }, (_, i) => makeAttempt({ id: `c2-${i}`, timestampMs: 10 + i, accuracy: 0.65, difficulty: 6, usedHint: true })),
      ...Array.from({ length: 4 }, (_, i) => makeAttempt({ id: `c3-${i}`, timestampMs: 20 + i, accuracy: 0.35, difficulty: 9, usedHint: false })),
    ]).records;
    const c1 = clusterLearningPatterns(diverse, 3);
    const c2 = clusterLearningPatterns(diverse, 3);
    assert.equal(c1.length, 3);
    assert.deepEqual(c1, c2);
    assert.ok(c1.every((c) => c.isExploratory === true));
  });
});
