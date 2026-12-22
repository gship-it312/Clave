import React, { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, Sparkles } from 'lucide-react';
import {
  ExerciseEvaluationOutcome,
  SeventhChordEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import {
  GeneratedExercise,
  SeventhChordHarmonyAnswerPayload,
} from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import { GrandStaffView } from './GrandStaffView';
import { PianoKeyboard } from './PianoKeyboard';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface SeventhChordExerciseViewProps {
  exercise: GeneratedExercise;
  payload: SeventhChordHarmonyAnswerPayload;
  showKeyHighlights?: boolean;
  onToggleKeyHighlights?: (next: boolean) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  selectedBuildMidis: number[];
  wrongMidis: Set<number>;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (midi: number, velocity: number, source: 'mouse' | 'touch' | 'midi' | 'qwerty') => void
  ) => void;
  onSelectChoice: (choiceId: string) => void;
  onClearBuildMidis: () => void;
  onSubmitBuildMidis: () => void;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
}

function isSeventhOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is SeventhChordEvaluationOutcome {
  return Boolean(outcome && 'taskFocus' in outcome);
}

export const SeventhChordExerciseView: React.FC<SeventhChordExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  onToggleKeyHighlights,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  selectedBuildMidis,
  wrongMidis,
  completedOutcome,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  onSelectChoice,
  onClearBuildMidis,
  onSubmitBuildMidis,
  onDetailedSequenceComplete,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
}) => {
  const [kbStartOctave, setKbStartOctave] = useState<number>(3);
  if (!exercise.piece) return null;

  const isSolved = Boolean(completedOutcome?.completed);
  const sevOutcome = isSeventhOutcome(completedOutcome) ? completedOutcome : null;
  const targetCount = payload.expectedMidis.length;
  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);
  const highlightedKeys = new Set<number>(isSolved ? payload.expectedMidis : []);
  const effectiveActiveMidis =
    !isSolved &&
    (payload.mode === 'build-seventh' || payload.mode === 'build-shell') &&
    selectedBuildMidis.length > 0
      ? new Set([...(activeMidiNotes ?? []), ...selectedBuildMidis])
      : activeMidiNotes;

  if (payload.mode === 'perform-ii-v-i') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                ii–V–I Guide-Tone Shell Voicings ({payload.keyLabel})
              </span>
              <span aria-hidden="true">·</span>
              <span>Channel: {payload.taskFocus}</span>
            </div>
            {isSolved && onNextExercise && (
              <button
                type="button"
                onClick={onNextExercise}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[40px]"
              >
                Next Exercise
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            {payload.chords.map((chord) => (
              <div
                key={chord.measureIndex}
                className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  Bar {chord.measureIndex + 1}
                </div>
                <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  {chord.chordSymbol}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {chord.noteNames.join(' · ')}
                </div>
              </div>
            ))}
          </div>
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
  }

  const currentChord = payload.chords[0];

  return (
    <div className="space-y-4">
      <GrandStaffView
        piece={exercise.piece}
        currentBeat={0}
        handFilter={payload.hand}
        judgments={{}}
        activeMidiNotes={activeMidiNotes}
        showNoteNames={isSolved}
        showFingerings={isSolved}
        loopRange={null}
      />

      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Task Channel: <strong className="text-slate-800 dark:text-slate-200">{payload.taskFocus}</strong>
          </span>
          <span>
            {currentChord.isShellVoicing ? 'Shell Voicing (Root + 3rd + 7th)' : '4-Note Seventh Chord'}
          </span>
        </div>

        {sevOutcome && isSolved && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{sevOutcome.feedback}</span>
          </div>
        )}

        {payload.mode === 'identify-seventh' && payload.choices && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {payload.choices.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={isSolved}
                onClick={() => onSelectChoice(c.id)}
                className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-left hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-60 transition-colors min-h-[52px]"
              >
                <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  {c.label}
                </div>
                {c.detail && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{c.detail}</div>
                )}
              </button>
            ))}
          </div>
        )}

        {(payload.mode === 'build-seventh' || payload.mode === 'build-shell') && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Selected ({selectedBuildMidis.length}/{targetCount}):{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {selectedBuildMidis.length > 0
                    ? [...selectedBuildMidis]
                        .sort((a, b) => a - b)
                        .map((m) => midiToNoteName(m, payload.preferFlats))
                        .join(' · ')
                    : `Select or play ${targetCount} keys below`}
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
                  Check Chord
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Keyboard / USB MIDI Input</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setKbStartOctave((o) => Math.max(1, o - 1))}
                  aria-label="Shift keyboard down"
                  className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[36px] min-w-[36px] flex items-center justify-center"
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
                  className="p-1.5 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] min-h-[36px] min-w-[36px] flex items-center justify-center"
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
    </div>
  );
};
