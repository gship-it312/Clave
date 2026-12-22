import {
  ML_MAX_MACRO_F1_REGRESSION,
  ML_MIN_ATTEMPTS_FOR_BKT_SUMMARY,
  ML_MIN_ATTEMPTS_FOR_CLUSTERING,
  ML_MIN_ATTEMPTS_FOR_DIFFICULTY,
  ML_MIN_ATTEMPTS_FOR_EVALUATION,
  ML_MIN_BRIER_IMPROVEMENT,
  ML_MIN_SESSIONS_FOR_TIMING_STATS,
  ML_MIN_TEST_SAMPLES_FOR_EVALUATION,
  ML_MODEL_VERSION,
  type AdaptiveDifficultyRecommendation,
  type BktParameters,
  type BktSkillSummary,
  type LogisticModel,
  type MlAttemptRecord,
  type MlCalibrationBin,
  type MlClusterSummary,
  type MlEvaluationMetrics,
  type MlModelComparison,
  type RobustTimingStats,
} from './types';

function sigmoid(z: number): number {
  const clamped = Math.max(-35, Math.min(35, z));
  return 1 / (1 + Math.exp(-clamped));
}

/**
 * Strictly uses pre-attempt, leakage-free feature fields only (ML-001).
 */
function recordToVector(r: MlAttemptRecord): number[] {
  return [
    r.features.difficulty,
    r.features.usedHint,
    r.features.isTransfer,
    r.features.priorSkillAccuracy,
    Math.min(1, r.features.priorSkillAttempts / 20),
    r.features.priorSkillErrorRate,
  ];
}

export const DEFAULT_BKT_PARAMS: Readonly<BktParameters> = {
  pInit: 0.25,
  pLearn: 0.15,
  pGuess: 0.2,
  pSlip: 0.1,
};

export function updateBktMastery(
  priorMastery: number,
  correct: boolean,
  params: BktParameters = DEFAULT_BKT_PARAMS
): number {
  const pL = Math.max(0.001, Math.min(0.999, priorMastery));
  const posterior = correct
    ? (pL * (1 - params.pSlip)) / (pL * (1 - params.pSlip) + (1 - pL) * params.pGuess)
    : (pL * params.pSlip) / (pL * params.pSlip + (1 - pL) * (1 - params.pGuess));
  return posterior + (1 - posterior) * params.pLearn;
}

/**
 * Summarizes Bayesian Knowledge Tracing latent mastery estimates per skill,
 * keeping `masteryProbability` strictly distinct from the heuristic
 * `sampleCoverageHeuristic` indicator (ML-004).
 */
export function summarizeBktBySkill(
  records: readonly MlAttemptRecord[],
  params: BktParameters = DEFAULT_BKT_PARAMS
): BktSkillSummary[] {
  const bySkill = new Map<string, MlAttemptRecord[]>();
  for (const r of records) {
    const list = bySkill.get(r.skillId) ?? [];
    list.push(r);
    bySkill.set(r.skillId, list);
  }
  const summaries: BktSkillSummary[] = [];
  for (const [skillId, list] of bySkill.entries()) {
    const ordered = [...list].sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
    let mastery = params.pInit;
    for (const r of ordered) {
      mastery = updateBktMastery(mastery, r.correct, params);
    }
    const n = ordered.length;
    const coverage = Math.round(Math.min(1, n / 10) * 100) / 100;
    const evidenceLevel: BktSkillSummary['evidenceLevel'] =
      n < ML_MIN_ATTEMPTS_FOR_BKT_SUMMARY
        ? 'insufficient'
        : n < 6
          ? 'low'
          : n < 12
            ? 'moderate'
            : 'higher';
    summaries.push({
      skillId,
      attempts: n,
      masteryProbability: Math.round(mastery * 1000) / 1000,
      sampleCoverageHeuristic: coverage,
      confidenceIsHeuristic: true,
      evidenceLevel,
      sufficientData: n >= ML_MIN_ATTEMPTS_FOR_BKT_SUMMARY,
      params,
    });
  }
  return summaries.sort((a, b) => b.attempts - a.attempts);
}

