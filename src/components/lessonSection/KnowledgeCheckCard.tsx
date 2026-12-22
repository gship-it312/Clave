import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, HelpCircle, Lock, Volume2 } from 'lucide-react';
import {
  ActiveNoteInputHandler,
  NoteInputSource,
  evaluateLessonKeyboardPick,
} from '../../learning/activeNoteInput';
import type { LessonKnowledgeCheck } from '../../learning/curriculumTypes';
import { midiToNoteName } from '../../utils/musicTheory';
import { PianoKeyboard } from '../PianoKeyboard';
import { EMPTY_SET } from './lessonSectionConstants';

export interface KnowledgeCheckCardProps {
  sectionId: string;
  title: string;
  check: LessonKnowledgeCheck;
  isRequired: boolean;
  alreadyPassed: boolean;
  disabled: boolean;
  isInputListening: boolean;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number, source?: NoteInputSource) => void;
  onSelectAsInputTarget?: () => void;
  onRegisterInputHandler?: (handler: ActiveNoteInputHandler) => () => void;
  onCardKeyboardNoteOn?: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onPassed: () => void;
  showInstructionalKeyHighlights?: boolean;
}

export const KnowledgeCheckCard: React.FC<KnowledgeCheckCardProps> = ({
  sectionId,
  title,
  check,
  isRequired,
  alreadyPassed,
  disabled,
  isInputListening,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerNoteOff,
  onSelectAsInputTarget,
  onRegisterInputHandler,
  onCardKeyboardNoteOn,
  onPassed,
  showInstructionalKeyHighlights = true,
}) => {
  const [selectedOption, setSelectedOption] = useState<string | null>(
    alreadyPassed ? (check.correctOptionId ?? null) : null
  );
  const [pickedMidi, setPickedMidi] = useState<number | null>(
    alreadyPassed ? (check.targetMidi ?? null) : null
  );
  const [status, setStatus] = useState<'idle' | 'correct' | 'incorrect'>(
    alreadyPassed ? 'correct' : 'idle'
  );

  const handleOptionSelect = (optionId: string) => {
    if (disabled) return;
    setSelectedOption(optionId);
    if (optionId === check.correctOptionId) {
      setStatus('correct');
      onPassed();
    } else {
      setStatus('incorrect');
    }
  };

  const processKeyboardPickRef = useRef<(midi: number) => void>(() => {});
  processKeyboardPickRef.current = (midi: number) => {
    if (disabled) return;
    setPickedMidi(midi);
    const outcome = evaluateLessonKeyboardPick({
      midi,
      targetMidi: check.targetMidi,
      acceptAnyOctave: check.acceptAnyOctave,
    });
    if (!outcome.hasTarget) return;
    if (outcome.isMatch) {
      setStatus('correct');
      onPassed();
    } else {
      setStatus('incorrect');
    }
  };

  // Register unified MIDI / QWERTY / virtual-key handler ONLY when accepting keyboard input
  useEffect(() => {
    if (disabled || check.kind !== 'keyboard-pick' || !onRegisterInputHandler) {
      return;
    }
    return onRegisterInputHandler((midi) => {
      processKeyboardPickRef.current(midi);
    });
  }, [disabled, check.kind, onRegisterInputHandler]);

  const handleVirtualKeyboardPick = (
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => {
    if (disabled) return;
    if (onCardKeyboardNoteOn) {
      // Routes through App.dispatchNoteOn -> registered handler -> processKeyboardPickRef ONCE
      onCardKeyboardNoteOn(midi, velocity, source);
      return;
    }
    // Standalone fallback (without LessonsView active-input coordinator)
    onTriggerNoteOn(midi, velocity, source);
    processKeyboardPickRef.current(midi);
  };

  return (
    <section
      className={`rounded-2xl border p-5 space-y-4 ${
        disabled
          ? 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/60 dark:bg-[#131822]/70 opacity-90'
          : isInputListening && check.kind === 'keyboard-pick'
            ? 'border-blue-500/80 dark:border-blue-500/70 bg-white dark:bg-[#131822]'
            : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>FORMATIVE KNOWLEDGE CHECK (NOT MASTERY)</span>
          <span className="text-slate-400 dark:text-slate-500">·</span>
          <span className={isRequired ? 'text-slate-700 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
            {isRequired ? 'Required' : 'Optional extension'}
          </span>
        </div>
        {disabled ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Locked until prerequisites completed
          </span>
        ) : status === 'correct' ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Checked
          </span>
        ) : null}
      </div>

      <div>
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{check.prompt}</p>
      </div>

      {disabled && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200">
          Preview mode: complete the required prerequisite lesson(s) above to unlock this assessed knowledge check.
        </div>
      )}

      {check.audioNotes && check.audioNotes.length > 0 && (
        <button
          type="button"
          onClick={() => onPlayAudio(`${sectionId}-kc-audio`, check.audioNotes!, check.audioAsChord)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] ${
            playingAudioId === `${sectionId}-kc-audio`
              ? 'bg-blue-600 text-white'
              : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          Listen to Question Prompt
        </button>
      )}

      {check.kind !== 'keyboard-pick' && check.options && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {check.options.map((opt) => {
            const isPicked = selectedOption === opt.id;
            const isRight = opt.id === check.correctOptionId;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => handleOptionSelect(opt.id)}
                className={`text-left rounded-xl border px-4 py-3 text-xs font-medium transition-colors min-h-[44px] disabled:opacity-55 disabled:cursor-not-allowed ${
                  isPicked && isRight
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : isPicked && !isRight
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {check.kind === 'keyboard-pick' && !disabled && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {isInputListening
                ? 'Active MIDI, QWERTY, and on-screen keyboard target'
                : 'Tap a key below or route MIDI input here'}
            </span>
            {!isInputListening && onSelectAsInputTarget && (
              <button
                type="button"
                onClick={onSelectAsInputTarget}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30"
              >
                Use MIDI Here
              </button>
            )}
          </div>
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
            <PianoKeyboard
              startMidi={check.startMidi ?? 48}
              endMidi={check.endMidi ?? 72}
              targetMidiNotes={
                status === 'correct' && check.targetMidi !== undefined
                  ? new Set([check.targetMidi])
                  : EMPTY_SET
              }
              showTargetHighlights={status === 'correct' || showInstructionalKeyHighlights}
              activeMidiNotes={activeMidiNotes}
              wrongMidiNotes={
                status === 'incorrect' && pickedMidi !== null ? new Set([pickedMidi]) : EMPTY_SET
              }
              showKeyLabels={false}
              showQwertyHints={false}
              onNoteOn={handleVirtualKeyboardPick}
              onNoteOff={onTriggerNoteOff}
            />
            {pickedMidi !== null && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                You played: <span className="font-mono font-semibold">{midiToNoteName(pickedMidi)}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {!disabled && status === 'correct' && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          {check.explanation}
        </div>
      )}
      {!disabled && status === 'incorrect' && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-xs text-amber-900 dark:text-amber-200">
          Not quite — try another answer and look closely at the key/staff cue above.
        </div>
      )}
    </section>
  );
};
