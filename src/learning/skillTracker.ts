import { MAX_RECENT_FINGERPRINTS, recordRecentFingerprint } from './exercise/exerciseRegistry';
import { buildEvidenceDimensions, evaluateSkillMastery } from './masteryRules';
import {
  classifyReviewOutcome,
  isDelayedReviewEligible,
  scheduleNextReview,
} from './reviewScheduler';
import {
  SKILL_CATALOG,
  SKILL_CATALOG_VERSION,
  createEmptySkillEvidence,
  getLessonSkillMapping,
  isKnownSkillId,
  sanitizeSkillEvidenceMap,
} from './skillCatalog';
import {
  AssistanceLevel,
  DimensionAvailability,
  DimensionEvaluationResult,
  EvidenceCategory,
  EvidenceSourceCategory,
  ExerciseType,
  ExposureStatus,
  ReviewState,
  SkillErrorCategory,
  SkillEvidence,
  TransferEvidence,
} from './skillTypes';

export const MAX_EXERCISE_ATTEMPTS = 300;
const ROLLING_WINDOW_SIZE = 12;

export interface ExerciseAttemptSummary {
  id: string;
  exerciseId: string;
  fingerprint: string;
  generatorId: string;
  generatorVersion: number;
  seed: number;
  exerciseType: ExerciseType;
  targetSkillIds: string[];
  supportingSkillIds: string[];
  difficulty: number;
  correct: boolean;
  accuracy: number; // 0..1
  usedHint: boolean;
  responseMs: number | null;
  timingStability: number | null;
  errorCategories: SkillErrorCategory[];
  sessionId?: string;
  timestampMs: number;
  isTransferAttempt?: boolean;
  unfamiliarContext?: boolean;
  transferEvidence?: TransferEvidence;
  pedagogicalStage?: string | number;
  pedagogicalStageLabel?: string;
  evidenceChannel?: string;
  evidenceConfidence?: number;
  quarantineReason?: string;
  taskMode?: string;
  stimulusId?: string;
  stimulusSource?: 'generated' | 'repertoire';
  stimulusSourceCategory?: 'unfamiliar-generated' | 'unfamiliar-repertoire' | 'practiced-repertoire';
  unfamiliarContextReason?: string;
  isFirstAttempt?: boolean;
  assessedDimensions?: string[];
  dimensionResults?: DimensionEvaluationResult[];
  invalidationReason?: string;
  /** Phase 20 WP-20E backward-compatible evidence metadata */
  evidenceVersion?: 1;
  evidenceCategory?: EvidenceCategory;
  sourceCategory?: EvidenceSourceCategory;
  itemId?: string;
  exposureStatus?: ExposureStatus;
  assistanceLevel?: AssistanceLevel;
  evaluatorVersion?: string;
  measuredDimensions?: string[];
  unavailableDimensions?: string[];
  constraintResults?: DimensionEvaluationResult[];
}

export interface LearningPreferences {
  dailyGoalMinutes: number;
  hintsEnabledByDefault: boolean;
  showInstructionalKeyHighlights?: boolean;
}

export interface PersistedLearningState {
  catalogVersion: number;
  skillEvidence: Record<string, SkillEvidence>;
  reviewStates: Record<string, ReviewState>;
  attemptSummaries: ExerciseAttemptSummary[];
  recentFingerprints: string[];
  preferences: LearningPreferences;
}

export const DEFAULT_LEARNING_PREFERENCES: LearningPreferences = {
  dailyGoalMinutes: 10,
  hintsEnabledByDefault: true,
  showInstructionalKeyHighlights: true,
};

export function resolveShowInstructionalKeyHighlights(
  preferences?: Partial<LearningPreferences> | null
): boolean {
  return typeof preferences?.showInstructionalKeyHighlights === 'boolean'
    ? preferences.showInstructionalKeyHighlights
    : (DEFAULT_LEARNING_PREFERENCES.showInstructionalKeyHighlights ?? true);
}

export function createEmptyLearningState(): PersistedLearningState {
  return {
    catalogVersion: SKILL_CATALOG_VERSION,
    skillEvidence: {},
    reviewStates: {},
    attemptSummaries: [],
    recentFingerprints: [],
    preferences: { ...DEFAULT_LEARNING_PREFERENCES },
  };
}

const VALID_EXERCISE_TYPES: ReadonlySet<ExerciseType> = new Set([
  'staff-note-identification',
  'keyboard-note-finding',
  'note-to-sound',
  'sound-to-note',
  'note-sequence-performance',
  'rhythm-clap-or-tap',
  'rhythm-performance',
  'simple-sight-reading',
  'melody-imitation',
  'hand-coordination',
  'interval-identification',
  'chord-identification',
  'scale-practice',
]);

