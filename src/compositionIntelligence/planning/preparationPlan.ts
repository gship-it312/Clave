import { defaultExerciseRegistry } from '../../learning/exercise/exerciseRegistry';
import { registerCoreGenerators } from '../../learning/exercise/generators';
import { getDueReviews } from '../../learning/reviewScheduler';
import { isSkillEnabledForLearning } from '../../learning/skillCapabilityMatrix';
import { getLessonsForSkill, getSkillDefinition } from '../../learning/skillCatalog';
import type { PersistedLearningState } from '../../learning/skillTracker';
import type { Piece } from '../../types/music';
import {
  PREPARATION_PLAN_SCHEMA_VERSION,
  type CompositionAnalysis,
  type LearnerReadinessReport,
  type PreparationPlan,
  type PreparationPlanIntensity,
  type PreparationPlanStatus,
  type PreparationPlanStep,
  type PreparationStepStatus,
} from '../types';

/**
 * Explicit mapping from skill IDs to deterministic exercise generator IDs
 * defined in `src/learning/exercise/generators/`.
 * Skills with `null` have no active generator and fall back to lessons.
 */
export const SKILL_TO_GENERATOR_MAP: Readonly<Record<string, string | null>> = {
  'keyboard-black-key-groups': 'keyboard-finding-v1',
  'keyboard-octave-navigation': 'keyboard-finding-v1',
  'rh-five-finger-c4': 'note-sequence-v1',
  'lh-five-finger-c3': 'note-sequence-v1',
  'treble-clef-lines-spaces': 'note-recognition-v1',
  'bass-clef-lines-spaces': 'note-recognition-v1',
  'grand-staff-middle-c-bridge': 'grand-staff-v1',
  'rhythm-basic-durations': 'rhythm-v1',
  'two-hand-parallel-unison': 'note-sequence-v1',
  'accidentals-sharps-flats': 'note-recognition-v1',
  'intervals-basic-recognition': 'interval-exercise-v1',
  'triads-major-minor-root': 'chord-exercise-v1',
  'triad-inversions-voice-leading': 'chord-exercise-v1',
  'chord-progressions-diatonic': 'chord-progression-v1',
  'arpeggio-alberti-patterns': 'arpeggio-pattern-v1',
  'scale-major-crossover': 'scale-exercise-v1',
  'two-hand-melody-accompaniment': 'two-hand-coordination-v1',
  'rhythm-triple-meter-3-4': 'rhythm-v1',
  'rhythm-syncopation-dotted': 'rhythm-v1',
  'pedaling-syncopated-legato': null,
  'scale-harmonic-minor': 'scale-exercise-v1',
  'harmony-seventh-chords-jazz': 'seventh-chord-harmony-v1',
  'harmony-blues-scale-groove': 'blues-groove-v1',
  'two-hand-polyphonic-counterpoint': 'polyphonic-counterpoint-v1',
  'sight-reading-elementary': 'sight-reading-v1',
  'melody-imitation-memory': 'melody-imitation-v1',
};

export const PLAN_INTENSITY_LIMITS: Readonly<
  Record<
    PreparationPlanIntensity,
    {
      maxSteps: number;
      includePassageLoops: boolean;
      maxReviewSteps: number;
      maxSkillSteps: number;
      maxLoops: number;
    }
  >
> = {
  light: {
    maxSteps: 3,
    includePassageLoops: false,
    maxReviewSteps: 1,
    maxSkillSteps: 2,
    maxLoops: 0,
  },
  balanced: {
    maxSteps: 5,
    includePassageLoops: true,
    maxReviewSteps: 2,
    maxSkillSteps: 2,
    maxLoops: 2,
  },
  focused: {
    maxSteps: 8,
    includePassageLoops: true,
    maxReviewSteps: 2,
    maxSkillSteps: 3,
    maxLoops: 3,
  },
};

export function resolveGeneratorTypeForSkill(skillId: string): string | null {
  if (defaultExerciseRegistry.listGenerators().length === 0) {
    registerCoreGenerators(defaultExerciseRegistry);
  }
  const mappedId = SKILL_TO_GENERATOR_MAP[skillId];
  if (!mappedId) return null;
  if (!isSkillEnabledForLearning(skillId, defaultExerciseRegistry)) return null;
  const registered = defaultExerciseRegistry.getById(mappedId);
  return registered ? registered.generatorId : null;
}

export interface BuildPreparationPlanInput {
  piece: Piece;
  analysis: CompositionAnalysis;
  readiness?: LearnerReadinessReport | null;
  learningState?: PersistedLearningState | null;
  intensity?: PreparationPlanIntensity;
  nowMs?: number;
  nowIso?: string;
}