export function trainLogisticRegression(
  train: readonly MlAttemptRecord[],
  options?: { epochs?: number; learningRate?: number; l2?: number }
): LogisticModel {
  const dims = 6;
  if (train.length === 0) {
    return {
      version: ML_MODEL_VERSION,
      weights: Array(dims).fill(0),
      bias: 0,
      featureMeans: Array(dims).fill(0),
      featureStds: Array(dims).fill(1),
    };
  }

  const rawX = train.map(recordToVector);
  const y = train.map((r) => (r.correct ? 1 : 0));

  const means = Array(dims).fill(0);
  for (const row of rawX) {
    for (let d = 0; d < dims; d++) means[d] += row[d];
  }
  for (let d = 0; d < dims; d++) means[d] /= rawX.length;

  const stds = Array(dims).fill(0);
  for (const row of rawX) {
    for (let d = 0; d < dims; d++) stds[d] += (row[d] - means[d]) ** 2;
  }
  for (let d = 0; d < dims; d++) {
    const s = Math.sqrt(stds[d] / rawX.length);
    stds[d] = s > 1e-6 ? s : 1;
  }

  const X = rawX.map((row) => row.map((v, d) => (v - means[d]) / stds[d]));
  const weights = Array(dims).fill(0);
  let bias = 0;
  const epochs = options?.epochs ?? 120;
  const lr = options?.learningRate ?? 0.12;
  const l2 = options?.l2 ?? 0.05;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = Array(dims).fill(0);
    let gradB = 0;
    for (let i = 0; i < X.length; i++) {
      let z = bias;
      for (let d = 0; d < dims; d++) z += weights[d] * X[i][d];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let d = 0; d < dims; d++) gradW[d] += err * X[i][d];
    }
    const n = X.length;
    bias -= lr * (gradB / n);
    for (let d = 0; d < dims; d++) {
      weights[d] -= lr * (gradW[d] / n + l2 * weights[d]);
    }
  }

  return {
    version: ML_MODEL_VERSION,
    weights,
    bias,
    featureMeans: means,
    featureStds: stds,
  };
}

export function predictLogisticProbability(model: LogisticModel, record: MlAttemptRecord): number {
  const vec = recordToVector(record);
  let z = model.bias;
  for (let d = 0; d < model.weights.length; d++) {
    const std = model.featureStds[d] || 1;
    z += model.weights[d] * ((vec[d] - model.featureMeans[d]) / std);
  }
  return sigmoid(z);
}

function computeRocAuc(yTrue: readonly number[], yProb: readonly number[]): number {
  const positives = yProb.filter((_, i) => yTrue[i] === 1);
  const negatives = yProb.filter((_, i) => yTrue[i] === 0);
  if (positives.length === 0 || negatives.length === 0) return 0.5;
  let wins = 0;
  for (const p of positives) {
    for (const n of negatives) {
      if (p > n) wins += 1;
      else if (p === n) wins += 0.5;
    }
  }
  return wins / (positives.length * negatives.length);
}

function computePrAuc(yTrue: readonly number[], yProb: readonly number[]): number {
  const totalPos = yTrue.reduce((acc, v) => acc + (v === 1 ? 1 : 0), 0);
  if (totalPos === 0) return 0;
  const paired = yTrue.map((y, i) => ({ y, p: yProb[i] })).sort((a, b) => b.p - a.p);
  let tp = 0;
  let fp = 0;
  let prevRecall = 0;
  let area = 0;
  for (const item of paired) {
    if (item.y === 1) tp += 1;
    else fp += 1;
    const recall = tp / totalPos;
    const precision = tp / (tp + fp);
    area += (recall - prevRecall) * precision;
    prevRecall = recall;
  }
  return area;
}

