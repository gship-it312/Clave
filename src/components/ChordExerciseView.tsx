import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, Volume2 } from 'lucide-react';
import { pianoSynth } from '../audio/pianoSynth';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { ChordAnswerPayload, GeneratedExercise } from '../learning/exercise/exerciseTypes';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';

interface ChordExerciseViewProps {
  exercise: GeneratedExercise;
  payload: ChordAnswerPayload;
  showKeyHighlights?: boolean;
  activeMidiNotes?: Set<number>;
  selectedBuildMidis: number[];
  wrongMidis: Set<number>;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectChoice: (choiceId: string) => void;
  onClearBuildMidis: () => void;
  onSubmitBuildMidis: () => void;
}

export const ChordExerciseView: React.FC<ChordExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  activeMidiNotes,
  selectedBuildMidis,
  wrongMidis,
  completedOutcome,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectChoice,
  onClearBuildMidis,
  onSubmitBuildMidis,
}) => {
  const [kbStartOctave, setKbStartOctave] = useState<number>(() => {
    const bassMidi = payload.notes[0]?.midi ?? 60;
    return Math.max(2, Math.min(4, Math.floor(bassMidi / 12) - 1));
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
    const bassMidi = payload.notes[0]?.midi ?? 60;
    setKbStartOctave(Math.max(2, Math.min(4, Math.floor(bassMidi / 12) - 1)));
    clearDemo();
    return () => clearDemo();
  }, [exercise.id, payload.notes, clearDemo]);

  const playTriadPreview = () => {
    if (isPlayingDemo) {
      clearDemo();
      return;
    }
    clearDemo();
    pianoSynth.unlock();
    setIsPlayingDemo(true);

    if (payload.mode === 'build-triad' && !completedOutcome?.completed) {
      // Play only the bass guide note before the learner constructs the chord
      const bass = payload.notes[0].midi;
      pianoSynth.noteOn(bass, 82);
      const tOff = window.setTimeout(() => {
        pianoSynth.noteOff(bass);
        setIsPlayingDemo(false);
      }, 600);
      demoTimersRef.current.push(tOff);
      return;
    }

    // Arpeggiate gently then strike as a block chord
    payload.notes.forEach((n, idx) => {
      const tOn = window.setTimeout(() => {
        pianoSynth.noteOn(n.midi, 80);
        const tOff = window.setTimeout(() => pianoSynth.noteOff(n.midi), 320);
        demoTimersRef.current.push(tOff);
      }, idx * 240);
      demoTimersRef.current.push(tOn);
    });

    const blockStart = payload.notes.length * 240 + 180;
    const tBlock = window.setTimeout(() => {
      payload.notes.forEach((n) => pianoSynth.noteOn(n.midi, 84));
      const tEnd = window.setTimeout(() => {
        payload.notes.forEach((n) => pianoSynth.noteOff(n.midi));
        setIsPlayingDemo(false);
      }, 850);
      demoTimersRef.current.push(tEnd);
    }, blockStart);
    demoTimersRef.current.push(tBlock);
  };

  const isSolved = Boolean(completedOutcome?.completed);
  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);

  const highlightedKeys = new Set<number>(isSolved ? payload.expectedMidis : []);
  const effectiveActiveMidis =
    !isSolved && payload.mode === 'build-triad' && selectedBuildMidis.length > 0
      ? new Set([...(activeMidiNotes ?? []), ...selectedBuildMidis])
      : activeMidiNotes;

  const roleLabels: Readonly<Record<'root' | 'third' | 'fifth', string>> = {
    root: 'Root',
    third: '3rd',
    fifth: '5th',
  };

  return (
    <div className="space-y-4">
      {/* Grand Staff Notation */}
      {exercise.piece && (
        <GrandStaffView
          piece={exercise.piece}
          currentBeat={0}
          handFilter={payload.hand}
          judgments={{}}
          activeMidiNotes={activeMidiNotes}
          showNoteNames={isSolved || payload.mode === 'identify-inversion'}
          showFingerings={isSolved}
          loopRange={null}
        />
      )}

      {/* Triad Breakdown & Interactive Panel */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span>{payload.clef === 'treble' ? 'Treble Clef' : 'Bass Clef'}</span>
            <span aria-hidden="true"> · </span>
            <span>{payload.hand === 'right' ? 'Right Hand' : 'Left Hand'}</span>
            {payload.mode !== 'identify-inversion' && (
              <>
                <span aria-hidden="true"> · </span>
                <span>{payload.inversionLabel}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={playTriadPreview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            {isPlayingDemo
              ? 'Stop Audio'
              : payload.mode === 'build-triad' && !isSolved
                ? `Hear Bass Note (${payload.notes[0].noteName})`
                : 'Hear Triad'}
          </button>
        </div>

        {/* Chord Tone Cards (Low to High) */}
        <div className="grid grid-cols-3 gap-3" role="list" aria-label="Triad chord tones">
          {payload.notes.map((tone, idx) => {
            const revealTone =
              isSolved ||
              payload.mode !== 'build-triad' ||
              payload.revealNotesOnPrompt ||
              idx === 0;
            return (
              <div
                key={`${tone.index}-${tone.midi}`}
                role="listitem"
                className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3 text-center"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {idx === 0 ? 'Bass Tone' : idx === 1 ? 'Middle Tone' : 'Top Tone'}
                </div>
                <div className="mt-0.5 text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  {revealTone ? tone.noteName : '?'}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {isSolved || payload.mode === 'build-triad'
                    ? `${isSolved ? `${roleLabels[tone.chordToneRole]} · ` : ''}Finger ${tone.finger}`
                    : `Finger ${tone.finger}`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Post-answer Confirmation */}
        {isSolved && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              {payload.chordDisplayName} ({payload.chordSymbol}) · Notes: {payload.notes.map((n) => n.noteName).join('–')}
            </span>
          </div>
        )}

        {/* Multiple-choice Options for Quality / Inversion Identification */}
        {payload.choices && payload.choices.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {payload.mode === 'identify-inversion'
                ? 'Choose the triad inversion:'
                : 'Select the matching chord:'}
            </div>
            <div
              className={`grid gap-2.5 ${
                payload.choices.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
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
                  {choice.detail && (isSolved || payload.mode === 'identify-inversion') && (
                    <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {choice.detail}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Build Triad Controls */}
        {payload.mode === 'build-triad' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Selected keys ({selectedBuildMidis.length}/3):{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {selectedBuildMidis.length > 0
                  ? [...selectedBuildMidis]
                      .sort((a, b) => a - b)
                      .map((m) => midiToNoteName(m, payload.preferFlats))
                      .join(' · ')
                  : 'Click or play 3 keys below'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSolved || selectedBuildMidis.length === 0}
                onClick={onClearBuildMidis}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Clear
              </button>
              <button
                type="button"
                disabled={isSolved || selectedBuildMidis.length === 0}
                onClick={onSubmitBuildMidis}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 min-h-[40px]"
              >
                Check Triad
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Piano Keyboard for Build Triad */}
      {payload.mode === 'build-triad' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Select or play the 3 chord keys on the keyboard / USB MIDI</span>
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
            activeMidiNotes={effectiveActiveMidis}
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
