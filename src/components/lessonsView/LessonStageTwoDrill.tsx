import React from 'react';
import { ArrowRight, CheckCircle2, Lock } from 'lucide-react';
import { Lesson, getNormalizedLesson } from '../../data/lessons';
import {
  ActiveNoteInputHandler,
  NoteInputDispatchOptions,
  NoteInputSource,
} from '../../learning/activeNoteInput';
import type { getLessonGraphContext } from '../../learning/curriculumGraph';
import { PersistedLessonProgressMap } from '../../learning/curriculumTypes';
import { evaluateLessonCompletionEligibility } from '../../learning/lessonCompletion';
import { isSkillEnabledForLearning } from '../../learning/skillCapabilityMatrix';
import type { PersistedLearningState } from '../../learning/skillTracker';
import type { PracticeSessionRecord } from '../../types/music';
import { PracticeWorkspace } from '../PracticeWorkspace';

export interface LessonStageTwoDrillProps {
  activeLesson: Lesson;
  isCompleted: boolean;
  isActiveLessonBlocked: boolean;
  activeLessonGraphCtx: ReturnType<typeof getLessonGraphContext> | null;
  lessonProgress: PersistedLessonProgressMap;
  justPassedSession: PracticeSessionRecord | null;
  drillNeedsRetry: PracticeSessionRecord | null;
  drillCompletionBlockers: string[];
  nextLessonAfterActive: Lesson | null;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (
    midi: number,
    velocity?: number,
    source?: NoteInputSource,
    options?: NoteInputDispatchOptions
  ) => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (fn: ActiveNoteInputHandler) => void;
  onDrillComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  learningState?: PersistedLearningState;
  showInstructionalKeyHighlights: boolean;
  onToggleInstructionalKeyHighlights: (next: boolean) => void;
  onUpdateFlowStartPreferences?: (patch: {
    dailyGoalMinutes?: number;
    hintsEnabledByDefault?: boolean;
    showInstructionalKeyHighlights?: boolean;
    flowCountInMode?: 'off' | '3s' | '1-measure';
    flowStartOnFirstCorrectNote?: boolean;
  }) => void;
  onOpenLessonById: (lessonId: string) => void;
  onOpenLesson: (lesson: Lesson, startStage?: 'concept' | 'drill') => void;
  onReturnToConcept: () => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenPieceInStudio: (pieceId: string) => void;
}

