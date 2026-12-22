import React from 'react';
import { GitBranch } from 'lucide-react';
import {
  ExerciseEvaluationOutcome,
  PolyphonicCounterpointEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  GeneratedExercise,
  PolyphonicCounterpointAnswerPayload,
} from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface PolyphonicCounterpointExerciseViewProps {
  exercise: GeneratedExercise;
  payload: PolyphonicCounterpointAnswerPayload;
  showKeyHighlights?: boolean;
  onToggleKeyHighlights?: (next: boolean) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (midi: number, velocity: number, source: 'mouse' | 'touch' | 'midi' | 'qwerty') => void
  ) => void;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
}

function isCounterpointOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is PolyphonicCounterpointEvaluationOutcome {
  return Boolean(outcome && 'upperVoiceAccuracy' in outcome && 'rhythmicIndependenceScore' in outcome);
}

export const PolyphonicCounterpointExerciseView: React.FC<
  PolyphonicCounterpointExerciseViewProps
> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  onToggleKeyHighlights,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  completedOutcome,
  onDetailedSequenceComplete,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
}) => {
  if (!exercise.piece) return null;
  const cpOutcome = isCounterpointOutcome(completedOutcome) ? completedOutcome : null;
  const [upper, lower] = payload.voices;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.motionLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{payload.keyLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{payload.independentOnsetCount} independent entries</span>
          </div>

          {completedOutcome?.completed && onNextExercise && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[40px]"
            >
              Next Exercise
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">Upper Voice (RH)</div>
              <div className="text-slate-500 dark:text-slate-400">
                Enters beat {upper.entryBeat + 1} · Treble
              </div>
            </div>
            <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {upper.notes.length} notes
            </div>
          </div>
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">Lower Voice (LH)</div>
              <div className="text-slate-500 dark:text-slate-400">
                Enters beat {lower.entryBeat + 1} · Bass
              </div>
            </div>
            <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {lower.notes.length} notes
            </div>
          </div>
        </div>

        {cpOutcome && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
              cpOutcome.correct
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="font-medium">{cpOutcome.feedback}</div>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums opacity-90">
              <span>Upper: {Math.round(cpOutcome.upperVoiceAccuracy * 100)}%</span>
              <span>Lower: {Math.round(cpOutcome.lowerVoiceAccuracy * 100)}%</span>
              <span>Entrance Timing: {Math.round(cpOutcome.entranceTimingAccuracy * 100)}%</span>
              <span>
                Independence:{' '}
                {cpOutcome.rhythmicIndependenceAssessed && cpOutcome.rhythmicIndependenceScore !== null
                  ? `${Math.round(cpOutcome.rhythmicIndependenceScore * 100)}%`
                  : 'Not assessed'}
              </span>
            </div>
          </div>
        )}
      </div>

      <PracticeWorkspace
        key={exercise.id}
        piece={exercise.piece}
        initialMode={exercise.practiceMode}
        initialHandFilter="both"
        initialVisualMode="staff"
        initialShowNoteNames={false}
        hideLibraryLink
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        onSessionComplete={onSessionComplete}
        onDetailedSessionComplete={onDetailedSequenceComplete}
        onOpenLibrary={onOpenLibrary}
        showInstructionalKeyHighlights={showKeyHighlights}
        onToggleInstructionalKeyHighlights={onToggleKeyHighlights}
        onTransportStateChange={onTransportStateChange}
      />
    </div>
  );
};
