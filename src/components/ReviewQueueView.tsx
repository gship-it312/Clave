import React, { useMemo } from 'react';
import { CalendarClock, CheckCircle2, Clock, Play } from 'lucide-react';
import { DAY_MS, getDueReviews } from '../learning/reviewScheduler';
import { isSkillEnabledForLearning } from '../learning/skillCapabilityMatrix';
import { SKILL_STATUS_LABELS, getSkillDefinition } from '../learning/skillCatalog';
import { PersistedLearningState, refreshAllSkillStatuses } from '../learning/skillTracker';

interface ReviewQueueViewProps {
  learningState: PersistedLearningState;
  completedLessonIds: string[];
  onPracticeSkill: (skillId: string) => void;
  onPostponeSkill: (skillId: string, days?: number) => void;
  onOpenAdaptivePractice: () => void;
}

export const ReviewQueueView: React.FC<ReviewQueueViewProps> = ({
  learningState,
  completedLessonIds,
  onPracticeSkill,
  onPostponeSkill,
  onOpenAdaptivePractice,
}) => {
  const nowMs = Date.now();
  const evidenceMap = useMemo(
    () => refreshAllSkillStatuses(learningState, completedLessonIds, nowMs),
    [learningState, completedLessonIds, nowMs]
  );

  const dueItems = useMemo(() => {
    return getDueReviews(learningState.reviewStates, nowMs, {
      maxItems: 10,
      skillEvidenceMap: evidenceMap,
    }).filter((item) => {
      const def = getSkillDefinition(item.reviewState.skillId);
      if (!def) return false;
      return isSkillEnabledForLearning(def.id);
    });
  }, [learningState.reviewStates, nowMs, evidenceMap]);

  const upcomingItems = useMemo(() => {
    return Object.values(learningState.reviewStates)
      .filter((r) => r.dueAt > nowMs && isSkillEnabledForLearning(r.skillId))
      .sort((a, b) => a.dueAt - b.dueAt)
      .slice(0, 8);
  }, [learningState.reviewStates, nowMs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Spaced Review
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Short retrieval checks scheduled over days so reading, landmarks, and rhythm stay reliable without cramming.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAdaptivePractice}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
        >
          Open Practice Plan
        </button>
      </div>

      {/* Due Now */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
            Due Today ({dueItems.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Practice now or postpone calmly without penalty
          </span>
        </div>

        {dueItems.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-8 text-center space-y-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              All scheduled reviews are caught up.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Continue in Practice or Academy to build new skills.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {dueItems.map(({ reviewState }) => {
              const skill = getSkillDefinition(reviewState.skillId);
              if (!skill) return null;
              const ev = evidenceMap[skill.id];
              const overdueDays = Math.max(0, Math.round((nowMs - reviewState.dueAt) / DAY_MS));
              const accPct =
                ev && ev.recentAccuracy !== null ? `${Math.round(ev.recentAccuracy * 100)}%` : '—';

              return (
                <div
                  key={skill.id}
                  className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{ev ? SKILL_STATUS_LABELS[ev.estimatedStatus] : 'Review'}</span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {overdueDays >= 1
                          ? `${overdueDays} day${overdueDays === 1 ? '' : 's'} since target date`
                          : 'Due today'}
                      </span>
                    </div>

                    <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                      {skill.title}
                    </h3>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {reviewState.recentFailures > 0
                        ? `Short retrieval check after a recent slip (recent accuracy ${accPct}).`
                        : `Scheduled interval check (${reviewState.intervalDays}-day spacing, recent accuracy ${accPct}).`}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onPostponeSkill(skill.id, 1)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
                    >
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      Postpone 1 Day
                    </button>

                    <button
                      type="button"
                      onClick={() => onPracticeSkill(skill.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap min-h-[40px]"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Practice Now
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming Schedule */}
      <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Upcoming Review Schedule
          </h2>
        </div>

        {upcomingItems.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            Practice exercises across sessions to populate future spaced-review checkpoints.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#222938]">
            {upcomingItems.map((rev) => {
              const skill = getSkillDefinition(rev.skillId);
              if (!skill) return null;
              const daysUntil = Math.max(1, Math.ceil((rev.dueAt - nowMs) / DAY_MS));
              return (
                <div
                  key={rev.skillId}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{skill.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Interval: {rev.intervalDays}d · {rev.successfulReviews} successful reviews
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    In {daysUntil} day{daysUntil === 1 ? '' : 's'} ({new Date(rev.dueAt).toLocaleDateString()})
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
