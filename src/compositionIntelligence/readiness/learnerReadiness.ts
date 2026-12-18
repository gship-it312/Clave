import { DEFAULT_MASTERY_THRESHOLDS } from '../../learning/masteryRules';
import { isSkillEnabledForLearning } from '../../learning/skillCapabilityMatrix';
import {
  SKILL_STATUS_LABELS,
  getLessonsForSkill,
  getSkillDefinition,
} from '../../learning/skillCatalog';
import type { PersistedLearningState } from '../../learning/skillTracker';
import type { ReviewState, SkillConfidence, SkillEvidence, SkillStatus } from '../../learning/skillTypes';
import type {
  CompositionAnalysis,
  LearnerReadinessReport,
  OverallReadinessBand,
  RequirementImportance,
  SkillReadinessBucket,
  SkillReadinessComparisonItem,
} from '../types';

export interface AssessLearnerReadinessOptions {
  completedLessonIds?: readonly string[];
  nowMs?: number;
}

export const MIN_ATTEMPTS_FOR_JUDGEMENT = DEFAULT_MASTERY_THRESHOLDS.developingMinAttempts;
export const INSUFFICIENT_EVIDENCE_COPY = 'We’re still learning about your playing.';

const IMPORTANCE_RANK: Readonly<Record<RequirementImportance, number>> = {
  essential: 3,
  useful: 2,
  incidental: 1,
};

const BUCKET_PRIORITY: Readonly<Record<SkillReadinessBucket, number>> = {
  weakness: 6,
  'due-for-review': 5,
  building: 4,
  'insufficient-evidence': 3,
  'not-introduced': 2,
  ready: 1,
};

const OVERDUE_GRACE_MS = 12 * 60 * 60 * 1000;

function isReviewOverdue(
  evidence: SkillEvidence | undefined,
  reviewState: ReviewState | undefined,
  nowMs: number
): boolean {
  if (!evidence || evidence.attempts < 2 || !reviewState) return false;
  if (reviewState.dueAt > nowMs) return false;
  return (
    evidence.lastPracticedAt === null ||
    nowMs - evidence.lastPracticedAt >= OVERDUE_GRACE_MS
  );
}

function resolveLearnerStatusForSkill(
  skillId: string,
  evidence: SkillEvidence | undefined,
  completedLessonsSet: ReadonlySet<string>
): {
  status: SkillStatus;
  confidence: SkillConfidence;
  attempts: number;
  accuracy: number | null;
  suggestedLessonId: string | null;
  hasLessonIntro: boolean;
} {
  const mappedLessons = getLessonsForSkill(skillId);
  const uncompletedLesson = mappedLessons.find((l) => !completedLessonsSet.has(l.id));
  const suggestedLessonId = uncompletedLesson?.id ?? mappedLessons[0]?.id ?? null;

  const hasLessonIntro = mappedLessons.some((l) => completedLessonsSet.has(l.id));

  if (!evidence || evidence.attempts === 0) {
    const fallbackStatus: SkillStatus =
      evidence?.estimatedStatus && evidence.estimatedStatus !== 'not-introduced'
        ? evidence.estimatedStatus
        : hasLessonIntro
          ? 'introduced'
          : 'not-introduced';
    return {
      status: fallbackStatus,
      confidence: evidence?.confidence ?? 'low',
      attempts: evidence?.attempts ?? 0,
      accuracy: null,
      suggestedLessonId,
      hasLessonIntro,
    };
  }

  const accuracy =
    evidence.recentAccuracy !== null
      ? evidence.recentAccuracy
      : evidence.attempts > 0
        ? evidence.correctAttempts / evidence.attempts
        : null;

  return {
    status: evidence.estimatedStatus,
    confidence: evidence.confidence,
    attempts: evidence.attempts,
    accuracy,
    suggestedLessonId,
    hasLessonIntro,
  };
}

