import React from 'react';
import { ArrowLeft, HelpCircle, RefreshCw, RotateCcw, SkipForward } from 'lucide-react';
import { ExerciseEvaluationOutcome } from '../../learning/exercise/exerciseEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { formatAvailabilityLabel } from '../../learning/exerciseDisclosures';
import { DimensionEvaluationResult } from '../../learning/skillTypes';

interface ExerciseHeaderBannerProps {
  exercise: GeneratedExercise;
  provenanceLabel: string;
  resolvedSkillTitle: string | null;
  measuredTargets: string[];
  equivalentInputGuide: string;
  recommendationReason?: string;
  showReason: boolean;
  onToggleReason: () => void;
  showHint: boolean;
  onToggleHint: () => void;
  showKeyHighlights?: boolean;
  onToggleKeyHighlights?: () => void;
  onRepeat: () => void;
  onRegenerateVariation?: () => void;
  onSkipExercise?: () => void;
  onEndBlock?: () => void;
  delegatesToPracticeWorkspace: boolean;
  feedback: string;
  feedbackTone: 'neutral' | 'success' | 'warn' | 'error';
  completedOutcome: ExerciseEvaluationOutcome | null;
  onNextExercise?: () => void;
  canGoPrevious?: boolean;
  onPreviousExercise?: () => void;
  compactMobileLayout?: boolean;
  outcomeDimensions: DimensionEvaluationResult[];
  outcomeObservations: string[];
}

