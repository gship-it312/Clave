import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Compass, Volume2 } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { GeneratedExercise, GrandStaffAnswerPayload } from '../learning/exercise/exerciseTypes';
import { NoteAttempt, NoteJudgment, PracticeSessionRecord } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface GrandStaffExerciseViewProps {
  exercise: GeneratedExercise;
  payload: GrandStaffAnswerPayload;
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

export const GrandStaffExerciseView: React.FC<GrandStaffExerciseViewProps> = ({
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
  const [kbStartOctave, setKbStartOctave] = useState<number>(() => {
    const targetMidi = payload.expectedMidi ?? 60;
    return Math.max(2, Math.min(4, Math.floor(targetMidi / 12) - 1));
  });
  const [showBridgeGuide, setShowBridgeGuide] = useState<boolean>(
    payload.mode === 'middle-c-bridge'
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
    const targetMidi = payload.expectedMidi ?? 60;
    setKbStartOctave(Math.max(2, Math.min(4, Math.floor(targetMidi / 12) - 1)));
    setShowBridgeGuide(payload.mode === 'middle-c-bridge');
    clearDemo();
    return () => clearDemo();
  }, [exercise.id, payload.expectedMidi, payload.mode, clearDemo]);

  const playPhraseDemo = () => {
    if (isPlayingDemo) {
      clearDemo();
      return;
    }
    clearDemo();
    pianoSynth.unlock();
    setIsPlayingDemo(true);

    const stepMs = 420;
    const targetIdx = payload.targetNoteIndex ?? -1;
    // Play phrase up through all notes so the learner hears the bass/treble contour
    payload.notes.forEach((item, idx) => {
      const startDelay = Math.round(item.startBeat * stepMs);
      const tOn = window.setTimeout(() => {
        pianoSynth.noteOn(item.midi, idx === targetIdx ? 92 : 74);
        const tOff = window.setTimeout(
          () => pianoSynth.noteOff(item.midi),
          Math.max(220, item.durationBeats * stepMs - 50)
        );
        demoTimersRef.current.push(tOff);
      }, startDelay);
      demoTimersRef.current.push(tOn);
    });

    const maxEnd = Math.max(...payload.notes.map((n) => (n.startBeat + n.durationBeats) * stepMs), 400);
    const tDone = window.setTimeout(() => {
      setIsPlayingDemo(false);
    }, maxEnd + 100);
    demoTimersRef.current.push(tDone);
  };

  const isSolved = Boolean(completedOutcome?.completed);
  const isPerformanceMode =
    payload.mode === 'cross-staff-sequence' || payload.mode === 'two-hand-reading';

  const stavesLabel = payload.isPreparatorySingleStaff
    ? `Preparatory Single-Staff (${payload.stavesIncluded[0] === 'treble' ? 'Treble Clef' : 'Bass Clef'})`
    : 'Grand Staff (Treble + Bass)';

  // Performance Modes: Cross-Staff Sequence & Two-Hand Reading via PracticeWorkspace
  if (isPerformanceMode && exercise.piece) {
    return (
      <div className="space-y-4">
        {completedOutcome?.completed && onNextExercise && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onNextExercise}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px]"
            >
              Continue to Next Exercise
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{stavesLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              {payload.mode === 'two-hand-reading'
                ? 'Simultaneous Left + Right Hand Reading'
                : 'Cross-Staff Sequence Reading'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {payload.crossingsCount} {payload.crossingsCount === 1 ? 'clef crossing' : 'clef crossings'}
            </span>
          </div>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            Treble = RH · Bass = LH
          </span>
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
  }

  // Identification Modes: Middle C Bridge, Identify on Grand Staff, or Preparatory Single-Staff
  const targetIdx = payload.targetNoteIndex ?? 0;
  const targetNote = payload.notes[targetIdx];
  const targetNoteId = `${exercise.id}-n${targetIdx}`;
  const judgments: Record<string, NoteJudgment> = isSolved ? { [targetNoteId]: 'perfect' } : {};

  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);
  const solvedKeyHighlight = isSolved && targetNote ? new Set<number>([targetNote.midi]) : new Set<number>();

  const targetStaffPositionSummary = targetNote
    ? targetNote.isMiddleC
      ? targetNote.clef === 'treble'
        ? 'Middle C · 1 ledger line below Treble staff (Right Hand)'
        : 'Middle C · 1 ledger line above Bass staff (Left Hand)'
      : targetNote.isLedgerLineNote
        ? `${targetNote.ledgerLines} ledger ${targetNote.ledgerLines === 1 ? 'line' : 'lines'} ${targetNote.staffStepFromBottomLine < 0 ? 'below' : 'above'} ${targetNote.clef === 'treble' ? 'Treble' : 'Bass'} staff`
        : `${targetNote.clef === 'treble' ? 'Treble' : 'Bass'} staff (${targetNote.hand === 'right' ? 'Right Hand' : 'Left Hand'})`
    : '';

  return (
    <div className="space-y-4">
      {/* Grand Staff Notation with both staves and target beat highlighted */}
      {exercise.piece && (
        <GrandStaffView
          piece={exercise.piece}
          currentBeat={targetNote?.startBeat ?? 0}
          handFilter={payload.isPreparatorySingleStaff ? (targetNote?.hand ?? 'right') : 'both'}
          judgments={judgments}
          activeMidiNotes={activeMidiNotes}
          showNoteNames={isSolved}
          showFingerings={isSolved}
          loopRange={null}
        />
      )}

      {/* Grand Staff Bridge Context & Audio Panel */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">{stavesLabel}</span>
            {targetNote && (
              <>
                <span aria-hidden="true"> · </span>
                <span>
                  Highlighted Beat {(targetNote.startBeat % 4) + 1}:{' '}
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    {targetNote.clef === 'treble' ? 'Treble Clef (RH)' : 'Bass Clef (LH)'}
                  </strong>
                </span>
              </>
            )}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">
              {payload.crossingsCount} {payload.crossingsCount === 1 ? 'crossing' : 'crossings'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={showBridgeGuide}
              onClick={() => setShowBridgeGuide((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors min-h-[40px] ${
                showBridgeGuide
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              Middle C Bridge Guide
            </button>

            <button
              type="button"
              onClick={playPhraseDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              {isPlayingDemo ? 'Stop Audio' : 'Hear Phrase'}
            </button>
          </div>
        </div>

        {/* Toggleable Middle C Bridge Symmetry Reference */}
        {showBridgeGuide && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Bass Staff (Left Hand)</div>
              <div className="mt-1 text-slate-600 dark:text-slate-400">
                Top line is <span className="font-mono font-semibold">A3</span>. Just above it sits{' '}
                <span className="font-mono font-semibold">B3</span>, then Middle C on 1 ledger line above.
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Middle C (C4) Bridge</div>
              <div className="mt-1 text-slate-600 dark:text-slate-400">
                The same piano key (<span className="font-mono font-semibold">C4</span>) written either 1 ledger line above Bass (LH) or 1 ledger line below Treble (RH).
              </div>
            </div>
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Treble Staff (Right Hand)</div>
              <div className="mt-1 text-slate-600 dark:text-slate-400">
                Bottom line is <span className="font-mono font-semibold">E4</span>. Just below it sits{' '}
                <span className="font-mono font-semibold">D4</span>, then Middle C on 1 ledger line below.
              </div>
            </div>
          </div>
        )}

        {/* Solved Explanation Banner */}
        {isSolved && targetNote && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              <strong>{targetNote.noteName}</strong> · {targetStaffPositionSummary}
            </span>
          </div>
        )}

        {/* Multiple-choice Options */}
        {payload.choices && payload.choices.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Choose the highlighted note name (or play the key on keyboard / USB MIDI):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {payload.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  disabled={isSolved}
                  onClick={() => onSelectChoice(choice.id)}
                  className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-left hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-60 transition-colors min-h-[52px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <div className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    {choice.label}
                  </div>
                  {choice.detail && isSolved && (
                    <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {choice.detail}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Piano Keyboard */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Or play the highlighted grand-staff note directly on the keyboard / USB MIDI</span>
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
          targetMidiNotes={solvedKeyHighlight}
          showTargetHighlights={isSolved || showKeyHighlights}
          activeMidiNotes={activeMidiNotes}
          wrongMidiNotes={wrongMidis}
          showKeyLabels={isSolved}
          showQwertyHints={false}
          onNoteOn={onTriggerNoteOn}
          onNoteOff={onTriggerNoteOff}
        />
      </div>
    </div>
  );
};
