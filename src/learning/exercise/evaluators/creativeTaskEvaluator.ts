import {
  CreativeStageNoteEvent,
  CreativeTaskEvaluationReport,
  evaluateCreativeTaskStage,
} from '../../creativeEvaluator';
import { DimensionEvaluationResult, SkillErrorCategory } from '../../skillTypes';
import { CreativeTaskAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { ExerciseEvaluationOutcome, attachOutcomeMetadata } from './evaluatorMetadata';

export interface CreativeTaskEvaluationOutcome extends ExerciseEvaluationOutcome {
  report: CreativeTaskEvaluationReport;
  satisfiedConstraints: string[];
  unmetConstraints: string[];
  constraintRatio: number;
}

export function evaluateCreativeTaskAnswer(
  exercise: GeneratedExercise,
  input: {
    events: readonly CreativeStageNoteEvent[];
    reflectionNotes?: string;
    usedHint?: boolean;
    responseMs?: number | null;
  }
): CreativeTaskEvaluationOutcome {
  if (exercise.answerPayload.kind !== 'creative-task') {
    throw new Error(`Expected creative-task payload, received ${exercise.answerPayload.kind}.`);
  }
  const payload: CreativeTaskAnswerPayload = exercise.answerPayload;
  const report = evaluateCreativeTaskStage(
    {
      events: input.events,
      reflectionNotes: input.reflectionNotes,
    },
    payload
  );

  const validEventCount = report.creativeDecisions.noteCount;
  const completed = validEventCount > 0;
  const errorCategories: SkillErrorCategory[] = report.passed ? [] : ['wrong-pitch'];
  const dimensionResults: DimensionEvaluationResult[] = report.dimensionResults.map((d) => ({
    dimension: d.dimension,
    label: d.label,
    passed: d.passed,
    score: d.score,
    detail: d.detail,
    availability: d.availability,
    required: d.required,
  }));

  return attachOutcomeMetadata(exercise, {
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    completed,
    correct: report.passed,
    accuracy: report.constraintRatio,
    usedHint: Boolean(input.usedHint),
    responseMs: input.responseMs ?? null,
    errorCategories,
    feedback: report.feedback,
    pedagogicalStage: payload.creativeStage,
    pedagogicalStageLabel: payload.creativeStageLabel,
    taskMode: 'creative',
    assessedDimensions: report.dimensionResults.map((d) => d.dimension),
    dimensionResults,
    evaluatorVersion: payload.evaluatorVersion,
    report,
    satisfiedConstraints: report.satisfiedConstraints,
    unmetConstraints: report.unmetConstraints,
    constraintRatio: report.constraintRatio,
  });
}