export interface PreparationPlanSummary {
  totalSteps: number;
  activeSteps: number;
  doneSteps: number;
  skippedSteps: number;
  pausedSteps: number;
  pendingSteps: number;
  remainingMinutes: number | null;
}

function buildReviewAndSkillSteps(params: {
  analysis: CompositionAnalysis;
  readiness: LearnerReadinessReport | null;
  learningState: PersistedLearningState | null;
  intensity: PreparationPlanIntensity;
  nowMs: number;
  maxPrepSteps: number;
}): PreparationPlanStep[] {
  const { analysis, readiness, learningState, intensity, nowMs, maxPrepSteps } = params;
  const limits = PLAN_INTENSITY_LIMITS[intensity];
  const steps: PreparationPlanStep[] = [];
  const usedSkillIds = new Set<string>();

  // 1. Due review steps from the real spaced-repetition scheduler
  if (learningState?.reviewStates && Object.keys(learningState.reviewStates).length > 0) {
    const dueReviews = getDueReviews(learningState.reviewStates, nowMs, {
      maxItems: 8,
      skillEvidenceMap: learningState.skillEvidence,
    });
    const pieceSkillSet = new Set(analysis.skillRequirements.map((req) => req.skillId));
    const prioritizedDue = [
      ...dueReviews.filter((item) => pieceSkillSet.has(item.reviewState.skillId)),
      ...dueReviews.filter((item) => !pieceSkillSet.has(item.reviewState.skillId)),
    ];

    let reviewCount = 0;
    for (const dueItem of prioritizedDue) {
      if (steps.length >= maxPrepSteps || reviewCount >= limits.maxReviewSteps) break;
      const skillId = dueItem.reviewState.skillId;
      if (usedSkillIds.has(skillId)) continue;
      usedSkillIds.add(skillId);
      const title = getSkillDefinition(skillId)?.title ?? skillId;
      const generatorType = resolveGeneratorTypeForSkill(skillId);
      steps.push({
        id: `prep-review-${skillId}`,
        kind: 'review',
        title: `Due review: ${title}`,
        reason: pieceSkillSet.has(skillId)
          ? `Scheduled review is due and supports ${title} in this piece.`
          : `Scheduled spaced-repetition review is due (${dueItem.reviewState.recentFailures > 0 ? 'recent misses' : 'interval elapsed'}).`,
        status: 'pending',
        skillId,
        ...(generatorType ? { generatorType } : {}),
      });
      reviewCount += 1;
    }
  }

  // 2. Skill drill / lesson warm-up steps
  const candidateSkills: Array<{ skillId: string; title: string; reason: string; lessonId?: string }> =
    readiness && readiness.recommendedFocusSkillIds.length > 0
      ? readiness.recommendedFocusSkillIds.map((skillId) => {
          const item = readiness.skills.find((s) => s.skillId === skillId);
          return {
            skillId,
            title: item?.skillTitle ?? getSkillDefinition(skillId)?.title ?? skillId,
            reason:
              item?.summary ??
              `Supports ${getSkillDefinition(skillId)?.title ?? skillId} before playing full sections.`,
            lessonId: item?.suggestedLessonId ?? getLessonsForSkill(skillId)[0]?.id,
          };
        })
      : analysis.skillRequirements.map((req) => ({
          skillId: req.skillId,
          title: getSkillDefinition(req.skillId)?.title ?? req.skillId,
          reason: req.explanation,
          lessonId: getLessonsForSkill(req.skillId)[0]?.id,
        }));

  let skillCount = 0;
  for (const candidate of candidateSkills) {
    if (steps.length >= maxPrepSteps || skillCount >= limits.maxSkillSteps) break;
    if (usedSkillIds.has(candidate.skillId)) continue;
    usedSkillIds.add(candidate.skillId);

    const generatorType = resolveGeneratorTypeForSkill(candidate.skillId);
    if (generatorType) {
      steps.push({
        id: `prep-skill-${candidate.skillId}`,
        kind: 'skill-drill',
        title: `Warm up: ${candidate.title}`,
        reason: candidate.reason,
        status: 'pending',
        skillId: candidate.skillId,
        generatorType,
      });
      skillCount += 1;
    } else if (candidate.lessonId) {
      steps.push({
        id: `prep-lesson-${candidate.skillId}`,
        kind: 'lesson',
        title: `Review lesson: ${candidate.title}`,
        reason: candidate.reason,
        status: 'pending',
        skillId: candidate.skillId,
        lessonId: candidate.lessonId,
      });
      skillCount += 1;
    }
  }

  // 3. Demanding passage loops (only if intensity includes them)
  if (limits.includePassageLoops) {
    let loopCount = 0;
    for (const passage of analysis.demandingPassages) {
      if (steps.length >= maxPrepSteps || loopCount >= limits.maxLoops) break;
      const reasonsText =
        passage.reasons.length > 0
          ? passage.reasons.join(' · ')
          : `Focused ${passage.difficultyBand.toLowerCase()} spot.`;
      steps.push({
        id: `prep-loop-m${passage.startMeasure}-m${passage.endMeasure}`,
        kind: 'passage-loop',
        title: `Loop mm. ${passage.startMeasure}–${passage.endMeasure}`,
        reason: `${passage.difficultyBand} (${passage.difficultyLevel.toFixed(1)}/6.0) — ${reasonsText}`,
        status: 'pending',
        startMeasure: passage.startMeasure,
        endMeasure: passage.endMeasure,
      });
      loopCount += 1;
    }
  }

  return steps;
}

