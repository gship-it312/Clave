import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type {
  AdaptivePracticeItem,
  PracticeSessionSummaryReport,
} from '../learning/learningRecommendations';

export interface AdaptivePracticeSummaryCardProps {
  blockSummary: PracticeSessionSummaryReport;
  onClose: () => void;
  onPracticeNext: (item: AdaptivePracticeItem) => void;
}

export const AdaptivePracticeSummaryCard: React.FC<AdaptivePracticeSummaryCardProps> = ({
  blockSummary,
  onClose,
  onPracticeNext,
}) => {
  return (
    <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
              Practice Session Summary
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {blockSummary.exercisesCompleted} exercises completed
              {blockSummary.skillsPracticed.length > 0 &&
                ` · Skills: ${blockSummary.skillsPracticed.join(', ')}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline self-start sm:self-auto"
        >
          Close Summary
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            What went well
          </h3>
          {blockSummary.wentWell.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete an exercise to highlight steady areas.
            </p>
          ) : (
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
              {blockSummary.wentWell.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            What needs more practice
          </h3>
          {blockSummary.needsMorePractice.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No trouble spots flagged in this block.
            </p>
          ) : (
            <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
              {blockSummary.needsMorePractice.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {blockSummary.suggestedNext && (
        <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Suggested next: {blockSummary.suggestedNext.skillTitle}
            </div>
            <p className="mt-0.5">{blockSummary.suggestedNext.reason}</p>
          </div>
          <button
            type="button"
            onClick={() => onPracticeNext(blockSummary.suggestedNext!)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Practice Next
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
