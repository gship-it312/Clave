import {
  PERFORMANCE_EVALUATOR_VERSION,
  PerformanceAssessmentReport,
} from '../../performanceAssessment';
import { DimensionEvaluationResult, SkillErrorCategory, TransferEvidence } from '../../skillTypes';
import { PracticeSessionRecord } from '../../../types/music';
import { GeneratedExercise, SightReadingStimulusCategory } from '../exerciseTypes';

export interface ExerciseEvaluationOutcome {
  exerciseId: string;
  targetSkillIds: string[];
  supportingSkillIds: string[];
  completed: boolean;
  correct: boolean;
  accuracy: number; // 0..1
  usedHint: boolean;
  responseMs: number | null;
  errorCategories: SkillErrorCategory[];
  feedback: string;
  /** Remaining expected midis for multi-target keyboard finding */
  remainingMidis?: number[];
  sessionRecord?: PracticeSessionRecord;
  transferEvidence?: TransferEvidence;
  pedagogicalStage?: string | number;
  pedagogicalStageLabel?: string;
  taskMode?: string;
  assessedDimensions?: string[];
  dimensionResults?: DimensionEvaluationResult[];
  performanceReport?: PerformanceAssessmentReport;
  evaluatorVersion?: string;
  stimulusId?: string;
  stimulusSource?: 'generated' | 'repertoire';
  stimulusSourceCategory?: SightReadingStimulusCategory;
  unfamiliarContextReason?: string;
  isFirstAttempt?: boolean;
  invalidationReason?: string;
}

export function resolveOutcomeTransferEvidence(
  exercise: GeneratedExercise,
  outcomeMeta: {
    completed: boolean;
    errorCategories: readonly SkillErrorCategory[];
    invalidationReason?: string;
  }
): TransferEvidence | undefined {
  const verified = Boolean(
    outcomeMeta.completed &&
      !outcomeMeta.errorCategories.includes('unsupported-input') &&
      !outcomeMeta.errorCategories.includes('timeout') &&
      !outcomeMeta.invalidationReason
  );

  if (exercise.transferEvidence) {
    return {
      ...exercise.transferEvidence,
      eligibleSkillIds: exercise.transferEvidence.eligibleSkillIds
        ? [...exercise.transferEvidence.eligibleSkillIds]
        : undefined,
      verified: exercise.transferEvidence.isTransferAttempt && verified,
    };
  }

  if (exercise.answerPayload.kind === 'sight-reading' && exercise.answerPayload.isUnfamiliarTransfer) {
    return {
      isTransferAttempt: true,
      unfamiliarContext: true,
      transferKind: exercise.answerPayload.transferKind,
      stimulusSourceCategory: exercise.answerPayload.stimulusSourceCategory,
      contextId: `sr-stage-${exercise.answerPayload.curriculumStage ?? exercise.answerPayload.stage}-${exercise.answerPayload.dimensionFocus}`,
      contextLabel:
        exercise.answerPayload.unfamiliarContextReason ??
        exercise.answerPayload.curriculumStageLabel ??
        exercise.answerPayload.dimensionLabel,
      verified,
      eligibleSkillIds: exercise.targetSkillIds.includes('sight-reading-elementary')
        ? ['sight-reading-elementary']
        : [...exercise.targetSkillIds],
    };
  }

  if (exercise.answerPayload.kind === 'melody-imitation' && exercise.answerPayload.isTransferTask) {
    return {
      isTransferAttempt: true,
      unfamiliarContext: true,
      transferKind:
        exercise.answerPayload.auralStage === 'G' ? 'creative-ear' : 'unfamiliar-pattern',
      stimulusSourceCategory: exercise.answerPayload.stimulusSourceCategory ?? 'unfamiliar-generated',
      contextId: `aural-stage-${exercise.answerPayload.auralStage ?? exercise.answerPayload.stage}-${exercise.answerPayload.keyId}`,
      contextLabel: exercise.answerPayload.auralStageLabel ?? exercise.answerPayload.stageLabel,
      verified,
      eligibleSkillIds: exercise.targetSkillIds.includes('melody-imitation-memory')
        ? ['melody-imitation-memory']
        : [...exercise.targetSkillIds],
    };
  }

  if (exercise.answerPayload.kind === 'creative-task') {
    const stage = exercise.answerPayload.creativeStage;
    if (stage === 'C5' || stage === 'C6' || stage === 'C7') {
      return {
        isTransferAttempt: true,
        unfamiliarContext: true,
        transferKind: 'creative-ear',
        stimulusSourceCategory: 'unfamiliar-generated',
        contextId: `creative-${stage}-${exercise.answerPayload.tonalContext.keyId}`,
        contextLabel: exercise.answerPayload.creativeStageLabel,
        verified,
        eligibleSkillIds: [...exercise.targetSkillIds],
      };
    }
  }

  return undefined;
}