/**
 * Generates an optional, editable preparation plan ordered from due reviews,
 * targeted skill warm-ups, and demanding passage loops to a full piece run-through.
 * Pure & deterministic (never mutates inputs, never gates piece access).
 */
export function buildPreparationPlan({
  piece,
  analysis,
  readiness = null,
  learningState = null,
  intensity = 'balanced',
  nowMs,
  nowIso = new Date().toISOString(),
}: BuildPreparationPlanInput): PreparationPlan {
  const limits = PLAN_INTENSITY_LIMITS[intensity];
  const resolvedNowMs =
    typeof nowMs === 'number' && Number.isFinite(nowMs)
      ? nowMs
      : Date.parse(nowIso) || Date.now();
  const maxPrepSteps = Math.max(0, limits.maxSteps - 1);

  const prepSteps = buildReviewAndSkillSteps({
    analysis,
    readiness,
    learningState,
    intensity,
    nowMs: resolvedNowMs,
    maxPrepSteps,
  });

  const fullPieceStep: PreparationPlanStep = {
    id: `prep-full-${piece.id}`,
    kind: 'full-piece',
    title: `Try full piece: ${piece.title}`,
    reason: `Run through slowly at a comfortable tempo (target ${piece.defaultTempo} BPM).`,
    status: 'pending',
  };

  return {
    schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
    pieceId: piece.id,
    pieceFingerprint: analysis.pieceFingerprint,
    pieceTitle: piece.title,
    intensity,
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
    steps: [...prepSteps, fullPieceStep].slice(0, limits.maxSteps),
  };
}

export function regeneratePreparationPlan(
  plan: PreparationPlan,
  input: BuildPreparationPlanInput
): PreparationPlan {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const nextIntensity = input.intensity ?? plan.intensity ?? 'balanced';
  const fresh = buildPreparationPlan({
    ...input,
    intensity: nextIntensity,
    nowIso,
  });

  // Preserve done, skipped, paused, and all user-added custom steps unchanged.
  const preservedSteps = plan.steps.filter(
    (step) =>
      step.isCustom === true ||
      step.status === 'done' ||
      step.status === 'skipped' ||
      step.status === 'paused'
  );
  const preservedIds = new Set(preservedSteps.map((s) => s.id));
  const preservedSkillKeys = new Set(
    preservedSteps
      .filter((s) => Boolean(s.skillId))
      .map((s) => `${s.kind}::${s.skillId}`)
  );

  const limits = PLAN_INTENSITY_LIMITS[nextIntensity];
  const remainingSlots = Math.max(0, limits.maxSteps - preservedSteps.length);

  const candidatePending: PreparationPlanStep[] = [];
  for (const step of fresh.steps) {
    if (preservedIds.has(step.id)) continue;
    if (step.skillId && preservedSkillKeys.has(`${step.kind}::${step.skillId}`)) {
      continue;
    }
    candidatePending.push(step);
    if (candidatePending.length >= remainingSlots) break;
  }

  return {
    ...plan,
    schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
    pieceFingerprint: input.analysis.pieceFingerprint,
    pieceTitle: input.piece.title,
    intensity: nextIntensity,
    updatedAt: nowIso,
    steps: [...preservedSteps, ...candidatePending],
  };
}

export function setPreparationPlanIntensity(
  plan: PreparationPlan,
  intensity: PreparationPlanIntensity,
  regenInput?: Omit<BuildPreparationPlanInput, 'intensity'>
): PreparationPlan {
  const nowIso = regenInput?.nowIso ?? new Date().toISOString();
  if (regenInput) {
    return regeneratePreparationPlan(plan, {
      ...regenInput,
      intensity,
      nowIso,
    });
  }
  if (plan.intensity === intensity) return plan;
  return {
    ...plan,
    intensity,
    updatedAt: nowIso,
  };
}