export const LessonStageTwoDrill: React.FC<LessonStageTwoDrillProps> = ({
  activeLesson,
  isCompleted,
  isActiveLessonBlocked,
  activeLessonGraphCtx,
  lessonProgress,
  justPassedSession,
  drillNeedsRetry,
  drillCompletionBlockers,
  nextLessonAfterActive,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  onDrillComplete,
  onOpenLibrary,
  learningState,
  showInstructionalKeyHighlights,
  onToggleInstructionalKeyHighlights,
  onUpdateFlowStartPreferences,
  onOpenLessonById,
  onOpenLesson,
  onReturnToConcept,
  onPracticeSkill,
  onOpenPieceInStudio,
}) => {
  if (isActiveLessonBlocked && activeLessonGraphCtx) {
    return (
      <div className="rounded-2xl border border-rose-300 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-display font-semibold text-rose-950 dark:text-rose-200">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          Guided Drill Locked — Complete Required Prerequisites First
        </div>
        <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed max-w-2xl">
          To earn completion credit and unlock the assessed Guided Drill for {activeLesson.title}, complete the required foundation lesson(s) first:
        </p>
        <div className="flex flex-wrap gap-2">
          {activeLessonGraphCtx.requiredPrerequisites
            .filter((p) => !p.satisfied && p.nodeKind === 'lesson')
            .map((p) => (
              <button
                key={`drill-req-${p.nodeId}`}
                type="button"
                onClick={() => onOpenLessonById(p.nodeId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 dark:bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-800 transition-colors min-h-[40px]"
              >
                Open {p.title}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ))}
          <button
            type="button"
            onClick={onReturnToConcept}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            Return to Lesson Preview
          </button>
        </div>
      </div>
    );
  }

  if (isActiveLessonBlocked) {
    return null;
  }

  const normalizedDrillLesson = getNormalizedLesson(activeLesson);
  const stage2Eligibility = evaluateLessonCompletionEligibility({
    lesson: normalizedDrillLesson,
    progressEntry: lessonProgress[activeLesson.id],
    prerequisitesBlocked: false,
  });

  return (
    <div className="space-y-4">
      {/* Stage 1 Pending Required Check/Activity Notice */}
      {!isCompleted && !drillNeedsRetry && !justPassedSession && stage2Eligibility.missingItems.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950 dark:text-amber-200 space-y-1">
            <div className="font-semibold">
              Required Stage 1 items still needed for lesson completion credit:
            </div>
            <div>
              {stage2Eligibility.missingItems.map((item) => item.label).join(' · ')}
            </div>
          </div>
          <button
            type="button"
            onClick={onReturnToConcept}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-amber-50 dark:hover:bg-slate-800 shrink-0 min-h-[38px]"
          >
            Return to Required Stage 1 Items
          </button>
        </div>
      )}

      {/* Drill Below Target or Missing Completion Gates Banner */}
      {drillNeedsRetry && !justPassedSession && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Session Recorded ({drillNeedsRetry.accuracyPct}% Accuracy)
            </h2>
            {drillCompletionBlockers.length > 0 ? (
              <ul className="text-xs text-slate-700 dark:text-slate-300 list-disc pl-4 space-y-0.5">
                {drillCompletionBlockers.map((blocker, idx) => (
                  <li key={idx}>{blocker}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Aim for at least {normalizedDrillLesson.assessmentPolicy.minimumDrillAccuracyPct}% accuracy in a relaxed round to mark this lesson complete. Taking a short pause and slowing down helps accuracy stick.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onReturnToConcept}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 min-h-[40px]"
          >
            Review Concept &amp; Required Checks
          </button>
        </div>
      )}

      {/* Lesson Completion Banner */}
      {justPassedSession && (
        <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Lesson {activeLesson.order} Complete · {justPassedSession.accuracyPct}% Accuracy
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Topic marked completed &amp; skill introduced. Long-term fluency grows through varied independent drills and delayed spaced review.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {getNormalizedLesson(activeLesson).followUpSkillId &&
              isSkillEnabledForLearning(getNormalizedLesson(activeLesson).followUpSkillId!) &&
              onPracticeSkill && (
                <button
                  type="button"
                  onClick={() =>
                    onPracticeSkill(getNormalizedLesson(activeLesson).followUpSkillId!)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  Practice Follow-Up Drill
                </button>
              )}
            {activeLesson.followUpPieceId && (
              <button
                type="button"
                onClick={() => onOpenPieceInStudio(activeLesson.followUpPieceId!)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
              >
                Open Related Piece
              </button>
            )}
            {nextLessonAfterActive && (
              <button
                type="button"
                onClick={() => onOpenLesson(nextLessonAfterActive, 'concept')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 min-h-[40px]"
              >
                Next: Lesson {nextLessonAfterActive.order}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <PracticeWorkspace
        key={activeLesson.id}
        piece={activeLesson.drillPiece}
        initialMode={activeLesson.recommendedMode}
        initialHandFilter={activeLesson.recommendedHand}
        hideLibraryLink
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        onSessionComplete={onDrillComplete}
        onOpenLibrary={onOpenLibrary}
        learningState={learningState}
        showInstructionalKeyHighlights={showInstructionalKeyHighlights}
        onToggleInstructionalKeyHighlights={onToggleInstructionalKeyHighlights}
        onUpdateFlowStartPreferences={onUpdateFlowStartPreferences}
      />
    </div>
  );
};
