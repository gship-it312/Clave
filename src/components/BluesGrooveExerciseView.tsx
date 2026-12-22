import React from 'react';
import { Music2 } from 'lucide-react';
import {
  BluesGrooveEvaluationOutcome,
  ExerciseEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  BluesGrooveAnswerPayload,
  GeneratedExercise,
} from '../learning/exercise/exerciseTypes';
import { BLUES_SCALE_SPECS } from '../learning/exercise/harmonyTheory';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface BluesGrooveExerciseViewProps {
  exercise: GeneratedExercise;
  payload: BluesGrooveAnswerPayload;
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

function isBluesOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is BluesGrooveEvaluationOutcome {
  return Boolean(outcome && 'blueNoteUsed' in outcome && 'shuffleSubdivisionScore' in outcome);
}

export const BluesGrooveExerciseView: React.FC<BluesGrooveExerciseViewProps> = ({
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
  const spec = BLUES_SCALE_SPECS[payload.bluesKeyId];
  const bluesOutcome = isBluesOutcome(completedOutcome) ? completedOutcome : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Music2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.keyLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{payload.mode === 'shuffle-groove' ? 'LH 5th/6th Shuffle + RH Blues' : 'Swung Blues Scale Phrase'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Swing Window {payload.swingRatioWindow[0]}:1–{payload.swingRatioWindow[1]}:1
            </span>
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

        {spec && (
          <div className="grid grid-cols-6 gap-1.5 text-center text-xs">
            {spec.spellings.map((name, idx) => {
              const isBlueNote = spec.pitchClasses[idx] === spec.blueNotePitchClass;
              return (
                <div
                  key={name}
                  className={`rounded-lg border px-2 py-1.5 font-mono ${
                    isBlueNote
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 font-semibold'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div>{name}</div>
                  <div className="text-[10px] opacity-75">{isBlueNote ? 'b5 Blue' : `Scale ${idx + 1}`}</div>
                </div>
              );
            })}
          </div>
        )}

        {bluesOutcome && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
              bluesOutcome.correct
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="font-medium">{bluesOutcome.feedback}</div>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums opacity-90">
              <span>Blue Note: {bluesOutcome.blueNoteUsed ? 'Used' : 'Missed'}</span>
              <span>Target Resolution: {bluesOutcome.targetToneResolved ? 'Resolved' : 'Unresolved'}</span>
              <span>Pulse: {Math.round(bluesOutcome.pulseStability * 100)}%</span>
              {payload.mode === 'shuffle-groove' && (
                <span>LH Ostinato: {Math.round(bluesOutcome.lhOstinatoSteadiness * 100)}%</span>
              )}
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
