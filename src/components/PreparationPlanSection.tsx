import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ListChecks,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  addCustomPreparationPlanStep,
  buildPreparationPlan,
  movePreparationPlanStep,
  regeneratePreparationPlan,
  removePreparationPlanStep,
  setPreparationPlanIntensity,
  setPreparationPlanStatus,
  setPreparationPlanStepStatus,
  summarizePreparationPlan,
} from '../compositionIntelligence';
import {
  deletePreparationPlan,
  loadPreparationPlan,
  savePreparationPlan,
} from '../compositionIntelligence/storage/preparationPlanStore';
import type {
  CompositionAnalysis,
  LearnerReadinessReport,
  PreparationPlan,
  PreparationPlanIntensity,
  PreparationStepKind,
  PreparationStepStatus,
} from '../compositionIntelligence/types';
import { isSkillEnabledForLearning } from '../learning/skillCapabilityMatrix';
import type { PersistedLearningState } from '../learning/skillTracker';
import type { Piece } from '../types/music';

interface PreparationPlanSectionProps {
  piece: Piece;
  analysis: CompositionAnalysis;
  learnerReadiness?: LearnerReadinessReport | null;
  learningState?: PersistedLearningState | null;
  canSavePlan?: boolean;
  onPlayNow?: (piece: Piece) => void;
  onPracticePassage?: (piece: Piece, startMeasure: number, endMeasure: number) => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenReview?: () => void;
}

const STEP_KIND_LABELS: Readonly<Record<PreparationStepKind, string>> = {
  'skill-drill': 'Skill warm-up',
  lesson: 'Academy lesson',
  'passage-loop': 'Measure loop',
  review: 'Due review',
  'full-piece': 'Full piece',
  'custom-note': 'Custom focus',
};

const INTENSITY_OPTIONS: ReadonlyArray<{
  id: PreparationPlanIntensity;
  label: string;
}> = [
  { id: 'light', label: 'Light' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'focused', label: 'Focused' },
];

