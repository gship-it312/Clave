import { getSkillCapability } from './skillCapabilityMatrix';
import {
  EvidenceDimensions,
  ReviewState,
  SkillConfidence,
  SkillEvidence,
  SkillStatus,
} from './skillTypes';

export interface MasteryThresholds {
  developingMinAttempts: number;
  developingMinAccuracy: number;
  developingMaxHintRate: number;

  consistentMinAttempts: number;
  consistentMinAccuracy: number;
  consistentMinVariety: number;
  consistentMinSessions: number;
  consistentMaxHintRate: number;

  fluentMinAttempts: number;
  fluentMinAccuracy: number;
  fluentMinVariety: number;
  fluentMinSessions: number;
  fluentMaxHintRate: number;
  fluentMinTimingStability: number;

  needsReviewAccuracyFloor: number;
}

export const DEFAULT_MASTERY_THRESHOLDS: Readonly<MasteryThresholds> = {
  developingMinAttempts: 3,
  developingMinAccuracy: 0.75,
  developingMaxHintRate: 0.6,

  consistentMinAttempts: 5,
  consistentMinAccuracy: 0.85,
  consistentMinVariety: 2,
  consistentMinSessions: 2,
  consistentMaxHintRate: 0.35,

  fluentMinAttempts: 8,
  fluentMinAccuracy: 0.9,
  fluentMinVariety: 3,
  fluentMinSessions: 3,
  fluentMaxHintRate: 0.2,
  fluentMinTimingStability: 0.7,

  needsReviewAccuracyFloor: 0.65,
};

export type SkillTransferRubric = 'foundational' | 'applied-transfer';

const APPLIED_TRANSFER_SKILLS: ReadonlySet<string> = new Set([
  'sight-reading-elementary',
  'melody-imitation-memory',
  'chord-progressions-diatonic',
  'harmony-seventh-chords-jazz',
  'harmony-blues-scale-groove',
  'two-hand-polyphonic-counterpoint',
  'arpeggio-alberti-patterns',
  'pedaling-syncopated-legato',
]);

export function getSkillTransferRubric(skillId: string): SkillTransferRubric {
  return APPLIED_TRANSFER_SKILLS.has(skillId) ? 'applied-transfer' : 'foundational';
}

export interface MasteryEvaluationContext {
  isLessonIntroduced: boolean;
  distinctSessionsCount: number;
  reviewState?: ReviewState | null;
  nowMs?: number;
  thresholds?: MasteryThresholds;
  capabilityEnabled?: boolean;
  requireTransferForAppliedFluent?: boolean;
}

export interface MasteryEvaluationResult {
  status: SkillStatus;
  confidence: SkillConfidence;
  rationale: string;
  dimensions?: EvidenceDimensions;
}

export function buildEvidenceDimensions(params: {
  evidence: SkillEvidence;
  distinctSessionsCount: number;
  reviewState?: ReviewState | null;
  nowMs?: number;
}): EvidenceDimensions {
  const { evidence, distinctSessionsCount, reviewState = null, nowMs = Date.now() } = params;
  const accuracy =
    evidence.attempts === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            evidence.recentAccuracy ?? evidence.correctAttempts / Math.max(1, evidence.attempts)
          )
        );
  const timing = evidence.timingStability;
  const diversity = Math.min(1, evidence.exerciseVarietyCount / 3);
  const hintPenalty = evidence.hintRate ?? 0;
  const sessionIndependence =
    evidence.attempts === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            (Math.min(1, distinctSessionsCount / 3) * 0.65 + (1 - hintPenalty) * 0.35)
          )
        );
  const overdue =
    reviewState !== null &&
    evidence.attempts >= 2 &&
    reviewState.dueAt <= nowMs &&
    (evidence.lastPracticedAt === null || nowMs - evidence.lastPracticedAt >= 12 * 60 * 60 * 1000);
  const delayedRetention =
    evidence.lastSuccessfulDelayedReviewAt !== null
      ? overdue
        ? 0.55
        : 1
      : Math.min(0.4, (reviewState?.successfulReviews ?? 0) * 0.2);

  const rubric = getSkillTransferRubric(evidence.skillId);
  const explicitTransferCount =
    (evidence.transferCount ?? 0) + (evidence.unfamiliarContextCount ?? 0);
  const transfer =
    rubric === 'foundational'
      ? Math.min(1, diversity * 0.6 + Math.min(1, distinctSessionsCount / 2) * 0.4)
      : Math.min(
          1,
          explicitTransferCount > 0
            ? 0.6 + Math.min(0.4, (explicitTransferCount - 1) * 0.2)
            : diversity * 0.35
        );

  const confidenceBase =
    Math.min(1, evidence.attempts / 8) * 0.3 +
    diversity * 0.2 +
    sessionIndependence * 0.2 +
    delayedRetention * 0.15 +
    transfer * 0.15;
  const evidenceConfidence = Math.round(Math.max(0, Math.min(1, confidenceBase)) * 1000) / 1000;

  return {
    accuracy: Math.round(accuracy * 1000) / 1000,
    timing,
    diversity: Math.round(diversity * 1000) / 1000,
    sessionIndependence: Math.round(sessionIndependence * 1000) / 1000,
    delayedRetention: Math.round(delayedRetention * 1000) / 1000,
    transfer: Math.round(transfer * 1000) / 1000,
    evidenceConfidence,
  };
}

