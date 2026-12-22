import React from 'react';
import { CheckCircle2, Layers } from 'lucide-react';
import {
  ChordProgressionEvaluationOutcome,
  ExerciseEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  ChordProgressionAnswerPayload,
  GeneratedExercise,
} from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { GrandStaffView } from './GrandStaffView';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface ChordProgressionExerciseViewProps {
  exercise: GeneratedExercise;
  payload: ChordProgressionAnswerPayload;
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
  onSelectChoice: (choiceId: string) => void;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
}

function isProgressionOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is ChordProgressionEvaluationOutcome {
  return Boolean(outcome && 'matchedBarsCount' in outcome && 'commonToneRetainedTransitions' in outcome);
}

export const ChordProgressionExerciseView: React.FC<ChordProgressionExerciseViewProps> = ({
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
  onSelectChoice,
  onDetailedSequenceComplete,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
}) => {
  if (!exercise.piece) return null;
  const isSolved = Boolean(completedOutcome?.completed);
  const progOutcome = isProgressionOutcome(completedOutcome) ? completedOutcome : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.keyLabel} Diatonic Progression
            </span>
            <span aria-hidden="true">·</span>
            <span>{payload.mode === 'identify-progression' ? 'Harmonic Analysis' : 'Two-Hand Voice Leading'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{payload.bars} Bars</span>
          </div>

          {isSolved && onNextExercise && payload.mode === 'perform-progression' && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[40px]"
            >
              Next Exercise
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          {payload.steps.map((step) => (
            <div
              key={step.measureIndex}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 space-y-0.5"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>Bar {step.measureIndex + 1}</span>
                <span>{payload.mode === 'identify-progression' && !isSolved ? '?' : step.romanNumeral}</span>
              </div>
              <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                {step.chordSymbol}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                LH {step.bassNoteName} · RH {step.rhNoteNames.join('–')}
              </div>
            </div>
          ))}
        </div>

        {progOutcome && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              {progOutcome.feedback}
            </span>
            <span className="font-mono tabular-nums">
              {progOutcome.matchedBarsCount}/{progOutcome.totalBarsCount} bars
            </span>
          </div>
        )}
      </div>

      {payload.mode === 'identify-progression' ? (
        <div className="space-y-4">
          <GrandStaffView
            piece={exercise.piece}
            currentBeat={0}
            handFilter="both"
            judgments={{}}
            activeMidiNotes={activeMidiNotes}
            showNoteNames={isSolved}
            showFingerings={false}
            loopRange={null}
          />
          {payload.choices && (
            <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Select the matching Roman numeral progression:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {payload.choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={isSolved}
                    onClick={() => onSelectChoice(choice.id)}
                    className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-4 py-3 text-left hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-60 transition-colors min-h-[52px]"
                  >
                    <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                      {choice.label}
                    </div>
                    {choice.detail && isSolved && (
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {choice.detail}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <PracticeWorkspace
          key={exercise.id}
          piece={exercise.piece}
          initialMode={exercise.practiceMode}
          initialHandFilter={payload.recommendedMode ? exercise.constraints.hand : 'both'}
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
      )}
    </div>
  );
};
