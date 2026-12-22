import {
  getLessonSkillMapping,
  getLessonsForSkill,
  getSkillDefinition,
  SKILL_CATALOG,
} from './skillCatalog';
import { getEnabledExerciseTypesForSkill } from './skillCapabilityMatrix';
import {
  ExerciseAttemptSummary,
  PersistedLearningState,
  refreshAllSkillStatuses,
} from './skillTracker';
import {
  ExerciseType,
  ReviewState,
  SkillDefinition,
  SkillErrorCategory,
  SkillEvidence,
} from './skillTypes';
import {
  ExerciseGeneratorRegistry,
  defaultExerciseRegistry,
} from './exercise/exerciseRegistry';
import { createDefaultGeneratorConfig } from './exercise/generators';
import { Piece } from '../types/music';
import { DAY_MS, getDueReviews } from './reviewScheduler';
import { LESSON_CURRICULUM_METADATA } from '../data/lessonMetadata';
import {
  CurriculumLessonRecommendation,
  getLessonGraphContext,
  getRecommendedNextLessons,
} from './curriculumGraph';
import { deriveSeed, hashStringToSeed } from './exercise/seededRandom';
import { AuralTaskMode, ExerciseGeneratorConfig } from './exercise/exerciseTypes';
import {
  PedagogicalStageId,
  StageSelectionResult,
  StageSelectionStatus,
  selectAdaptiveStageForSkill,
} from './stageProgression';

export type RecommendationRole =
  | 'due-review'
  | 'weak-focus'
  | 'reinforcement'
  | 'transfer'
  | 'learner-choice'
  | 'repertoire-optional';

export interface AdaptivePracticeItem {
  id: string;
  role: RecommendationRole;
  skillId: string | null;
  skillTitle: string;
  exerciseType: ExerciseType | null;
  estimatedMinutes: number;
  priorityScore: number;
  reason: string;
  evidenceSummary: string;
  diagnosticDetail?: string;
  cardStats?: {
    accuracyPct: number | null;
    attempts: number;
    focusDimension?: string | null;
  };
  generatorConfig: ExerciseGeneratorConfig | null;
  pedagogicalStage?: PedagogicalStageId;
  pedagogicalStageLabel?: string;
  stageStatus?: StageSelectionStatus;
  recommendedTaskMode?: AuralTaskMode;
  missingTaskFamilies?: string[];
  repertoirePieceId?: string;
  optional: boolean;
}

export interface RecommendationPlanOptions {
  nowMs?: number;
  sessionMinutes?: number;
  completedLessonIds?: readonly string[];
  activePiece?: { id: string; title: string } | null;
  customPieces?: readonly Piece[];
  repertoireExposureRecords?: ReadonlyArray<{
    stimulusId: string;
    excerptFingerprint?: string;
    sourcePieceId?: string;
    status: 'new' | 'seen' | 'rehearsed' | 'unknown';
  }>;
  rehearsedPieceIds?: readonly string[];
  skippedSkillIds?: readonly string[];
  postponedSkillIds?: readonly string[];
  preferredSkillId?: string;
  preferredExerciseType?: ExerciseType;
  preferredStageOverrides?: Readonly<Record<string, string | number>>;
  preferredAuralTaskMode?: AuralTaskMode;
  seed?: number;
  maxDueReviews?: number;
  registry?: ExerciseGeneratorRegistry;
}

export interface AdaptivePracticePlan {
  generatedAtMs: number;
  sessionMinutes: number;
  totalEstimatedMinutes: number;
  items: AdaptivePracticeItem[];
  skippedSkillIds: string[];
  unavailableOverrideReason?: string;
  recommendedLessonNextSteps?: CurriculumLessonRecommendation[];
  curriculumNotice?: string;
}

const ERROR_CATEGORY_PLAIN_LABELS: Readonly<Record<SkillErrorCategory, string>> = {
  'wrong-pitch': 'note pitch mismatches',
  'wrong-octave': 'octave placement slips',
  'missed-note': 'missed notes',
  'extra-note': 'extra taps or notes',
  'wrong-order': 'note ordering slips',
  'early-onset': 'rushing ahead of the beat',
  'late-onset': 'landing behind the beat',
  'short-duration': 'short note holds',
  'long-duration': 'long note holds',
  'incomplete-chord': 'incomplete chords',
  'wrong-hand': 'hand assignment slips',
  'rhythm-mismatch': 'rhythm pattern mismatches',
  timeout: 'timed-out responses',
  'unsupported-input': 'unsupported input events',
};

function getSupportedGeneratorTypes(
  skill: SkillDefinition,
  registry: ExerciseGeneratorRegistry
): ExerciseType[] {
  return getEnabledExerciseTypesForSkill(skill.id, registry);
}

