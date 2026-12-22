import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Lesson } from '../../data/lessons';

export interface LessonStageHeaderProps {
  activeLesson: Lesson;
  totalLessons: number;
  isCompleted: boolean;
  lessonStage: 'concept' | 'drill';
  showInstructionalKeyHighlights: boolean;
  onBackToAllLessons: () => void;
  onToggleKeyHighlights: () => void;
  onSelectConcept: () => void;
  onSelectDrill: () => void;
}

export const LessonStageHeader: React.FC<LessonStageHeaderProps> = ({
  activeLesson,
  totalLessons,
  isCompleted,
  lessonStage,
  showInstructionalKeyHighlights,
  onBackToAllLessons,
  onToggleKeyHighlights,
  onSelectConcept,
  onSelectDrill,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4E7EC] dark:border-[#222938]">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBackToAllLessons}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          All Lessons
        </button>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          <span>{activeLesson.trackLabel}</span>
          <span aria-hidden="true"> · </span>
          <span>Lesson {activeLesson.order} of {totalLessons}</span>
          {isCompleted && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Completed</span>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
        <button
          type="button"
          aria-pressed={showInstructionalKeyHighlights}
          onClick={onToggleKeyHighlights}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[36px] transition-colors ${
            showInstructionalKeyHighlights
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
          }`}
        >
          Key Highlights {showInstructionalKeyHighlights ? 'On' : 'Off'}
        </button>

        {/* 2-Stage Lesson Switcher */}
        <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938]">
          <button
            type="button"
            onClick={onSelectConcept}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
              lessonStage === 'concept'
                ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            1. Concept & Listen
          </button>
          <button
            type="button"
            onClick={onSelectDrill}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
              lessonStage === 'drill'
                ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            2. Guided Drill
          </button>
        </div>
      </div>
    </div>
  );
};