function classifySkillReadiness(params: {
  status: SkillStatus;
  confidence: SkillConfidence;
  estimatedDemand: number;
  isOverdue: boolean;
  attempts: number;
  accuracy: number | null;
  supportsAdaptiveDrill: boolean;
  hasLessonIntro: boolean;
}): { bucket: SkillReadinessBucket; summary: string } {
  const {
    status,
    confidence,
    estimatedDemand,
    isOverdue,
    attempts,
    accuracy,
    supportsAdaptiveDrill,
    hasLessonIntro,
  } = params;

  // Missing or zero practice evidence is never treated as weakness or beginner
  if (attempts === 0) {
    if (hasLessonIntro || status === 'introduced') {
      return {
        bucket: 'insufficient-evidence',
        summary: `${INSUFFICIENT_EVIDENCE_COPY} Introduced in Academy lesson, awaiting hands-on drill evidence.`,
      };
    }
    return {
      bucket: 'not-introduced',
      summary: supportsAdaptiveDrill
        ? 'Not yet introduced in Clave — try a quick drill or explore it directly in the piece.'
        : 'Not yet introduced in Clave — explore it directly in this piece or its related Academy lesson.',
    };
  }

  // Below the judgement threshold: never classify as weakness
  if (attempts < MIN_ATTEMPTS_FOR_JUDGEMENT) {
    return {
      bucket: 'insufficient-evidence',
      summary: `${INSUFFICIENT_EVIDENCE_COPY} ${attempts} practice attempt${attempts === 1 ? '' : 's'} recorded so far (at least ${MIN_ATTEMPTS_FOR_JUDGEMENT} needed to judge stability).`,
    };
  }

  const belowAccuracyFloor =
    accuracy !== null && accuracy < DEFAULT_MASTERY_THRESHOLDS.needsReviewAccuracyFloor;

  if (status === 'needs-review' || belowAccuracyFloor) {
    return {
      bucket: 'weakness',
      summary: `Recent practice shows room to strengthen this skill (${attempts} attempts${accuracy !== null ? `, ${Math.round(accuracy * 100)}% recent accuracy` : ''}); optional targeted practice may help.`,
    };
  }

  // Separate scheduling state for skills already holding steady accuracy/status
  if (isOverdue) {
    return {
      bucket: 'due-for-review',
      summary: `Previously practiced (${attempts} attempts), and a spaced retrieval refresh is due.`,
    };
  }

  if (status === 'fluent') {
    return {
      bucket: 'ready',
      summary: `Likely adequate — fluent across varied contexts (${attempts} attempts${accuracy !== null ? `, ${Math.round(accuracy * 100)}% recent accuracy` : ''}).`,
    };
  }

  if (status === 'consistent') {
    if (estimatedDemand >= 4.8) {
      return {
        bucket: 'building',
        summary: `Consistent foundation (${attempts} attempts); this piece makes higher-demand use of the skill (${estimatedDemand.toFixed(1)}/6), so a brief warm-up may help.`,
      };
    }
    return {
      bucket: 'ready',
      summary: `Likely adequate — consistent across multiple sessions (${attempts} attempts, ${confidence} confidence).`,
    };
  }

  const label = SKILL_STATUS_LABELS[status];
  return {
    bucket: 'building',
    summary: `${label} (${attempts} attempts${accuracy !== null ? `, ${Math.round(accuracy * 100)}% recent accuracy` : ''}); optional drill practice strengthens comfort here.`,
  };
}

/**
 * Pure, read-only comparison between a composition's mapped skill requirements and
 * the learner's longitudinal skill evidence. Never mutates inputs and never gates playing.
 */
