import { DELAYED_REVIEW_MIN_ELAPSED_MS } from './reviewScheduler';
import { getSkillDefinition } from './skillCatalog';
import { ExerciseAttemptSummary } from './skillTracker';
import { AuralTaskMode, CreativeStageId } from './exercise/exerciseTypes';
import { ExerciseType, ReviewState, SkillEvidence } from './skillTypes';

export const STAGE_REQUIRED_TASK_FAMILIES: Partial<
  Record<AuralProgressionStageId, readonly AuralTaskMode[]>
> = {
  D: ['chord-quality-recognition', 'bass-motion-recognition'],
  E: ['melodic-dictation', 'harmonic-dictation'],
  G: ['harmonize-by-ear', 'improvise-by-ear'],
};

const STAGE_DEFAULT_TASK_MODE: Partial<Record<AuralProgressionStageId, AuralTaskMode>> = {
  A: 'pitch-register-contour',
  B: 'echo-memory',
  C: 'interval-tonal-center',
  D: 'chord-quality-recognition',
  E: 'melodic-dictation',
  F: 'unfamiliar-ear-pickup',
  G: 'harmonize-by-ear',
};

/**
 * Central deterministic stage-advancement policy (Clave 17.1 WP-17.2).
 * Built on existing Clave mastery/review primitives (session separation, delayed
 * retention window, accuracy, hint reliance, and verified transfer) without
 * creating a parallel learner state model.
 */
export const STAGE_ADVANCEMENT_POLICY = {
  /** Minimum successful attempts required inside a stage before advancing (never advance on 1). */
  minSuccessfulAttemptsPerStage: 2,
  /** Minimum distinct sessions/days required inside a stage before advancing. */
  minDistinctSessionsPerStage: 2,
  /** Minimum rolling accuracy inside the current stage to qualify for promotion. */
  minAccuracyToAdvance: 0.8,
  /** Below this recent stage accuracy, keep learner in-stage for targeted remediation. */
  remediationAccuracyThreshold: 0.75,
  /** Maximum hint rate inside the stage before independent promotion. */
  maxHintRateToAdvance: 0.5,
  /** Minimum gap between attempts/sessions confirming delayed retention (matches reviewScheduler). */
  delayedReviewWindowMs: DELAYED_REVIEW_MIN_ELAPSED_MS,
} as const;

export type SightReadingStageId = 1 | 2 | 3 | 4 | 5 | 6;
export type AuralProgressionStageId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type PedagogicalStageId = SightReadingStageId | AuralProgressionStageId | CreativeStageId;

export interface PedagogicalStageDefinition {
  skillId: 'sight-reading-elementary' | 'melody-imitation-memory';
  stageId: PedagogicalStageId;
  order: number;
  label: string;
  pedagogicalFocus: string;
  progressionIntent: string;
  recommendedExerciseType: ExerciseType;
  requiresDelayedReviewToAdvance: boolean;
  requiresTransferToEnter: boolean;
  producesTransferEvidence: boolean;
}

export const SIGHT_READING_STAGE_CATALOG: readonly PedagogicalStageDefinition[] = [
  {
    skillId: 'sight-reading-elementary',
    stageId: 1,
    order: 1,
    label: 'Stage 1: Single-Staff Short Patterns',
    pedagogicalFocus: 'Single-staff short patterns',
    progressionIntent: 'Establish basic note recognition and short visual-to-motor response.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'sight-reading-elementary',
    stageId: 2,
    order: 2,
    label: 'Stage 2: Treble, Bass & Alternating Staves',
    pedagogicalFocus: 'Treble/bass/alternating staves',
    progressionIntent: 'Build fluency across clefs and staff changes.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'sight-reading-elementary',
    stageId: 3,
    order: 3,
    label: 'Stage 3: Simple Two-Hand Separated Registers',
    pedagogicalFocus: 'Simple two-hand separated registers',
    progressionIntent: 'Coordinate two hands in distinct register regions.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'sight-reading-elementary',
    stageId: 4,
    order: 4,
    label: 'Stage 4: Simultaneous Independent Two-Hand Rhythms',
    pedagogicalFocus: 'Simultaneous independent two-hand rhythms',
    progressionIntent: 'Read and perform concurrent rhythmic streams.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'sight-reading-elementary',
    stageId: 5,
    order: 5,
    label: 'Stage 5: Unfamiliar Continuity & Recovery',
    pedagogicalFocus: 'Unfamiliar continuity and recovery',
    progressionIntent: 'Continue through errors or unexpected events without restarting automatically.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: true,
  },
  {
    skillId: 'sight-reading-elementary',
    stageId: 6,
    order: 6,
    label: 'Stage 6: Unrehearsed Repertoire Transfer',
    pedagogicalFocus: 'Unrehearsed repertoire transfer',
    progressionIntent: 'Apply reading skills to genuinely unfamiliar repertoire.',
    recommendedExerciseType: 'simple-sight-reading',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: true,
    producesTransferEvidence: true,
  },
];

