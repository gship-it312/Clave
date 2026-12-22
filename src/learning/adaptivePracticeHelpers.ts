import type { ExerciseEvaluationOutcome } from './exercise/exerciseEvaluator';
import type {
  CreativeStageId,
  ExerciseGeneratorConfig,
  GeneratedExercise,
} from './exercise/exerciseTypes';
import type { AdaptivePracticeItem, RecommendationRole } from './learningRecommendations';
import type { ExerciseAttemptSummary } from './skillTracker';
import type { ExerciseType, SkillEvidence } from './skillTypes';
import type { StageSelectionResult } from './stageProgression';

export interface AdaptiveExerciseHistoryEntry {
  key: string;
  planItem: AdaptivePracticeItem;
  exercise: GeneratedExercise;
  outcome: ExerciseEvaluationOutcome | null;
  attemptRecorded: boolean;
}

export const ADAPTIVE_ROLE_LABELS: Readonly<Record<RecommendationRole, string>> = {
  'due-review': 'Due Review',
  'weak-focus': 'Focused Practice',
  reinforcement: 'Skill Reinforcement',
  transfer: 'Transfer Practice',
  'learner-choice': 'Your Choice',
  'repertoire-optional': 'Optional Repertoire',
};

export const ADAPTIVE_EXERCISE_TYPE_LABELS: Readonly<Record<ExerciseType, string>> = {
  'staff-note-identification': 'Staff Note Reading',
  'keyboard-note-finding': 'Keyboard Finding',
  'interval-identification': 'Interval Identification',
  'note-sequence-performance': 'Note Sequence Playing',
  'rhythm-clap-or-tap': 'Rhythm Pattern Recognition',
  'rhythm-performance': 'Rhythm Tapping',
  'hand-coordination': 'Hand Coordination',
  'chord-identification': 'Chord Identification',
  'scale-practice': 'Scale Practice',
  'simple-sight-reading': 'Sight-Reading',
  'melody-imitation': 'Melody Imitation',
  'sound-to-note': 'Ear to Note',
  'note-to-sound': 'Note to Sound',
};

export const MAX_ADAPTIVE_EXERCISE_HISTORY = 40;

export function collectSeenStimulusIds(
  exposureStimulusIds: readonly string[],
  attemptSummaries: readonly ExerciseAttemptSummary[]
): string[] {
  const ids = new Set<string>(exposureStimulusIds);
  for (const attempt of attemptSummaries) {
    if (attempt.stimulusId) ids.add(attempt.stimulusId);
    if (attempt.fingerprint) ids.add(attempt.fingerprint);
  }
  return Array.from(ids);
}

export function resolveCustomExerciseType(params: {
  customExerciseType: ExerciseType | 'auto';
  supportedTypes: readonly ExerciseType[];
  stageSelection: StageSelectionResult | null;
}): ExerciseType | undefined {
  const adaptiveStageType =
    params.stageSelection &&
    params.supportedTypes.includes(params.stageSelection.recommendedExerciseType)
      ? params.stageSelection.recommendedExerciseType
      : undefined;
  return params.customExerciseType !== 'auto' &&
    params.supportedTypes.includes(params.customExerciseType)
    ? params.customExerciseType
    : (adaptiveStageType ?? params.supportedTypes[0]);
}

export function resolveCustomExerciseDifficulty(
  difficultyRange: readonly [number, number] | undefined,
  evidence: SkillEvidence | undefined
): number {
  if (!difficultyRange) {
    return 1;
  }
  if (evidence && evidence.recentAccuracy !== null && evidence.recentAccuracy >= 0.85 && evidence.attempts >= 3) {
    return Math.min(difficultyRange[1], difficultyRange[0] + 1);
  }
  return difficultyRange[0];
}

export function buildCustomExercisePlanItem(params: {
  skillId: string;
  skillTitle: string;
  exerciseType: ExerciseType;
  evidence: SkillEvidence | undefined;
  config: ExerciseGeneratorConfig;
  stageSelection: StageSelectionResult | null;
}): AdaptivePracticeItem {
  const { skillId, skillTitle, exerciseType, evidence, config, stageSelection } = params;
  return {
    id: `custom-${skillId}-${exerciseType}`,
    role: 'learner-choice',
    skillId,
    skillTitle,
    exerciseType,
    estimatedMinutes: 3,
    priorityScore: 100,
    reason: `Selected manually to practice ${skillTitle}.`,
    evidenceSummary:
      evidence && evidence.attempts > 0
        ? `${evidence.attempts} prior attempts · status: ${evidence.estimatedStatus}`
        : 'Starting independent practice.',
    generatorConfig: config,
    ...(stageSelection
      ? {
          pedagogicalStage: stageSelection.selectedStage,
          pedagogicalStageLabel: stageSelection.selectedStageLabel,
          stageStatus: stageSelection.status,
        }
      : {}),
    optional: false,
  };
}

export function resolveCreativeStageTarget(stageId: CreativeStageId): {
  targetSkillId: string;
  chosenType: ExerciseType;
} {
  const isHarmonicStage = stageId === 'C3';
  return {
    targetSkillId: isHarmonicStage ? 'chord-progressions-diatonic' : 'melody-imitation-memory',
    chosenType: isHarmonicStage ? 'hand-coordination' : 'melody-imitation',
  };
}

export function appendExerciseHistoryEntry(params: {
  history: readonly AdaptiveExerciseHistoryEntry[];
  currentIndex: number;
  entry: AdaptiveExerciseHistoryEntry;
  maxEntries?: number;
}): {
  nextHistory: AdaptiveExerciseHistoryEntry[];
  nextIndex: number;
} {
  const maxEntries = params.maxEntries ?? MAX_ADAPTIVE_EXERCISE_HISTORY;
  const base = params.currentIndex >= 0 ? params.history.slice(0, params.currentIndex + 1) : [];
  const nextHistory = [...base, params.entry].slice(-maxEntries);
  return {
    nextHistory,
    nextIndex: nextHistory.length - 1,
  };
}

export function selectNextActionablePlanItem(
  planItems: readonly AdaptivePracticeItem[],
  currentPlanItemId: string | undefined
): AdaptivePracticeItem | null {
  const actionableItems = planItems.filter((item) => item.generatorConfig !== null);
  if (actionableItems.length === 0) return null;
  const currentIdx = currentPlanItemId
    ? actionableItems.findIndex((item) => item.id === currentPlanItemId)
    : -1;
  return actionableItems[(currentIdx + 1) % actionableItems.length] ?? actionableItems[0];
}

export function selectSkipReplacementPlanItem(
  planItems: readonly AdaptivePracticeItem[],
  currentPlanItemId: string | undefined
): AdaptivePracticeItem | null {
  const actionableItems = planItems.filter((item) => item.generatorConfig !== null);
  if (actionableItems.length === 0) return null;
  return actionableItems.find((item) => item.id !== currentPlanItemId) ?? actionableItems[0];
}
