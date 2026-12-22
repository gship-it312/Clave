import React from 'react';
import {
  ArrowRight,
  Clock,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { type ActiveLocaleCode, formatPluralKey, getCatalog } from '../i18n';
import { ADAPTIVE_EXERCISE_TYPE_LABELS } from '../learning/adaptivePracticeHelpers';
import type { AuralTaskMode, CreativeStageId } from '../learning/exercise/exerciseTypes';
import { CREATIVE_STAGE_CATALOG } from '../learning/exercise/generators';
import type {
  AdaptivePracticeItem,
  AdaptivePracticePlan,
  RecommendationRole,
} from '../learning/learningRecommendations';
import type { ExerciseType, SkillDefinition } from '../learning/skillTypes';
import type { PedagogicalStageDefinition, StageSelectionResult } from '../learning/stageProgression';

function fillTemplate(template: string, vars: Readonly<Record<string, string | number>>): string {
  return Object.entries(vars).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
    template
  );
}

export interface AdaptivePracticePlanOverviewProps {
  plan: AdaptivePracticePlan;
  skippedSkillIds: readonly string[];
  onSkipSkill: (skillId: string) => void;
  onRestoreSkipped: () => void;
  onLaunchPlanItem: (item: AdaptivePracticeItem) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenAcademy?: () => void;
  supportedSkills: readonly SkillDefinition[];
  customSkillId: string;
  onChangeCustomSkillId: (skillId: string) => void;
  customExerciseType: ExerciseType | 'auto';
  onChangeCustomExerciseType: (exerciseType: ExerciseType | 'auto') => void;
  customSkillSupportedTypes: readonly ExerciseType[];
  customStageCatalog: readonly PedagogicalStageDefinition[];
  customStageOverride: string;
  onChangeCustomStageOverride: (stageId: string) => void;
  customStageSelection: StageSelectionResult | null;
  customStageTaskModes: readonly AuralTaskMode[];
  customAuralTaskMode: AuralTaskMode | 'auto';
  onChangeCustomAuralTaskMode: (mode: AuralTaskMode | 'auto') => void;
  onLaunchCustomExercise: () => void;
  onRefreshRecommendations: () => void;
  onLaunchCreativeStage: (stageId: CreativeStageId) => void;
  locale?: ActiveLocaleCode;
}

