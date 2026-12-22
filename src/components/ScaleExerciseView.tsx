import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Volume2 } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { GeneratedExercise, ScaleAnswerPayload } from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface ScaleExerciseViewProps {
  exercise: GeneratedExercise;
  payload: ScaleAnswerPayload;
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
  wrongMidis: Set<number>;
  onSelectChoice: (choiceId: string) => void;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
}

export const ScaleExerciseView: React.FC<ScaleExerciseViewProps> = ({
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
  wrongMidis,
  onSelectChoice,
  onDetailedSequenceComplete,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
}) => {
  const [kbStartOctave, setKbStartOctave] = useState<number>(() =>
    payload.hand === 'left' ? 2 : 4
  );
  const [isPlayingDemo, setIsPlayingDemo] = useState(false);
  const demoTimersRef = useRef<number[]>([]);

  const clearDemo = useCallback(() => {
    if (demoTimersRef.current.length > 0) {
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
      demoTimersRef.current = [];
      pianoSynth.stopAll();
    }
    setIsPlayingDemo(false);
  }, []);

  useEffect(() => {
    setKbStartOctave(payload.hand === 'left' ? 2 : 4);
    clearDemo();
    return () => clearDemo();
  }, [exercise.id, payload.hand, clearDemo]);

  const playScaleDemo = () => {
    if (isPlayingDemo) {
      clearDemo();
      return;
    }
    clearDemo();
    pianoSynth.unlock();
    setIsPlayingDemo(true);

    const previewNotes =
      payload.mode === 'next-note' && payload.targetNoteIndex !== undefined
        ? payload.notes.slice(0, payload.targetNoteIndex)
        : payload.notes;

    const stepMs = 360;
    previewNotes.forEach((item, idx) => {
      const tOn = window.setTimeout(() => {
        pianoSynth.noteOn(item.midi, 82);
        const tOff = window.setTimeout(() => pianoSynth.noteOff(item.midi), stepMs - 50);
        demoTimersRef.current.push(tOff);
      }, idx * stepMs);
      demoTimersRef.current.push(tOn);
    });

    const tDone = window.setTimeout(() => {
      setIsPlayingDemo(false);
    }, previewNotes.length * stepMs + 120);
    demoTimersRef.current.push(tDone);
  };

  const isSolved = Boolean(completedOutcome?.completed);
  const directionLabel =
    payload.direction === 'ascending'
      ? 'Ascending'
      : payload.direction === 'descending'
        ? 'Descending'
        : 'Ascending & Descending';

  const crossingSummaries = payload.crossingIndices
    .filter((idx) => idx > 0 && idx < payload.notes.length)
    .map((idx) => {
      const prev = payload.notes[idx - 1];
      const cur = payload.notes[idx];
      const kindLabel = cur.fingerTransition === 'thumb-under' ? 'Thumb-under' : 'Finger-over';
      return `${kindLabel}: ${prev.noteName} (${prev.finger}) → ${cur.noteName} (${cur.finger})`;
    });

  // Mode 4: Play Full Scale via PracticeWorkspace
  if (payload.mode === 'play-scale' && exercise.piece) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              <span>{payload.keyLabel}</span>
              <span aria-hidden="true"> · </span>
              <span>{payload.hand === 'right' ? 'Right Hand' : 'Left Hand'}</span>
              <span aria-hidden="true"> · </span>
              <span>{directionLabel}</span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">
                {payload.octaves} {payload.octaves === 1 ? 'Octave' : 'Octaves'}
              </span>
            </div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Fingering pattern:{' '}
              <span className="font-mono tabular-nums text-blue-700 dark:text-blue-300">
                {payload.notes.map((n) => n.finger).join('–')}
              </span>
            </div>
            {crossingSummaries.length > 0 && (
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {crossingSummaries.join(' · ')}
              </div>
            )}
          </div>

          {isSolved && onNextExercise && (
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px]"
            >
              Continue to Next Exercise
            </button>
          )}
        </div>

        <PracticeWorkspace
          key={exercise.id}
          piece={exercise.piece}
          initialMode={exercise.practiceMode}
          initialHandFilter={payload.hand}
          initialVisualMode="staff"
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
  }

  // Diagnostic Modes: next-note, select-fingering, identify-crossing
  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);
  const visibleSequence =
    payload.mode === 'next-note' && !isSolved && payload.targetNoteIndex !== undefined
      ? payload.notes.slice(0, payload.targetNoteIndex + 1)
      : payload.notes;

  return (
    <div className="space-y-4">
      {/* Staff Notation */}
      {exercise.piece && (
        <GrandStaffView
          piece={exercise.piece}
          currentBeat={0}
          handFilter={payload.hand}
          judgments={{}}
          activeMidiNotes={activeMidiNotes}
          showNoteNames={isSolved || payload.mode === 'select-fingering' || payload.mode === 'identify-crossing'}
          showFingerings={isSolved}
          loopRange={null}
        />
      )}

      {/* Structured Ordered Scale Strip */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span>{payload.keyLabel}</span>
            <span aria-hidden="true"> · </span>
            <span>{payload.hand === 'right' ? 'Right Hand' : 'Left Hand'}</span>
            <span aria-hidden="true"> · </span>
            <span>{directionLabel}</span>
          </div>

          <button
            type="button"
            onClick={playScaleDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isPlayingDemo ? 'Stop Preview' : payload.mode === 'next-note' ? 'Hear Scale Prefix' : 'Hear Scale'}
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2" role="list" aria-label="Scale steps">
          {visibleSequence.map((item) => {
            const isTarget = payload.targetNoteIndex === item.index;
            const isMissingNext = payload.mode === 'next-note' && isTarget && !isSolved;
            const isCrossingTarget =
              isSolved && payload.crossingIndices.includes(item.index);

            return (
              <div
                key={`${item.index}-${item.midi}`}
                role="listitem"
                className={`rounded-xl border px-2.5 py-2 text-center ${
                  isTarget
                    ? isSolved
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                    : isCrossingTarget
                      ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/20'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14]'
                }`}
              >
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Deg {item.scaleDegree}
                </div>
                <div className="mt-0.5 text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  {isMissingNext ? '?' : item.noteName}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {payload.mode === 'select-fingering' && isTarget && !isSolved
                    ? 'Finger ?'
                    : payload.mode === 'identify-crossing' && !isSolved
                      ? item.index === 0
                        ? `Start (${item.finger})`
                        : 'Step'
                      : isSolved || payload.mode === 'next-note'
                        ? `Finger ${item.finger}`
                        : `Finger ${item.finger}`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Post-answer crossing clarification */}
        {isSolved && crossingSummaries.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{crossingSummaries.join(' · ')}</span>
          </div>
        )}

        {/* Answer Choice Grid */}
        {payload.choices && payload.choices.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {payload.mode === 'next-note'
                ? 'Choose the next scale note (or play it on the keyboard / MIDI):'
                : payload.mode === 'select-fingering'
                  ? 'Select the correct piano finger:'
                  : 'Select the transition where the crossing occurs:'}
            </div>
            <div
              className={`grid gap-2.5 ${
                payload.mode === 'select-fingering'
                  ? 'grid-cols-2 sm:grid-cols-5'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {payload.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  disabled={isSolved}
                  onClick={() => onSelectChoice(choice.id)}
                  className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm font-display font-semibold text-slate-900 dark:text-slate-100 hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-60 transition-colors min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Piano Keyboard for next-note verification */}
      {payload.mode === 'next-note' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Or play the next scale key on the keyboard / USB MIDI</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setKbStartOctave((o) => Math.max(1, o - 1))}
                aria-label="Shift keyboard down"
                className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono tabular-nums">
                {midiToNoteName(kbStartMidi)}–{midiToNoteName(kbEndMidi)}
              </span>
              <button
                type="button"
                onClick={() => setKbStartOctave((o) => Math.min(5, o + 1))}
                aria-label="Shift keyboard up"
                className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <PianoKeyboard
            startMidi={kbStartMidi}
            endMidi={kbEndMidi}
            targetMidiNotes={
              isSolved && payload.expectedMidi !== undefined
                ? new Set([payload.expectedMidi])
                : new Set()
            }
            showTargetHighlights={isSolved || showKeyHighlights}
            activeMidiNotes={activeMidiNotes}
            wrongMidiNotes={wrongMidis}
            showKeyLabels={isSolved}
            showQwertyHints={false}
            onNoteOn={onTriggerNoteOn}
            onNoteOff={onTriggerNoteOff}
          />
        </div>
      )}
    </div>
  );
};
