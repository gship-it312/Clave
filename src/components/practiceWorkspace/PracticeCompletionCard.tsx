import React from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import type { PiecePracticeSkillFeedbackReport } from '../../compositionIntelligence/types';
import type { PracticeSessionRecord } from '../../types/music';

export interface PracticeCompletionCardProps {
  completedSummary: PracticeSessionRecord;
  lastSkillFeedback: PiecePracticeSkillFeedbackReport | null;
  skillEvidenceTitle: string;
  onResetSession: () => void;
}

export const PracticeCompletionCard: React.FC<PracticeCompletionCardProps> = ({
  completedSummary,
  lastSkillFeedback,
  skillEvidenceTitle,
  onResetSession,
}) => {
  return (
    <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Session Saved · {completedSummary.accuracyPct}% Accuracy
              {completedSummary.performanceReport
                ? ` · ${completedSummary.performanceReport.progressionLabel}`
                : ''}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Perfect: {completedSummary.perfectCount} · Early: {completedSummary.earlyCount} · Late:{' '}
              {completedSummary.lateCount} · Missed: {completedSummary.missCount} · Streak:{' '}
              {completedSummary.maxStreak}
              {completedSummary.sustainEventCount
                ? ` · Pedal events: ${completedSummary.sustainEventCount}`
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onResetSession}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Practice Again
        </button>
      </div>

      {completedSummary.performanceReport && (
        <div className="pt-3 border-t border-emerald-200/80 dark:border-emerald-800/60 space-y-3">
          {completedSummary.performanceReport.summaryObservations.length > 0 && (
            <div className="text-xs text-slate-800 dark:text-slate-200 space-y-1">
              {completedSummary.performanceReport.summaryObservations.map((obs, idx) => (
                <p key={idx}>{obs}</p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {completedSummary.performanceReport.dimensions.map((dim) => {
              const availabilityLabel =
                dim.availability === 'unavailable'
                  ? 'Unavailable'
                  : dim.availability === 'estimated'
                    ? 'Estimated'
                    : 'Measured';
              return (
                <div
                  key={dim.dimension}
                  className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white/90 dark:bg-[#131822]/90 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {dim.label ?? dim.dimension}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {dim.availability === 'unavailable' || dim.score === undefined
                        ? '—'
                        : `${Math.round(dim.score * 100)}%`}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {availabilityLabel}
                    {dim.detail ? ` · ${dim.detail}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lastSkillFeedback && (
        <div className="pt-3 border-t border-emerald-200/80 dark:border-emerald-800/60 space-y-2 text-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {skillEvidenceTitle}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {lastSkillFeedback.scopeLabel} · {lastSkillFeedback.evaluatedNoteCount} notes
            </span>
          </div>
          <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
            {lastSkillFeedback.overallNote}
          </p>
          {lastSkillFeedback.decisions.length > 0 && (
            <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              {lastSkillFeedback.decisions.map((d) => (
                <li key={d.skillId} className="leading-relaxed">
                  <span className="font-medium text-slate-800 dark:text-slate-100">
                    {d.skillTitle}
                  </span>
                  {' · '}
                  <span
                    className={
                      d.accepted
                        ? 'font-medium text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {d.accepted
                      ? d.assistanceMode === 'guided'
                        ? 'Recorded (guided)'
                        : 'Recorded'
                      : 'Not updated'}
                  </span>
                  {' — '}
                  <span>{d.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