const VALID_ERRORS: ReadonlySet<SkillErrorCategory> = new Set([
  'wrong-pitch',
  'wrong-octave',
  'missed-note',
  'extra-note',
  'wrong-order',
  'early-onset',
  'late-onset',
  'short-duration',
  'long-duration',
  'incomplete-chord',
  'wrong-hand',
  'rhythm-mismatch',
  'timeout',
  'unsupported-input',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

const VALID_EVIDENCE_CATEGORIES: ReadonlySet<EvidenceCategory> = new Set([
  'acquisition',
  'retention',
  'transfer',
  'independence',
]);

const VALID_ASSISTANCE_LEVELS: ReadonlySet<AssistanceLevel> = new Set([
  'none',
  'hint',
  'demonstration',
  'guided',
]);

const VALID_SOURCE_CATEGORIES: ReadonlySet<EvidenceSourceCategory> = new Set([
  'lesson',
  'synthetic',
  'curatedRepertoire',
  'userImport',
]);

const VALID_EXPOSURE_STATUSES: ReadonlySet<ExposureStatus> = new Set([
  'new',
  'seen',
  'rehearsed',
  'unknown',
]);

function normalizeDimensionResultsList(raw: unknown): DimensionEvaluationResult[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const normalized = raw
    .filter(
      (d): d is Record<string, unknown> =>
        isPlainObject(d) && typeof d.dimension === 'string' && Boolean(d.dimension.trim())
    )
    .map((d) => ({
      dimension: String(d.dimension).trim().slice(0, 64),
      passed: Boolean(d.passed),
      ...(typeof d.label === 'string' && d.label.trim() ? { label: d.label.trim().slice(0, 120) } : {}),
      ...(typeof d.score === 'number' && Number.isFinite(d.score)
        ? { score: Math.max(0, Math.min(1, d.score)) }
        : {}),
      ...(typeof d.detail === 'string' && d.detail.trim() ? { detail: d.detail.trim().slice(0, 240) } : {}),
      ...(typeof d.evidenceSummary === 'string' && d.evidenceSummary.trim()
        ? { evidenceSummary: d.evidenceSummary.trim().slice(0, 240) }
        : {}),
      ...(d.availability === 'directly-measurable' ||
      d.availability === 'estimated' ||
      d.availability === 'unavailable'
        ? { availability: d.availability as DimensionAvailability }
        : {}),
      ...(typeof d.required === 'boolean' ? { required: d.required } : {}),
    }));
  return normalized.length > 0 ? normalized : undefined;
}

export function resolveAttemptAssistanceLevel(
  attempt: Pick<ExerciseAttemptSummary, 'assistanceLevel' | 'usedHint'>
): AssistanceLevel {
  if (attempt.assistanceLevel && VALID_ASSISTANCE_LEVELS.has(attempt.assistanceLevel)) {
    return attempt.assistanceLevel;
  }
  return attempt.usedHint ? 'hint' : 'none';
}

export function resolveAttemptSourceCategory(
  attempt: Pick<
    ExerciseAttemptSummary,
    'sourceCategory' | 'stimulusSourceCategory' | 'stimulusSource' | 'taskMode'
  >
): EvidenceSourceCategory {
  if (attempt.sourceCategory && VALID_SOURCE_CATEGORIES.has(attempt.sourceCategory)) {
    return attempt.sourceCategory;
  }
  if (
    attempt.stimulusSourceCategory === 'unfamiliar-repertoire' ||
    attempt.stimulusSourceCategory === 'practiced-repertoire'
  ) {
    return 'curatedRepertoire';
  }
  if (attempt.stimulusSourceCategory === 'unfamiliar-generated') {
    return 'synthetic';
  }
  if (attempt.stimulusSource === 'repertoire') {
    return 'curatedRepertoire';
  }
  return 'lesson';
}

export function resolveAttemptItemId(
  attempt: Pick<ExerciseAttemptSummary, 'itemId' | 'stimulusId' | 'fingerprint' | 'exerciseType' | 'seed'>
): string {
  const item = attempt.itemId?.trim();
  if (item) return item;
  const stim = attempt.stimulusId?.trim();
  if (stim) return stim;
  const fp = attempt.fingerprint?.trim();
  if (fp) return fp;
  return `${attempt.exerciseType}:${attempt.seed}`;
}

export function classifyAttemptEvidenceCategory(
  attempt: Pick<
    ExerciseAttemptSummary,
    | 'evidenceCategory'
    | 'correct'
    | 'accuracy'
    | 'usedHint'
    | 'assistanceLevel'
    | 'timestampMs'
    | 'transferEvidence'
    | 'isTransferAttempt'
    | 'unfamiliarContext'
    | 'exposureStatus'
    | 'taskMode'
    | 'evidenceChannel'
    | 'pedagogicalStage'
  >,
  priorSameSkillAttempts: ReadonlyArray<Pick<ExerciseAttemptSummary, 'timestampMs'>> = []
): EvidenceCategory {
  const assistance = resolveAttemptAssistanceLevel(attempt);
  const sortedPrior = [...priorSameSkillAttempts].sort((a, b) => a.timestampMs - b.timestampMs);
  const lastPrior = sortedPrior.length > 0 ? sortedPrior[sortedPrior.length - 1] : null;
  const delayedEligible =
    lastPrior !== null && isDelayedReviewEligible(lastPrior.timestampMs, attempt.timestampMs);

  if (attempt.evidenceCategory && VALID_EVIDENCE_CATEGORIES.has(attempt.evidenceCategory)) {
    // Immediate same-session retries cannot masquerade as delayed retention
    if (attempt.evidenceCategory === 'retention' && !delayedEligible) {
      return assistance === 'none' && attempt.correct && sortedPrior.length > 0
        ? 'independence'
        : 'acquisition';
    }
    return attempt.evidenceCategory;
  }

  const isSuccess = attempt.correct && attempt.accuracy >= 0.75;
  if (isSuccess && delayedEligible) {
    return 'retention';
  }

  const hasVerifiedTransfer =
    attempt.transferEvidence !== undefined
      ? attempt.transferEvidence.isTransferAttempt && attempt.transferEvidence.verified
      : Boolean(attempt.isTransferAttempt && attempt.unfamiliarContext);
  if (isSuccess && hasVerifiedTransfer && attempt.exposureStatus !== 'rehearsed') {
    return 'transfer';
  }

  if (assistance !== 'none' || !isSuccess) {
    return 'acquisition';
  }

  const stageStr = String(attempt.pedagogicalStage ?? '');
  const isCreativeTask =
    attempt.taskMode === 'creative' ||
    attempt.evidenceChannel === 'creation' ||
    stageStr === 'G' ||
    /^C[1-7]$/.test(stageStr);

  if (sortedPrior.length === 0 && !isCreativeTask) {
    return 'acquisition';
  }

  return 'independence';
}

export function normalizeExerciseAttemptSummary(raw: unknown): ExerciseAttemptSummary | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.exerciseId !== 'string' || !raw.exerciseId.trim()) return null;
  if (!VALID_EXERCISE_TYPES.has(raw.exerciseType as ExerciseType)) return null;

  const targetSkillIds = Array.isArray(raw.targetSkillIds)
    ? raw.targetSkillIds.filter((s): s is string => typeof s === 'string' && isKnownSkillId(s))
    : [];
  if (targetSkillIds.length === 0) return null;

  const supportingSkillIds = Array.isArray(raw.supportingSkillIds)
    ? raw.supportingSkillIds.filter((s): s is string => typeof s === 'string' && isKnownSkillId(s))
    : [];

  const accuracy = Number(raw.accuracy);
  const timestampMs = Number(raw.timestampMs);
  const difficulty = Number(raw.difficulty ?? 1);
  const seed = Number(raw.seed ?? 1);
  const generatorVersion = Number(raw.generatorVersion ?? 1);

  if (!Number.isFinite(accuracy) || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return null;
  }

  const responseMs =
    raw.responseMs !== null && raw.responseMs !== undefined && Number.isFinite(Number(raw.responseMs))
      ? Math.max(0, Math.round(Number(raw.responseMs)))
      : null;

  const timingStability =
    raw.timingStability !== null &&
    raw.timingStability !== undefined &&
    Number.isFinite(Number(raw.timingStability))
      ? Math.max(0, Math.min(1, Number(raw.timingStability)))
      : null;

  const errorCategories = Array.isArray(raw.errorCategories)
    ? raw.errorCategories.filter((e): e is SkillErrorCategory => VALID_ERRORS.has(e as SkillErrorCategory))
    : [];

  const evidenceConfidence =
    raw.evidenceConfidence !== null &&
    raw.evidenceConfidence !== undefined &&
    Number.isFinite(Number(raw.evidenceConfidence))
      ? Math.max(0, Math.min(1, Number(raw.evidenceConfidence)))
      : undefined;

  let transferEvidence: TransferEvidence | undefined;
  if (isPlainObject(raw.transferEvidence)) {
    const eligibleSkillIds = Array.isArray(raw.transferEvidence.eligibleSkillIds)
      ? raw.transferEvidence.eligibleSkillIds.filter(
          (s): s is string => typeof s === 'string' && isKnownSkillId(s)
        )
      : undefined;
    const transferKind =
      raw.transferEvidence.transferKind === 'unfamiliar-pattern' ||
      raw.transferEvidence.transferKind === 'unrehearsed-repertoire' ||
      raw.transferEvidence.transferKind === 'creative-ear'
        ? raw.transferEvidence.transferKind
        : undefined;
    const teCategory =
      raw.transferEvidence.stimulusSourceCategory === 'unfamiliar-generated' ||
      raw.transferEvidence.stimulusSourceCategory === 'unfamiliar-repertoire' ||
      raw.transferEvidence.stimulusSourceCategory === 'practiced-repertoire'
        ? raw.transferEvidence.stimulusSourceCategory
        : undefined;
    transferEvidence = {
      isTransferAttempt: Boolean(raw.transferEvidence.isTransferAttempt),
      unfamiliarContext: Boolean(raw.transferEvidence.unfamiliarContext),
      verified: Boolean(raw.transferEvidence.verified),
      ...(transferKind ? { transferKind } : {}),
      ...(teCategory ? { stimulusSourceCategory: teCategory } : {}),
      ...(typeof raw.transferEvidence.contextId === 'string' && raw.transferEvidence.contextId.trim()
        ? { contextId: raw.transferEvidence.contextId.trim().slice(0, 120) }
        : {}),
      ...(typeof raw.transferEvidence.contextLabel === 'string' &&
      raw.transferEvidence.contextLabel.trim()
        ? { contextLabel: raw.transferEvidence.contextLabel.trim().slice(0, 160) }
        : {}),
      ...(eligibleSkillIds && eligibleSkillIds.length > 0 ? { eligibleSkillIds } : {}),
    };
  }

  const pedagogicalStage =
    typeof raw.pedagogicalStage === 'string' && raw.pedagogicalStage.trim()
      ? raw.pedagogicalStage.trim()
      : typeof raw.pedagogicalStage === 'number' && Number.isFinite(raw.pedagogicalStage)
        ? Math.round(raw.pedagogicalStage)
        : undefined;
  const pedagogicalStageLabel =
    typeof raw.pedagogicalStageLabel === 'string' && raw.pedagogicalStageLabel.trim()
      ? raw.pedagogicalStageLabel.trim().slice(0, 160)
      : undefined;

  const stimulusSource =
    raw.stimulusSource === 'generated' || raw.stimulusSource === 'repertoire'
      ? raw.stimulusSource
      : undefined;
  const stimulusSourceCategory =
    raw.stimulusSourceCategory === 'unfamiliar-generated' ||
    raw.stimulusSourceCategory === 'unfamiliar-repertoire' ||
    raw.stimulusSourceCategory === 'practiced-repertoire'
      ? raw.stimulusSourceCategory
      : undefined;

  const assessedDimensions = Array.isArray(raw.assessedDimensions)
    ? raw.assessedDimensions
        .filter((d): d is string => typeof d === 'string' && Boolean(d.trim()))
        .map((d) => d.trim().slice(0, 64))
    : undefined;

  const dimensionResults = normalizeDimensionResultsList(raw.dimensionResults);
  const constraintResults = normalizeDimensionResultsList(raw.constraintResults);
  const measuredDimensions = Array.isArray(raw.measuredDimensions)
    ? raw.measuredDimensions
        .filter((d): d is string => typeof d === 'string' && Boolean(d.trim()))
        .map((d) => d.trim().slice(0, 64))
    : undefined;
  const unavailableDimensions = Array.isArray(raw.unavailableDimensions)
    ? raw.unavailableDimensions
        .filter((d): d is string => typeof d === 'string' && Boolean(d.trim()))
        .map((d) => d.trim().slice(0, 64))
    : undefined;

  const evidenceCategory = VALID_EVIDENCE_CATEGORIES.has(raw.evidenceCategory as EvidenceCategory)
    ? (raw.evidenceCategory as EvidenceCategory)
    : undefined;
  const sourceCategory = VALID_SOURCE_CATEGORIES.has(raw.sourceCategory as EvidenceSourceCategory)
    ? (raw.sourceCategory as EvidenceSourceCategory)
    : undefined;
  const exposureStatus = VALID_EXPOSURE_STATUSES.has(raw.exposureStatus as ExposureStatus)
    ? (raw.exposureStatus as ExposureStatus)
    : undefined;
  const assistanceLevel = VALID_ASSISTANCE_LEVELS.has(raw.assistanceLevel as AssistanceLevel)
    ? (raw.assistanceLevel as AssistanceLevel)
    : undefined;

  return {
    id: raw.id.trim(),
    exerciseId: raw.exerciseId.trim(),
    fingerprint: typeof raw.fingerprint === 'string' ? raw.fingerprint : '',
    generatorId: typeof raw.generatorId === 'string' && raw.generatorId.trim() ? raw.generatorId.trim() : 'unknown',
    generatorVersion: Number.isFinite(generatorVersion) ? Math.max(1, Math.round(generatorVersion)) : 1,
    seed: Number.isFinite(seed) ? Math.trunc(seed) : 1,
    exerciseType: raw.exerciseType as ExerciseType,
    targetSkillIds,
    supportingSkillIds,
    difficulty: Number.isFinite(difficulty) ? Math.max(1, Math.min(10, Math.round(difficulty))) : 1,
    correct: Boolean(raw.correct),
    accuracy: Math.max(0, Math.min(1, accuracy)),
    usedHint: Boolean(raw.usedHint),
    responseMs,
    timingStability,
    errorCategories,
    ...(typeof raw.sessionId === 'string' && raw.sessionId.trim()
      ? { sessionId: raw.sessionId.trim() }
      : {}),
    ...(typeof raw.isTransferAttempt === 'boolean' ? { isTransferAttempt: raw.isTransferAttempt } : {}),
    ...(typeof raw.unfamiliarContext === 'boolean' ? { unfamiliarContext: raw.unfamiliarContext } : {}),
    ...(transferEvidence ? { transferEvidence } : {}),
    ...(pedagogicalStage !== undefined ? { pedagogicalStage } : {}),
    ...(pedagogicalStageLabel ? { pedagogicalStageLabel } : {}),
    ...(typeof raw.evidenceChannel === 'string' && raw.evidenceChannel.trim()
      ? { evidenceChannel: raw.evidenceChannel.trim() }
      : {}),
    ...(evidenceConfidence !== undefined ? { evidenceConfidence } : {}),
    ...(typeof raw.quarantineReason === 'string' && raw.quarantineReason.trim()
      ? { quarantineReason: raw.quarantineReason.trim() }
      : {}),
    ...(typeof raw.taskMode === 'string' && raw.taskMode.trim()
      ? { taskMode: raw.taskMode.trim().slice(0, 64) }
      : {}),
    ...(typeof raw.stimulusId === 'string' && raw.stimulusId.trim()
      ? { stimulusId: raw.stimulusId.trim().slice(0, 140) }
      : {}),
    ...(stimulusSource ? { stimulusSource } : {}),
    ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
    ...(typeof raw.unfamiliarContextReason === 'string' && raw.unfamiliarContextReason.trim()
      ? { unfamiliarContextReason: raw.unfamiliarContextReason.trim().slice(0, 200) }
      : {}),
    ...(typeof raw.isFirstAttempt === 'boolean' ? { isFirstAttempt: raw.isFirstAttempt } : {}),
    ...(assessedDimensions && assessedDimensions.length > 0 ? { assessedDimensions } : {}),
    ...(dimensionResults && dimensionResults.length > 0 ? { dimensionResults } : {}),
    ...(typeof raw.invalidationReason === 'string' && raw.invalidationReason.trim()
      ? { invalidationReason: raw.invalidationReason.trim().slice(0, 200) }
      : {}),
    ...(raw.evidenceVersion === 1 ? { evidenceVersion: 1 as const } : {}),
    ...(evidenceCategory ? { evidenceCategory } : {}),
    ...(sourceCategory ? { sourceCategory } : {}),
    ...(typeof raw.itemId === 'string' && raw.itemId.trim()
      ? { itemId: raw.itemId.trim().slice(0, 140) }
      : {}),
    ...(exposureStatus ? { exposureStatus } : {}),
    ...(assistanceLevel ? { assistanceLevel } : {}),
    ...(typeof raw.evaluatorVersion === 'string' && raw.evaluatorVersion.trim()
      ? { evaluatorVersion: raw.evaluatorVersion.trim().slice(0, 64) }
      : {}),
    ...(measuredDimensions && measuredDimensions.length > 0 ? { measuredDimensions } : {}),
    ...(unavailableDimensions && unavailableDimensions.length > 0 ? { unavailableDimensions } : {}),
    ...(constraintResults && constraintResults.length > 0 ? { constraintResults } : {}),
    timestampMs: Math.round(timestampMs),
  };
}