export function evaluateBinaryPredictions(
  yTrue: readonly number[],
  yProb: readonly number[],
  threshold = 0.5
): MlEvaluationMetrics {
  const n = yTrue.length;
  if (n === 0) {
    return {
      sampleCount: 0,
      positiveCount: 0,
      negativeCount: 0,
      accuracy: 0,
      precision: 0,
      recall: 0,
      macroF1: 0,
      brierScore: 0,
      logLoss: 0,
      rocAuc: 0.5,
      prAuc: 0,
      calibrationBins: [],
    };
  }

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let brierSum = 0;
  let logLossSum = 0;
  let positiveCount = 0;
  let negativeCount = 0;
  const bins: Array<{ sumP: number; sumY: number; count: number }> = Array.from({ length: 5 }, () => ({
    sumP: 0,
    sumY: 0,
    count: 0,
  }));

  for (let i = 0; i < n; i++) {
    const p = Math.max(0, Math.min(1, yProb[i]));
    const pSafe = Math.max(1e-6, Math.min(1 - 1e-6, p));
    const y = yTrue[i] === 1 ? 1 : 0;
    if (y === 1) positiveCount += 1;
    else negativeCount += 1;
    const pred = p >= threshold ? 1 : 0;
    if (pred === 1 && y === 1) tp += 1;
    else if (pred === 1 && y === 0) fp += 1;
    else if (pred === 0 && y === 0) tn += 1;
    else fn += 1;

    brierSum += (p - y) ** 2;
    logLossSum += -(y * Math.log(pSafe) + (1 - y) * Math.log(1 - pSafe));
    const bIdx = Math.min(4, Math.floor(p * 5));
    bins[bIdx].sumP += p;
    bins[bIdx].sumY += y;
    bins[bIdx].count += 1;
  }

  const precisionPos = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recallPos = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1Pos = precisionPos + recallPos > 0 ? (2 * precisionPos * recallPos) / (precisionPos + recallPos) : 0;

  const precisionNeg = tn + fn > 0 ? tn / (tn + fn) : 0;
  const recallNeg = tn + fp > 0 ? tn / (tn + fp) : 0;
  const f1Neg = precisionNeg + recallNeg > 0 ? (2 * precisionNeg * recallNeg) / (precisionNeg + recallNeg) : 0;

  const calibrationBins: MlCalibrationBin[] = bins
    .map((b, idx) => ({
      binLow: idx * 0.2,
      binHigh: (idx + 1) * 0.2,
      count: b.count,
      meanPredicted: b.count > 0 ? Math.round((b.sumP / b.count) * 1000) / 1000 : 0,
      empiricalRate: b.count > 0 ? Math.round((b.sumY / b.count) * 1000) / 1000 : 0,
    }))
    .filter((b) => b.count > 0);

  return {
    sampleCount: n,
    positiveCount,
    negativeCount,
    accuracy: Math.round(((tp + tn) / n) * 1000) / 1000,
    precision: Math.round(precisionPos * 1000) / 1000,
    recall: Math.round(recallPos * 1000) / 1000,
    macroF1: Math.round(((f1Pos + f1Neg) / 2) * 1000) / 1000,
    brierScore: Math.round((brierSum / n) * 1000) / 1000,
    logLoss: Math.round((logLossSum / n) * 1000) / 1000,
    rocAuc: Math.round(computeRocAuc(yTrue, yProb) * 1000) / 1000,
    prAuc: Math.round(computePrAuc(yTrue, yProb) * 1000) / 1000,
    calibrationBins,
  };
}

function pairedBrierDifferenceSe(
  yTrue: readonly number[],
  baselineProbs: readonly number[],
  modelProbs: readonly number[]
): number {
  const n = yTrue.length;
  if (n < 2) return Infinity;
  const diffs = yTrue.map((y, i) => (baselineProbs[i] - y) ** 2 - (modelProbs[i] - y) ** 2);
  const mean = diffs.reduce((s, d) => s + d, 0) / n;
  const variance = diffs.reduce((s, d) => s + (d - mean) ** 2, 0) / (n - 1);
  return Math.sqrt(variance / n);
}

/**
 * Compares L2 logistic regression against the constant-prior baseline using
 * multi-metric stability, class-balance, sample-size, and paired standard-error
 * uncertainty checks (ML-002). Keeps deterministic baseline active unless the
 * improvement is both meaningful and statistically stable.
 */