export const AURAL_STAGE_CATALOG: readonly PedagogicalStageDefinition[] = [
  {
    skillId: 'melody-imitation-memory',
    stageId: 'A',
    order: 1,
    label: 'Stage A: Pitch, Register & Melodic Contour',
    pedagogicalFocus: 'Pitch, register, and contour',
    progressionIntent: 'Recognize basic auditory features.',
    recommendedExerciseType: 'sound-to-note',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'B',
    order: 2,
    label: 'Stage B: Echo & Short-Term Memory',
    pedagogicalFocus: 'Echo and short-term memory',
    progressionIntent: 'Retain and reproduce short heard patterns.',
    recommendedExerciseType: 'melody-imitation',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'C',
    order: 3,
    label: 'Stage C: Intervals & Tonal Center',
    pedagogicalFocus: 'Intervals and tonal center',
    progressionIntent: 'Identify interval relationships and tonal orientation.',
    recommendedExerciseType: 'sound-to-note',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'D',
    order: 4,
    label: 'Stage D: Chord Quality & Bass Movement',
    pedagogicalFocus: 'Chord quality and bass movement',
    progressionIntent: 'Distinguish harmonic quality and bass motion.',
    recommendedExerciseType: 'sound-to-note',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'E',
    order: 5,
    label: 'Stage E: Melodic & Harmonic Dictation',
    pedagogicalFocus: 'Melodic and harmonic dictation',
    progressionIntent: 'Represent heard material in structured notation or note input.',
    recommendedExerciseType: 'sound-to-note',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: false,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'F',
    order: 6,
    label: 'Stage F: Pick Out Unfamiliar Music',
    pedagogicalFocus: 'Picking out unfamiliar music',
    progressionIntent: 'Work out unfamiliar melodic material by ear.',
    recommendedExerciseType: 'melody-imitation',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: false,
    producesTransferEvidence: true,
  },
  {
    skillId: 'melody-imitation-memory',
    stageId: 'G',
    order: 7,
    label: 'Stage G: Harmonize & Improvise by Ear',
    pedagogicalFocus: 'Harmonize and improvise by ear',
    progressionIntent: 'Apply aural understanding creatively in a constrained musical context.',
    recommendedExerciseType: 'melody-imitation',
    requiresDelayedReviewToAdvance: true,
    requiresTransferToEnter: true,
    producesTransferEvidence: true,
  },
];

export function getStageCatalogForSkill(
  skillId: string
): readonly PedagogicalStageDefinition[] {
  if (skillId === 'sight-reading-elementary') return SIGHT_READING_STAGE_CATALOG;
  if (skillId === 'melody-imitation-memory') return AURAL_STAGE_CATALOG;
  return [];
}

export function normalizeStageKey(stageId: string | number | undefined): string | null {
  if (stageId === undefined || stageId === null) return null;
  const s = String(stageId).trim();
  if (!s) return null;
  if (/^[a-g]$/i.test(s)) return s.toUpperCase();
  const n = Number(s);
  if (Number.isInteger(n) && n >= 1 && n <= 6) return String(n);
  return s;
}