export const PreparationPlanSection: React.FC<PreparationPlanSectionProps> = ({
  piece,
  analysis,
  learnerReadiness = null,
  learningState = null,
  canSavePlan = true,
  onPlayNow,
  onPracticePassage,
  onPracticeSkill,
  onOpenLesson,
  onOpenReview,
}) => {
  const [plan, setPlan] = useState<PreparationPlan | null>(() =>
    canSavePlan ? loadPreparationPlan(piece) : null
  );
  const [selectedIntensity, setSelectedIntensity] = useState<PreparationPlanIntensity>('balanced');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customMinutes, setCustomMinutes] = useState<string>('');

  useEffect(() => {
    const loaded = canSavePlan ? loadPreparationPlan(piece) : null;
    setPlan(loaded);
    if (loaded) {
      setSelectedIntensity(loaded.intensity);
    }
    setCustomTitle('');
  }, [piece, analysis.pieceFingerprint, canSavePlan]);

  const commitPlan = (nextPlan: PreparationPlan | null) => {
    setPlan(nextPlan);
    if (nextPlan) {
      setSelectedIntensity(nextPlan.intensity);
    }
    if (!canSavePlan) return;
    if (nextPlan === null) {
      deletePreparationPlan(piece.id);
    } else {
      savePreparationPlan(nextPlan);
    }
  };

  const handleBuildPlan = (intensityOverride?: PreparationPlanIntensity) => {
    const targetIntensity = intensityOverride ?? plan?.intensity ?? selectedIntensity;
    const generated = buildPreparationPlan({
      piece,
      analysis,
      readiness: learnerReadiness,
      learningState,
      intensity: targetIntensity,
    });
    commitPlan(generated);
  };

  const handleRegenerate = () => {
    if (!plan) return;
    commitPlan(
      regeneratePreparationPlan(plan, {
        piece,
        analysis,
        readiness: learnerReadiness,
        learningState,
        intensity: plan.intensity,
      })
    );
  };

  const handleChangeIntensity = (nextIntensity: PreparationPlanIntensity) => {
    setSelectedIntensity(nextIntensity);
    if (!plan) return;
    commitPlan(
      setPreparationPlanIntensity(plan, nextIntensity, {
        piece,
        analysis,
        readiness: learnerReadiness,
        learningState,
      })
    );
  };

  const handleTogglePausePlan = () => {
    if (!plan) return;
    commitPlan(
      setPreparationPlanStatus(plan, plan.status === 'paused' ? 'active' : 'paused')
    );
  };

  const handleDismissPlan = () => {
    if (!plan) return;
    commitPlan(setPreparationPlanStatus(plan, 'dismissed'));
  };

  const handleRestorePlan = () => {
    if (!plan) return;
    commitPlan(setPreparationPlanStatus(plan, 'active'));
  };

  const handleDeletePlan = () => {
    commitPlan(null);
  };

  const handleToggleDone = (stepId: string, currentStatus: PreparationStepStatus) => {
    if (!plan) return;
    commitPlan(
      setPreparationPlanStepStatus(plan, stepId, currentStatus === 'done' ? 'pending' : 'done')
    );
  };

  const handleToggleSkip = (stepId: string, currentStatus: PreparationStepStatus) => {
    if (!plan) return;
    commitPlan(
      setPreparationPlanStepStatus(
        plan,
        stepId,
        currentStatus === 'skipped' ? 'pending' : 'skipped'
      )
    );
  };

  const handleTogglePauseStep = (stepId: string, currentStatus: PreparationStepStatus) => {
    if (!plan) return;
    commitPlan(
      setPreparationPlanStepStatus(
        plan,
        stepId,
        currentStatus === 'paused' ? 'pending' : 'paused'
      )
    );
  };

  const handleMove = (stepId: string, direction: 'up' | 'down') => {
    if (!plan) return;
    commitPlan(movePreparationPlanStep(plan, stepId, direction));
  };

  const handleRemove = (stepId: string) => {
    if (!plan) return;
    commitPlan(removePreparationPlanStep(plan, stepId));
  };

  const handleAddCustomStep = () => {
    if (!plan) return;
    const trimmed = customTitle.trim();
    if (!trimmed) return;
    const parsedMinutes = customMinutes ? Number(customMinutes) : undefined;
    commitPlan(addCustomPreparationPlanStep(plan, trimmed, parsedMinutes));
    setCustomTitle('');
  };

  const summary = useMemo(() => (plan ? summarizePreparationPlan(plan) : null), [plan]);

  if (!plan) {
    return (
      <div
        aria-label="Optional preparation plan"
        className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <ListChecks className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span>Optional preparation plan</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Build an editable checklist of due reviews, warm-ups, demanding measure loops, and personal practice notes. Completely optional — you can always jump straight into playing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleBuildPlan()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
        >
          <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
          Build preparation plan
        </button>
      </div>
    );
  }

  if (plan.status === 'dismissed') {
    return (
      <div
        aria-label={`Dismissed preparation plan for ${piece.title}`}
        className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Preparation plan dismissed
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Your checklist history is kept ({summary?.doneSteps ?? 0} done). Restore anytime or delete permanently.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRestorePlan}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors min-h-[36px] whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Restore plan
          </button>
          <button
            type="button"
            onClick={handleDeletePlan}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors min-h-[36px] whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete plan
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label={`Preparation plan for ${piece.title}`}
      className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-3"
    >
      {/* Header + Summary + Plan Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Preparation plan
            </h3>
            {plan.status === 'paused' && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                · Paused
              </span>
            )}
            {summary && (
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {summary.doneSteps}/{summary.activeSteps} steps done
                {summary.remainingMinutes !== null ? ` · ~${summary.remainingMinutes} min left` : ''}
                {summary.pausedSteps > 0 ? ` · ${summary.pausedSteps} paused` : ''}
                {summary.skippedSteps > 0 ? ` · ${summary.skippedSteps} skipped` : ''}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {canSavePlan
              ? 'Saved automatically for this version of the piece. Adjust intensity, pause, regenerate pending steps, or dismiss anytime.'
              : 'Preview checklist — save this imported study to store your plan across sessions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div
            role="group"
            aria-label="Preparation plan intensity"
            className="inline-flex items-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-0.5"
          >
            {INTENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={plan.intensity === opt.id}
                onClick={() => handleChangeIntensity(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[30px] ${
                  plan.intensity === opt.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRegenerate}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Regenerate
          </button>

          <button
            type="button"
            onClick={handleTogglePausePlan}
            aria-pressed={plan.status === 'paused'}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px] whitespace-nowrap"
          >
            {plan.status === 'paused' ? (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Resume plan
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Pause plan
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleBuildPlan()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px] whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset plan
          </button>

          <button
            type="button"
            onClick={handleDismissPlan}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px] whitespace-nowrap"
          >
            Dismiss
          </button>

          <button
            type="button"
            onClick={handleDeletePlan}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 transition-colors min-h-[36px] whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete plan
          </button>
        </div>
      </div>

      {/* Ordered Editable Steps */}
      {plan.steps.length === 0 ? (
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-3.5 text-xs text-slate-600 dark:text-slate-300">
          No steps in this plan yet. Add a custom focus step below or reset to suggested steps.
        </div>
      ) : (
        <ol className="divide-y divide-[#E4E7EC] dark:divide-[#222938] rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]">
          {plan.steps.map((step, idx) => {
            const isDone = step.status === 'done';
            const isSkipped = step.status === 'skipped';
            const isPaused = step.status === 'paused';
            const canLaunchSkill =
              step.kind === 'skill-drill' &&
              Boolean(step.skillId && onPracticeSkill && isSkillEnabledForLearning(step.skillId));
            const canLaunchReview =
              step.kind === 'review' &&
              Boolean(
                onOpenReview ||
                  (step.skillId && onPracticeSkill && isSkillEnabledForLearning(step.skillId))
              );
            const canLaunchLesson =
              step.kind === 'lesson' && Boolean(step.lessonId && onOpenLesson);
            const canLaunchLoop =
              step.kind === 'passage-loop' &&
              step.startMeasure !== undefined &&
              step.endMeasure !== undefined &&
              Boolean(onPracticePassage);
            const canLaunchFullPiece = step.kind === 'full-piece' && Boolean(onPlayNow);

            return (
              <li
                key={step.id}
                className="p-3.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span
                      className={`font-semibold ${
                        isDone || isSkipped
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : isPaused
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {step.title}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {STEP_KIND_LABELS[step.kind]}
                    </span>
                    {step.generatorType && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {step.generatorType}
                        </span>
                      </>
                    )}
                    {typeof step.estimatedMinutes === 'number' && step.estimatedMinutes > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          ~{step.estimatedMinutes} min
                        </span>
                      </>
                    )}
                    {isDone && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          Done
                        </span>
                      </>
                    )}
                    {isPaused && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-medium text-amber-700 dark:text-amber-300">
                          Paused
                        </span>
                      </>
                    )}
                    {isSkipped && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          Skipped
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-6">
                    {step.reason}
                  </p>
                </div>

                {/* Action + Edit Controls */}
                <div className="flex flex-wrap items-center gap-1.5 pl-6 lg:pl-0 min-w-0">
                  {canLaunchReview && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenReview) onOpenReview();
                        else if (step.skillId) onPracticeSkill?.(step.skillId);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors min-h-[36px] whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Open review
                    </button>
                  )}
                  {canLaunchSkill && (
                    <button
                      type="button"
                      onClick={() => onPracticeSkill?.(step.skillId!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors min-h-[36px] whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Practice
                    </button>
                  )}
                  {canLaunchLesson && (
                    <button
                      type="button"
                      onClick={() => onOpenLesson?.(step.lessonId!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors min-h-[36px] whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Open lesson
                    </button>
                  )}
                  {canLaunchLoop && (
                    <button
                      type="button"
                      onClick={() =>
                        onPracticePassage?.(piece, step.startMeasure!, step.endMeasure!)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors min-h-[36px] whitespace-nowrap"
                    >
                      <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                      Loop mm. {step.startMeasure}–{step.endMeasure}
                    </button>
                  )}
                  {canLaunchFullPiece && (
                    <button
                      type="button"
                      onClick={() => onPlayNow?.(piece)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors min-h-[36px] whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Play piece
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleDone(step.id, step.status)}
                    aria-pressed={isDone}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap ${
                      isDone
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    {isDone ? 'Undo' : 'Done'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTogglePauseStep(step.id, step.status)}
                    aria-pressed={isPaused}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap ${
                      isPaused
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    {isPaused ? 'Resume' : 'Pause'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleSkip(step.id, step.status)}
                    aria-pressed={isSkipped}
                    className="inline-flex items-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 transition-colors min-h-[36px] whitespace-nowrap"
                  >
                    {isSkipped ? 'Restore' : 'Skip'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMove(step.id, 'up')}
                    disabled={idx === 0}
                    aria-label={`Move ${step.title} up`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-1.5 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 disabled:opacity-35 disabled:cursor-not-allowed transition-colors min-h-[36px] min-w-[36px]"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(step.id, 'down')}
                    disabled={idx === plan.steps.length - 1}
                    aria-label={`Move ${step.title} down`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-1.5 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 disabled:opacity-35 disabled:cursor-not-allowed transition-colors min-h-[36px] min-w-[36px]"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemove(step.id)}
                    aria-label={`Remove ${step.title}`}
                    className="inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 transition-colors min-h-[36px] min-w-[36px]"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Add Custom Step (non-form container so nested modals stay valid HTML) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
        <input
          type="text"
          value={customTitle}
          onChange={(e) => setCustomTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddCustomStep();
            }
          }}
          placeholder="Add custom focus step (e.g. Slow LH chords in mm. 5–8)"
          aria-label="Custom preparation step"
          className="flex-1 min-w-0 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px]"
        />
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            aria-label="Estimated minutes for custom step"
            className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 min-h-[38px]"
          >
            <option value="">No duration</option>
            <option value="2">2 min</option>
            <option value="3">3 min</option>
            <option value="5">5 min</option>
            <option value="10">10 min</option>
          </select>
          <button
            type="button"
            onClick={handleAddCustomStep}
            disabled={!customTitle.trim()}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors min-h-[38px] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add step
          </button>
        </div>
      </div>
    </div>
  );
};
