import React from 'react';
import { Activity, Info } from 'lucide-react';
import {
  ArpeggioPatternEvaluationOutcome,
  ExerciseEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  ArpeggioPatternAnswerPayload,
  GeneratedExercise,
} from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface ArpeggioPatternExerciseViewProps {
  exercise: GeneratedExercise;
  payload: ArpeggioPatternAnswerPayload;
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

function isArpeggioOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is ArpeggioPatternEvaluationOutcome {
  return Boolean(outcome && 'evennessScore' in outcome && 'patternOrderAccuracy' in outcome);
}

export const ArpeggioPatternExerciseView: React.FC<ArpeggioPatternExerciseViewProps> = ({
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
  const arpOutcome = isArpeggioOutcome(completedOutcome) ? completedOutcome : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.patternLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{payload.keyLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{payload.tempoBpm} BPM</span>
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

        <div className="flex items-start gap-2 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{payload.ergonomicDisclosure}</span>
        </div>

        {arpOutcome && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
              arpOutcome.correct
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="font-medium">{arpOutcome.feedback}</div>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums opacity-90">
              <span>Order: {Math.round(arpOutcome.patternOrderAccuracy * 100)}%</span>
              <span>Evenness: {Math.round(arpOutcome.evennessScore * 100)}%</span>
              <span>Chord Tones: {Math.round(arpOutcome.chordToneMembershipAccuracy * 100)}%</span>
            </div>
          </div>
        )}
      </div>

      <PracticeWorkspace
        key={exercise.id}
        piece={exercise.piece}
        initialMode={exercise.practiceMode}
        initialHandFilter={payload.hand}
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