function arePrerequisitesMet(
  skill: SkillDefinition,
  evidenceMap: Readonly<Record<string, SkillEvidence>>
): boolean {
  if (skill.prerequisites.length === 0) return true;
  return skill.prerequisites.every((pid) => {
    const ev = evidenceMap[pid];
    if (!ev) return false;
    return (
      ev.estimatedStatus === 'developing' ||
      ev.estimatedStatus === 'consistent' ||
      ev.estimatedStatus === 'fluent' ||
      ev.attempts >= 2
    );
  });
}

function getTopErrorSummary(evidence: SkillEvidence): string | null {
  const entries = Object.entries(evidence.errorCounts).filter(
    ([, count]) => typeof count === 'number' && count > 0
  ) as Array<[SkillErrorCategory, number]>;
  if (entries.length === 0) return null;
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [topErr, count] = entries[0];
  return `${ERROR_CATEGORY_PLAIN_LABELS[topErr]} (${count})`;
}

const DIMENSION_PLAIN_LABELS: Readonly<Record<string, string>> = {
  pitch: 'pitch accuracy',
  'pitch-accuracy': 'pitch accuracy',
  rhythm: 'rhythm accuracy',
  'rhythmic-accuracy': 'rhythm accuracy',
  continuity: 'phrase continuity',
  coordination: 'two-hand coordination',
  'bimanual-coordination': 'two-hand coordination',
  'tempo-stability': 'tempo stability',
  dynamics: 'dynamics control',
  pedal: 'pedal control',
  'pedal-behavior': 'pedal control',
  recovery: 'error recovery',
  interval: 'interval recognition',
  chord: 'chord identification',
  'bass-motion': 'bass-motion tracking',
};

function formatDimensionPlainLabel(dimKey: string): string {
  return DIMENSION_PLAIN_LABELS[dimKey] ?? dimKey.replace(/-/g, ' ');
}

interface DimensionEvidenceHighlight {
  strongest?: { key: string; label: string; pct: number };
  weakest?: { key: string; label: string; pct: number };
  clause?: string;
}

function summarizeMeasuredDimensions(evidence: SkillEvidence): DimensionEvidenceHighlight {
  const entries = Object.entries(evidence.dimensionAccuracy ?? {})
    .filter(([, stats]) => stats.attempts > 0)
    .map(([key, stats]) => ({
      key,
      label: formatDimensionPlainLabel(key),
      score: stats.averageScore,
      pct: Math.round(stats.averageScore * 100),
    }));

  if (entries.length === 0 && evidence.recentAccuracy !== null && evidence.timingStability !== null) {
    entries.push({
      key: 'pitch-accuracy',
      label: 'note accuracy',
      score: evidence.recentAccuracy,
      pct: Math.round(evidence.recentAccuracy * 100),
    });
    entries.push({
      key: 'tempo-stability',
      label: 'timing stability',
      score: evidence.timingStability,
      pct: Math.round(evidence.timingStability * 100),
    });
  }

  if (entries.length === 0) return {};

  const sortedAsc = [...entries].sort((a, b) => a.score - b.score || a.key.localeCompare(b.key));
  const weakest = sortedAsc[0];
  const strongest = sortedAsc[sortedAsc.length - 1];

  if (entries.length >= 2 && strongest.pct - weakest.pct >= 12 && weakest.pct < 85) {
    return {
      strongest,
      weakest,
      clause: `Your ${strongest.label} is steady (${strongest.pct}%), while ${weakest.label} is lower (${weakest.pct}%).`,
    };
  }
  if (weakest.pct < 80) {
    return {
      weakest,
      clause: `Measured ${weakest.label} is currently ${weakest.pct}%.`,
    };
  }
  return {
    strongest,
    clause: `Measured ${strongest.label} is ${strongest.pct}%.`,
  };
}

interface NarrowFormatLockIn {
  lockedExerciseType?: ExerciseType;
  alternateExerciseType?: ExerciseType;
  lockedTaskMode?: string;
  rationale?: string;
}

function detectNarrowFormatLockIn(params: {
  skillAttempts: ReadonlyArray<ExerciseAttemptSummary>;
  supportedTypes: readonly ExerciseType[];
}): NarrowFormatLockIn {
  const { skillAttempts, supportedTypes } = params;
  const recentCorrect = skillAttempts.filter((a) => a.correct && a.accuracy >= 0.75).slice(-3);
  if (recentCorrect.length < 3) return {};

  const distinctTypes = new Set(recentCorrect.map((a) => a.exerciseType));
  if (distinctTypes.size === 1 && supportedTypes.length >= 2) {
    const lockedType = recentCorrect[0].exerciseType;
    const alternate = supportedTypes.find((t) => t !== lockedType);
    if (alternate) {
      return {
        lockedExerciseType: lockedType,
        alternateExerciseType: alternate,
        rationale: `You have completed ${recentCorrect.length} clean ${lockedType.replace(/-/g, ' ')} checks in a row; switching to ${alternate.replace(/-/g, ' ')} builds real transfer.`,
      };
    }
  }

  const taskModes = recentCorrect.map((a) => a.taskMode).filter((m): m is string => Boolean(m));
  if (taskModes.length === 3 && new Set(taskModes).size === 1) {
    const lockedTaskMode = taskModes[0];
    return {
      lockedTaskMode,
      rationale: `You succeeded 3 times consecutively in ${lockedTaskMode.replace(/-/g, ' ')}; rotating task mode avoids narrow-format familiarity.`,
    };
  }

  return {};
}