export function compareLogisticVsBaseline(
  train: readonly MlAttemptRecord[],
  test: readonly MlAttemptRecord[],
  options?: { validationStrategy?: MlModelComparison['validationStrategy']; foldCount?: number }
): MlModelComparison {
  const trainPrior =
    train.length > 0 ? train.reduce((s, r) => s + (r.correct ? 1 : 0), 0) / train.length : 0.5;
  const yTrue = test.map((r) => (r.correct ? 1 : 0));
  const baselineProbs = test.map(() => trainPrior);
  const model = trainLogisticRegression(train);
  const modelProbs = test.map((r) => predictLogisticProbability(model, r));

  const baselineMetrics = evaluateBinaryPredictions(yTrue, baselineProbs);
  const modelMetrics = evaluateBinaryPredictions(yTrue, modelProbs);
  const brierImprovement = Math.round((baselineMetrics.brierScore - modelMetrics.brierScore) * 1000) / 1000;
  const logLossImprovement = Math.round((baselineMetrics.logLoss - modelMetrics.logLoss) * 1000) / 1000;
  const macroF1Improvement = Math.round((modelMetrics.macroF1 - baselineMetrics.macroF1) * 1000) / 1000;
  const rawSe = pairedBrierDifferenceSe(yTrue, baselineProbs, modelProbs);
  const brierImprovementSe = Number.isFinite(rawSe) ? Math.round(rawSe * 1000) / 1000 : 1;

  const totalCount = train.length + test.length;
  const trainPos = train.filter((r) => r.correct).length;
  const trainNeg = train.length - trainPos;
  const hasBothClasses =
    trainPos > 0 && trainNeg > 0 && baselineMetrics.positiveCount > 0 && baselineMetrics.negativeCount > 0;

  let deployRecommended = false;
  let fallbackReason: string | null = null;
  if (totalCount < ML_MIN_ATTEMPTS_FOR_EVALUATION) {
    fallbackReason = `Need at least ${ML_MIN_ATTEMPTS_FOR_EVALUATION} local attempts before promoting model over deterministic rules.`;
  } else if (test.length < ML_MIN_TEST_SAMPLES_FOR_EVALUATION) {
    fallbackReason = `Need at least ${ML_MIN_TEST_SAMPLES_FOR_EVALUATION} held-out test attempts for reliable evaluation.`;
  } else if (!hasBothClasses) {
    fallbackReason = 'Both correct and incorrect examples are required in train and test sets; keeping baseline.';
  } else if (brierImprovement < ML_MIN_BRIER_IMPROVEMENT || logLossImprovement < 0) {
    fallbackReason = `Model did not achieve meaningful Brier (>=${ML_MIN_BRIER_IMPROVEMENT}) and log-loss improvement over baseline.`;
  } else if (macroF1Improvement < -ML_MAX_MACRO_F1_REGRESSION) {
    fallbackReason = 'Model regressed Macro-F1 beyond allowed tolerance; keeping baseline.';
  } else if (brierImprovement <= brierImprovementSe) {
    fallbackReason = 'Improvement is within paired standard-error noise; keeping deterministic baseline.';
  } else {
    deployRecommended = true;
  }

  return {
    modelId: 'logistic-success-l2',
    modelVersion: ML_MODEL_VERSION,
    baselineId: 'constant-prior-baseline',
    validationStrategy:
      totalCount < ML_MIN_ATTEMPTS_FOR_EVALUATION
        ? 'insufficient-data'
        : options?.validationStrategy ?? 'holdout-split',
    foldCount: options?.foldCount ?? 1,
    modelMetrics,
    baselineMetrics,
    brierImprovement,
    brierImprovementSe,
    logLossImprovement,
    macroF1Improvement,
    deployRecommended,
    fallbackReason,
  };
}

/**
 * Runs expanding-window chronological cross-validation for sequential attempt
 * streams (ML-002) and pools out-of-fold predictions for stability evaluation.
 */