export function assessLearnerReadiness(
  analysis: CompositionAnalysis,
  learningState: PersistedLearningState,
  options: AssessLearnerReadinessOptions = {}
): LearnerReadinessReport {
  const nowMs = options.nowMs ?? Date.now();
  const completedLessonsSet = new Set(options.completedLessonIds ?? []);

  const items: SkillReadinessComparisonItem[] = analysis.skillRequirements.map((req) => {
    const skillDef = getSkillDefinition(req.skillId);
    const evidence = learningState.skillEvidence[req.skillId];
    const reviewState = learningState.reviewStates[req.skillId];
    const isOverdueReview = isReviewOverdue(evidence, reviewState, nowMs);
    const supportsAdaptiveDrill = isSkillEnabledForLearning(req.skillId);

    const resolved = resolveLearnerStatusForSkill(
      req.skillId,
      evidence,
      completedLessonsSet
    );

    const { bucket, summary } = classifySkillReadiness({
      status: resolved.status,
      confidence: resolved.confidence,
      estimatedDemand: req.estimatedDemand,
      isOverdue: isOverdueReview,
      attempts: resolved.attempts,
      accuracy: resolved.accuracy,
      supportsAdaptiveDrill,
      hasLessonIntro: resolved.hasLessonIntro,
    });

    return {
      skillId: req.skillId,
      skillTitle: skillDef?.title ?? req.skillId,
      importance: req.importance,
      estimatedDemand: req.estimatedDemand,
      requirementConfidence: req.confidence,
      learnerStatus: resolved.status,
      learnerConfidence: resolved.confidence,
      learnerAttempts: resolved.attempts,
      learnerAccuracy: resolved.accuracy,
      readinessBucket: bucket,
      isOverdueReview,
      supportsAdaptiveDrill,
      suggestedLessonId: resolved.suggestedLessonId,
      summary,
    };
  });

  const readyCount = items.filter((i) => i.readinessBucket === 'ready').length;
  const buildingCount = items.filter((i) => i.readinessBucket === 'building').length;
  const weaknessCount = items.filter((i) => i.readinessBucket === 'weakness').length;
  const dueForReviewCount = items.filter((i) => i.readinessBucket === 'due-for-review').length;
  const notIntroducedCount = items.filter(
    (i) => i.readinessBucket === 'not-introduced'
  ).length;
  const insufficientEvidenceCount = items.filter(
    (i) => i.readinessBucket === 'insufficient-evidence'
  ).length;

  const essentialItems = items.filter((i) => i.importance === 'essential');
  const essentialTotalCount = essentialItems.length;
  const essentialReadyCount = essentialItems.filter((i) => i.readinessBucket === 'ready').length;
  const essentialWeaknessCount = essentialItems.filter(
    (i) => i.readinessBucket === 'weakness'
  ).length;
  const essentialDueCount = essentialItems.filter(
    (i) => i.readinessBucket === 'due-for-review'
  ).length;
  const essentialBuildingCount = essentialItems.filter(
    (i) => i.readinessBucket === 'building'
  ).length;
  const essentialUnknownCount = essentialItems.filter(
    (i) =>
      i.readinessBucket === 'not-introduced' ||
      i.readinessBucket === 'insufficient-evidence'
  ).length;

  const hasAnyLearnerEvidence = Object.values(learningState.skillEvidence).some(
    (ev) => ev.attempts > 0 || ev.estimatedStatus !== 'not-introduced'
  );

  let overallBand: OverallReadinessBand;
  let headline: string;
  let summary: string;

  if (items.length === 0) {
    overallBand = 'ready-now';
    headline = 'Ready now';
    summary =
      'This compact study places light prerequisite demands — dive in whenever you like.';
  } else if (
    notIntroducedCount + insufficientEvidenceCount === items.length &&
    !hasAnyLearnerEvidence
  ) {
    overallBand = 'unassessed-profile';
    headline = INSUFFICIENT_EVIDENCE_COPY;
    summary =
      'You can play this piece right away, or try a short drill whenever you want Clave to build baseline evidence.';
  } else if (
    weaknessCount === 0 &&
    essentialWeaknessCount === 0 &&
    essentialDueCount === 0 &&
    essentialBuildingCount === 0 &&
    essentialUnknownCount === 0 &&
    dueForReviewCount === 0 &&
    (essentialTotalCount > 0 || readyCount >= Math.ceil(items.length * 0.6))
  ) {
    overallBand = 'ready-now';
    headline = 'Ready now';
    summary =
      buildingCount > 0 || notIntroducedCount + insufficientEvidenceCount > 0
        ? `Your core skills for this piece look solid (${readyCount} of ${items.length} mapped skills likely adequate), with a few optional areas to explore along the way.`
        : `All ${items.length} mapped skills align cleanly with your current fluency and consistency.`;
  } else if (
    essentialWeaknessCount === 0 &&
    essentialReadyCount + essentialBuildingCount >= Math.ceil(essentialTotalCount * 0.6) &&
    essentialUnknownCount <= 1 &&
    readyCount + buildingCount >= Math.ceil(items.length * 0.5)
  ) {
    overallBand = 'good-stretch';
    headline = 'Good stretch';
    summary =
      dueForReviewCount > 0
        ? `A solid next challenge: ${readyCount} skill(s) look adequate and ${dueForReviewCount} could use a quick review refresh.`
        : `A productive stretch piece: ${readyCount} skill(s) look adequate while ${buildingCount + notIntroducedCount + insufficientEvidenceCount} area(s) are still building.`;
  } else {
    overallBand = 'suggested-prep';
    headline = 'Helpful skills to sharpen first';
    summary =
      `You can try this piece anytime, or warm up on the highlighted skills below (${weaknessCount} to strengthen, ${dueForReviewCount} due for review, ${buildingCount} building, ${notIntroducedCount + insufficientEvidenceCount} unassessed).`;
  }

  const focusCandidates = items
    .filter((item) => item.readinessBucket !== 'ready')
    .sort((a, b) => {
      const impDiff = IMPORTANCE_RANK[b.importance] - IMPORTANCE_RANK[a.importance];
      if (impDiff !== 0) return impDiff;
      const bucketDiff =
        BUCKET_PRIORITY[b.readinessBucket] - BUCKET_PRIORITY[a.readinessBucket];
      if (bucketDiff !== 0) return bucketDiff;
      if (a.supportsAdaptiveDrill !== b.supportsAdaptiveDrill) {
        return a.supportsAdaptiveDrill ? -1 : 1;
      }
      return b.estimatedDemand - a.estimatedDemand;
    });

  const recommendedFocusSkillIds = Array.from(
    new Set(focusCandidates.map((c) => c.skillId))
  ).slice(0, 4);

  return {
    pieceId: analysis.pieceId,
    overallBand,
    headline,
    summary,
    counts: {
      totalMappedSkills: items.length,
      readyCount,
      buildingCount,
      weaknessCount,
      dueForReviewCount,
      notIntroducedCount,
      insufficientEvidenceCount,
      essentialReadyCount,
      essentialTotalCount,
    },
    skills: items,
    recommendedFocusSkillIds,
    nonGatingNotice:
      'Play or loop this piece anytime — skill comparisons are optional guidance, never a lock.',
  };
}