function pickBalancedExerciseType(params: {
  skill: SkillDefinition;
  supportedTypes: readonly ExerciseType[];
  recentTypes: readonly ExerciseType[];
  skillAttempts: ReadonlyArray<ExerciseAttemptSummary>;
  role: RecommendationRole;
  preferredType?: ExerciseType;
  lockIn?: NarrowFormatLockIn;
}): ExerciseType {
  const { supportedTypes, recentTypes, skillAttempts, role, preferredType, lockIn } = params;
  if (preferredType && supportedTypes.includes(preferredType)) {
    return preferredType;
  }
  if (supportedTypes.length === 1) return supportedTypes[0];
  if (lockIn?.alternateExerciseType && supportedTypes.includes(lockIn.alternateExerciseType)) {
    return lockIn.alternateExerciseType;
  }

  const usedCounts = new Map<ExerciseType, number>();
  for (const t of supportedTypes) usedCounts.set(t, 0);
  for (const a of skillAttempts) {
    if (usedCounts.has(a.exerciseType)) {
      usedCounts.set(a.exerciseType, (usedCounts.get(a.exerciseType) ?? 0) + 1);
    }
  }

  const lastType = recentTypes[recentTypes.length - 1];
  const lastTwoSame =
    recentTypes.length >= 2 &&
    recentTypes[recentTypes.length - 1] === recentTypes[recentTypes.length - 2];

  const scored = supportedTypes.map((type, idx) => {
    let score = 0;
    // Penalize repeating the immediately previous exercise family
    if (type === lastType) score -= 3;
    if (lastTwoSame && type === lastType) score -= 5;
    if (lockIn?.lockedExerciseType === type) score -= 8;
    // For transfer/reinforcement, prefer less-practiced types for this skill
    const count = usedCounts.get(type) ?? 0;
    score -= count * (role === 'transfer' ? 2.5 : 1.0);
    // Slight deterministic tiebreaker preferring original catalog order
    score -= idx * 0.01;
    return { type, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].type;
}

function estimateActivityMinutes(exerciseType: ExerciseType | null): number {
  if (!exerciseType) return 4;
  if (exerciseType === 'staff-note-identification' || exerciseType === 'keyboard-note-finding') {
    return 3;
  }
  if (exerciseType === 'rhythm-clap-or-tap' || exerciseType === 'rhythm-performance') {
    return 3;
  }
  return 4;
}

function buildEvidenceExplanation(params: {
  role: RecommendationRole;
  skill: SkillDefinition;
  evidence: SkillEvidence;
  exerciseType: ExerciseType;
  reviewState: ReviewState | null;
  nowMs: number;
  completedLessonIds: readonly string[];
  stageSelection?: StageSelectionResult | null;
  lockIn?: NarrowFormatLockIn;
}): {
  reason: string;
  evidenceSummary: string;
  diagnosticDetail?: string;
  cardStats: {
    accuracyPct: number | null;
    attempts: number;
    focusDimension?: string | null;
  };
} {
  const {
    role,
    skill,
    evidence,
    exerciseType,
    reviewState,
    nowMs,
    completedLessonIds,
    stageSelection,
    lockIn,
  } = params;
  const accuracyPct =
    evidence.recentAccuracy !== null ? Math.round(evidence.recentAccuracy * 100) : null;
  const pct = accuracyPct !== null ? `${accuracyPct}%` : null;
  const topErr = getTopErrorSummary(evidence);
  const dimHighlight = summarizeMeasuredDimensions(evidence);
  const taskTypeLabel = exerciseType.replace(/-/g, ' ');
  const attemptsLabel = `${evidence.attempts} ${evidence.attempts === 1 ? 'attempt' : 'attempts'}`;
  const cardStats = {
    accuracyPct,
    attempts: evidence.attempts,
    focusDimension: dimHighlight.weakest?.label ?? null,
  };

  if (role === 'learner-choice') {
    return {
      reason: dimHighlight.weakest
        ? `Target ${dimHighlight.weakest.label} via ${taskTypeLabel}.`
        : `Manual choice using ${taskTypeLabel}.`,
      evidenceSummary:
        evidence.attempts > 0
          ? `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel}${dimHighlight.weakest ? ` · Focus: ${dimHighlight.weakest.label}` : ''}`
          : 'Ready to start',
      ...(dimHighlight.clause ? { diagnosticDetail: dimHighlight.clause } : {}),
      cardStats,
    };
  }

  if (lockIn?.rationale && role !== 'weak-focus') {
    return {
      reason: `Switch to ${taskTypeLabel} for fresh transfer after recent clean runs.`,
      evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · Format: ${taskTypeLabel}`,
      diagnosticDetail: dimHighlight.clause
        ? `${lockIn.rationale} ${dimHighlight.clause}`
        : lockIn.rationale,
      cardStats,
    };
  }

  if (role === 'due-review' && reviewState) {
    const overdueDays = Math.max(0, Math.round((nowMs - reviewState.dueAt) / DAY_MS));
    const timingPhrase = overdueDays >= 1 ? ` (${overdueDays}d overdue)` : '';
    return {
      reason: `Due for review${timingPhrase} — confirm retention with a short ${taskTypeLabel} check.`,
      evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · ${reviewState.successfulReviews} review${reviewState.successfulReviews === 1 ? '' : 's'}`,
      ...(dimHighlight.clause ? { diagnosticDetail: dimHighlight.clause } : {}),
      cardStats,
    };
  }

  if (role === 'weak-focus') {
    if (dimHighlight.clause && dimHighlight.weakest) {
      return {
        reason: `Target ${dimHighlight.weakest.label} next with a focused ${taskTypeLabel} run.`,
        evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · Focus: ${dimHighlight.weakest.label}`,
        diagnosticDetail: `${dimHighlight.clause}${topErr ? ` Top slip: ${topErr}.` : ''}`,
        cardStats,
      };
    }
    if (topErr && pct) {
      return {
        reason: `Recent runs showed ${topErr} (${pct} accuracy) — steady it with ${taskTypeLabel}.`,
        evidenceSummary: `Accuracy ${pct} · ${attemptsLabel} · Focus: ${topErr}`,
        cardStats,
      };
    }
    if (evidence.hintRate !== null && evidence.hintRate >= 0.45) {
      return {
        reason: `Try an unassisted ${taskTypeLabel} run to rely less on hints.`,
        evidenceSummary: `${Math.round(evidence.hintRate * 100)}% hints used · ${attemptsLabel}`,
        diagnosticDetail: `Hints were used on ${Math.round(evidence.hintRate * 100)}% of the last ${attemptsLabel}.`,
        cardStats,
      };
    }
    return {
      reason: `Build steadier accuracy with focused ${taskTypeLabel} repetition.`,
      evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · ${evidence.estimatedStatus}`,
      ...(dimHighlight.clause ? { diagnosticDetail: dimHighlight.clause } : {}),
      cardStats,
    };
  }

  if (role === 'transfer') {
    return {
      reason: `Ready for transfer — apply this skill in ${taskTypeLabel} format.`,
      evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${evidence.exerciseVarietyCount} pattern${evidence.exerciseVarietyCount === 1 ? '' : 's'} · Format: ${taskTypeLabel}`,
      ...(dimHighlight.clause ? { diagnosticDetail: dimHighlight.clause } : {}),
      cardStats,
    };
  }

  // Reinforcement / newly introduced / foundational next step
  const linkedLessons = getLessonsForSkill(skill.id);
  const completedLinkedLesson = linkedLessons.find((l) => completedLessonIds.includes(l.id));
  const readyUncompletedLesson = linkedLessons.find((l) => {
    if (completedLessonIds.includes(l.id)) return false;
    const ctx = getLessonGraphContext({
      lessonId: l.id,
      lessons: LESSON_CURRICULUM_METADATA,
      completedLessonIds,
    });
    return ctx.readiness === 'ready' && ctx.requiredPrerequisites.length > 0;
  });

  if (evidence.attempts === 0 && completedLinkedLesson) {
    return {
      reason: `Reinforce "${completedLinkedLesson.title}" with a short ${taskTypeLabel} run.`,
      evidenceSummary: 'Lesson completed · Ready to start',
      cardStats,
    };
  }
  if (evidence.attempts === 0 && readyUncompletedLesson) {
    return {
      reason: `Start with a quick ${taskTypeLabel} check (Academy lesson "${readyUncompletedLesson.title}" is unlocked).`,
      evidenceSummary: 'Foundations ready · Ready to start',
      cardStats,
    };
  }
  if (evidence.attempts === 0) {
    return {
      reason: `Accessible next step — begin with a short ${taskTypeLabel} run.`,
      evidenceSummary: 'Foundations ready · Ready to start',
      cardStats,
    };
  }
  if (stageSelection) {
    return {
      reason: `Build ${stageSelection.selectedStageLabel} fluency using ${taskTypeLabel}.`,
      evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · ${stageSelection.stageSuccessfulAttempts}/${stageSelection.requiredSuccessfulAttempts} stage checks`,
      diagnosticDetail: dimHighlight.clause
        ? `${stageSelection.rationale} ${dimHighlight.clause}`
        : stageSelection.rationale,
      cardStats,
    };
  }

  return {
    reason: `Keep momentum going with a short ${taskTypeLabel} session.`,
    evidenceSummary: `${pct ? `Accuracy ${pct} · ` : ''}${attemptsLabel} · ${evidence.confidence}`,
    ...(dimHighlight.clause ? { diagnosticDetail: dimHighlight.clause } : {}),
    cardStats,
  };
}

/**
 * Generates a deterministic, balanced, evidence-backed practice plan that respects
 * prerequisite readiness, exercise generator support, overdue caps, variety, and
 * learner skips or manual overrides.
 */
export function buildAdaptivePracticePlan(
  state: PersistedLearningState,
  options: RecommendationPlanOptions = {}
): AdaptivePracticePlan {
  const nowMs = options.nowMs ?? Date.now();
  const registry = options.registry ?? defaultExerciseRegistry;
  const completedLessonIds = options.completedLessonIds ?? [];
  const sessionMinutes = Math.max(
    3,
    Math.min(60, Math.round(options.sessionMinutes ?? state.preferences.dailyGoalMinutes ?? 10))
  );
  const maxDueReviews = Math.max(1, options.maxDueReviews ?? 2);
  const skippedSet = new Set([
    ...(options.skippedSkillIds ?? []),
    ...(options.postponedSkillIds ?? []),
  ]);
  const baseSeed =
    options.seed ??
    hashStringToSeed(
      `${Math.floor(nowMs / (60 * 60 * 1000))}:${state.attemptSummaries.length}:${completedLessonIds.join(',')}`
    );

  const evidenceMap = refreshAllSkillStatuses(state, completedLessonIds, nowMs);
  const recentTypes = state.attemptSummaries.slice(-4).map((a) => a.exerciseType);
  const recentSkillIds = state.attemptSummaries.slice(-2).flatMap((a) => a.targetSkillIds);

  const seenStimulusSet = new Set<string>();
  const rehearsedPieceSet = new Set<string>(options.rehearsedPieceIds ?? []);
  for (const a of state.attemptSummaries) {
    if (a.stimulusId) seenStimulusSet.add(a.stimulusId);
    if (a.fingerprint) seenStimulusSet.add(a.fingerprint);
  }
  for (const rec of options.repertoireExposureRecords ?? []) {
    if (rec.status === 'seen' || rec.status === 'rehearsed') {
      seenStimulusSet.add(rec.stimulusId);
      if (rec.excerptFingerprint) seenStimulusSet.add(rec.excerptFingerprint);
      if (rec.sourcePieceId) rehearsedPieceSet.add(rec.sourcePieceId);
    }
  }
  const seenStimulusIds = Array.from(seenStimulusSet);
  const rehearsedPieceIds = Array.from(rehearsedPieceSet);

  const selectedItems: AdaptivePracticeItem[] = [];
  const usedSkills = new Set<string>();
  const usedTypesInPlan: ExerciseType[] = [...recentTypes];
  let unavailableOverrideReason: string | undefined;
  let curriculumNotice: string | undefined;

  const tryCreateActivity = (params: {
    skill: SkillDefinition;
    role: RecommendationRole;
    priorityScore: number;
    preferredType?: ExerciseType;
    optional?: boolean;
  }): AdaptivePracticeItem | null => {
    const supportedTypes = getSupportedGeneratorTypes(params.skill, registry);
    if (supportedTypes.length === 0) return null;

    const skillAttempts = state.attemptSummaries.filter((a) =>
      a.targetSkillIds.includes(params.skill.id)
    );
    const evidence = evidenceMap[params.skill.id];
    const stageSelection = selectAdaptiveStageForSkill({
      skillId: params.skill.id,
      evidence,
      reviewState: state.reviewStates[params.skill.id] ?? null,
      attemptSummaries: state.attemptSummaries,
      evidenceMap,
      nowMs,
      explicitStageOverride: options.preferredStageOverrides?.[params.skill.id],
    });

    const lockIn = detectNarrowFormatLockIn({
      skillAttempts,
      supportedTypes,
    });

    const preferredTypeForStage =
      params.preferredType ??
      (lockIn.alternateExerciseType &&
      (!stageSelection || stageSelection.recommendedExerciseType === lockIn.lockedExerciseType)
        ? lockIn.alternateExerciseType
        : stageSelection && supportedTypes.includes(stageSelection.recommendedExerciseType)
          ? stageSelection.recommendedExerciseType
          : undefined);

    const exerciseType = pickBalancedExerciseType({
      skill: params.skill,
      supportedTypes,
      recentTypes: usedTypesInPlan,
      skillAttempts,
      role: params.role,
      preferredType: preferredTypeForStage,
      lockIn,
    });

    const seed = deriveSeed(
      baseSeed,
      `${params.skill.id}:${exerciseType}:${selectedItems.length}`
    );
    const targetDifficulty =
      evidence && evidence.recentAccuracy !== null && evidence.recentAccuracy >= 0.88 && evidence.attempts >= 3
        ? Math.min(params.skill.difficultyRange[1], params.skill.difficultyRange[0] + 1)
        : params.skill.difficultyRange[0];

    const resolvedAuralTaskMode =
      params.skill.id === 'melody-imitation-memory'
        ? (options.preferredAuralTaskMode ?? stageSelection?.recommendedTaskMode)
        : undefined;

    const config = createDefaultGeneratorConfig({
      skillId: params.skill.id,
      exerciseType,
      seed,
      difficulty: targetDifficulty,
      pedagogicalStage: stageSelection?.selectedStage,
      auralTaskMode: resolvedAuralTaskMode,
      seenStimulusIds,
      repertoireExposureRecords: options.repertoireExposureRecords,
      rehearsedPieceIds,
      customRepertoirePieces: options.customPieces,
      recentFingerprints: state.recentFingerprints,
      registry,
    });
    if (!config) return null;

    const { reason, evidenceSummary, diagnosticDetail, cardStats } = buildEvidenceExplanation({
      role: params.role,
      skill: params.skill,
      evidence,
      exerciseType,
      reviewState: state.reviewStates[params.skill.id] ?? null,
      nowMs,
      completedLessonIds,
      stageSelection,
      lockIn,
    });

    return {
      id: `rec-${params.skill.id}-${exerciseType}`,
      role: params.role,
      skillId: params.skill.id,
      skillTitle: params.skill.title,
      exerciseType,
      estimatedMinutes: estimateActivityMinutes(exerciseType),
      priorityScore: params.priorityScore,
      reason,
      evidenceSummary,
      ...(diagnosticDetail ? { diagnosticDetail } : {}),
      cardStats,
      generatorConfig: config,
      ...(stageSelection
        ? {
            pedagogicalStage: stageSelection.selectedStage,
            pedagogicalStageLabel: stageSelection.selectedStageLabel,
            stageStatus: stageSelection.status,
            ...(stageSelection.recommendedTaskMode
              ? { recommendedTaskMode: stageSelection.recommendedTaskMode }
              : {}),
            ...(stageSelection.missingTaskFamilies && stageSelection.missingTaskFamilies.length > 0
              ? { missingTaskFamilies: stageSelection.missingTaskFamilies }
              : {}),
          }
        : {}),
      optional: Boolean(params.optional),
    };
  };

  // 1. Honor explicit learner override first (the learner remains in control)
  if (options.preferredSkillId) {
    const chosenSkill = getSkillDefinition(options.preferredSkillId);
    if (!chosenSkill) {
      unavailableOverrideReason = `Skill "${options.preferredSkillId}" was not found in the catalog.`;
    } else {
      const supported = getSupportedGeneratorTypes(chosenSkill, registry);
      if (supported.length === 0) {
        unavailableOverrideReason = `${chosenSkill.title} is not yet enabled with a dedicated generator and musical validator; explore its lesson or choose an active foundational skill below.`;
      } else {
        const primaryLinkedLessons = getLessonsForSkill(chosenSkill.id)
          .filter((l) => {
            const mapping = getLessonSkillMapping(l.id);
            return mapping ? mapping.primarySkillIds.includes(chosenSkill.id) : false;
          })
          .sort((a, b) => a.order - b.order);
        const coreLesson = primaryLinkedLessons[0];
        if (coreLesson && !completedLessonIds.includes(coreLesson.id)) {
          const coreCtx = getLessonGraphContext({
            lessonId: coreLesson.id,
            lessons: LESSON_CURRICULUM_METADATA,
            completedLessonIds,
            evidenceMap,
          });
          if (coreCtx.readiness === 'prerequisites-missing') {
            const missingTitles = coreCtx.requiredPrerequisites
              .filter((p) => !p.satisfied)
              .map((p) => p.title)
              .slice(0, 2);
            if (missingTitles.length > 0) {
              curriculumNotice = `Practicing ${chosenSkill.title} directly (optional Academy prep: ${missingTitles.join(' & ')}).`;
            }
          }
        }
        const item = tryCreateActivity({
          skill: chosenSkill,
          role: 'learner-choice',
          priorityScore: 1000,
          preferredType: options.preferredExerciseType,
        });
        if (item) {
          selectedItems.push(item);
          usedSkills.add(chosenSkill.id);
          if (item.exerciseType) usedTypesInPlan.push(item.exerciseType);
        }
      }
    }
  }

  let usedMinutes = selectedItems.reduce((sum, item) => sum + item.estimatedMinutes, 0);
  const canAddMore = (candidateMinutes: number): boolean =>
    selectedItems.length === 0 || usedMinutes + candidateMinutes <= sessionMinutes;

  // 2. Due spaced reviews (strictly capped by maxDueReviews so overdue items never overload)
  const dueReviews = getDueReviews(state.reviewStates, nowMs, {
    maxItems: maxDueReviews * 2,
    skillEvidenceMap: evidenceMap,
  });

  let addedReviews = 0;
  for (const due of dueReviews) {
    if (addedReviews >= maxDueReviews) break;
    const sid = due.reviewState.skillId;
    if (skippedSet.has(sid) || usedSkills.has(sid)) continue;
    const skill = getSkillDefinition(sid);
    if (!skill) continue;

    const item = tryCreateActivity({
      skill,
      role: 'due-review',
      priorityScore: 100 + due.priorityScore,
    });
    if (!item || !canAddMore(item.estimatedMinutes)) continue;

    selectedItems.push(item);
    usedSkills.add(sid);
    if (item.exerciseType) usedTypesInPlan.push(item.exerciseType);
    usedMinutes += item.estimatedMinutes;
    addedReviews++;
  }

  // 3. Score remaining recommendable skills into weak-focus, reinforcement, or transfer
  const candidatePool: Array<{
    skill: SkillDefinition;
    role: RecommendationRole;
    score: number;
  }> = [];

  for (const skill of SKILL_CATALOG) {
    if (skippedSet.has(skill.id) || usedSkills.has(skill.id)) continue;
    if (getSupportedGeneratorTypes(skill, registry).length === 0) continue;

    const ev = evidenceMap[skill.id];
    const prereqsOk = arePrerequisitesMet(skill, evidenceMap);
    const isIntroduced = ev.estimatedStatus !== 'not-introduced';
    const recentlyPracticedPenalty = recentSkillIds.includes(skill.id) ? 3.5 : 0;
    const curriculumReadyBonus =
      completedLessonIds.length > 0 &&
      getLessonsForSkill(skill.id).some((l) => {
        if (completedLessonIds.includes(l.id)) return true;
        const ctx = getLessonGraphContext({
          lessonId: l.id,
          lessons: LESSON_CURRICULUM_METADATA,
          completedLessonIds,
          evidenceMap,
        });
        return ctx.readiness === 'ready' && ctx.requiredPrerequisites.length > 0;
      })
        ? 2.5
        : 0;

    // Weak or unstable skills take priority
    if (
      ev.attempts >= 1 &&
      (ev.estimatedStatus === 'needs-review' ||
        (ev.recentAccuracy !== null && ev.recentAccuracy < 0.78) ||
        (ev.hintRate !== null && ev.hintRate >= 0.5))
    ) {
      const accDeficit = ev.recentAccuracy !== null ? (1 - ev.recentAccuracy) * 20 : 6;
      candidatePool.push({
        skill,
        role: 'weak-focus',
        score: 70 + accDeficit - recentlyPracticedPenalty,
      });
      continue;
    }

    // Recently introduced or currently learning skills needing stabilization
    if (
      (ev.estimatedStatus === 'introduced' || ev.estimatedStatus === 'learning') &&
      (prereqsOk || isIntroduced)
    ) {
      const lessonBoost = ev.estimatedStatus === 'introduced' ? 8 : 4;
      candidatePool.push({
        skill,
        role: 'reinforcement',
        score:
          50 +
          lessonBoost +
          curriculumReadyBonus -
          skill.difficultyRange[0] * 1.5 -
          recentlyPracticedPenalty,
      });
      continue;
    }

    // Ready next skills whose prerequisites are met
    if (ev.estimatedStatus === 'not-introduced' && prereqsOk && skill.availableAtLaunch) {
      candidatePool.push({
        skill,
        role: 'reinforcement',
        score:
          42 +
          curriculumReadyBonus -
          skill.difficultyRange[0] * 2 -
          recentlyPracticedPenalty,
      });
      continue;
    }

    // Transfer opportunity for developing/consistent skills with multi-format support
    if (
      (ev.estimatedStatus === 'developing' || ev.estimatedStatus === 'consistent') &&
      getSupportedGeneratorTypes(skill, registry).length >= 2
    ) {
      candidatePool.push({
        skill,
        role: 'transfer',
        score: 32 - ev.exerciseVarietyCount * 2 - recentlyPracticedPenalty,
      });
    }
  }

  candidatePool.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-6) return b.score - a.score;
    return a.skill.id.localeCompare(b.skill.id);
  });

  // Balance roles and avoid emitting 3 identical exercise families in a row unless no alternative remains
  const deferredSameType: typeof candidatePool = [];
  for (const cand of candidatePool) {
    if (usedMinutes >= sessionMinutes && selectedItems.length >= 1) break;
    const item = tryCreateActivity({
      skill: cand.skill,
      role: cand.role,
      priorityScore: cand.score,
    });
    if (!item || !canAddMore(item.estimatedMinutes)) continue;

    const lastTwoSame =
      usedTypesInPlan.length >= 2 &&
      usedTypesInPlan[usedTypesInPlan.length - 1] === usedTypesInPlan[usedTypesInPlan.length - 2] &&
      item.exerciseType !== null &&
      item.exerciseType === usedTypesInPlan[usedTypesInPlan.length - 1];

    if (lastTwoSame) {
      deferredSameType.push(cand);
      continue;
    }

    selectedItems.push(item);
    usedSkills.add(cand.skill.id);
    if (item.exerciseType) usedTypesInPlan.push(item.exerciseType);
    usedMinutes += item.estimatedMinutes;
  }

  for (const cand of deferredSameType) {
    if (usedMinutes >= sessionMinutes && selectedItems.length >= 1) break;
    const item = tryCreateActivity({
      skill: cand.skill,
      role: cand.role,
      priorityScore: cand.score,
    });
    if (!item || !canAddMore(item.estimatedMinutes)) continue;

    selectedItems.push(item);
    usedSkills.add(cand.skill.id);
    if (item.exerciseType) usedTypesInPlan.push(item.exerciseType);
    usedMinutes += item.estimatedMinutes;
  }

  // 4. Optional active repertoire piece continuation if time remains
  if (options.activePiece && usedMinutes + 3 <= sessionMinutes) {
    selectedItems.push({
      id: `rec-repertoire-${options.activePiece.id}`,
      role: 'repertoire-optional',
      skillId: null,
      skillTitle: options.activePiece.title,
      exerciseType: null,
      estimatedMinutes: Math.min(5, Math.max(2, sessionMinutes - usedMinutes)),
      priorityScore: 10,
      reason: 'Apply your skills in full musical context with your active piece.',
      evidenceSummary: 'Active repertoire selection',
      generatorConfig: null,
      repertoirePieceId: options.activePiece.id,
      optional: true,
    });
    usedMinutes += selectedItems[selectedItems.length - 1].estimatedMinutes;
  }

  const recommendedLessonNextSteps = getRecommendedNextLessons({
    lessons: LESSON_CURRICULUM_METADATA,
    completedLessonIds,
    evidenceMap,
    focusSkillId: options.preferredSkillId ?? selectedItems[0]?.skillId ?? undefined,
    limit: 3,
  });

  return {
    generatedAtMs: nowMs,
    sessionMinutes,
    totalEstimatedMinutes: usedMinutes,
    items: selectedItems,
    skippedSkillIds: Array.from(skippedSet),
    recommendedLessonNextSteps,
    ...(curriculumNotice ? { curriculumNotice } : {}),
    ...(unavailableOverrideReason ? { unavailableOverrideReason } : {}),
  };
}

