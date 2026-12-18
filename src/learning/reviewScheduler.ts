import { getSkillDefinition } from './skillCatalog';
import {
  ExerciseType,
  ReviewState,
  SkillErrorCategory,
  SkillEvidence,
} from './skillTypes';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Minimum gap between sessions/attempts before a practice counts as a delayed review. */
export const DELAYED_REVIEW_MIN_ELAPSED_MS = 12 * 60 * 60 * 1000;

export type ReviewOutcome = 'again' | 'hard' | 'good' | 'easy';

const MOTOR_PERFORMANCE_TYPES: ReadonlySet<ExerciseType> = new Set([
  'note-sequence-performance',
  'rhythm-performance',
  'rhythm-clap-or-tap',
  'hand-coordination',
  'simple-sight-reading',
  'scale-practice',
]);

export function classifyReviewOutcome(params: {
  accuracy: number;
  usedHint: boolean;
  timingStability?: number | null;
  errorCategories?: readonly SkillErrorCategory[];
}): ReviewOutcome {
  const { accuracy, usedHint, timingStability = null, errorCategories = [] } = params;

  if (
    accuracy < 0.65 ||
    (errorCategories.includes('rhythm-mismatch') && accuracy < 0.75)
  ) {
    return 'again';
  }

  if (
    accuracy < 0.82 ||
    (usedHint && accuracy < 0.95) ||
    (timingStability !== null && timingStability < 0.55)
  ) {
    return 'hard';
  }

  if (
    accuracy >= 0.95 &&
    !usedHint &&
    (timingStability === null || timingStability >= 0.82)
  ) {
    return 'easy';
  }

  return 'good';
}

export function isDelayedReviewEligible(
  previousPracticedAt: number | null,
  currentTimestampMs: number
): boolean {
  if (previousPracticedAt === null) return false;
  return currentTimestampMs - previousPracticedAt >= DELAYED_REVIEW_MIN_ELAPSED_MS;
}

export function scheduleNextReview(
  prevState: ReviewState | null | undefined,
  params: {
    skillId: string;
    outcome: ReviewOutcome;
    exerciseType?: ExerciseType;
    timestampMs: number;
    previousPracticedAt?: number | null;
  }
): ReviewState {
  const { skillId, outcome, exerciseType, timestampMs } = params;
  const prevTimestamp = prevState?.lastReviewedAt ?? params.previousPracticedAt ?? null;
  const isDelayed = isDelayedReviewEligible(prevTimestamp, timestampMs);
  const isMotorSkill = exerciseType ? MOTOR_PERFORMANCE_TYPES.has(exerciseType) : false;
  const maxIntervalDays = isMotorSkill ? 30 : 60;

  if (!prevState) {
    let intervalDays = 1;
    let successfulReviews = 1;
    let recentFailures = 0;

    if (outcome === 'again') {
      intervalDays = 0.5; // 12 hours
      successfulReviews = 0;
      recentFailures = 1;
    } else if (outcome === 'hard') {
      intervalDays = 1;
    } else if (outcome === 'good') {
      intervalDays = 1;
    } else if (outcome === 'easy') {
      intervalDays = 2;
    }

    return {
      skillId,
      dueAt: Math.round(timestampMs + intervalDays * DAY_MS),
      intervalDays,
      successfulReviews,
      recentFailures,
      lastReviewedAt: timestampMs,
      lastOutcome: outcome,
    };
  }

  let nextIntervalDays = prevState.intervalDays;
  let successfulReviews = prevState.successfulReviews;
  let recentFailures = prevState.recentFailures;

  if (outcome === 'again') {
    nextIntervalDays = Math.max(0.25, Math.min(1, Math.round(prevState.intervalDays * 0.35 * 100) / 100));
    recentFailures = prevState.recentFailures + 1;
  } else if (outcome === 'hard') {
    nextIntervalDays = Math.max(1, Math.round(prevState.intervalDays * 0.8 * 10) / 10);
    if (isDelayed) {
      successfulReviews += 1;
    }
    recentFailures = 0;
  } else if (outcome === 'good') {
    if (isDelayed || prevState.successfulReviews === 0) {
      const factor = isMotorSkill ? 1.75 : 2.0;
      nextIntervalDays =
        prevState.intervalDays < 1
          ? 1
          : prevState.intervalDays < 2
            ? 3
            : Math.min(maxIntervalDays, Math.round(prevState.intervalDays * factor * 10) / 10);
      successfulReviews += 1;
    } else {
      // Same-day extra practice keeps a healthy short reinforcement without inflating long intervals
      nextIntervalDays = Math.max(1, prevState.intervalDays);
    }
    recentFailures = 0;
  } else if (outcome === 'easy') {
    if (isDelayed || prevState.successfulReviews === 0) {
      const factor = isMotorSkill ? 2.1 : 2.5;
      nextIntervalDays =
        prevState.intervalDays < 1
          ? 2
          : Math.min(maxIntervalDays, Math.max(2, Math.round(prevState.intervalDays * factor * 10) / 10));
      successfulReviews += 1;
    } else {
      nextIntervalDays = Math.max(1.5, prevState.intervalDays);
    }
    recentFailures = 0;
  }

  return {
    skillId,
    dueAt: Math.round(timestampMs + nextIntervalDays * DAY_MS),
    intervalDays: nextIntervalDays,
    successfulReviews,
    recentFailures,
    lastReviewedAt: timestampMs,
    lastOutcome: outcome,
  };
}