export function getStageDefinition(
  skillId: string,
  stageId: string | number
): PedagogicalStageDefinition | undefined {
  const key = normalizeStageKey(stageId);
  if (!key) return undefined;
  return getStageCatalogForSkill(skillId).find((entry) => String(entry.stageId) === key);
}

export type StageSelectionStatus =
  | 'entry'
  | 'consolidating'
  | 'remediating'
  | 'review-check'
  | 'advancing'
  | 'stage-override';

export interface StageSelectionResult {
  skillId: string;
  selectedStage: PedagogicalStageId;
  selectedStageLabel: string;
  recommendedExerciseType: ExerciseType;
  recommendedTaskMode?: AuralTaskMode;
  completedTaskFamilies?: string[];
  missingTaskFamilies?: string[];
  status: StageSelectionStatus;
  rationale: string;
  stageSuccessfulAttempts: number;
  requiredSuccessfulAttempts: number;
  stageDistinctSessions: number;
  requiredDistinctSessions: number;
  hasDelayedReviewConfirmation: boolean;
  hasVerifiedTransferEvidence: boolean;
  prerequisitesSatisfied: boolean;
  catalog: readonly PedagogicalStageDefinition[];
}

function countDistinctStageSessions(attempts: readonly ExerciseAttemptSummary[]): number {
  const tokens = new Set<string>();
  const sorted = [...attempts].sort((a, b) => a.timestampMs - b.timestampMs);
  let lastBucketStart = -Infinity;
  let fallbackIndex = 0;

  for (const attempt of sorted) {
    if (attempt.sessionId && attempt.sessionId.trim()) {
      tokens.add(`sess:${attempt.sessionId.trim()}`);
      continue;
    }
    if (attempt.timestampMs - lastBucketStart >= STAGE_ADVANCEMENT_POLICY.delayedReviewWindowMs) {
      fallbackIndex += 1;
      lastBucketStart = attempt.timestampMs;
    }
    tokens.add(`win:${fallbackIndex}`);
  }
  return tokens.size;
}

function hasStageDelayedReview(
  successfulAttempts: readonly ExerciseAttemptSummary[],
  evidence?: SkillEvidence
): boolean {
  if (successfulAttempts.length < 2) return false;
  const sorted = [...successfulAttempts].sort((a, b) => a.timestampMs - b.timestampMs);
  const earliest = sorted[0].timestampMs;
  const latest = sorted[sorted.length - 1].timestampMs;
  if (latest - earliest >= STAGE_ADVANCEMENT_POLICY.delayedReviewWindowMs) {
    return true;
  }
  if (evidence?.lastSuccessfulDelayedReviewAt !== null && evidence?.lastSuccessfulDelayedReviewAt !== undefined) {
    return earliest < evidence.lastSuccessfulDelayedReviewAt || latest >= evidence.lastSuccessfulDelayedReviewAt;
  }
  return false;
}