export function normalizeReviewState(raw: unknown): ReviewState | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.skillId !== 'string' || !isKnownSkillId(raw.skillId.trim())) return null;
  const dueAt = Number(raw.dueAt);
  const intervalDays = Number(raw.intervalDays);
  if (!Number.isFinite(dueAt) || !Number.isFinite(intervalDays) || intervalDays < 0) {
    return null;
  }
  const lastOutcome =
    raw.lastOutcome === 'again' ||
    raw.lastOutcome === 'hard' ||
    raw.lastOutcome === 'good' ||
    raw.lastOutcome === 'easy'
      ? raw.lastOutcome
      : null;

  return {
    skillId: raw.skillId.trim(),
    dueAt: Math.round(dueAt),
    intervalDays: Math.max(0.25, intervalDays),
    successfulReviews: Math.max(0, Math.round(Number(raw.successfulReviews ?? 0) || 0)),
    recentFailures: Math.max(0, Math.round(Number(raw.recentFailures ?? 0) || 0)),
    lastReviewedAt:
      raw.lastReviewedAt !== null && raw.lastReviewedAt !== undefined && Number.isFinite(Number(raw.lastReviewedAt))
        ? Math.round(Number(raw.lastReviewedAt))
        : null,
    lastOutcome,
  };
}

