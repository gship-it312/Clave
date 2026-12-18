import { ExerciseEvaluationOutcome } from '../../learning/exercise/exerciseEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { ExerciseAttemptSummary } from '../../learning/skillTracker';
import { SkillErrorCategory } from '../../learning/skillTypes';

export function makeAttemptSummary(params: {
  exercise: GeneratedExercise;
  outcome: ExerciseEvaluationOutcome;
  sessionId?: string;
  timingStability?: number | null;
  hadMistakesBeforeSolve?: boolean;
  priorErrors?: SkillErrorCategory[];
}): ExerciseAttemptSummary {
  const { exercise, outcome, sessionId, timingStability = null, hadMistakesBeforeSolve, priorErrors = [] } = params;
  const mergedErrors = Array.from(new Set([...priorErrors, ...outcome.errorCategories]));
  const finalAccuracy =
    hadMistakesBeforeSolve && outcome.accuracy === 1
      ? Math.max(0.5, Math.round((1 / (1 + priorErrors.length)) * 100) / 100)
      : outcome.accuracy;

  const rawTransfer = outcome.transferEvidence ?? exercise.transferEvidence;
  const isTransferValid = Boolean(
    outcome.completed &&
      !mergedErrors.includes('unsupported-input') &&
      !mergedErrors.includes('timeout')
  );
  const transferEvidence = rawTransfer
    ? {
        ...rawTransfer,
        eligibleSkillIds: rawTransfer.eligibleSkillIds
          ? [...rawTransfer.eligibleSkillIds]
          : undefined,
        verified: rawTransfer.isTransferAttempt && (rawTransfer.verified ?? isTransferValid) && isTransferValid,
      }
    : undefined;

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
    (exercise.answerPayload.kind === 'melody-imitation' ? exercise.answerPayload.taskMode : undefined);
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

  const isUserSuppliedSightReading =
    exercise.answerPayload.kind === 'sight-reading' &&
    exercise.answerPayload.repertoireSourceMeta?.rightsStatus === 'user-supplied';

  const sourceCategory =
    isUserSuppliedSightReading
      ? ('userImport' as const)
      : stimulusSourceCategory === 'unfamiliar-repertoire' ||
          stimulusSourceCategory === 'practiced-repertoire'
        ? ('curatedRepertoire' as const)
        : stimulusSourceCategory === 'unfamiliar-generated'
          ? ('synthetic' as const)
          : stimulusSource === 'repertoire'
            ? ('curatedRepertoire' as const)
            : ('lesson' as const);

  const measuredDimensions = outcome.performanceReport
    ? outcome.performanceReport.dimensions
        .filter((d) => d.availability !== 'unavailable')
        .map((d) => d.dimension)
    : outcome.dimensionResults
      ? outcome.dimensionResults
          .filter((d) => d.availability !== 'unavailable')
          .map((d) => d.dimension)
      : assessedDimensions;

  const unavailableDimensions = outcome.performanceReport
    ? outcome.performanceReport.dimensions
        .filter((d) => d.availability === 'unavailable')
        .map((d) => d.dimension)
    : outcome.dimensionResults
      ? outcome.dimensionResults
          .filter((d) => d.availability === 'unavailable')
          .map((d) => d.dimension)
      : undefined;

  const exposureStatus =
    stimulusSourceCategory === 'practiced-repertoire'
      ? ('rehearsed' as const)
      : exercise.answerPayload.kind === 'sight-reading' &&
          exercise.answerPayload.unfamiliarityStatus === 'unfamiliarity-not-verified'
        ? ('unknown' as const)
        : isFirstAttempt === false
          ? ('seen' as const)
          : exercise.answerPayload.kind === 'sight-reading' && exercise.answerPayload.exposureStatus
            ? exercise.answerPayload.exposureStatus
            : stimulusSourceCategory === 'unfamiliar-repertoire'
              ? ('new' as const)
              : undefined;

  return {
    id: `att-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    exerciseId: exercise.id,
    fingerprint: exercise.fingerprint,
    generatorId: exercise.generatorId,
    generatorVersion: exercise.generatorVersion,
    seed: exercise.seed,
    exerciseType: exercise.exerciseType,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    difficulty: exercise.difficulty,
    correct: outcome.correct && !hadMistakesBeforeSolve,
    accuracy: finalAccuracy,
    usedHint: outcome.usedHint,
    responseMs: outcome.responseMs,
    timingStability,
    errorCategories: mergedErrors,
    ...(sessionId ? { sessionId } : {}),
    ...(transferEvidence
      ? {
          transferEvidence,
          isTransferAttempt: transferEvidence.isTransferAttempt && transferEvidence.verified,
          unfamiliarContext: transferEvidence.unfamiliarContext && transferEvidence.verified,
        }
      : {}),
    ...(pedagogicalStage !== undefined ? { pedagogicalStage } : {}),
    ...(pedagogicalStageLabel ? { pedagogicalStageLabel } : {}),
    ...(outcome.dimensionResults && outcome.dimensionResults.length > 0
      ? { dimensionResults: outcome.dimensionResults, constraintResults: outcome.dimensionResults }
      : {}),
    ...(taskMode ? { taskMode } : {}),
    ...(assessedDimensions && assessedDimensions.length > 0 ? { assessedDimensions } : {}),
    ...(stimulusId ? { stimulusId } : {}),
    ...(stimulusSource ? { stimulusSource } : {}),
    ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
    ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
    ...(isFirstAttempt !== undefined ? { isFirstAttempt } : {}),
    ...(outcome.invalidationReason ? { invalidationReason: outcome.invalidationReason } : {}),
    evidenceVersion: 1,
    assistanceLevel: outcome.usedHint ? 'hint' : 'none',
    sourceCategory,
    ...(stimulusId || exercise.fingerprint ? { itemId: stimulusId || exercise.fingerprint } : {}),
    ...(exposureStatus ? { exposureStatus } : {}),
    ...(outcome.evaluatorVersion ? { evaluatorVersion: outcome.evaluatorVersion } : {}),
    ...(measuredDimensions && measuredDimensions.length > 0 ? { measuredDimensions } : {}),
    ...(unavailableDimensions && unavailableDimensions.length > 0 ? { unavailableDimensions } : {}),
    timestampMs: Date.now(),
  };
}