export const AdaptivePracticePlanOverview: React.FC<AdaptivePracticePlanOverviewProps> = ({
  plan,
  skippedSkillIds,
  onSkipSkill,
  onRestoreSkipped,
  onLaunchPlanItem,
  onOpenLesson,
  onOpenAcademy,
  supportedSkills,
  customSkillId,
  onChangeCustomSkillId,
  customExerciseType,
  onChangeCustomExerciseType,
  customSkillSupportedTypes,
  customStageCatalog,
  customStageOverride,
  onChangeCustomStageOverride,
  customStageSelection,
  customStageTaskModes,
  customAuralTaskMode,
  onChangeCustomAuralTaskMode,
  onLaunchCustomExercise,
  onRefreshRecommendations,
  onLaunchCreativeStage,
  locale = 'en',
}) => {
  const catalog = getCatalog(locale);
  const t = catalog.practice;

  const roleLabels: Readonly<Record<RecommendationRole, string>> = {
    'due-review': t.roleDueReview,
    'weak-focus': t.roleWeakFocus,
    reinforcement: t.roleReinforcement,
    transfer: t.roleTransfer,
    'learner-choice': t.roleLearnerChoice,
    'repertoire-optional': t.roleRepertoireOptional,
  };

  const renderCompactStats = (item: AdaptivePracticeItem): string => {
    const stats = item.cardStats;
    if (!stats) {
      return item.evidenceSummary;
    }
    if (stats.attempts === 0 && stats.accuracyPct === null && !stats.focusDimension) {
      return t.readyToStart;
    }
    const parts: string[] = [];
    if (stats.accuracyPct !== null) {
      parts.push(fillTemplate(t.accuracyStat, { pct: stats.accuracyPct }));
    }
    if (stats.attempts > 0) {
      parts.push(formatPluralKey('attempts', stats.attempts, locale));
    }
    if (stats.focusDimension) {
      parts.push(fillTemplate(t.focusStat, { focus: stats.focusDimension }));
    }
    return parts.length > 0 ? parts.join(' · ') : item.evidenceSummary;
  };

  return (
    <>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.planHeading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {t.planSubheading}
          </p>
        </div>

        {plan.items.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchPlanItem(plan.items[0])}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px]"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              {fillTemplate(t.startRecommended, {
                minutes: plan.items[0].estimatedMinutes,
                minUnit: t.minShort,
              })}
            </button>
          </div>
        )}
      </div>

      {/* Recommended Practice Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {plan.items.map((item, idx) => (
          <div
            key={item.id}
            className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-3.5"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  0{idx + 1}. {roleLabels[item.role]}
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {item.estimatedMinutes} {t.minShort}
                </span>
              </div>

              <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                {item.skillTitle}
              </h2>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.reason}
              </p>

              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {item.exerciseType ? ADAPTIVE_EXERCISE_TYPE_LABELS[item.exerciseType] : t.repertoireStudy}
                {item.pedagogicalStageLabel && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {item.pedagogicalStageLabel}
                    </span>
                  </>
                )}
                <span aria-hidden="true"> · </span>
                {renderCompactStats(item)}
              </p>

              {item.diagnosticDetail && (
                <details className="text-xs text-slate-500 dark:text-slate-400">
                  <summary className="cursor-pointer select-none inline-flex items-center gap-1 font-medium hover:text-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded">
                    {t.detailsToggle}
                  </summary>
                  <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.diagnosticDetail}
                  </p>
                </details>
              )}
            </div>

            <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-wrap items-center justify-between gap-2">
              {item.skillId && !item.optional ? (
                <button
                  type="button"
                  onClick={() => onSkipSkill(item.skillId!)}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-2 min-h-[38px]"
                >
                  {t.skipForNow}
                </button>
              ) : (
                <span className="text-xs text-slate-400">{t.optionalLabel}</span>
              )}

              <button
                type="button"
                onClick={() => onLaunchPlanItem(item)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap min-h-[40px]"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {item.role === 'repertoire-optional' ? t.openInStudio : t.practiceNow}
              </button>
            </div>
          </div>
        ))}
      </div>

      {skippedSkillIds.length > 0 && (
        <div className="flex items-center justify-between rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="tabular-nums">
            {fillTemplate(t.skippedSessionSummary, { count: skippedSkillIds.length })}
          </span>
          <button
            type="button"
            onClick={onRestoreSkipped}
            className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            {t.restoreSkipped}
          </button>
        </div>
      )}

      {plan.recommendedLessonNextSteps && plan.recommendedLessonNextSteps.length > 0 && (
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {fillTemplate(t.nextInAcademy, {
                order: plan.recommendedLessonNextSteps[0].order,
                level: plan.recommendedLessonNextSteps[0].levelId,
              })}
            </div>
            <div className="mt-0.5 text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
              {plan.recommendedLessonNextSteps[0].title}
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              {plan.recommendedLessonNextSteps[0].reason}
            </p>
          </div>
          {(onOpenLesson || onOpenAcademy) && (
            <button
              type="button"
              onClick={() => {
                if (onOpenLesson) {
                  onOpenLesson(plan.recommendedLessonNextSteps![0].lessonId);
                } else {
                  onOpenAcademy?.();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {t.openLesson}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Custom Exercise Generator Panel */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {t.customTitle}
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t.customSubtitle}
          </span>
        </div>

        <div className={`grid grid-cols-1 ${customStageCatalog.length > 0 ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-3 items-end`}>
          <label className="block space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">{t.skillLabel}</span>
            <select
              value={customSkillId}
              onChange={(e) => onChangeCustomSkillId(e.target.value)}
              aria-label={t.skillAriaLabel}
              className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
            >
              {supportedSkills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">{t.exerciseTypeLabel}</span>
            <select
              value={customExerciseType}
              onChange={(e) => onChangeCustomExerciseType(e.target.value as ExerciseType | 'auto')}
              aria-label={t.exerciseTypeAriaLabel}
              className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
            >
              <option value="auto">{t.recommendedForSkill}</option>
              {customSkillSupportedTypes.map((exType) => (
                <option key={exType} value={exType}>
                  {ADAPTIVE_EXERCISE_TYPE_LABELS[exType]}
                </option>
              ))}
            </select>
          </label>

          {customStageCatalog.length > 0 && (
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">{t.stageLabel}</span>
              <select
                value={customStageOverride}
                onChange={(e) => onChangeCustomStageOverride(e.target.value)}
                aria-label={t.stageAriaLabel}
                className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
              >
                <option value="auto">
                  {fillTemplate(t.adaptiveStageOption, {
                    stage: customStageSelection?.selectedStageLabel ?? t.recommendedFallback,
                  })}
                </option>
                {customStageCatalog.map((stage) => (
                  <option key={String(stage.stageId)} value={String(stage.stageId)}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {customStageTaskModes.length > 0 && (
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">{t.taskFamilyLabel}</span>
              <select
                value={customAuralTaskMode}
                onChange={(e) => onChangeCustomAuralTaskMode(e.target.value as AuralTaskMode | 'auto')}
                aria-label={t.taskFamilyAriaLabel}
                className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
              >
                <option value="auto">
                  {fillTemplate(t.nextNeededOption, {
                    mode: customStageSelection?.recommendedTaskMode?.replace(/-/g, ' ') ?? t.autoFallback,
                  })}
                </option>
                {customStageTaskModes.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode.replace(/-/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLaunchCustomExercise}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap min-h-[44px]"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {t.generateExercise}
            </button>
            <button
              type="button"
              onClick={onRefreshRecommendations}
              aria-label={t.refreshRecommendationsAriaLabel}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] p-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Creative Independence Tasks (C1–C7) */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {t.creativeTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.creativeSubtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {CREATIVE_STAGE_CATALOG.map((stage) => (
            <button
              key={stage.stageId}
              type="button"
              onClick={() => onLaunchCreativeStage(stage.stageId)}
              className="text-left rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 hover:border-blue-600 transition-colors min-h-[44px]"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {stage.label}
              </div>
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                {stage.description}
              </div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
};
