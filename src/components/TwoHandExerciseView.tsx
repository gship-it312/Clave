import React from 'react';
import { Layers } from 'lucide-react';
import {
  ExerciseEvaluationOutcome,
  TwoHandEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  GeneratedExercise,
  TwoHandCoordinationAnswerPayload,
} from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface TwoHandExerciseViewProps {
  exercise: GeneratedExercise;
  payload: TwoHandCoordinationAnswerPayload;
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

function isTwoHandOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is TwoHandEvaluationOutcome {
  return Boolean(
    outcome &&
      'rightHandAccuracy' in outcome &&
      'leftHandAccuracy' in outcome
  );
}

export const TwoHandExerciseView: React.FC<TwoHandExerciseViewProps> = ({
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

  const firstRh = payload.rightHandNotes[0];
  const firstLh = payload.leftHandNotes[0];
  const rhRole =
    payload.pattern === 'simultaneous-anchors'
      ? 'Parallel / contrary line'
      : 'Melody';
  const lhRole =
    payload.pattern === 'alternating-hands'
      ? 'Answering bass phrase'
      : payload.pattern === 'sustained-bass-melody'
        ? 'Sustained bass pedal'
        : payload.pattern === 'repeated-bass-accompaniment'
          ? 'Steady bass pulse'
          : payload.pattern === 'simultaneous-anchors'
            ? 'Simultaneous bass anchor'
            : 'Broken-bass accompaniment';

  const twoHandOutcome = isTwoHandOutcome(completedOutcome) ? completedOutcome : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {payload.patternLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{payload.keyLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{payload.timeSignature.join('/')} Meter</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {payload.bars} {payload.bars === 1 ? 'Bar' : 'Bars'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">
              {payload.simultaneousBeats.length === 0
                ? 'Alternating hands'
                : `${payload.simultaneousBeats.length} simultaneous ${payload.simultaneousBeats.length === 1 ? 'beat' : 'beats'}`}
            </span>
          </div>

          {completedOutcome?.completed && onNextExercise && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 shrink-0"
            >
              Continue to Next Exercise
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Right Hand (Treble)
              </div>
              <div className="text-slate-500 dark:text-slate-400">{rhRole}</div>
            </div>
            <div className="text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
              <div>
                {firstRh.noteName} (Finger {firstRh.finger})
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {payload.rightHandNotes.length} notes
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Left Hand (Bass)
              </div>
              <div className="text-slate-500 dark:text-slate-400">{lhRole}</div>
            </div>
            <div className="text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
              <div>
                {firstLh.noteName} (Finger {firstLh.finger})
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {payload.leftHandNotes.length} notes
              </div>
            </div>
          </div>
        </div>

        {completedOutcome && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1.5 ${
              completedOutcome.correct
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="font-medium">{completedOutcome.feedback}</div>
            {twoHandOutcome && (
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums opacity-90">
                <span>
                  Right Hand:{' '}
                  {twoHandOutcome.rightHandAssessed && twoHandOutcome.rightHandAccuracy !== null
                    ? `${Math.round(twoHandOutcome.rightHandAccuracy * 100)}%`
                    : 'Not assessed'}
                </span>
                <span>
                  Left Hand:{' '}
                  {twoHandOutcome.leftHandAssessed && twoHandOutcome.leftHandAccuracy !== null
                    ? `${Math.round(twoHandOutcome.leftHandAccuracy * 100)}%`
                    : 'Not assessed'}
                </span>
                {twoHandOutcome.simultaneousErrorCount > 0 && (
                  <span>Simultaneous slips: {twoHandOutcome.simultaneousErrorCount}</span>
                )}
              </div>
            )}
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
