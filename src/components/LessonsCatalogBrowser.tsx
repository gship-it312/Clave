import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Lock,
  Search,
} from 'lucide-react';
import { MANIFEST_BY_LESSON_ID } from '../data/curriculumManifest';
import {
  LESSON_TRACKS,
  Lesson,
  LessonTrackId,
  getNormalizedLesson,
} from '../data/lessons';
import {
  CURRICULUM_DOMAINS,
  CURRICULUM_LEVELS,
  CurriculumDomainId,
  CurriculumLevelId,
  CurriculumPathwayId,
  PersistedLessonProgressMap,
} from '../learning/curriculumTypes';
import {
  CURRICULUM_PATHWAYS,
  CurriculumLessonRecommendation,
  CurriculumOverviewStats,
  filterLessonsByPathway,
  getLessonGraphContext,
} from '../learning/curriculumGraph';
import { SkillEvidence } from '../learning/skillTypes';
import {
  LessonBrowseMode,
  deriveBeginnerStartCardCopy,
  deriveLessonCardContextHint,
} from '../learning/lessonsCatalogHelpers';

export interface LessonsCatalogBrowserProps {
  lessons: readonly Lesson[];
  filteredLessons: readonly Lesson[];
  completedLessonIds: readonly string[];
  completedSet: ReadonlySet<string>;
  lessonProgress: PersistedLessonProgressMap;
  evidenceMap: Readonly<Record<string, SkillEvidence>>;
  curriculumOverview: CurriculumOverviewStats;
  recommendedNextLessons: readonly CurriculumLessonRecommendation[];
  nextRecommendedLesson: Lesson;
  hasMeaningfulProgress: boolean;
  catalogExpanded: boolean;
  onToggleCatalogExpanded: () => void;
  browseMode: LessonBrowseMode;
  onBrowseModeChange: (mode: LessonBrowseMode) => void;
  selectedLevel: 'all' | CurriculumLevelId;
  onSelectLevel: (level: 'all' | CurriculumLevelId) => void;
  selectedDomain: 'all' | CurriculumDomainId;
  onSelectDomain: (domain: 'all' | CurriculumDomainId) => void;
  selectedPathway: 'all' | CurriculumPathwayId;
  onSelectPathway: (pathway: 'all' | CurriculumPathwayId) => void;
  selectedTrack: 'all' | LessonTrackId;
  onSelectTrack: (track: 'all' | LessonTrackId) => void;
  lessonQuery: string;
  onLessonQueryChange: (query: string) => void;
  caseSensitive: boolean;
  onToggleCaseSensitive: () => void;
  onDisableCaseSensitive: () => void;
  onResetFilters: () => void;
  onOpenLesson: (lesson: Lesson, startStage?: 'concept' | 'drill') => void;
}