export function evaluateExpandingWindowLogistic(
  records: readonly MlAttemptRecord[],
  folds = 3
): MlModelComparison {
  const sorted = [...records].sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  if (sorted.length < ML_MIN_ATTEMPTS_FOR_EVALUATION) {
    const splitIdx = Math.max(1, Math.floor(sorted.length * 0.75));
    return compareLogisticVsBaseline(sorted.slice(0, splitIdx), sorted.slice(splitIdx), {
      validationStrategy: 'insufficient-data',
      foldCount: 0,
    });
  }

  const safeFolds = Math.max(2, Math.min(5, folds));
  const initialTrain = Math.max(8, Math.floor(sorted.length * 0.4));
  const remaining = sorted.length - initialTrain;
  const step = Math.max(2, Math.floor(remaining / safeFolds));

  const yTrue: number[] = [];
  const baseProbs: number[] = [];
  const modelProbs: number[] = [];
  let executedFolds = 0;

  for (let start = initialTrain; start < sorted.length; start += step) {
    const end = Math.min(sorted.length, start + step);
    const train = sorted.slice(0, start);
    const test = sorted.slice(start, end);
    if (test.length === 0) break;
    const prior = train.reduce((s, r) => s + (r.correct ? 1 : 0), 0) / train.length;
    const model = trainLogisticRegression(train);
    for (const r of test) {
      yTrue.push(r.correct ? 1 : 0);
      baseProbs.push(prior);
      modelProbs.push(predictLogisticProbability(model, r));
    }
    executedFolds += 1;
  }

  const baselineMetrics = evaluateBinaryPredictions(yTrue, baseProbs);
  const modelMetrics = evaluateBinaryPredictions(yTrue, modelProbs);
  const brierImprovement = Math.round((baselineMetrics.brierScore - modelMetrics.brierScore) * 1000) / 1000;
  const logLossImprovement = Math.round((baselineMetrics.logLoss - modelMetrics.logLoss) * 1000) / 1000;
  const macroF1Improvement = Math.round((modelMetrics.macroF1 - baselineMetrics.macroF1) * 1000) / 1000;
  const rawSe = pairedBrierDifferenceSe(yTrue, baseProbs, modelProbs);
  const brierImprovementSe = Number.isFinite(rawSe) ? Math.round(rawSe * 1000) / 1000 : 1;

  const hasBothClasses = baselineMetrics.positiveCount > 0 && baselineMetrics.negativeCount > 0;
  let deployRecommended = false;
  let fallbackReason: string | null = null;
  if (yTrue.length < ML_MIN_TEST_SAMPLES_FOR_EVALUATION) {
    fallbackReason = `Need at least ${ML_MIN_TEST_SAMPLES_FOR_EVALUATION} out-of-fold validation attempts.`;
  } else if (!hasBothClasses) {
    fallbackReason = 'Validation folds lack both correct and incorrect outcomes; keeping baseline.';
  } else if (brierImprovement < ML_MIN_BRIER_IMPROVEMENT || logLossImprovement < 0) {
    fallbackReason = `Out-of-fold Brier (>=${ML_MIN_BRIER_IMPROVEMENT}) and log-loss did not consistently beat baseline.`;
  } else if (macroF1Improvement < -ML_MAX_MACRO_F1_REGRESSION) {
    fallbackReason = 'Out-of-fold Macro-F1 regressed beyond allowed tolerance; keeping baseline.';
  } else if (brierImprovement <= brierImprovementSe) {
    fallbackReason = 'Out-of-fold improvement is within paired standard-error noise; keeping deterministic baseline.';
  } else {
    deployRecommended = true;
  }

  return {
    modelId: 'logistic-success-l2',
    modelVersion: ML_MODEL_VERSION,
    baselineId: 'constant-prior-baseline',
    validationStrategy: 'expanding-window-time',
    foldCount: executedFolds,
    modelMetrics,
    baselineMetrics,
    brierImprovement,
    brierImprovementSe,
    logLossImprovement,
    macroF1Improvement,
    deployRecommended,
    fallbackReason,
  };
}

function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Computes outlier-resistant rhythmic stability statistics (Median, MAD, IQR,
 * 10% trimmed mean, and OLS trend slope).
 */
export function computeRobustTimingStats(timingOffsetsMs: readonly number[]): RobustTimingStats {
  const finite = timingOffsetsMs.filter((v) => Number.isFinite(v));
  if (finite.length === 0) {
    return {
      count: 0,
      sufficientData: false,
      medianMs: 0,
      madMs: 0,
      iqrMs: 0,
      trimmedMeanMs: 0,
      slopeMsPerSample: 0,
      outlierCount: 0,
      stabilityScore: 0,
    };
  }

  const sorted = [...finite].sort((a, b) => a - b);
  const med = median(sorted);
  const absDevs = sorted.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  const mad = median(absDevs);
  const q1 = median(sorted.slice(0, Math.floor(sorted.length / 2)));
  const q3 = median(sorted.slice(Math.ceil(sorted.length / 2)));
  const iqr = Math.max(0, q3 - q1);

  const trimCount = Math.floor(sorted.length * 0.1);
  const trimmedSlice = sorted.slice(trimCount, sorted.length - trimCount || sorted.length);
  const trimmedMean = trimmedSlice.reduce((s, v) => s + v, 0) / trimmedSlice.length;

  const n = finite.length;
  const xMean = (n - 1) / 2;
  const yMean = finite.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (finite[i] - yMean);
    den += (i - xMean) ** 2;
  }
  const slope = den > 0 ? num / den : 0;

  const outlierThreshold = mad > 0 ? (3.5 * mad) / 0.6745 : 150;
  const outlierCount = finite.filter((v) => Math.abs(v - med) > outlierThreshold).length;
  const stabilityScore = Math.max(0, Math.min(1, 1 - mad / 90));

  return {
    count: n,
    sufficientData: n >= ML_MIN_SESSIONS_FOR_TIMING_STATS,
    medianMs: Math.round(med * 10) / 10,
    madMs: Math.round(mad * 10) / 10,
    iqrMs: Math.round(iqr * 10) / 10,
    trimmedMeanMs: Math.round(trimmedMean * 10) / 10,
    slopeMsPerSample: Math.round(slope * 100) / 100,
    outlierCount,
    stabilityScore: Math.round(stabilityScore * 100) / 100,
  };
}