export const ExerciseHeaderBanner: React.FC<ExerciseHeaderBannerProps> = React.memo(({
  exercise,
  provenanceLabel,
  resolvedSkillTitle,
  measuredTargets,
  equivalentInputGuide,
  recommendationReason,
  showReason,
  onToggleReason,
  showHint,
  onToggleHint,
  showKeyHighlights = true,
  onToggleKeyHighlights,
  onRepeat,
  onRegenerateVariation,
  onSkipExercise,
  onEndBlock,
  delegatesToPracticeWorkspace,
  feedback,
  feedbackTone,
  completedOutcome,
  onNextExercise,
  canGoPrevious = false,
  onPreviousExercise,
  compactMobileLayout = false,
  outcomeDimensions,
  outcomeObservations,
}) => {
  const detailsBody = (
    <div className="space-y-2 text-xs">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-5 gap-y-1 text-slate-600 dark:text-slate-400">
        <span>
          <strong className="font-medium text-slate-800 dark:text-slate-200">What this checks:</strong>{' '}
          {measuredTargets.join(' · ')}
        </span>
        <span>
          <strong className="font-medium text-slate-800 dark:text-slate-200">Inputs:</strong>{' '}
          {equivalentInputGuide}
        </span>
      </div>

      {recommendationReason && (
        <div className="flex flex-wrap items-start justify-between gap-3 text-slate-600 dark:text-slate-400">
          <span className="min-w-0 flex-1">
            <strong className="font-medium text-slate-800 dark:text-slate-200">Why this activity:</strong>{' '}
            {showReason ? recommendationReason : 'Explanation hidden.'}
          </span>
          <button
            type="button"
            onClick={onToggleReason}
            className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            {showReason ? 'Hide reason' : 'View explanation'}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div
        className={`rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] ${
          compactMobileLayout ? 'p-3.5 sm:p-5 space-y-2.5 sm:space-y-3.5' : 'p-4 sm:p-5 space-y-3.5'
        }`}
      >
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2.5 min-w-0">
            <div className="min-w-0 flex-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              <span>{exercise.difficultyLabel}</span>
              <span aria-hidden="true"> · </span>
              <span>Level {exercise.difficulty}</span>
              {exercise.pedagogicalStageLabel && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {exercise.pedagogicalStageLabel}
                  </span>
                </>
              )}
              <span aria-hidden="true"> · </span>
              <span>{exercise.exerciseType.replace(/-/g, ' ')}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Source: {provenanceLabel}
              </span>
              {resolvedSkillTitle && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>Skill: {resolvedSkillTitle}</span>
                </>
              )}
            </div>

            {onEndBlock && (
              <button
                type="button"
                onClick={onEndBlock}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
              >
                End Session
              </button>
            )}
          </div>

          <div className="space-y-1 min-w-0">
            <h2 className="text-xl sm:text-2xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-3xl">
              {exercise.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
              {exercise.instructions}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            {exercise.hintText &&
              !(exercise.answerPayload.kind === 'sight-reading' && exercise.answerPayload.hintsDisabled) && (
                <button
                  type="button"
                  aria-pressed={showHint}
                  onClick={onToggleHint}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] ${
                    showHint
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  {showHint ? 'Hide Hint' : 'Show Hint'}
                </button>
              )}

            {onToggleKeyHighlights &&
              exercise.answerPayload.kind !== 'rhythm' &&
              exercise.answerPayload.kind !== 'pedaling' &&
              !(
                exercise.answerPayload.kind === 'note-recognition' &&
                exercise.answerPayload.variant === 'staff-to-name'
              ) &&
              !(exercise.answerPayload.kind === 'sight-reading' && exercise.answerPayload.hintsDisabled) && (
                <button
                  type="button"
                  aria-pressed={showKeyHighlights}
                  onClick={onToggleKeyHighlights}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] ${
                    showKeyHighlights
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Key Hints {showKeyHighlights ? 'On' : 'Off'}
                </button>
              )}

            {onPreviousExercise && (
              <button
                type="button"
                disabled={!canGoPrevious}
                onClick={onPreviousExercise}
                className={`${compactMobileLayout ? 'hidden lg:inline-flex' : 'inline-flex'} items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap min-h-[38px]`}
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Previous
              </button>
            )}

            <button
              type="button"
              onClick={onRepeat}
              className={`${compactMobileLayout ? 'hidden lg:inline-flex' : 'inline-flex'} items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[38px]`}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Repeat
            </button>

            {onRegenerateVariation && (
              <button
                type="button"
                onClick={onRegenerateVariation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[38px]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                New Pattern
              </button>
            )}

            {onSkipExercise && (
              <button
                type="button"
                onClick={onSkipExercise}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[38px]"
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                Skip
              </button>
            )}
          </div>
        </div>

        {compactMobileLayout ? (
          <div className="pt-2 sm:pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2">
            <details className="lg:hidden text-xs text-slate-600 dark:text-slate-400">
              <summary className="cursor-pointer select-none font-medium text-slate-700 dark:text-slate-200 py-1">
                Exercise details &amp; inputs
              </summary>
              <div className="pt-2">{detailsBody}</div>
            </details>
            <div className="hidden lg:block">{detailsBody}</div>
            {showHint && exercise.hintText && (
              <div className="text-xs text-blue-700 dark:text-blue-300">
                <strong className="font-medium">Hint:</strong> {exercise.hintText}
              </div>
            )}
          </div>
        ) : (
          <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2 text-xs">
            {detailsBody}
            {showHint && exercise.hintText && (
              <div className="text-blue-700 dark:text-blue-300">
                <strong className="font-medium">Hint:</strong> {exercise.hintText}
              </div>
            )}
          </div>
        )}
      </div>

      {!delegatesToPracticeWorkspace && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex flex-wrap items-center justify-between gap-3 ${
            feedbackTone === 'success'
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : feedbackTone === 'warn'
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                : feedbackTone === 'error'
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200'
          }`}
        >
          <span>{feedback}</span>

          {completedOutcome?.completed && onNextExercise && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              Next Exercise
            </button>
          )}
        </div>
      )}

      {completedOutcome?.completed &&
        exercise.answerPayload.kind !== 'creative-task' &&
        (outcomeDimensions.length > 0 || outcomeObservations.length > 0) && (
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Assessment Breakdown
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Accuracy {Math.round(completedOutcome.accuracy * 100)}%
                {completedOutcome.evaluatorVersion ? ` · ${completedOutcome.evaluatorVersion}` : ''}
              </span>
            </div>

            {outcomeObservations.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                {outcomeObservations.map((obs, idx) => (
                  <li key={`${idx}-${obs.slice(0, 24)}`}>• {obs}</li>
                ))}
              </ul>
            )}

            {outcomeDimensions.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {outcomeDimensions.map((dim) => {
                  const availabilityLabel = formatAvailabilityLabel(dim.availability);
                  const isUnavailable = dim.availability === 'unavailable';
                  return (
                    <div
                      key={dim.dimension}
                      className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          {dim.label}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                          {isUnavailable
                            ? 'Unavailable (not graded)'
                            : dim.score !== undefined
                              ? `${availabilityLabel} · ${Math.round(dim.score * 100)}%`
                              : `${availabilityLabel} · ${dim.passed ? 'Pass' : 'Review'}`}
                        </span>
                      </div>
                      {dim.detail && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {dim.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
    </>
  );
});