export interface PracticeSessionSummaryReport {
  exercisesCompleted: number;
  skillsPracticed: string[];
  wentWell: string[];
  needsMorePractice: string[];
  suggestedNext: AdaptivePracticeItem | null;
}

/**
 * Generates an honest, plain-language end-of-session summary (DD Section 10.4)
 * without collapsing the entire practice block to a single number.
 */
export function buildPracticeBlockSummary(params: {
  sessionAttempts: ReadonlyArray<ExerciseAttemptSummary>;
  updatedState: PersistedLearningState;
  completedLessonIds: readonly string[];
  nowMs?: number;
}): PracticeSessionSummaryReport {
  const { sessionAttempts, updatedState, completedLessonIds, nowMs = Date.now() } = params;
  const skillStats = new Map<string, { attempts: number; accSum: number; errors: Set<SkillErrorCategory> }>();

  for (const a of sessionAttempts) {
    for (const sid of a.targetSkillIds) {
      const def = getSkillDefinition(sid);
      if (!def) continue;
      const entry = skillStats.get(sid) ?? { attempts: 0, accSum: 0, errors: new Set() };
      entry.attempts += 1;
      entry.accSum += a.accuracy;
      for (const e of a.errorCategories) entry.errors.add(e);
      skillStats.set(sid, entry);
    }
  }

  const skillsPracticed: string[] = [];
  const wentWell: string[] = [];
  const needsMorePractice: string[] = [];

  for (const [sid, stats] of skillStats.entries()) {
    const title = getSkillDefinition(sid)?.title ?? sid;
    skillsPracticed.push(title);
    const avgAcc = stats.accSum / stats.attempts;
    if (avgAcc >= 0.85 && stats.errors.size === 0) {
      wentWell.push(`${title}: accurate and steady (${Math.round(avgAcc * 100)}%).`);
    } else if (avgAcc >= 0.8) {
      wentWell.push(`${title}: strong overall accuracy (${Math.round(avgAcc * 100)}%).`);
    } else {
      const firstErr = Array.from(stats.errors)[0];
      const errNote = firstErr ? ` — focus on ${ERROR_CATEGORY_PLAIN_LABELS[firstErr]}` : '';
      needsMorePractice.push(`${title} (${Math.round(avgAcc * 100)}% accuracy${errNote}).`);
    }
  }

  const nextPlan = buildAdaptivePracticePlan(updatedState, {
    nowMs,
    sessionMinutes: 6,
    completedLessonIds,
  });

  return {
    exercisesCompleted: sessionAttempts.length,
    skillsPracticed,
    wentWell,
    needsMorePractice,
    suggestedNext: nextPlan.items[0] ?? null,
  };
}