function getPrerequisiteDepth(skillId: string, visited = new Set<string>()): number {
  if (visited.has(skillId)) return 0;
  visited.add(skillId);
  const def = getSkillDefinition(skillId);
  if (!def || def.prerequisites.length === 0) return 0;
  let maxDepth = 0;
  for (const pid of def.prerequisites) {
    maxDepth = Math.max(maxDepth, 1 + getPrerequisiteDepth(pid, visited));
  }
  return maxDepth;
}

export interface DueReviewItem {
  reviewState: ReviewState;
  overdueMs: number;
  overdueRatio: number;
  prerequisiteDepth: number;
  priorityScore: number;
}

/**
 * Deterministically selects and ranks due reviews, prioritizing overdue foundational skills
 * while capping daily review volume so sessions are never overloaded.
 */
export function getDueReviews(
  reviewStates: Readonly<Record<string, ReviewState>>,
  nowMs: number,
  options?: {
    maxItems?: number;
    skillEvidenceMap?: Readonly<Record<string, SkillEvidence>>;
  }
): DueReviewItem[] {
  const maxItems = Math.max(1, options?.maxItems ?? 4);
  const due: DueReviewItem[] = [];

  for (const state of Object.values(reviewStates)) {
    if (!getSkillDefinition(state.skillId)) continue;
    if (state.dueAt > nowMs) continue;

    const overdueMs = Math.max(0, nowMs - state.dueAt);
    const intervalMs = Math.max(DAY_MS * 0.25, state.intervalDays * DAY_MS);
    const overdueRatio = overdueMs / intervalMs;
    const prerequisiteDepth = getPrerequisiteDepth(state.skillId);

    const evidence = options?.skillEvidenceMap?.[state.skillId];
    const recentWeaknessBonus =
      evidence?.recentAccuracy !== null && evidence?.recentAccuracy !== undefined
        ? (1 - evidence.recentAccuracy) * 2
        : 0;

    // Foundational skills (depth 0/1) receive priority boost alongside overdue ratio and recent failures
    const foundationalBoost = Math.max(0, 4 - prerequisiteDepth) * 0.6;
    const failureBoost = state.recentFailures * 1.25;
    const priorityScore = overdueRatio + foundationalBoost + failureBoost + recentWeaknessBonus;

    due.push({
      reviewState: state,
      overdueMs,
      overdueRatio,
      prerequisiteDepth,
      priorityScore,
    });
  }

  due.sort((a, b) => {
    if (Math.abs(b.priorityScore - a.priorityScore) > 1e-6) {
      return b.priorityScore - a.priorityScore;
    }
    if (a.prerequisiteDepth !== b.prerequisiteDepth) {
      return a.prerequisiteDepth - b.prerequisiteDepth;
    }
    return a.reviewState.skillId.localeCompare(b.reviewState.skillId);
  });

  return due.slice(0, maxItems);
}
