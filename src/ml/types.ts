export const ML_DATASET_SCHEMA_VERSION = 2;
export const ML_FEATURE_SCHEMA_VERSION = 2;
export const ML_MODEL_VERSION = 2;

// Algorithm-specific data sufficiency thresholds (ML-005)
export const ML_MIN_ATTEMPTS_FOR_EVALUATION = 20;
export const ML_MIN_TEST_SAMPLES_FOR_EVALUATION = 6;
export const ML_MIN_ATTEMPTS_FOR_BKT_SUMMARY = 3;
export const ML_MIN_ATTEMPTS_FOR_DIFFICULTY = 5;
export const ML_MIN_ATTEMPTS_FOR_CLUSTERING = 12;
export const ML_MIN_SESSIONS_FOR_TIMING_STATS = 3;

// Model promotion guardrails (ML-002)
export const ML_MIN_BRIER_IMPROVEMENT = 0.01;
export const ML_MAX_MACRO_F1_REGRESSION = 0.02;

export type MlErrorLabel =
  | 'pitch'
  | 'rhythm'
  | 'timing'
  | 'missed-note'
  | 'extra-note'
  | 'duration'
  | 'sequence'
  | 'coordination'
  | 'uncertain'
  | 'none';

export interface MlExpectedActualEvent {
  noteId: string;
  expectedMidi: number;
  actualMidi: number | null;
  expectedOnsetMs: number;
  actualOnsetMs: number | null;
  timingOffsetMs: number | null;
  expectedDurationMs: number;
  actualDurationMs: number | null;
  velocity: number | null;
  /** Always deterministic fact from input device or score; never guessed by ML. */
  sourceFact: 'midi' | 'qwerty' | 'touch' | 'score';
}

/**
 * Strictly pre-attempt, leakage-free feature vector (ML-001).
 * Every field is derived ONLY from information available strictly BEFORE this
 * attempt completed (never future attempts or end-of-session aggregates).
 */
export interface MlFeatureVector {
  // Known before the attempt outcome is observed
  difficulty: number; // normalized 0..1
  usedHint: 0 | 1;
  isTransfer: 0 | 1;
  // Strictly chronological skill-level history (attempts with timestamp < current)
  priorSkillAttempts: number;
  priorSkillAccuracy: number;
  priorSkillErrorRate: number;
  priorMeanResponseMs: number | null;
  // Strictly prior COMPLETED session history (completedAt < current timestampMs)
  priorCompletedSessionCount: number;
  priorMeanAbsTimingOffsetMs: number | null;
}

/**
 * Post-attempt observed outcome fields kept separate from predictive features
 * so callers cannot accidentally leak target/session aggregates into training.
 */
export interface MlAttemptOutcome {
  correct: boolean;
  accuracy: number; // 0..1
  responseMs: number | null;
  errorLabels: MlErrorLabel[];
  sessionNoteCount: number | null;
  sessionMeasureCount: number | null;
  sessionAvgTimingOffsetMs: number | null;
}

export interface MlAttemptRecord {
  id: string;
  userId: string;
  sessionId?: string;
  skillId: string;
  timestampMs: number;
  correct: boolean;
  errorLabels: MlErrorLabel[];
  features: MlFeatureVector;
  outcome: MlAttemptOutcome;
  events: MlExpectedActualEvent[];
}

export interface MlHumanAnnotation {
  recordId: string;
  annotatorId: string;
  label: MlErrorLabel;
  timestampMs: number;
  notes?: string;
}

export interface MlInterRaterAgreement {
  pairedCount: number;
  observedAgreement: number;
  expectedAgreement: number;
  cohenKappa: number;
  interpretation: 'insufficient-data' | 'poor' | 'fair' | 'moderate' | 'substantial' | 'almost-perfect';
}

export interface MlDatasetEnvelope {
  schemaVersion: number;
  featureSchemaVersion: number;
  createdAtIso: string;
  localOnly: true;
  optInExported: boolean;
  recordCount: number;
  records: MlAttemptRecord[];
}

export interface MlTrainTestSplit {
  strategy: 'user-and-time';
  train: MlAttemptRecord[];
  test: MlAttemptRecord[];
  trainUsers: string[];
  testUsers: string[];
  cutoffTimestampMs: number | null;
}

export interface MlCalibrationBin {
  binLow: number;
  binHigh: number;
  count: number;
  meanPredicted: number;
  empiricalRate: number;
}

export interface MlEvaluationMetrics {
  sampleCount: number;
  positiveCount: number;
  negativeCount: number;
  accuracy: number;
  precision: number;
  recall: number;
  macroF1: number;
  brierScore: number;
  logLoss: number;
  rocAuc: number;
  prAuc: number;
  calibrationBins: MlCalibrationBin[];
}

export interface MlModelComparison {
  modelId: string;
  modelVersion: number;
  baselineId: string;
  validationStrategy: 'expanding-window-time' | 'holdout-split' | 'insufficient-data';
  foldCount: number;
  modelMetrics: MlEvaluationMetrics;
  baselineMetrics: MlEvaluationMetrics;
  brierImprovement: number;
  brierImprovementSe: number;
  logLossImprovement: number;
  macroF1Improvement: number;
  deployRecommended: boolean;
  fallbackReason: string | null;
}

export interface BktParameters {
  pInit: number;
  pLearn: number;
  pGuess: number;
  pSlip: number;
}

export interface BktSkillSummary {
  skillId: string;
  attempts: number;
  /** Latent BKT probability P(L_n) that the skill is learned under assumed parameters. */
  masteryProbability: number;
  /**
   * Heuristic sample-coverage indicator (min(1, attempts / 10)), NOT a
   * statistically calibrated confidence interval (ML-004).
   */
  sampleCoverageHeuristic: number;
  /** Always true: clarifies UI/consumers must not present coverage as statistical certainty. */
  confidenceIsHeuristic: true;
  evidenceLevel: 'insufficient' | 'low' | 'moderate' | 'higher';
  sufficientData: boolean;
  params: BktParameters;
}

export interface LogisticModel {
  version: number;
  weights: number[];
  bias: number;
  featureMeans: number[];
  featureStds: number[];
}

export interface RobustTimingStats {
  count: number;
  sufficientData: boolean;
  medianMs: number;
  madMs: number;
  iqrMs: number;
  trimmedMeanMs: number;
  slopeMsPerSample: number;
  outlierCount: number;
  stabilityScore: number; // 0..1
}

export interface MlClusterSummary {
  clusterId: number;
  /** Cautious descriptive pattern label (never a learner diagnosis). */
  label: string;
  size: number;
  isExploratory: true;
  centroid: {
    accuracy: number;
    difficulty: number;
    hintRate: number;
  };
}

export interface AdaptiveDifficultyRecommendation {
  skillId: string | null;
  recommendedDifficulty: number; // 0..1
  targetSuccessRate: number;
  estimatedSuccessRate: number;
  sampleCount: number;
  /** Heuristic sample ratio (min(1, n / 20)), NOT statistical certainty. */
  sampleCoverageHeuristic: number;
  usedFallback: boolean;
  reason: string;
}
