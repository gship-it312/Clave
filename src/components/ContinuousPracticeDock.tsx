import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type { PracticeTransportState } from '../learning/practiceNavigation';

export interface ContinuousPracticeDockProps {
  mode: 'exercise' | 'repertoire';
  canGoPrevious: boolean;
  onPrevious?: () => void;
  onRepeat: () => void;
  transport: PracticeTransportState | null;
  isCompleted?: boolean;
  onNext?: () => void;
  onBackToPlan?: () => void;
  onOpenControls: () => void;
  exercisePositionLabel?: string;
}

export const ContinuousPracticeDock: React.FC<ContinuousPracticeDockProps> = ({
  mode,
  canGoPrevious,
  onPrevious,
  onRepeat,
  transport,
  isCompleted = false,
  onNext,
  onBackToPlan,
  onOpenControls,
  exercisePositionLabel,
}) => {
  const showPlayPause = Boolean(transport?.hasPlayPause && transport.togglePlayPause);
  const nextLabel = isCompleted ? 'Continue' : 'Next';

  return (
    <div
      data-testid="continuous-practice-dock"
      role="region"
      aria-label="Continuous practice controls"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#E4E7EC] dark:border-[#222938] bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md pb-safe shadow-lg"
    >
      <div className="mx-auto max-w-3xl h-14 px-1.5 sm:px-3 flex items-center justify-between gap-1 sm:gap-2">
        {onBackToPlan && (
          <button
            type="button"
            onClick={onBackToPlan}
            aria-label={mode === 'repertoire' ? 'Back to Adaptive Plan & navigation' : 'Back to practice plan'}
            className="md:hidden flex-1 max-w-[68px] sm:max-w-none sm:flex-initial flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3 min-h-[44px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[10px] sm:text-xs font-medium leading-none">
              {mode === 'repertoire' ? 'Plan' : 'Plan'}
            </span>
          </button>
        )}

        {mode === 'exercise' && (
          <button
            type="button"
            disabled={!canGoPrevious}
            onClick={onPrevious}
            aria-label="Previous exercise"
            data-testid="dock-prev-btn"
            className="flex-1 sm:flex-initial flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3.5 min-h-[44px] border border-transparent sm:border-[#E4E7EC] sm:dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-[10px] sm:text-xs font-medium leading-none">Prev</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRepeat}
          aria-label={mode === 'repertoire' ? 'Restart piece' : 'Repeat exercise'}
          data-testid="dock-repeat-btn"
          className="flex-1 sm:flex-initial flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3.5 min-h-[44px] border border-transparent sm:border-[#E4E7EC] sm:dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="text-[10px] sm:text-xs font-medium leading-none">
            {mode === 'repertoire' ? 'Restart' : 'Repeat'}
          </span>
        </button>

        {showPlayPause && transport && (
          <button
            type="button"
            onClick={transport.togglePlayPause}
            aria-label={transport.playPauseLabel}
            aria-pressed={transport.isPlaying}
            data-testid="dock-play-pause-btn"
            className={`flex-1 sm:flex-initial flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3.5 min-h-[44px] border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              transport.isPlaying
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-transparent sm:border-[#E4E7EC] sm:dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {transport.isPlaying ? (
              <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span className="text-[10px] sm:text-xs font-medium leading-none">
              {transport.playPauseLabel}
            </span>
          </button>
        )}

        {mode === 'exercise' && onNext && (
          <button
            type="button"
            onClick={onNext}
            aria-label={isCompleted ? 'Continue to next exercise' : 'Next exercise'}
            data-testid="dock-next-btn"
            className={`flex-[1.25] sm:flex-initial flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-2 sm:px-4 min-h-[44px] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              isCompleted
                ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-xs'
                : 'border border-[#E4E7EC] dark:border-[#222938] bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
            }`}
          >
            {isCompleted ? (
              <Check className="w-4 h-4 shrink-0 sm:hidden" aria-hidden="true" />
            ) : null}
            <span className="text-[10px] sm:text-xs font-semibold leading-none">{nextLabel}</span>
            <ArrowRight className="hidden sm:inline w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        )}

        {exercisePositionLabel && (
          <span className="hidden sm:inline-flex items-center px-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {exercisePositionLabel}
          </span>
        )}

        <button
          type="button"
          onClick={onOpenControls}
          aria-label="Practice layout and shortcut settings"
          data-testid="dock-controls-btn"
          className="flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-2 sm:px-3 min-h-[44px] min-w-[44px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline text-xs font-medium leading-none">Controls</span>
        </button>
      </div>
    </div>
  );
};
