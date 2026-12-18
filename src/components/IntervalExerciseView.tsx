import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Volume2 } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { GeneratedExercise, IntervalAnswerPayload } from '../learning/exercise/exerciseTypes';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';

interface IntervalExerciseViewProps {
  exercise: GeneratedExercise;
  payload: IntervalAnswerPayload;
  showKeyHighlights?: boolean;
  activeMidiNotes?: Set<number>;
  wrongMidis: Set<number>;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectChoice: (choiceId: string) => void;
}

export const IntervalExerciseView: React.FC<IntervalExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  activeMidiNotes,
  wrongMidis,
  completedOutcome,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectChoice,
}) => {
  const [kbStartOctave, setKbStartOctave] = useState<number>(() => {
    const minPitch = Math.min(payload.anchorNote.midi, payload.targetNote.midi);
    return Math.max(2, Math.min(4, Math.floor(minPitch / 12) - 1));
  });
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
    const minPitch = Math.min(payload.anchorNote.midi, payload.targetNote.midi);
    setKbStartOctave(Math.max(2, Math.min(4, Math.floor(minPitch / 12) - 1)));
    clearDemo();
    return () => clearDemo();
  }, [exercise.id, payload.anchorNote.midi, payload.targetNote.midi, clearDemo]);

  const playIntervalPreview = () => {
    if (isPlayingDemo) {
      clearDemo();
      return;
    }
    clearDemo();
    pianoSynth.unlock();
    setIsPlayingDemo(true);

    if (payload.mode === 'build-on-keyboard' && !completedOutcome?.completed) {
      // Play only the anchor note before the learner builds the target interval
      pianoSynth.noteOn(payload.anchorNote.midi, 82);
      const tOff = window.setTimeout(() => {
        pianoSynth.noteOff(payload.anchorNote.midi);
        setIsPlayingDemo(false);
      }, 600);
      demoTimersRef.current.push(tOff);
      return;
    }

    if (payload.presentation === 'harmonic') {
      pianoSynth.noteOn(payload.anchorNote.midi, 82);
      pianoSynth.noteOn(payload.targetNote.midi, 82);
      const tOff = window.setTimeout(() => {
        pianoSynth.noteOff(payload.anchorNote.midi);
        pianoSynth.noteOff(payload.targetNote.midi);
        setIsPlayingDemo(false);
      }, 950);
      demoTimersRef.current.push(tOff);
      return;
    }

    // Melodic playback: anchor then target
    pianoSynth.noteOn(payload.anchorNote.midi, 82);
    const tOff1 = window.setTimeout(() => pianoSynth.noteOff(payload.anchorNote.midi), 480);
    const tOn2 = window.setTimeout(() => {
      pianoSynth.noteOn(payload.targetNote.midi, 82);
      const tOff2 = window.setTimeout(() => {
        pianoSynth.noteOff(payload.targetNote.midi);
        setIsPlayingDemo(false);
      }, 580);
      demoTimersRef.current.push(tOff2);
    }, 520);
    demoTimersRef.current.push(tOff1, tOn2);
  };

  const isSolved = Boolean(completedOutcome?.completed);
  const directionLabel =
    payload.direction === 'unison'
      ? 'Unison'
      : payload.direction === 'ascending'
        ? 'Ascending'
        : 'Descending';
  const presentationLabel = payload.presentation === 'harmonic' ? 'Harmonic' : 'Melodic';
  const hideNotationBeforeSolve = payload.mode === 'identify-by-ear' && !isSolved;

  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);
  const highlightedKeys = new Set<number>([payload.anchorNote.midi]);
  if (isSolved) {
    highlightedKeys.add(payload.targetNote.midi);
  }

  return (
    <div className="space-y-4">
      {/* Staff Notation (hidden during ear recognition until answered) */}
      {exercise.piece && !hideNotationBeforeSolve && (
        <GrandStaffView
          piece={exercise.piece}
          currentBeat={0}
          handFilter={payload.clef === 'treble' ? 'right' : 'left'}
          judgments={{}}
          activeMidiNotes={activeMidiNotes}
          showNoteNames={isSolved || payload.mode === 'build-on-keyboard'}
          showFingerings={false}
          loopRange={null}
        />
      )}

      {/* Structured Interval Summary & Controls */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span>{payload.clef === 'treble' ? 'Treble Clef' : 'Bass Clef'}</span>
            <span aria-hidden="true"> · </span>
            <span>{presentationLabel}</span>
            <span aria-hidden="true"> · </span>
            <span>{directionLabel}</span>
          </div>

          <button
            type="button"
            onClick={playIntervalPreview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isPlayingDemo
              ? 'Stop Audio'
              : payload.mode === 'build-on-keyboard' && !isSolved
                ? `Hear Anchor (${payload.anchorNote.noteName})`
                : 'Hear Interval'}
          </button>
        </div>

        {/* Canonical Two-Note Interval Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Anchor Note</div>
            <div className="mt-1 text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {hideNotationBeforeSolve ? '?' : payload.anchorNote.noteName}
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Interval Distance</div>
            <div className="mt-1 text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {payload.mode === 'build-on-keyboard' || isSolved
                ? `${payload.intervalLabel} (${payload.semitones} st)`
                : '?'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Target Note</div>
            <div className="mt-1 text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {payload.mode === 'build-on-keyboard' && !isSolved
                ? '?'
                : hideNotationBeforeSolve
                  ? '?'
                  : payload.targetNote.noteName}
            </div>
          </div>
        </div>

        {/* Post-answer Explanation */}
        {isSolved && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              {payload.anchorNote.noteName} → {payload.targetNote.noteName} · {payload.intervalLabel} ({payload.genericSize}{' '}
              {payload.genericSize === 1 ? 'staff step' : 'staff steps'}, {payload.semitones}{' '}
              {payload.semitones === 1 ? 'semitone' : 'semitones'})
            </span>
          </div>
        )}

        {/* Multiple-choice Grid for Notation / Ear Modes */}
        {payload.choices && payload.choices.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {payload.mode === 'identify-by-ear'
                ? 'Listen carefully and choose the matching interval:'
                : 'Select the interval formed by these two notes:'}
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
                  <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    {choice.label}
                  </div>
                  {choice.detail && isSolved && (
                    <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {choice.detail}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Keyboard for Build Mode */}
      {payload.mode === 'build-on-keyboard' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Highlighted anchor: <strong className="text-slate-800 dark:text-slate-200">{payload.anchorNote.noteName}</strong> — play the{' '}
              {payload.intervalLabel} {payload.direction === 'unison' ? 'unison' : payload.direction}
            </span>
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
            targetMidiNotes={highlightedKeys}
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