export function setPreparationPlanStatus(
  plan: PreparationPlan,
  status: PreparationPlanStatus,
  nowIso: string = new Date().toISOString()
): PreparationPlan {
  if (plan.status === status) return plan;
  return {
    ...plan,
    status,
    updatedAt: nowIso,
  };
}

export function movePreparationPlanStep(
  plan: PreparationPlan,
  stepId: string,
  direction: 'up' | 'down',
  nowIso: string = new Date().toISOString()
): PreparationPlan {
  const index = plan.steps.findIndex((s) => s.id === stepId);
  if (index === -1) return plan;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= plan.steps.length) return plan;

  const nextSteps = [...plan.steps];
  const [moved] = nextSteps.splice(index, 1);
  nextSteps.splice(targetIndex, 0, moved);

  return {
    ...plan,
    updatedAt: nowIso,
    steps: nextSteps,
  };
}

export function setPreparationPlanStepStatus(
  plan: PreparationPlan,
  stepId: string,
  status: PreparationStepStatus,
  nowIso: string = new Date().toISOString()
): PreparationPlan {
  let changed = false;
  const nextSteps = plan.steps.map((step) => {
    if (step.id !== stepId || step.status === status) return step;
    changed = true;
    return { ...step, status };
  });
  if (!changed) return plan;
  return {
    ...plan,
    updatedAt: nowIso,
    steps: nextSteps,
  };
}

export function addCustomPreparationPlanStep(
  plan: PreparationPlan,
  rawTitle: string,
  estimatedMinutes?: number,
  nowIso: string = new Date().toISOString()
): PreparationPlan {
  const title = rawTitle.trim();
  if (!title) return plan;
  const hasExplicitDuration =
    typeof estimatedMinutes === 'number' &&
    Number.isFinite(estimatedMinutes) &&
    estimatedMinutes > 0;
  const clampedMinutes = hasExplicitDuration
    ? Math.max(1, Math.min(60, Math.round(estimatedMinutes)))
    : undefined;
  const existingIds = new Set(plan.steps.map((s) => s.id));
  const timeToken = Date.now().toString(36);
  let counter = plan.steps.length + 1;
  let candidateId = `prep-custom-${timeToken}-${counter}`;
  while (existingIds.has(candidateId)) {
    counter += 1;
    candidateId = `prep-custom-${timeToken}-${counter}`;
  }
  const customStep: PreparationPlanStep = {
    id: candidateId,
    kind: 'custom-note',
    title: title.slice(0, 120),
    reason: 'Personal practice focus note.',
    ...(clampedMinutes !== undefined ? { estimatedMinutes: clampedMinutes } : {}),
    status: 'pending',
    isCustom: true,
  };
  return {
    ...plan,
    updatedAt: nowIso,
    steps: [...plan.steps, customStep],
  };
}

export function removePreparationPlanStep(
  plan: PreparationPlan,
  stepId: string,
  nowIso: string = new Date().toISOString()
): PreparationPlan {
  const nextSteps = plan.steps.filter((s) => s.id !== stepId);
  if (nextSteps.length === plan.steps.length) return plan;
  return {
    ...plan,
    updatedAt: nowIso,
    steps: nextSteps,
  };
}

export function summarizePreparationPlan(plan: PreparationPlan): PreparationPlanSummary {
  const totalSteps = plan.steps.length;
  const doneSteps = plan.steps.filter((s) => s.status === 'done').length;
  const skippedSteps = plan.steps.filter((s) => s.status === 'skipped').length;
  const pausedSteps = plan.steps.filter((s) => s.status === 'paused').length;
  const pendingSteps = plan.steps.filter((s) => s.status === 'pending').length;
  const activeSteps = totalSteps - skippedSteps;
  const pendingTimedSteps = plan.steps.filter(
    (s) =>
      s.status === 'pending' &&
      typeof s.estimatedMinutes === 'number' &&
      Number.isFinite(s.estimatedMinutes) &&
      s.estimatedMinutes > 0
  );
  const remainingMinutes =
    pendingTimedSteps.length > 0
      ? pendingTimedSteps.reduce((acc, s) => acc + (s.estimatedMinutes ?? 0), 0)
      : null;

  return {
    totalSteps,
    activeSteps,
    doneSteps,
    skippedSteps,
    pausedSteps,
    pendingSteps,
    remainingMinutes,
  };
}