export function sanitizeReviewStateMap(raw: unknown): Record<string, ReviewState> {
  const result: Record<string, ReviewState> = {};
  const entries = Array.isArray(raw) ? raw : isPlainObject(raw) ? Object.values(raw) : [];
  for (const item of entries) {
    const normalized = normalizeReviewState(item);
    if (normalized) {
      result[normalized.skillId] = normalized;
    }
  }
  return result;
}

export function normalizeLearningState(raw: unknown): PersistedLearningState {
  if (!isPlainObject(raw)) return createEmptyLearningState();

  const skillEvidence = sanitizeSkillEvidenceMap(raw.skillEvidence);
  const reviewStates = sanitizeReviewStateMap(raw.reviewStates);

  const attemptMap = new Map<string, ExerciseAttemptSummary>();
  if (Array.isArray(raw.attemptSummaries)) {
    for (const item of raw.attemptSummaries) {
      const normalized = normalizeExerciseAttemptSummary(item);
      if (normalized && !attemptMap.has(normalized.id)) {
        attemptMap.set(normalized.id, normalized);
      }
    }
  }
  const attemptSummaries = Array.from(attemptMap.values())
    .sort((a, b) => a.timestampMs - b.timestampMs)
    .slice(-MAX_EXERCISE_ATTEMPTS);

  const recentFingerprints = Array.isArray(raw.recentFingerprints)
    ? raw.recentFingerprints
        .filter((f): f is string => typeof f === 'string' && Boolean(f.trim()))
        .slice(-MAX_RECENT_FINGERPRINTS)
    : [];

  const rawPrefs = isPlainObject(raw.preferences) ? raw.preferences : {};
  const goal = Number(rawPrefs.dailyGoalMinutes ?? DEFAULT_LEARNING_PREFERENCES.dailyGoalMinutes);
  const preferences: LearningPreferences = {
    dailyGoalMinutes: Number.isFinite(goal) ? Math.max(3, Math.min(60, Math.round(goal))) : 10,
    hintsEnabledByDefault:
      typeof rawPrefs.hintsEnabledByDefault === 'boolean'
        ? rawPrefs.hintsEnabledByDefault
        : DEFAULT_LEARNING_PREFERENCES.hintsEnabledByDefault,
    showInstructionalKeyHighlights:
      typeof rawPrefs.showInstructionalKeyHighlights === 'boolean'
        ? rawPrefs.showInstructionalKeyHighlights
        : DEFAULT_LEARNING_PREFERENCES.showInstructionalKeyHighlights,
  };

  return {
    catalogVersion: SKILL_CATALOG_VERSION,
    skillEvidence,
    reviewStates,
    attemptSummaries,
    recentFingerprints,
    preferences,
  };
}

