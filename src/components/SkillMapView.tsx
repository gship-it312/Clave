import React, { useMemo, useState } from 'react';
import { BookOpen, Play, RotateCcw } from 'lucide-react';
import {
  getDeferredSkillRequirements,
  isSkillEnabledForLearning,
} from '../learning/skillCapabilityMatrix';
import {
  SKILL_CATALOG,
  SKILL_DOMAIN_LABELS,
  SKILL_STATUS_LABELS,
  getLessonsForSkill,
  getSkillDefinition,
} from '../learning/skillCatalog';
import { PersistedLearningState, refreshAllSkillStatuses } from '../learning/skillTracker';
import { SkillDomain, SkillStatus } from '../learning/skillTypes';

interface SkillMapViewProps {
  learningState: PersistedLearningState;
  completedLessonIds: string[];
  onPracticeSkill: (skillId: string) => void;
  onOpenLesson: (lessonId: string) => void;
  onResetLearning: () => void;
}

const STATUS_TEXT_CLASS: Readonly<Record<SkillStatus, string>> = {
  'not-introduced': 'text-slate-500 dark:text-slate-400',
  introduced: 'text-sky-700 dark:text-sky-300',
  learning: 'text-blue-700 dark:text-blue-300',
  'needs-review': 'text-amber-700 dark:text-amber-300',
  developing: 'text-indigo-700 dark:text-indigo-300',
  consistent: 'text-emerald-700 dark:text-emerald-300',
  fluent: 'text-emerald-800 dark:text-emerald-200 font-semibold',
};

export const SkillMapView: React.FC<SkillMapViewProps> = ({
  learningState,
  completedLessonIds,
  onPracticeSkill,
  onOpenLesson,
  onResetLearning,
}) => {
  const [selectedDomain, setSelectedDomain] = useState<'all' | SkillDomain>('all');
  const [confirmReset, setConfirmReset] = useState(false);

  const evidenceMap = useMemo(
    () => refreshAllSkillStatuses(learningState, completedLessonIds),
    [learningState, completedLessonIds]
  );

  const domainsWithSkills = useMemo(() => {
    const seen = new Set<SkillDomain>();
    for (const skill of SKILL_CATALOG) seen.add(skill.domain);
    return Array.from(seen);
  }, []);

  const statusTotals = useMemo(() => {
    let mastered = 0;
    let active = 0;
    let review = 0;
    for (const s of SKILL_CATALOG) {
      const st = evidenceMap[s.id]?.estimatedStatus ?? 'not-introduced';
      if (st === 'consistent' || st === 'fluent') mastered++;
      else if (st === 'needs-review') review++;
      else if (st === 'introduced' || st === 'learning' || st === 'developing') active++;
    }
    return { mastered, active, review, total: SKILL_CATALOG.length };
  }, [evidenceMap]);

  const visibleSkills = useMemo(() => {
    if (selectedDomain === 'all') return SKILL_CATALOG;
    return SKILL_CATALOG.filter((s) => s.domain === selectedDomain);
  }, [selectedDomain]);

  return (
    <div className="space-y-6">
      {/* Header & Isolated Learning Reset */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Skill Map & Evidence
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Every skill tracks independent practice accuracy, variety, and spaced review separately from lesson reading.
          </p>
        </div>

        <div className="shrink-0">
          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetLearning();
                  setConfirmReset(false);
                }}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 whitespace-nowrap min-h-[40px]"
              >
                Confirm Reset Skills
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 min-h-[40px]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Skill Progress
            </button>
          )}
        </div>
      </div>

      {/* Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Consistent / Fluent</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {statusTotals.mastered} / {statusTotals.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Verified over sessions</div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">In Progress</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {statusTotals.active}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Introduced or developing</div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Needs Review</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {statusTotals.review}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Flagged for refresh</div>
        </div>

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Recorded Drills</div>
          <div className="mt-2 text-2xl font-display font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {learningState.attemptSummaries.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Stored locally on device</div>
        </div>
      </div>

      {/* Domain Filter Segmented Controls */}
      <div
        role="tablist"
        aria-label="Filter skills by musical domain"
        className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedDomain === 'all'}
          onClick={() => setSelectedDomain('all')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
            selectedDomain === 'all'
              ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          All Domains
        </button>
        {domainsWithSkills.map((dom) => (
          <button
            key={dom}
            type="button"
            role="tab"
            aria-selected={selectedDomain === dom}
            onClick={() => setSelectedDomain(dom)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              selectedDomain === dom
                ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {SKILL_DOMAIN_LABELS[dom]}
          </button>
        ))}
      </div>

      {/* Skill Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleSkills.map((skill) => {
          const ev = evidenceMap[skill.id];
          const status = ev?.estimatedStatus ?? 'not-introduced';
          const rev = learningState.reviewStates[skill.id];
          const hasGenerator = isSkillEnabledForLearning(skill.id);
          const linkedLessons = getLessonsForSkill(skill.id);
          const prereqNames = skill.prerequisites
            .map((pid) => getSkillDefinition(pid)?.title ?? pid)
            .join(', ');

          return (
            <div
              key={skill.id}
              className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    {SKILL_DOMAIN_LABELS[skill.domain]}
                  </span>
                  <span className={`font-medium whitespace-nowrap ${STATUS_TEXT_CLASS[status]}`}>
                    {SKILL_STATUS_LABELS[status]}
                  </span>
                </div>

                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {skill.title}
                </h2>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {skill.description}
                </p>

                <div className="pt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <div>
                    Confidence: <span className="text-slate-700 dark:text-slate-200">{ev?.confidence ?? 'low'}</span>
                    <span aria-hidden="true"> · </span>
                    Attempts: <span className="text-slate-700 dark:text-slate-200">{ev?.attempts ?? 0}</span>
                    {ev?.recentAccuracy !== null && ev?.recentAccuracy !== undefined && (
                      <>
                        <span aria-hidden="true"> · </span>
                        Accuracy: <span className="text-slate-700 dark:text-slate-200">{Math.round(ev.recentAccuracy * 100)}%</span>
                      </>
                    )}
                  </div>
                  <div>
                    Last practice:{' '}
                    {ev?.lastPracticedAt ? new Date(ev.lastPracticedAt).toLocaleDateString() : 'Never'}
                    <span aria-hidden="true"> · </span>
                    Next review:{' '}
                    {rev ? new Date(rev.dueAt).toLocaleDateString() : 'Not scheduled'}
                  </div>
                  {prereqNames && (
                    <div className="truncate" title={prereqNames}>
                      Prerequisites: {prereqNames}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-wrap items-center justify-between gap-2">
                {linkedLessons[0] ? (
                  <button
                    type="button"
                    onClick={() => onOpenLesson(linkedLessons[0].id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[38px]"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    Lesson {linkedLessons[0].order}
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Core Skill</span>
                )}

                {hasGenerator ? (
                  <button
                    type="button"
                    onClick={() => onPracticeSkill(skill.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap min-h-[38px]"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Practice
                  </button>
                ) : (
                  <span
                    className="text-xs text-slate-500 dark:text-slate-400"
                    title={getDeferredSkillRequirements(skill.id)?.deferredReason}
                  >
                    Lesson drill only
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