export function computeEvidenceConfidence(
  evidence: SkillEvidence,
  distinctSessionsCount: number
): SkillConfidence {
  if (
    evidence.attempts >= 6 &&
    evidence.exerciseVarietyCount >= 2 &&
    distinctSessionsCount >= 2 &&
    evidence.lastSuccessfulDelayedReviewAt !== null
  ) {
    return 'high';
  }
  if (
    evidence.attempts >= 3 &&
    (evidence.exerciseVarietyCount >= 2 || distinctSessionsCount >= 2)
  ) {
    return 'medium';
  }
  return 'low';
}

/**
 * Evaluates transparent mastery status and confidence from longitudinal skill evidence.
 * Lesson completion alone can mark a skill 'introduced' but never 'developing',
 * 'consistent', or 'fluent'. A single successful exercise can never grant 'fluent'.
 */
export function evaluateSkillMastery(
  evidence: SkillEvidence,
  context: MasteryEvaluationContext
): MasteryEvaluationResult {
  const t = context.thresholds ?? DEFAULT_MASTERY_THRESHOLDS;
  const nowMs = context.nowMs ?? Date.now();
  const confidence = computeEvidenceConfidence(evidence, context.distinctSessionsCount);
  const dimensions =
    evidence.evidenceDimensions ??
    buildEvidenceDimensions({
      evidence,
      distinctSessionsCount: context.distinctSessionsCount,
      reviewState: context.reviewState ?? null,
      nowMs,
    });
  const cap = getSkillCapability(evidence.skillId);
  const capabilityEnabled =
    context.capabilityEnabled ??
    Boolean(cap && cap.capabilityState === 'enabled' && cap.evaluatorSupported);

  if (evidence.attempts === 0) {
    if (context.isLessonIntroduced) {
      return {
        status: 'introduced',
        confidence: 'low',
        rationale: 'Introduced through a completed lesson; awaiting independent practice evidence.',
        dimensions,
      };
    }
    return {
      status: 'not-introduced',
      confidence: 'low',
      rationale: 'Not yet practiced or introduced in a lesson.',
      dimensions,
    };
  }

  const accuracy = evidence.recentAccuracy ?? evidence.correctAttempts / Math.max(1, evidence.attempts);
  const hintRate = evidence.hintRate ?? 0;
  const reviewState = context.reviewState ?? null;

  // Detect regression or overdue scheduled retrieval after meaningful prior practice
  const hasWeakRecentPerformance =
    evidence.attempts >= 2 && accuracy < t.needsReviewAccuracyFloor;
  const hasFailedRecentReviews =
    reviewState !== null && reviewState.recentFailures >= 2;
  const isOverdueReview =
    reviewState !== null &&
    evidence.attempts >= 2 &&
    reviewState.dueAt <= nowMs &&
    (evidence.lastPracticedAt === null || nowMs - evidence.lastPracticedAt >= 12 * 60 * 60 * 1000);

  if (hasWeakRecentPerformance || hasFailedRecentReviews) {
    return {
      status: 'needs-review',
      confidence,
      rationale: 'Recent accuracy or review checks weakened; targeted review is recommended.',
      dimensions,
    };
  }

  if (isOverdueReview) {
    return {
      status: 'needs-review',
      confidence,
      rationale: 'Scheduled review interval has elapsed; a short retrieval check will confirm retention.',
      dimensions,
    };
  }

  // Capability matrix gate: planned / hardware-gated skills cannot reach consistent or fluent
  if (!capabilityEnabled) {
    if (
      evidence.attempts >= t.developingMinAttempts &&
      accuracy >= t.developingMinAccuracy &&
      hintRate <= t.developingMaxHintRate
    ) {
      return {
        status: 'developing',
        confidence,
        rationale:
          'Practice recorded, but full module verification or hardware validation is required before consistent or fluent mastery.',
        dimensions,
      };
    }
    return {
      status: 'learning',
      confidence,
      rationale:
        'Initial practice recorded; module verification is pending before advanced mastery promotion.',
      dimensions,
    };
  }

  // Fluent requires sustained accuracy, varied patterns, multiple sessions, delayed review, low hints, independence, and transfer where applicable
  const timingOkForFluent =
    evidence.timingStability === null || evidence.timingStability >= t.fluentMinTimingStability;
  const rubric = getSkillTransferRubric(evidence.skillId);
  const transferTracked = evidence.transferCount !== undefined;
  const transferMetForFluent =
    context.requireTransferForAppliedFluent === false ||
    rubric === 'foundational' ||
    !transferTracked ||
    (evidence.transferCount ?? 0) >= 1 ||
    dimensions.transfer >= 0.5;

  // Phase 20 WP-20E anti-gaming gates: single attempts, identical item repeats, or fully assisted attempts
  // cannot unlock consistent or fluent durable mastery.
  const effectiveItemCount = evidence.distinctItemCount ?? evidence.exerciseVarietyCount;
  const hasIndependentMasteryConsistent =
    evidence.independentCorrectCount === undefined ||
    evidence.independentCorrectCount >= 2;
  const hasIndependentMasteryFluent =
    evidence.independentCorrectCount === undefined ||
    evidence.independentCorrectCount >= 3;
  const multiAttemptGate = evidence.attempts >= 2;

  if (
    multiAttemptGate &&
    evidence.attempts >= t.fluentMinAttempts &&
    accuracy >= t.fluentMinAccuracy &&
    evidence.exerciseVarietyCount >= t.fluentMinVariety &&
    effectiveItemCount >= t.fluentMinVariety &&
    context.distinctSessionsCount >= t.fluentMinSessions &&
    hintRate <= t.fluentMaxHintRate &&
    hasIndependentMasteryFluent &&
    evidence.lastSuccessfulDelayedReviewAt !== null &&
    timingOkForFluent &&
    transferMetForFluent
  ) {
    return {
      status: 'fluent',
      confidence,
      rationale:
        'Consistent high accuracy across varied exercises, multiple sessions, unassisted independence, transfer contexts, and delayed review with low hint reliance.',
      dimensions,
    };
  }

  // Consistent requires multi-session variety, distinct items, unassisted execution, and delayed confirmation
  if (
    multiAttemptGate &&
    evidence.attempts >= t.consistentMinAttempts &&
    accuracy >= t.consistentMinAccuracy &&
    evidence.exerciseVarietyCount >= t.consistentMinVariety &&
    effectiveItemCount >= t.consistentMinVariety &&
    context.distinctSessionsCount >= t.consistentMinSessions &&
    hintRate <= t.consistentMaxHintRate &&
    hasIndependentMasteryConsistent &&
    evidence.lastSuccessfulDelayedReviewAt !== null
  ) {
    return {
      status: 'consistent',
      confidence,
      rationale:
        rubric === 'applied-transfer' && transferTracked && !transferMetForFluent
          ? 'Reliable across sessions and patterns; apply this skill in an unfamiliar or transfer context to unlock fluent mastery.'
          : 'Reliable performance across multiple patterns and sessions, confirmed after a delay.',
      dimensions,
    };
  }

  // Developing: reliable in familiar attempts, awaiting delayed review, unassisted independence, or broader transfer
  if (
    evidence.attempts >= t.developingMinAttempts &&
    accuracy >= t.developingMinAccuracy &&
    hintRate <= t.developingMaxHintRate
  ) {
    let developingRationale =
      evidence.lastSuccessfulDelayedReviewAt === null
        ? 'Accurate in recent practice; awaiting delayed review and varied contexts.'
        : 'Building consistency across additional patterns and sessions.';
    if (evidence.independentCorrectCount !== undefined && evidence.independentCorrectCount < 2) {
      developingRationale =
        'Accurate with support; complete unassisted attempts across varied items to advance beyond developing.';
    } else if (effectiveItemCount < t.consistentMinVariety && evidence.attempts >= t.consistentMinAttempts) {
      developingRationale =
        'Repeated success on narrow/identical items stays developing until broader item variety is demonstrated.';
    }
    return {
      status: 'developing',
      confidence,
      rationale: developingRationale,
      dimensions,
    };
  }

  return {
    status: 'learning',
    confidence,
    rationale: 'Initial practice evidence recorded; continuing guided repetition will build stability.',
    dimensions,
  };
}