function getIntroducedSkillSet(completedLessonIds: readonly string[]): Set<string> {
  const introduced = new Set<string>();
  for (const lessonId of completedLessonIds) {
    const mapping = getLessonSkillMapping(lessonId);
    if (mapping) {
      for (const sid of mapping.primarySkillIds) {
        introduced.add(sid);
      }
    }
  }
  return introduced;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]);
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function computeDistinctSessionDays(attempts: ReadonlyArray<ExerciseAttemptSummary>): number {
  const keys = new Set<string>();
  for (const a of attempts) {
    if (a.sessionId) {
      keys.add(`sess:${a.sessionId}`);
    } else {
      // Bucket by UTC day if explicit sessionId was not supplied
      const dayBucket = Math.floor(a.timestampMs / (24 * 60 * 60 * 1000));
      keys.add(`day:${dayBucket}`);
    }
  }
  return keys.size;
}

export function isQuarantinedAttempt(attempt: ExerciseAttemptSummary): boolean {
  if (attempt.quarantineReason && attempt.quarantineReason.trim().length > 0) return true;
  if (attempt.evidenceConfidence !== undefined && attempt.evidenceConfidence < 0.5) return true;
  return false;
}

/**
 * Recomputes skill evidence transparently from accumulated attempt summaries and existing state,
 * ensuring lesson completion, quarantined/low-confidence input, and skill mastery remain distinct.
 */