export function selectAdaptiveStageForSkill(params: {
  skillId: string;
  evidence?: SkillEvidence;
  reviewState?: ReviewState | null;
  attemptSummaries: readonly ExerciseAttemptSummary[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  nowMs?: number;
  explicitStageOverride?: string | number;
}): StageSelectionResult | null {
  const catalog = getStageCatalogForSkill(params.skillId);
  if (catalog.length === 0) return null;

  const nowMs = params.nowMs ?? Date.now();
  const skillDef = getSkillDefinition(params.skillId);

  if (params.explicitStageOverride !== undefined) {
    const overrideDef = getStageDefinition(params.skillId, params.explicitStageOverride);
    if (overrideDef) {
      const overrideReq =
        params.skillId === 'melody-imitation-memory'
          ? STAGE_REQUIRED_TASK_FAMILIES[overrideDef.stageId as AuralProgressionStageId]
          : undefined;
      const defaultTaskMode =
        params.skillId === 'melody-imitation-memory'
          ? STAGE_DEFAULT_TASK_MODE[overrideDef.stageId as AuralProgressionStageId]
          : undefined;
      return {
        skillId: params.skillId,
        selectedStage: overrideDef.stageId,
        selectedStageLabel: overrideDef.label,
        recommendedExerciseType: overrideDef.recommendedExerciseType,
        ...(defaultTaskMode ? { recommendedTaskMode: defaultTaskMode } : {}),
        ...(overrideReq ? { completedTaskFamilies: [], missingTaskFamilies: [...overrideReq] } : {}),
        status: 'stage-override',
        rationale: `Explicit stage selected (${overrideDef.label}).`,
        stageSuccessfulAttempts: 0,
        requiredSuccessfulAttempts: STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage,
        stageDistinctSessions: 0,
        requiredDistinctSessions: STAGE_ADVANCEMENT_POLICY.minDistinctSessionsPerStage,
        hasDelayedReviewConfirmation: Boolean(params.evidence?.lastSuccessfulDelayedReviewAt),
        hasVerifiedTransferEvidence: (params.evidence?.transferCount ?? 0) >= 1,
        prerequisitesSatisfied: true,
        catalog,
      };
    }
  }

  const skillAttempts = params.attemptSummaries
    .filter(
      (a) =>
        a.targetSkillIds.includes(params.skillId) &&
        (a.evidenceConfidence === undefined || a.evidenceConfidence >= 0.45)
    )
    .sort((a, b) => a.timestampMs - b.timestampMs);

  const prerequisitesSatisfied =
    !skillDef ||
    skillDef.prerequisites.length === 0 ||
    !params.evidenceMap ||
    skillDef.prerequisites.every((pid) => {
      const ev = params.evidenceMap![pid];
      if (!ev) return false;
      return (
        ev.estimatedStatus === 'developing' ||
        ev.estimatedStatus === 'consistent' ||
        ev.estimatedStatus === 'fluent' ||
        ev.attempts >= 2
      );
    });

  const hasVerifiedTransferEvidence =
    (params.evidence?.transferCount ?? 0) >= 1 ||
    skillAttempts.some((a) => {
      if (!a.correct || a.accuracy < 0.75) return false;
      if (a.errorCategories.includes('unsupported-input') || a.errorCategories.includes('timeout')) {
        return false;
      }
      if (a.transferEvidence) {
        const scoped =
          !a.transferEvidence.eligibleSkillIds ||
          a.transferEvidence.eligibleSkillIds.length === 0 ||
          a.transferEvidence.eligibleSkillIds.includes(params.skillId);
        return scoped && a.transferEvidence.verified && a.transferEvidence.isTransferAttempt;
      }
      return Boolean(a.isTransferAttempt && a.unfamiliarContext);
    });

  const reviewDue = Boolean(
    params.reviewState &&
      params.evidence &&
      params.evidence.attempts >= 2 &&
      params.reviewState.dueAt <= nowMs &&
      (params.evidence.lastPracticedAt === null ||
        nowMs - params.evidence.lastPracticedAt >= STAGE_ADVANCEMENT_POLICY.delayedReviewWindowMs)
  );
  const needsReview = params.evidence?.estimatedStatus === 'needs-review' || reviewDue;

  // Attribute each attempt to its explicit recorded stage (legacy untagged attempts map to stage 0)
  const firstStageKey = String(catalog[0].stageId);
  const byStage = new Map<string, ExerciseAttemptSummary[]>();
  for (const def of catalog) byStage.set(String(def.stageId), []);
  for (const attempt of skillAttempts) {
    const key = normalizeStageKey(attempt.pedagogicalStage) ?? firstStageKey;
    const bucket = byStage.get(key) ?? byStage.get(firstStageKey)!;
    bucket.push(attempt);
  }

  let currentIdx = 0;
  let holdReason: StageSelectionStatus = 'entry';
  let holdRationale = `Starting at ${catalog[0].label}: ${catalog[0].progressionIntent}`;

  while (currentIdx < catalog.length) {
    const stageDef = catalog[currentIdx];
    const nextStageDef = catalog[currentIdx + 1];
    const stageKey = String(stageDef.stageId);
    const stageAttempts = byStage.get(stageKey) ?? [];
    const successful = stageAttempts.filter(
      (a) =>
        a.correct &&
        a.accuracy >= STAGE_ADVANCEMENT_POLICY.minAccuracyToAdvance &&
        !a.errorCategories.includes('unsupported-input') &&
        !a.errorCategories.includes('timeout')
    );
    const distinctSessions = countDistinctStageSessions(successful);
    const delayedConfirmed = hasStageDelayedReview(successful, params.evidence);
    const stageTransferVerified = successful.some((a) =>
      a.transferEvidence ? a.transferEvidence.verified && a.transferEvidence.isTransferAttempt : Boolean(a.isTransferAttempt && a.unfamiliarContext)
    );

    const recentInStage = stageAttempts.slice(-2);
    const recentAvg =
      recentInStage.length > 0
        ? recentInStage.reduce((s, a) => s + a.accuracy, 0) / recentInStage.length
        : null;
    const hintRate =
      stageAttempts.length > 0
        ? stageAttempts.filter((a) => a.usedHint).length / stageAttempts.length
        : 0;

    if (!prerequisitesSatisfied && currentIdx === 0 && stageAttempts.length === 0) {
      holdReason = 'entry';
      holdRationale = `Building foundation in ${stageDef.label} while critical prerequisites settle.`;
      break;
    }

    if (
      recentAvg !== null &&
      recentAvg < STAGE_ADVANCEMENT_POLICY.remediationAccuracyThreshold
    ) {
      holdReason = 'remediating';
      holdRationale = `Consolidating ${stageDef.label} with targeted in-stage practice before advancing (recent accuracy ${Math.round(recentAvg * 100)}%).`;
      break;
    }

    if (!nextStageDef) {
      holdReason = needsReview ? 'review-check' : stageAttempts.length === 0 ? 'entry' : 'consolidating';
      holdRationale = needsReview
        ? `Scheduled review check on ${stageDef.label} to confirm long-term retention.`
        : `Practicing ${stageDef.label}: ${stageDef.progressionIntent}`;
      break;
    }

    const attemptsMet =
      successful.length >= STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage;
    const sessionsMet =
      distinctSessions >= STAGE_ADVANCEMENT_POLICY.minDistinctSessionsPerStage;
    const hintsMet = hintRate <= STAGE_ADVANCEMENT_POLICY.maxHintRateToAdvance;
    const delayedMet = !stageDef.requiresDelayedReviewToAdvance || delayedConfirmed;
    const transferMet =
      !nextStageDef.requiresTransferToEnter ||
      hasVerifiedTransferEvidence ||
      stageTransferVerified;

    const reqFamilies =
      params.skillId === 'melody-imitation-memory'
        ? STAGE_REQUIRED_TASK_FAMILIES[stageDef.stageId as AuralProgressionStageId]
        : undefined;
    const hasTaggedTaskModes = stageAttempts.some((a) => Boolean(a.taskMode));
    const completedReqFamilies = reqFamilies
      ? reqFamilies.filter((fam) =>
          successful.some((a) => a.taskMode === fam && !a.invalidationReason)
        )
      : [];
    const missingReqFamilies = reqFamilies
      ? reqFamilies.filter((fam) => !completedReqFamilies.includes(fam))
      : [];
    // Enforce multi-family coverage for Clave 19 tagged task modes (legacy untagged synthetic tests still compatible)
    const familiesMet =
      !reqFamilies ||
      !hasTaggedTaskModes ||
      missingReqFamilies.length === 0;

    if (needsReview && (!attemptsMet || !delayedMet)) {
      holdReason = 'review-check';
      holdRationale = `Remaining in ${stageDef.label} for a delayed review check before advancing.`;
      break;
    }

    if (attemptsMet && sessionsMet && hintsMet && delayedMet && transferMet && familiesMet) {
      currentIdx += 1;
      const entered = catalog[currentIdx];
      holdReason = 'advancing';
      holdRationale = `Promoted to ${entered.label} after ${successful.length} clean attempts across ${distinctSessions} sessions and delayed review.`;
      continue;
    }

    if (needsReview) {
      holdReason = 'review-check';
      holdRationale = `Scheduled retention check in ${stageDef.label} before unlocking ${nextStageDef.label}.`;
    } else if (stageAttempts.length === 0) {
      holdReason = currentIdx > 0 ? 'advancing' : 'entry';
      if (currentIdx === 0) {
        holdRationale = `Beginning ${stageDef.label}: ${stageDef.progressionIntent}`;
      }
    } else {
      holdReason = 'consolidating';
      const missing: string[] = [];
      if (!attemptsMet) {
        missing.push(
          `${successful.length}/${STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage} clean attempts`
        );
      }
      if (!sessionsMet) {
        missing.push(
          `${distinctSessions}/${STAGE_ADVANCEMENT_POLICY.minDistinctSessionsPerStage} separate sessions`
        );
      }
      if (!delayedMet) {
        missing.push('delayed review confirmation');
      }
      if (!transferMet) {
        missing.push('verified transfer evidence');
      }
      if (!hintsMet) {
        missing.push('independent (hint-free) completion');
      }
      if (!familiesMet && missingReqFamilies.length > 0) {
        missing.push(`remaining task family: ${missingReqFamilies.join(', ')}`);
      }
      holdRationale = `Consolidating ${stageDef.label} (${missing.join(', ')}) before ${nextStageDef.label}.`;
    }
    break;
  }

  const selectedDef = catalog[currentIdx];
  const selectedKey = String(selectedDef.stageId);
  const selectedAttempts = byStage.get(selectedKey) ?? [];
  const selectedSuccessful = selectedAttempts.filter(
    (a) =>
      a.correct &&
      a.accuracy >= STAGE_ADVANCEMENT_POLICY.minAccuracyToAdvance &&
      !a.errorCategories.includes('unsupported-input') &&
      !a.errorCategories.includes('timeout') &&
      !a.invalidationReason
  );

  const selectedReqFamilies =
    params.skillId === 'melody-imitation-memory'
      ? STAGE_REQUIRED_TASK_FAMILIES[selectedDef.stageId as AuralProgressionStageId]
      : undefined;
  const completedTaskFamilies = selectedReqFamilies
    ? selectedReqFamilies.filter((fam) =>
        selectedSuccessful.some((a) => a.taskMode === fam)
      )
    : undefined;
  const missingTaskFamilies = selectedReqFamilies
    ? selectedReqFamilies.filter((fam) => !(completedTaskFamilies ?? []).includes(fam))
    : undefined;
  const recommendedTaskMode =
    params.skillId === 'melody-imitation-memory'
      ? (missingTaskFamilies && missingTaskFamilies.length > 0
          ? missingTaskFamilies[0]
          : STAGE_DEFAULT_TASK_MODE[selectedDef.stageId as AuralProgressionStageId])
      : undefined;

  return {
    skillId: params.skillId,
    selectedStage: selectedDef.stageId,
    selectedStageLabel: selectedDef.label,
    recommendedExerciseType: selectedDef.recommendedExerciseType,
    ...(recommendedTaskMode ? { recommendedTaskMode } : {}),
    ...(completedTaskFamilies ? { completedTaskFamilies } : {}),
    ...(missingTaskFamilies ? { missingTaskFamilies } : {}),
    status: holdReason,
    rationale: holdRationale,
    stageSuccessfulAttempts: selectedSuccessful.length,
    requiredSuccessfulAttempts: STAGE_ADVANCEMENT_POLICY.minSuccessfulAttemptsPerStage,
    stageDistinctSessions: countDistinctStageSessions(selectedSuccessful),
    requiredDistinctSessions: STAGE_ADVANCEMENT_POLICY.minDistinctSessionsPerStage,
    hasDelayedReviewConfirmation: hasStageDelayedReview(selectedSuccessful, params.evidence),
    hasVerifiedTransferEvidence,
    prerequisitesSatisfied,
    catalog,
  };
}
