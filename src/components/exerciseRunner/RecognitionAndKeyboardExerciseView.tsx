import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ExerciseEvaluationOutcome } from '../../learning/exercise/exerciseEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { Piece } from '../../types/music';
import { midiToNoteName } from '../../utils/musicTheory';
import { GrandStaffView } from '../GrandStaffView';
import { PianoKeyboard } from '../PianoKeyboard';

interface RecognitionAndKeyboardExerciseViewProps {
  exercise: GeneratedExercise;
  singleNotePiece: Piece | null;
  showKeyHighlights?: boolean;
  activeMidiNotes?: Set<number>;
  foundMidis: Set<number>;
  wrongMidis: Set<number>;
  completedOutcome: ExerciseEvaluationOutcome | null;
  kbStartMidi: number;
  kbEndMidi: number;
  onShiftOctaveDown: () => void;
  onShiftOctaveUp: () => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectRecognitionChoice: (choice: string) => void;
}

const EMPTY_MIDI_SET = new Set<number>();

export const RecognitionAndKeyboardExerciseView: React.FC<RecognitionAndKeyboardExerciseViewProps> = ({
  exercise,
  singleNotePiece,
  showKeyHighlights = true,
  activeMidiNotes,
  foundMidis,
  wrongMidis,
  completedOutcome,
  kbStartMidi,
  kbEndMidi,
  onShiftOctaveDown,
  onShiftOctaveUp,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectRecognitionChoice,
}) => {
  const isSolved = Boolean(completedOutcome?.completed);
  const recognitionPromptMidi =
    exercise.answerPayload.kind === 'note-recognition' &&
    exercise.answerPayload.variant === 'key-to-name'
      ? exercise.answerPayload.promptMidi
      : null;

  const recognitionTargetMidis = React.useMemo(
    () => (recognitionPromptMidi !== null ? new Set([recognitionPromptMidi]) : EMPTY_MIDI_SET),
    [recognitionPromptMidi]
  );

  if (exercise.answerPayload.kind === 'note-recognition') {
    const payload = exercise.answerPayload;
    const showKeyToNameStaffFallback =
      payload.variant === 'key-to-name' && !isSolved && !showKeyHighlights;
    return (
      <div className="space-y-4">
        {singleNotePiece && (payload.variant !== 'key-to-name' || showKeyToNameStaffFallback) && (
          <GrandStaffView
            piece={singleNotePiece}
            currentBeat={0}
            handFilter={payload.clef === 'treble' ? 'right' : 'left'}
            judgments={{}}
            activeMidiNotes={activeMidiNotes}
            showNoteNames={isSolved}
            showFingerings={false}
            loopRange={null}
          />
        )}

        {(payload.variant === 'staff-to-name' || payload.variant === 'key-to-name') && (
          <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Choose the matching note name (or play the key on MIDI / keyboard):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {payload.choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  disabled={Boolean(completedOutcome?.completed)}
                  onClick={() => onSelectRecognitionChoice(choice)}
                  className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-4 py-3 text-base font-display font-semibold text-slate-900 dark:text-slate-100 hover:border-blue-600 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 disabled:opacity-60 transition-colors min-h-[48px]"
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        )}

        {(payload.variant === 'staff-to-key' || payload.variant === 'key-to-name') && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="min-w-0">
                {payload.variant === 'key-to-name'
                  ? showKeyToNameStaffFallback
                    ? 'Sight-reading mode (key highlights off): read the note on the staff above and choose its note name'
                    : 'Highlighted key on the keyboard'
                  : 'Play the matching key on the keyboard or USB MIDI'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onShiftOctaveDown}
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
                  onClick={onShiftOctaveUp}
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
              targetMidiNotes={recognitionTargetMidis}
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
  }

  if (exercise.answerPayload.kind === 'keyboard-finding') {
    const payload = exercise.answerPayload;
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            {payload.requireAllOccurrences
              ? `Found ${foundMidis.size} of ${payload.expectedMidis.length} keys`
              : `Target: ${payload.targetNoteName}`}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onShiftOctaveDown}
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
              onClick={onShiftOctaveUp}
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
          targetMidiNotes={foundMidis}
          showTargetHighlights={isSolved || showKeyHighlights}
          activeMidiNotes={activeMidiNotes}
          wrongMidiNotes={wrongMidis}
          showKeyLabels={isSolved}
          showQwertyHints={false}
          onNoteOn={onTriggerNoteOn}
          onNoteOff={onTriggerNoteOff}
        />
      </div>
    );
  }

  return null;
};