export function aggregateSkillEvidence(params: {
  skillId: string;
  attemptsForSkill: ReadonlyArray<ExerciseAttemptSummary>;
  existingEvidence?: SkillEvidence;
  reviewState?: ReviewState | null;
  isLessonIntroduced: boolean;
  nowMs: number;
}): SkillEvidence {
  const {
    skillId,
    attemptsForSkill,
    existingEvidence,
    reviewState = null,
    isLessonIntroduced,
    nowMs,
  } = params;

  const trustedOrdered = attemptsForSkill
    .filter((a) => !isQuarantinedAttempt(a))
    .sort((a, b) => a.timestampMs - b.timestampMs);
  const quarantinedAttempts = attemptsForSkill.filter((a) => isQuarantinedAttempt(a));
  const quarantineReasons = Array.from(
    new Set(
      quarantinedAttempts.map(
        (a) => a.quarantineReason?.trim() || 'low-evidence-confidence'
      )
    )
  );

  if (trustedOrdered.length === 0) {
    const base = existingEvidence
      ? { ...existingEvidence }
      : createEmptySkillEvidence(skillId);
    const mastery = evaluateSkillMastery(base, {
      isLessonIntroduced,
      distinctSessionsCount: base.attempts > 0 ? 1 : 0,
      reviewState,
      nowMs,
    });
    return {
      ...base,
      estimatedStatus: mastery.status,
      confidence: mastery.confidence,
      evidenceDimensions: mastery.dimensions ?? base.evidenceDimensions,
      ...(quarantinedAttempts.length > 0
        ? {
            quarantinedEvidenceCount: quarantinedAttempts.length,
            quarantineReasons,
          }
        : {}),
    };
  }

  const ordered = trustedOrdered;
  const recentWindow = ordered.slice(-ROLLING_WINDOW_SIZE);

  const attempts = ordered.length;
  const correctAttempts = ordered.filter((a) => a.correct).length;

  // Weighted rolling accuracy (most recent attempts carry slightly higher weight)
  let weightSum = 0;
  let weightedAccuracySum = 0;
  for (let i = 0; i < recentWindow.length; i++) {
    const weight = 1 + i * 0.15;
    weightedAccuracySum += recentWindow[i].accuracy * weight;
    weightSum += weight;
  }
  const recentAccuracy =
    weightSum > 0 ? Math.round((weightedAccuracySum / weightSum) * 1000) / 1000 : null;

  const timingValues = recentWindow
    .map((a) => a.timingStability)
    .filter((v): v is number => v !== null);
  const timingStability =
    timingValues.length > 0
      ? Math.round((timingValues.reduce((acc, v) => acc + v, 0) / timingValues.length) * 1000) / 1000
      : null;

  const responseValues = recentWindow
    .map((a) => a.responseMs)
    .filter((v): v is number => v !== null);
  const medianResponseMs = computeMedian(responseValues);

  const hintRate =
    Math.round(
      (recentWindow.filter((a) => a.usedHint).length / Math.max(1, recentWindow.length)) * 1000
    ) / 1000;

  // Variety counts distinct exercise patterns (itemId/stimulusId/fingerprint fallback to exerciseType+seed)
  const varietyKeys = new Set<string>();
  const distinctItemKeys = new Set<string>();
  const completedTaskModesSet = new Set<string>(existingEvidence?.completedTaskModes ?? []);
  const dimAccum = new Map<string, { attempts: number; passed: number; scoreSum: number }>();
  const creditedRepertoireStimuli = new Set<string>();
  const errorCounts: Partial<Record<SkillErrorCategory, number>> = {};
  const evidenceCategoryCounts: Partial<Record<EvidenceCategory, number>> = {};
  let independentCorrectCount = 0;
  let assistedAttemptCount = 0;
  let lastSuccessfulDelayedReviewAt: number | null =
    existingEvidence?.lastSuccessfulDelayedReviewAt ?? null;
  let lastPracticedAt: number | null = null;
  let transferCount = 0;
  let unfamiliarContextCount = 0;

  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i];
    const itemKey = resolveAttemptItemId(a);
    varietyKeys.add(a.fingerprint || `${a.exerciseType}:${a.seed}`);
    distinctItemKeys.add(itemKey);
    for (const err of a.errorCategories) {
      errorCounts[err] = (errorCounts[err] ?? 0) + 1;
    }
    const assistance = resolveAttemptAssistanceLevel(a);
    if (assistance !== 'none') {
      assistedAttemptCount += 1;
    }

    const invalidAttempt =
      a.errorCategories.includes('unsupported-input') ||
      a.errorCategories.includes('timeout') ||
      Boolean(a.invalidationReason);

    if (!invalidAttempt) {
      const category = classifyAttemptEvidenceCategory(a, ordered.slice(0, i));
      evidenceCategoryCounts[category] = (evidenceCategoryCounts[category] ?? 0) + 1;

      if (a.correct && a.accuracy >= 0.75 && assistance === 'none') {
        independentCorrectCount += 1;
      }
    }

    if (!invalidAttempt && a.dimensionResults && a.dimensionResults.length > 0) {
      for (const dim of a.dimensionResults) {
        if (dim.availability === 'unavailable') continue;
        const prev = dimAccum.get(dim.dimension) ?? { attempts: 0, passed: 0, scoreSum: 0 };
        prev.attempts += 1;
        if (dim.passed) prev.passed += 1;
        prev.scoreSum += typeof dim.score === 'number' ? dim.score : dim.passed ? 1 : 0;
        dimAccum.set(dim.dimension, prev);
      }
    }

    if (a.correct && a.accuracy >= 0.75 && !invalidAttempt) {
      if (a.taskMode) {
        completedTaskModesSet.add(a.taskMode);
      }
      const isDuplicateRepertoireRepeat =
        a.stimulusSource === 'repertoire' &&
        (a.isFirstAttempt === false ||
          (a.stimulusId ? creditedRepertoireStimuli.has(a.stimulusId) : false));

      if (!isDuplicateRepertoireRepeat) {
        if (a.transferEvidence) {
          const scopedToSkill =
            !a.transferEvidence.eligibleSkillIds ||
            a.transferEvidence.eligibleSkillIds.length === 0 ||
            a.transferEvidence.eligibleSkillIds.includes(skillId);
          if (scopedToSkill && a.transferEvidence.verified) {
            if (a.transferEvidence.isTransferAttempt) transferCount++;
            if (a.transferEvidence.unfamiliarContext) unfamiliarContextCount++;
            if (a.stimulusSource === 'repertoire' && a.stimulusId) {
              creditedRepertoireStimuli.add(a.stimulusId);
            }
          }
        } else {
          if (a.isTransferAttempt) transferCount++;
          if (a.unfamiliarContext) unfamiliarContextCount++;
          if (a.stimulusSource === 'repertoire' && a.stimulusId && a.isTransferAttempt) {
            creditedRepertoireStimuli.add(a.stimulusId);
          }
        }
      }
    }
    if (
      lastPracticedAt !== null &&
      a.correct &&
      a.accuracy >= 0.8 &&
      isDelayedReviewEligible(lastPracticedAt, a.timestampMs)
    ) {
      lastSuccessfulDelayedReviewAt = a.timestampMs;
    }
    lastPracticedAt = a.timestampMs;
  }

  const dimensionAccuracy: NonNullable<SkillEvidence['dimensionAccuracy']> = {};
  for (const [dimKey, stats] of dimAccum.entries()) {
    if (stats.attempts > 0) {
      dimensionAccuracy[dimKey] = {
        attempts: stats.attempts,
        passed: stats.passed,
        averageScore: Math.round((stats.scoreSum / stats.attempts) * 1000) / 1000,
      };
    }
  }
  const completedTaskModes = Array.from(completedTaskModesSet);

  // Legacy migration safeguard: keep pre-17.1 diversity-inferred transfer counts separate
  // from verified explicit transfer evidence without conflating them.
  const legacyInferredTransferCount =
    existingEvidence?.legacyInferredTransferCount !== undefined
      ? existingEvidence.legacyInferredTransferCount
      : existingEvidence &&
          existingEvidence.transferSchemaVersion === undefined &&
          (existingEvidence.transferCount ?? 0) > 0 &&
          transferCount === 0
        ? existingEvidence.transferCount
        : undefined;

  const distinctSessionsCount = computeDistinctSessionDays(ordered);

  const draftEvidence: SkillEvidence = {
    skillId,
    attempts,
    correctAttempts,
    recentAccuracy,
    timingStability,
    medianResponseMs,
    hintRate,
    lastPracticedAt,
    lastSuccessfulDelayedReviewAt,
    exerciseVarietyCount: varietyKeys.size,
    errorCounts,
    estimatedStatus: 'learning',
    confidence: 'low',
    transferCount,
    unfamiliarContextCount,
    ...(legacyInferredTransferCount !== undefined
      ? { legacyInferredTransferCount }
      : {}),
    transferSchemaVersion: 2,
    quarantinedEvidenceCount: quarantinedAttempts.length,
    ...(quarantineReasons.length > 0 ? { quarantineReasons } : {}),
    ...(completedTaskModes.length > 0 ? { completedTaskModes } : {}),
    ...(Object.keys(dimensionAccuracy).length > 0 ? { dimensionAccuracy } : {}),
    ...(Object.keys(evidenceCategoryCounts).length > 0 ? { evidenceCategoryCounts } : {}),
    independentCorrectCount,
    assistedAttemptCount,
    distinctItemCount: distinctItemKeys.size,
  };

  const evidenceDimensions = buildEvidenceDimensions({
    evidence: draftEvidence,
    distinctSessionsCount,
    reviewState,
    nowMs,
  });
  draftEvidence.evidenceDimensions = evidenceDimensions;

  const mastery = evaluateSkillMastery(draftEvidence, {
    isLessonIntroduced,
    distinctSessionsCount,
    reviewState,
    nowMs,
  });

  return {
    ...draftEvidence,
    estimatedStatus: mastery.status,
    confidence: mastery.confidence,
    evidenceDimensions: mastery.dimensions ?? evidenceDimensions,
  };
}

