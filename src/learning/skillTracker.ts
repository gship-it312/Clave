import { recordRecentFingerprint } from './exercise/exerciseRegistry';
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
} from './skillCatalog';
import {
  EvidenceCategory,
  ReviewState,
  SkillErrorCategory,
  SkillEvidence,
} from './skillTypes';
import {
  ExerciseAttemptSummary,
  MAX_EXERCISE_ATTEMPTS,
  PersistedLearningState,
  classifyAttemptEvidenceCategory,
  normalizeExerciseAttemptSummary,
  resolveAttemptAssistanceLevel,
  resolveAttemptItemId,
} from './skillTrackerNormalization';

export {
  DEFAULT_LEARNING_PREFERENCES,
  MAX_EXERCISE_ATTEMPTS,
  classifyAttemptEvidenceCategory,
  createEmptyLearningState,
  normalizeExerciseAttemptSummary,
  normalizeLearningState,
  normalizeReviewState,
  resolveAttemptAssistanceLevel,
  resolveAttemptItemId,
  resolveAttemptSourceCategory,
  resolveFlowCountInMode,
  resolveFlowStartOnFirstCorrectNote,
  resolveMidiNavigationMapping,
  resolvePracticeLayoutMode,
  resolvePracticeShortcuts,
  resolveShowInstructionalKeyHighlights,
  sanitizeReviewStateMap,
} from './skillTrackerNormalization';
export type {
  ExerciseAttemptSummary,
  LearningPreferences,
  PersistedLearningState,
} from './skillTrackerNormalization';

const ROLLING_WINDOW_SIZE = 12;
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