export function attachOutcomeMetadata<T extends ExerciseEvaluationOutcome>(
  exercise: GeneratedExercise,
  outcome: T
): T {
  const transferEvidence = resolveOutcomeTransferEvidence(exercise, {
    completed: outcome.completed,
    errorCategories: outcome.errorCategories,
    invalidationReason: outcome.invalidationReason,
  });
  const pedagogicalStage =
    outcome.pedagogicalStage ??
    exercise.pedagogicalStage ??
    (exercise.answerPayload.kind === 'sight-reading'
      ? (exercise.answerPayload.curriculumStage ?? exercise.answerPayload.stage)
      : exercise.answerPayload.kind === 'melody-imitation'
        ? (exercise.answerPayload.auralStage ?? exercise.answerPayload.stage)
        : undefined);
  const pedagogicalStageLabel =
    outcome.pedagogicalStageLabel ??
    exercise.pedagogicalStageLabel ??
    (exercise.answerPayload.kind === 'sight-reading'
      ? exercise.answerPayload.curriculumStageLabel
      : exercise.answerPayload.kind === 'melody-imitation'
        ? exercise.answerPayload.auralStageLabel
        : undefined);
  const taskMode =
    outcome.taskMode ??
    exercise.taskMode ??
    (exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.taskMode
      : undefined);
  const assessedDimensions =
    outcome.assessedDimensions ??
    exercise.assessedDimensions ??
    (exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.assessedDimensions
      : undefined);
  const stimulusId =
    outcome.stimulusId ??
    exercise.stimulusId ??
    (exercise.answerPayload.kind === 'sight-reading' || exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.stimulusId
      : undefined);
  const stimulusSource =
    outcome.stimulusSource ??
    exercise.stimulusSource ??
    (exercise.answerPayload.kind === 'sight-reading' || exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.stimulusSource
      : undefined);
  const stimulusSourceCategory =
    outcome.stimulusSourceCategory ??
    exercise.stimulusSourceCategory ??
    (exercise.answerPayload.kind === 'sight-reading' || exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.stimulusSourceCategory
      : undefined);
  const unfamiliarContextReason =
    outcome.unfamiliarContextReason ??
    exercise.unfamiliarContextReason ??
    (exercise.answerPayload.kind === 'sight-reading' || exercise.answerPayload.kind === 'melody-imitation'
      ? exercise.answerPayload.unfamiliarContextReason
      : undefined);
  const isFirstAttempt =
    outcome.isFirstAttempt ??
    (exercise.answerPayload.kind === 'sight-reading' ? exercise.answerPayload.isFirstAttempt : undefined);
  const performanceReport = outcome.performanceReport ?? outcome.sessionRecord?.performanceReport;
  const evaluatorVersion =
    outcome.evaluatorVersion ?? performanceReport?.evaluatorVersion ?? PERFORMANCE_EVALUATOR_VERSION;
  const normalizedDimensionResults = outcome.dimensionResults?.map((d) => ({
    ...d,
    availability: d.availability ?? 'directly-measurable',
  }));

  return {
    ...outcome,
    evaluatorVersion,
    ...(performanceReport ? { performanceReport } : {}),
    ...(normalizedDimensionResults ? { dimensionResults: normalizedDimensionResults } : {}),
    ...(transferEvidence ? { transferEvidence } : {}),
    ...(pedagogicalStage !== undefined ? { pedagogicalStage } : {}),
    ...(pedagogicalStageLabel ? { pedagogicalStageLabel } : {}),
    ...(taskMode ? { taskMode } : {}),
    ...(assessedDimensions ? { assessedDimensions } : {}),
    ...(stimulusId ? { stimulusId } : {}),
    ...(stimulusSource ? { stimulusSource } : {}),
    ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
    ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
    ...(isFirstAttempt !== undefined ? { isFirstAttempt } : {}),
  };
}

export function normalizeLabel(label: string): string {
  return label.trim().toUpperCase();
}