export function syncLessonIntroductions(
  state: PersistedLearningState,
  completedLessonIds: readonly string[],
  nowMs = Date.now()
): PersistedLearningState {
  const introducedSkills = getIntroducedSkillSet(completedLessonIds);
  if (introducedSkills.size === 0) return state;

  const nextEvidence: Record<string, SkillEvidence> = { ...state.skillEvidence };
  let changed = false;

  for (const skillId of introducedSkills) {
    if (!isKnownSkillId(skillId)) continue;
    const existing = nextEvidence[skillId];
    if (!existing) {
      const empty = createEmptySkillEvidence(skillId);
      const mastery = evaluateSkillMastery(empty, {
        isLessonIntroduced: true,
        distinctSessionsCount: 0,
        reviewState: state.reviewStates[skillId] ?? null,
        nowMs,
      });
      nextEvidence[skillId] = {
        ...empty,
        estimatedStatus: mastery.status,
        confidence: mastery.confidence,
      };
      changed = true;
    } else if (existing.estimatedStatus === 'not-introduced') {
      const mastery = evaluateSkillMastery(existing, {
        isLessonIntroduced: true,
        distinctSessionsCount: existing.attempts > 0 ? 1 : 0,
        reviewState: state.reviewStates[skillId] ?? null,
        nowMs,
      });
      nextEvidence[skillId] = {
        ...existing,
        estimatedStatus: mastery.status,
        confidence: mastery.confidence,
      };
      changed = true;
    }
  }

  return changed ? { ...state, skillEvidence: nextEvidence } : state;
}

