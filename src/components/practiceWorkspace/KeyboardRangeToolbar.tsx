import React from 'react';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { midiToNoteName } from '../../utils/musicTheory';

export interface KeyboardRangeToolbarProps {
  startMidi: number;
  endMidi: number;
  octaveSpan: 2 | 3 | 4;
  sustainActive: boolean;
  effectiveKeyHighlights: boolean;
  showNoteNames: boolean;
  showFingerings: boolean;
  showQwerty: boolean;
  onShiftOctaveDown: () => void;
  onShiftOctaveUp: () => void;
  onChangeOctaveSpan: (span: 2 | 3 | 4) => void;
  onToggleSustain: () => void;
  onToggleKeyHighlights: () => void;
  onToggleNoteNames: () => void;
  onToggleFingerings: () => void;
  onToggleQwerty: () => void;
}

export const KeyboardRangeToolbar: React.FC<KeyboardRangeToolbarProps> = ({
  startMidi,
  endMidi,
  octaveSpan,
  sustainActive,
  effectiveKeyHighlights,
  showNoteNames,
  showFingerings,
  showQwerty,
  onShiftOctaveDown,
  onShiftOctaveUp,
  onChangeOctaveSpan,
  onToggleSustain,
  onToggleKeyHighlights,
  onToggleNoteNames,
  onToggleFingerings,
  onToggleQwerty,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-0.5">
          <button
            type="button"
            onClick={onShiftOctaveDown}
            aria-label="Shift keyboard down one octave"
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {midiToNoteName(startMidi)}–{midiToNoteName(endMidi)}
          </span>
          <button
            type="button"
            onClick={onShiftOctaveUp}
            aria-label="Shift keyboard up one octave"
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div
          role="group"
          aria-label="Keyboard octave span"
          className="flex items-center p-0.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]"
        >
          {([2, 3, 4] as const).map((span) => (
            <button
              key={span}
              type="button"
              aria-pressed={octaveSpan === span}
              onClick={() => onChangeOctaveSpan(span)}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                octaveSpan === span
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {span} Oct
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={sustainActive}
          onClick={onToggleSustain}
          className={`px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
            sustainActive
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
          }`}
        >
          Sustain {sustainActive ? 'Held' : 'Off'}
        </button>

        <button
          type="button"
          aria-pressed={effectiveKeyHighlights}
          onClick={onToggleKeyHighlights}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
            effectiveKeyHighlights
              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-[#E4E7EC] dark:border-[#222938] text-slate-500'
          }`}
        >
          Key Hints {effectiveKeyHighlights ? 'On' : 'Off'}
        </button>

        <button
          type="button"
          aria-pressed={showNoteNames}
          onClick={onToggleNoteNames}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
            showNoteNames
              ? 'border-slate-400 dark:border-slate-600 bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100'
              : 'border-[#E4E7EC] dark:border-[#222938] text-slate-500'
          }`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          Labels
        </button>

        <button
          type="button"
          aria-pressed={showFingerings}
          onClick={onToggleFingerings}
          className={`px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
            showFingerings
              ? 'border-slate-400 dark:border-slate-600 bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100'
              : 'border-[#E4E7EC] dark:border-[#222938] text-slate-500'
          }`}
        >
          Fingers
        </button>

        <button
          type="button"
          aria-pressed={showQwerty}
          onClick={onToggleQwerty}
          className={`hidden md:inline-flex px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
            showQwerty
              ? 'border-slate-400 dark:border-slate-600 bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100'
              : 'border-[#E4E7EC] dark:border-[#222938] text-slate-500'
          }`}
        >
          QWERTY
        </button>
      </div>
    </div>
  );
};