/**
 * Deterministic, normalized K-Means clustering for exploratory attempt-pattern
 * grouping (ML-006). Never interprets clusters as learner diagnoses, and refuses
 * to cluster tiny datasets (< ML_MIN_ATTEMPTS_FOR_CLUSTERING).
 */
export function clusterLearningPatterns(
  records: readonly MlAttemptRecord[],
  k = 3
): MlClusterSummary[] {
  if (records.length < ML_MIN_ATTEMPTS_FOR_CLUSTERING) return [];

  const rawPoints = records.map((r) => [r.outcome.accuracy, r.features.difficulty, r.features.usedHint]);

  // Compute min-max normalization bounds with safe constant-feature handling
  const mins = [0, 1, 2].map((d) => Math.min(...rawPoints.map((p) => p[d])));
  const maxs = [0, 1, 2].map((d) => Math.max(...rawPoints.map((p) => p[d])));
  const spans = [0, 1, 2].map((d) => maxs[d] - mins[d]);

  // Degenerate identical dataset -> single descriptive cluster rather than arbitrary splits
  if (spans[0] < 1e-6 && spans[1] < 1e-6 && spans[2] < 1e-6) {
    return [
      {
        clusterId: 0,
        label: 'Uniform practice attempts',
        size: rawPoints.length,
        isExploratory: true,
        centroid: {
          accuracy: Math.round(rawPoints[0][0] * 100) / 100,
          difficulty: Math.round(rawPoints[0][1] * 100) / 100,
          hintRate: Math.round(rawPoints[0][2] * 100) / 100,
        },
      },
    ];
  }

  // Weight binary hint indicator slightly lower so it does not overwhelm continuous accuracy/difficulty
  const featureWeights = [1.0, 1.0, 0.7];
  const normPoints = rawPoints.map((p) =>
    [0, 1, 2].map((d) => (spans[d] > 1e-6 ? ((p[d] - mins[d]) / spans[d]) * featureWeights[d] : 0))
  );

  const clampedK = Math.max(2, Math.min(k, normPoints.length));
  const order = normPoints
    .map((_, idx) => idx)
    .sort((a, b) => rawPoints[a][0] - rawPoints[b][0] || rawPoints[a][1] - rawPoints[b][1]);
  const centroids: number[][] = [];
  for (let c = 0; c < clampedK; c++) {
    const pick = order[Math.min(order.length - 1, Math.floor((c * (order.length - 1)) / (clampedK - 1)))];
    centroids.push([...normPoints[pick]]);
  }

  const assignments = Array<number>(normPoints.length).fill(0);
  for (let iter = 0; iter < 15; iter++) {
    let changed = false;
    for (let i = 0; i < normPoints.length; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < clampedK; c++) {
        const d =
          (normPoints[i][0] - centroids[c][0]) ** 2 +
          (normPoints[i][1] - centroids[c][1]) ** 2 +
          (normPoints[i][2] - centroids[c][2]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    if (!changed) break;

    for (let c = 0; c < clampedK; c++) {
      const members = normPoints.filter((_, i) => assignments[i] === c);
      if (members.length === 0) continue;
      centroids[c] = [0, 1, 2].map((d) => members.reduce((s, p) => s + p[d], 0) / members.length);
    }
  }

  return Array.from({ length: clampedK }, (_, idx) => idx)
    .map((idx) => {
      const memberRaw = rawPoints.filter((_, i) => assignments[i] === idx);
      if (memberRaw.length === 0) return null;
      const acc = memberRaw.reduce((s, p) => s + p[0], 0) / memberRaw.length;
      const diff = memberRaw.reduce((s, p) => s + p[1], 0) / memberRaw.length;
      const hint = memberRaw.reduce((s, p) => s + p[2], 0) / memberRaw.length;
      const label =
        hint >= 0.45
          ? 'Hint-assisted attempts'
          : acc >= 0.8 && hint < 0.25
            ? 'Higher accuracy, unassisted'
            : acc < 0.6 && diff >= 0.6
              ? 'Lower accuracy, higher difficulty'
              : 'Mixed practice attempts';
      return {
        clusterId: idx,
        label,
        size: memberRaw.length,
        isExploratory: true as const,
        centroid: {
          accuracy: Math.round(acc * 100) / 100,
          difficulty: Math.round(diff * 100) / 100,
          hintRate: Math.round(hint * 100) / 100,
        },
      };
    })
    .filter((c): c is MlClusterSummary => c !== null);
}

/**
 * Skill-specific Beta-posterior adaptive difficulty selector (ML-003).
 *
 * When `skillId` is provided, strictly filters attempts to that skill so strong
 * or weak results in one skill NEVER shift another skill's difficulty.
 * Hint-assisted successes contribute reduced credit (0.6) so hinted passes do
 * not prematurely inflate difficulty.
 */
export function recommendNextDifficulty(
  recentRecords: readonly MlAttemptRecord[],
  targetSuccessRate = 0.78,
  skillId?: string
): AdaptiveDifficultyRecommendation {
  const scoped = skillId ? recentRecords.filter((r) => r.skillId === skillId) : recentRecords;
  const n = scoped.length;

  if (n < ML_MIN_ATTEMPTS_FOR_DIFFICULTY) {
    return {
      skillId: skillId ?? null,
      recommendedDifficulty: 0.4,
      targetSuccessRate,
      estimatedSuccessRate: 0.75,
      sampleCount: n,
      sampleCoverageHeuristic: Math.round((n / ML_MIN_ATTEMPTS_FOR_DIFFICULTY) * 100) / 100,
      usedFallback: true,
      reason: skillId
        ? `Insufficient attempts for skill "${skillId}" (<${ML_MIN_ATTEMPTS_FOR_DIFFICULTY}); using safe starter difficulty.`
        : `Insufficient attempts (<${ML_MIN_ATTEMPTS_FOR_DIFFICULTY}); using deterministic starter difficulty.`,
    };
  }

  // Discount hint-assisted successes conservatively; reward unassisted transfer slightly
  let weightedSuccess = 0;
  let totalWeight = 0;
  let weightedDiff = 0;
  for (const r of scoped) {
    const weight = r.features.isTransfer === 1 ? 1.15 : 1.0;
    const credit = r.correct ? (r.features.usedHint === 1 ? 0.6 : 1.0) : 0;
    weightedSuccess += credit * weight;
    weightedDiff += r.features.difficulty * weight;
    totalWeight += weight;
  }

  // Beta posterior with weak prior Beta(2, 2)
  const meanSuccess = (weightedSuccess + 2) / (totalWeight + 4);
  const avgDiff = weightedDiff / totalWeight;
  const delta = (meanSuccess - targetSuccessRate) * 0.45;
  const nextDiff = Math.max(0.1, Math.min(1, avgDiff + delta));

  return {
    skillId: skillId ?? null,
    recommendedDifficulty: Math.round(nextDiff * 100) / 100,
    targetSuccessRate,
    estimatedSuccessRate: Math.round(meanSuccess * 100) / 100,
    sampleCount: n,
    sampleCoverageHeuristic: Math.round(Math.min(1, n / 20) * 100) / 100,
    usedFallback: false,
    reason:
      delta > 0.03
        ? 'Skill success rate exceeds target zone — nudge difficulty slightly higher.'
        : delta < -0.03
          ? 'Skill success rate below target zone — step difficulty slightly easier to rebuild fluency.'
          : 'Skill success rate sits inside the target challenge zone (~78%).',
  };
}

export function recommendDifficultyBySkill(
  records: readonly MlAttemptRecord[],
  targetSuccessRate = 0.78
): AdaptiveDifficultyRecommendation[] {
  const skillIds = Array.from(new Set(records.map((r) => r.skillId)));
  return skillIds
    .map((skillId) => recommendNextDifficulty(records, targetSuccessRate, skillId))
    .sort((a, b) => b.sampleCount - a.sampleCount);
}