/**
 * Records a completed exercise attempt summary, updates target skill evidence,
 * advances spaced review schedules, and tracks recent exercise fingerprints.
 */
export function recordExerciseAttempt(
  currentState: PersistedLearningState,
  rawSummary: ExerciseAttemptSummary,
  completedLessonIds: readonly string[] = []
): PersistedLearningState {
  const summary = normalizeExerciseAttemptSummary(rawSummary);
  if (!summary) return currentState;

  const dedupedAttempts = [
    ...currentState.attemptSummaries.filter((a) => a.id !== summary.id),
    summary,
  ]
    .sort((a, b) => a.timestampMs - b.timestampMs)
    .slice(-MAX_EXERCISE_ATTEMPTS);

  const recentFingerprints = summary.fingerprint
    ? recordRecentFingerprint(currentState.recentFingerprints, summary.fingerprint)
    : currentState.recentFingerprints;

  const introducedSet = getIntroducedSkillSet(completedLessonIds);
  const nextEvidence: Record<string, SkillEvidence> = { ...currentState.skillEvidence };
  const nextReviews: Record<string, ReviewState> = { ...currentState.reviewStates };

  const quarantined = isQuarantinedAttempt(summary);

  for (const skillId of summary.targetSkillIds) {
    if (!isKnownSkillId(skillId)) continue;

    const prevEvidence = nextEvidence[skillId];
    const prevReview = nextReviews[skillId] ?? null;

    if (!quarantined) {
      const outcome = classifyReviewOutcome({
        accuracy: summary.accuracy,
        usedHint: summary.usedHint,
        timingStability: summary.timingStability,
        errorCategories: summary.errorCategories,
      });

      const updatedReview = scheduleNextReview(prevReview, {
        skillId,
        outcome,
        exerciseType: summary.exerciseType,
        timestampMs: summary.timestampMs,
        previousPracticedAt: prevEvidence?.lastPracticedAt ?? null,
      });
      nextReviews[skillId] = updatedReview;
    }

    const skillAttempts = dedupedAttempts.filter((a) => a.targetSkillIds.includes(skillId));
    nextEvidence[skillId] = aggregateSkillEvidence({
      skillId,
      attemptsForSkill: skillAttempts,
      existingEvidence: prevEvidence,
      reviewState: nextReviews[skillId] ?? prevReview,
      isLessonIntroduced: introducedSet.has(skillId),
      nowMs: summary.timestampMs,
    });
  }

  return syncLessonIntroductions(
    {
      ...currentState,
      catalogVersion: SKILL_CATALOG_VERSION,
      skillEvidence: nextEvidence,
      reviewStates: nextReviews,
      attemptSummaries: dedupedAttempts,
      recentFingerprints,
    },
    completedLessonIds,
    summary.timestampMs
  );
}

export function refreshAllSkillStatuses(
  state: PersistedLearningState,
  completedLessonIds: readonly string[],
  nowMs = Date.now()
): Record<string, SkillEvidence> {
  const introduced = getIntroducedSkillSet(completedLessonIds);
  const result: Record<string, SkillEvidence> = {};

  for (const def of SKILL_CATALOG) {
    const skillAttempts = state.attemptSummaries.filter((a) =>
      a.targetSkillIds.includes(def.id)
    );
    const existing = state.skillEvidence[def.id];
    const review = state.reviewStates[def.id] ?? null;
    result[def.id] = aggregateSkillEvidence({
      skillId: def.id,
      attemptsForSkill: skillAttempts,
      existingEvidence: existing,
      reviewState: review,
      isLessonIntroduced: introduced.has(def.id),
      nowMs,
    });
  }

  return result;
}