export const LessonsCatalogBrowser: React.FC<LessonsCatalogBrowserProps> = ({
  lessons,
  filteredLessons,
  completedLessonIds,
  completedSet,
  lessonProgress,
  evidenceMap,
  curriculumOverview,
  recommendedNextLessons,
  nextRecommendedLesson,
  hasMeaningfulProgress,
  catalogExpanded,
  onToggleCatalogExpanded,
  browseMode,
  onBrowseModeChange,
  selectedLevel,
  onSelectLevel,
  selectedDomain,
  onSelectDomain,
  selectedPathway,
  onSelectPathway,
  selectedTrack,
  onSelectTrack,
  lessonQuery,
  onLessonQueryChange,
  caseSensitive,
  onToggleCaseSensitive,
  onDisableCaseSensitive,
  onResetFilters,
  onOpenLesson,
}) => {
  const completedCount = curriculumOverview.completedLessons;
  const progressPct = curriculumOverview.completionPct;
  const currentLevelMeta = CURRICULUM_LEVELS.find(
    (lvl) => lvl.id === curriculumOverview.currentLevelId
  );

  const renderLessonCard = (lesson: Lesson) => {
    const done = completedSet.has(lesson.id);
    const isNext = nextRecommendedLesson.id === lesson.id && !done;
    const normalized = getNormalizedLesson(lesson);
    const domainInfo = CURRICULUM_DOMAINS[normalized.primaryDomain];
    const entry = lessonProgress[lesson.id];
    const checksDone = entry?.completedKnowledgeCheckIds.length ?? 0;
    const graphCtx = getLessonGraphContext({
      lessonId: lesson.id,
      lessons: lessons as Lesson[],
      completedLessonIds,
      evidenceMap,
    });
    const { contextHint, isBlocked, isRecommendedPrep } = deriveLessonCardContextHint({
      done,
      graphCtx,
      repertoireLinks: normalized.repertoireLinks,
    });

    return (
      <div
        key={lesson.id}
        className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
          isNext
            ? 'border-blue-600 dark:border-blue-500 bg-blue-50/30 dark:bg-blue-950/15'
            : isBlocked
              ? 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#131822]/80'
              : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Lesson {lesson.order}
              {MANIFEST_BY_LESSON_ID.get(lesson.id)?.slotCode
                ? ` · ${MANIFEST_BY_LESSON_ID.get(lesson.id)?.slotCode}`
                : ''}{' '}
              · Level {normalized.levelId} · {domainInfo.code}
            </span>
            {done ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Completed
              </span>
            ) : isBlocked ? (
              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-medium">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Not ready
              </span>
            ) : checksDone > 0 ? (
              <span className="text-blue-600 dark:text-blue-400 font-medium">In progress</span>
            ) : (
              <span className="tabular-nums">{lesson.durationMin} min</span>
            )}
          </div>

          <h3 className="mt-2 text-base font-display font-semibold text-slate-900 dark:text-slate-100 leading-snug">
            {lesson.title}
          </h3>

          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {lesson.subtitle}
          </p>

          {contextHint && (
            <p
              className={`mt-2.5 text-xs ${
                isBlocked
                  ? 'text-rose-700 dark:text-rose-300 font-medium'
                  : isRecommendedPrep
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {contextHint}
            </p>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {lesson.recommendedMode === 'wait' ? 'Wait Mode' : 'Tempo Flow'} ·{' '}
            {lesson.recommendedHand === 'both'
              ? 'Both Hands'
              : lesson.recommendedHand === 'right'
                ? 'Right Hand'
                : 'Left Hand'}
          </span>

          <button
            type="button"
            onClick={() => onOpenLesson(lesson, 'concept')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              done || isBlocked
                ? 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
            }`}
          >
            {done ? 'Review' : isBlocked ? 'Preview' : 'Start'}
          </button>
        </div>
      </div>
    );
  };

  const fullCatalogContent = (
    <>
      {/* Curriculum Map, 5-Domain Coverage & Recommended Next Steps */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-5">
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              <span>Curriculum Map</span>
              <span aria-hidden="true"> · </span>
              <span className="text-slate-600 dark:text-slate-300">
                Level {curriculumOverview.currentLevelId}
                {currentLevelMeta ? `: ${currentLevelMeta.title}` : ''}
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {completedCount} / {lessons.length} lessons ({progressPct}%)
            </span>
          </div>

          <div className="h-2 rounded-full bg-slate-100 dark:bg-[#0B0E14] overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lesson completion introduces concepts; independent skill mastery is measured separately in Adaptive Drills &amp; Review ({curriculumOverview.skillsMasteredCount} fluent or consistent · {curriculumOverview.skillsPracticedCount} practiced independently).
          </p>
        </div>

        {/* 5-Domain Coverage Strip */}
        <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {curriculumOverview.domains.map((domain) => {
            const isActiveDomain = browseMode === 'domains' && selectedDomain === domain.domainId;
            return (
              <button
                key={domain.domainId}
                type="button"
                onClick={() => {
                  onBrowseModeChange('domains');
                  onSelectDomain(domain.domainId);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors min-h-[44px] ${
                  isActiveDomain
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {domain.code}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {domain.title.split('&')[0].trim()}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {domain.completedLessons}/{domain.totalLessons} lessons
                </div>
              </button>
            );
          })}
        </div>

        {/* Recommended Next Lessons from Curriculum Graph */}
        {recommendedNextLessons.length > 0 && (
          <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Suggested Next in Curriculum
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recommendedNextLessons.map((rec) => {
                const target = lessons.find((l) => l.id === rec.lessonId);
                if (!target) return null;
                return (
                  <div
                    key={rec.lessonId}
                    className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Lesson {rec.order} · Level {rec.levelId} · {CURRICULUM_DOMAINS[rec.primaryDomain].code}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rec.title}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {rec.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLesson(target, 'concept')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Curriculum View Mode + Search Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] self-start overflow-x-auto"
            role="tablist"
            aria-label="Browse curriculum by"
          >
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'levels'}
              onClick={() => onBrowseModeChange('levels')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'levels'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Level (1–12)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'domains'}
              onClick={() => onBrowseModeChange('domains')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'domains'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Domain (A–E)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'pathways'}
              onClick={() => onBrowseModeChange('pathways')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'pathways'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Pathway (1–6)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'tracks'}
              onClick={() => onBrowseModeChange('tracks')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'tracks'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Track (01–06)
            </button>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-80 shrink-0">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={lessonQuery}
                onChange={(e) => onLessonQueryChange(e.target.value)}
                placeholder={caseSensitive ? 'Search lessons (Case Sensitive)...' : 'Search lessons...'}
                aria-label="Search lessons"
                className="w-full pl-10 pr-3 py-2.5 text-sm rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
              />
            </div>
            <button
              type="button"
              onClick={onToggleCaseSensitive}
              aria-pressed={caseSensitive}
              title={caseSensitive ? 'Case-sensitive search enabled' : 'Case-insensitive search enabled'}
              aria-label="Toggle case-sensitive lesson search"
              className={`px-3 py-2 text-xs font-mono font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                caseSensitive
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Aa
            </button>
          </div>
        </div>

        {/* Secondary Filter Tabs matching Browse Mode */}
        {browseMode === 'levels' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by level"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedLevel === 'all'}
              onClick={() => onSelectLevel('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                selectedLevel === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 12 Levels
            </button>
            {CURRICULUM_LEVELS.map((lvl) => {
              const active = selectedLevel === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectLevel(lvl.id)}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Level {lvl.id}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'domains' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by domain"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDomain === 'all'}
              onClick={() => onSelectDomain('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedDomain === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 5 Domains
            </button>
            {(Object.keys(CURRICULUM_DOMAINS) as CurriculumDomainId[]).map((domainId) => {
              const domain = CURRICULUM_DOMAINS[domainId];
              const active = selectedDomain === domainId;
              return (
                <button
                  key={domainId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectDomain(domainId)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {domain.code}: {domain.title.split('&')[0].trim()}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'pathways' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by vertical pathway"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedPathway === 'all'}
              onClick={() => onSelectPathway('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedPathway === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 6 Pathways
            </button>
            {CURRICULUM_PATHWAYS.map((pathway) => {
              const active = selectedPathway === pathway.id;
              return (
                <button
                  key={pathway.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectPathway(pathway.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {pathway.title}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'tracks' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by track"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedTrack === 'all'}
              onClick={() => onSelectTrack('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedTrack === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Tracks
            </button>
            {LESSON_TRACKS.map((track) => {
              const active = selectedTrack === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTrack(track.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {track.number}. {track.title.split('&')[0].split(',')[0].trim()}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Grouped Lesson Sections */}
      {filteredLessons.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No lessons match "{lessonQuery}"{caseSensitive ? ' (case-sensitive).' : '.'}
          </p>
          <div className="mt-3 flex items-center justify-center gap-3">
            {caseSensitive && (
              <button
                type="button"
                onClick={onDisableCaseSensitive}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline min-h-[40px] px-3"
              >
                Ignore case
              </button>
            )}
            <button
              type="button"
              onClick={onResetFilters}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[40px] px-3"
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {browseMode === 'levels' &&
            CURRICULUM_LEVELS.filter((lvl) => selectedLevel === 'all' || lvl.id === selectedLevel).map(
              (lvl) => {
                const levelLessons = filteredLessons.filter(
                  (l) => getNormalizedLesson(l).levelId === lvl.id
                );
                if (levelLessons.length === 0) return null;
                return (
                  <section key={lvl.id} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        Level {lvl.id}. {lvl.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{lvl.outcome}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {levelLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              }
            )}

          {browseMode === 'domains' &&
            (Object.keys(CURRICULUM_DOMAINS) as CurriculumDomainId[])
              .filter((dId) => selectedDomain === 'all' || dId === selectedDomain)
              .map((domainId) => {
                const domain = CURRICULUM_DOMAINS[domainId];
                const domainLessons = filteredLessons.filter((l) => {
                  const norm = getNormalizedLesson(l);
                  return selectedDomain === 'all'
                    ? norm.primaryDomain === domainId
                    : norm.primaryDomain === domainId || norm.domains.includes(domainId);
                });
                if (domainLessons.length === 0) return null;
                return (
                  <section key={domainId} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {domain.code}. {domain.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{domain.summary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {domainLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              })}

          {browseMode === 'pathways' &&
            CURRICULUM_PATHWAYS.filter(
              (p) => selectedPathway === 'all' || p.id === selectedPathway
            ).map((pathway) => {
              const pathwayLessons = filterLessonsByPathway(filteredLessons as Lesson[], pathway.id);
              if (pathwayLessons.length === 0) return null;
              return (
                <section key={pathway.id} className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                      {pathway.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {pathway.progressionSummary}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {pathwayLessons.map(renderLessonCard)}
                  </div>
                </section>
              );
            })}

          {browseMode === 'tracks' &&
            LESSON_TRACKS.filter((t) => selectedTrack === 'all' || t.id === selectedTrack).map(
              (track) => {
                const trackLessons = filteredLessons.filter((l) => l.trackId === track.id);
                if (trackLessons.length === 0) return null;
                return (
                  <section key={track.id} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {track.number}. {track.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{track.summary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {trackLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              }
            )}
        </div>
      )}
    </>
  );

  if (!hasMeaningfulProgress) {
    const startCard = deriveBeginnerStartCardCopy(completedCount, nextRecommendedLesson);

    return (
      <div className="space-y-6">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Academy: Guided Piano Curriculum
        </p>

        {/* Focused Single Starting Point Above the Fold for Beginners */}
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 sm:p-8 space-y-5">
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Lesson {nextRecommendedLesson.order} of {lessons.length} ·{' '}
            {nextRecommendedLesson.durationMin} min · {startCard.statusText}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                {startCard.heading}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {nextRecommendedLesson.subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenLesson(nextRecommendedLesson, 'concept')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              {startCard.cta}
            </button>
          </div>
        </div>

        {/* Collapsible 4-Axis Full Curriculum Browser */}
        <details
          open={catalogExpanded}
          className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]"
        >
          <summary
            onClick={(e) => {
              e.preventDefault();
              onToggleCatalogExpanded();
            }}
            aria-expanded={catalogExpanded}
            className="cursor-pointer list-none px-5 py-4 flex items-center justify-between gap-4 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-2xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <div>
              <span>Browse all {lessons.length} lessons</span>
              <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                Levels, pathways, domains, and tracks
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                catalogExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </summary>

          <div className="px-5 pb-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] space-y-6">
            {fullCatalogContent}
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Continue Next CTA */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 max-w-2xl">
            Academy: Guided Piano Curriculum
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Twelve progression levels spanning music literacy, technique, harmony, aural musicianship, and creative composition.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenLesson(nextRecommendedLesson, 'concept')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          {completedCount === lessons.length
            ? 'Review Lesson 1'
            : `Continue Lesson ${nextRecommendedLesson.order}`}
        </button>
      </div>

      {fullCatalogContent}
    </div>
  );
};
