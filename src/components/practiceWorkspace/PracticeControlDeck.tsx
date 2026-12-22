import React from 'react';
import {
  Headphones,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  PracticeHandFilter,
  PracticeMode,
  SessionLifecycleState,
  VisualMode,
} from '../../types/music';
import type { FlowCountInMode, FlowLifecyclePhase } from '../../engine/flowStart';

export interface PracticeControlDeckProps {
  practiceMode: PracticeMode;
  onChangePracticeMode: (mode: PracticeMode) => void;
  handFilter: PracticeHandFilter;
  onChangeHandFilter: (hand: PracticeHandFilter) => void;
  sessionStatus: SessionLifecycleState;
  flowPhase: FlowLifecyclePhase;
  isPlayingFlow: boolean;
  flowPrimaryButtonLabel: string;
  onToggleFlowPlayback: () => void;
  isDemoPlaying: boolean;
  onToggleDemoPlayback: () => void;
  onResetSession: () => void;
  tempoBpm: number;
  onChangeTempoBpm: (bpm: number) => void;
  metronomeOn: boolean;
  onToggleMetronome: () => void;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  loopStart: number;
  loopEnd: number;
  totalMeasures: number;
  onChangeLoopStart: (bar: number) => void;
  onChangeLoopEnd: (bar: number) => void;
  visualMode: VisualMode;
  onChangeVisualMode: (mode: VisualMode) => void;
  muted: boolean;
  onToggleMute: () => void;
  flowCountInMode: FlowCountInMode;
  onChangeFlowCountInMode: (mode: FlowCountInMode) => void;
  flowStartOnFirstNote: boolean;
  onToggleFlowStartOnFirstNote: () => void;
}

export const PracticeControlDeck: React.FC<PracticeControlDeckProps> = ({
  practiceMode,
  onChangePracticeMode,
  handFilter,
  onChangeHandFilter,
  sessionStatus,
  flowPhase,
  isPlayingFlow,
  flowPrimaryButtonLabel,
  onToggleFlowPlayback,
  isDemoPlaying,
  onToggleDemoPlayback,
  onResetSession,
  tempoBpm,
  onChangeTempoBpm,
  metronomeOn,
  onToggleMetronome,
  loopEnabled,
  onToggleLoop,
  loopStart,
  loopEnd,
  totalMeasures,
  onChangeLoopStart,
  onChangeLoopEnd,
  visualMode,
  onChangeVisualMode,
  muted,
  onToggleMute,
  flowCountInMode,
  onChangeFlowCountInMode,
  flowStartOnFirstNote,
  onToggleFlowStartOnFirstNote,
}) => {
  return (
    <>
      {/* Practice Control Deck */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        {/* Left Controls: Play / Mode / Hand */}
        <div className="flex flex-wrap items-center gap-2">
          {practiceMode === 'flow' && (
            <button
              type="button"
              disabled={sessionStatus === 'idle'}
              onClick={onToggleFlowPlayback}
              data-testid="flow-primary-btn"
              aria-pressed={flowPhase === 'running' || flowPhase === 'counting-in' || flowPhase === 'armed'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                flowPhase === 'counting-in' || flowPhase === 'armed'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isPlayingFlow ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : flowPhase === 'counting-in' || flowPhase === 'armed' ? (
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {flowPrimaryButtonLabel}
            </button>
          )}

          <button
            type="button"
            aria-pressed={isDemoPlaying}
            onClick={onToggleDemoPlayback}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              isDemoPlaying
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
            {isDemoPlaying ? 'Stop Preview' : 'Listen'}
          </button>

          <button
            type="button"
            onClick={onResetSession}
            aria-label="Restart study"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Restart
          </button>

          {/* Practice Mode Segmented Switch */}
          <div
            role="group"
            aria-label="Practice mode"
            className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938]"
          >
            {(['wait', 'flow'] as PracticeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={practiceMode === m}
                onClick={() => onChangePracticeMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  practiceMode === m
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {m === 'wait' ? 'Wait Mode' : 'Tempo Flow'}
              </button>
            ))}
          </div>

          {/* Hand Filter Segmented Switch */}
          <div
            role="group"
            aria-label="Hand filter"
            className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938]"
          >
            {(
              [
                { id: 'both', label: 'Both' },
                { id: 'right', label: 'RH' },
                { id: 'left', label: 'LH' },
              ] as Array<{ id: PracticeHandFilter; label: string }>
            ).map((h) => (
              <button
                key={h.id}
                type="button"
                aria-pressed={handFilter === h.id}
                onClick={() => onChangeHandFilter(h.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  handFilter === h.id
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls: Tempo / Metronome / Visual View / Loop */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Tempo BPM */}
          <div className="flex items-center gap-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 min-h-[40px]">
            <span className="text-xs text-slate-500 dark:text-slate-400">Tempo</span>
            <input
              type="range"
              min={40}
              max={160}
              value={tempoBpm}
              onChange={(e) => onChangeTempoBpm(Number(e.target.value))}
              aria-label="Tempo BPM"
              className="w-20 accent-blue-600"
            />
            <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 w-12 text-right">
              {tempoBpm} BPM
            </span>
          </div>

          <button
            type="button"
            aria-pressed={metronomeOn}
            onClick={onToggleMetronome}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              metronomeOn
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-400'
            }`}
          >
            Click {metronomeOn ? 'On' : 'Off'}
          </button>

          {/* A-B Measure Loop Toggle */}
          <button
            type="button"
            aria-pressed={loopEnabled}
            onClick={onToggleLoop}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              loopEnabled
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-400'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            Loop
          </button>

          {/* Visual Stage Switch */}
          <div
            role="group"
            aria-label="Visual stage mode"
            className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938]"
          >
            {(
              [
                { id: 'roll', label: 'Falling Notes' },
                { id: 'staff', label: 'Sheet Music' },
                { id: 'split', label: 'Split' },
                { id: 'sheet', label: 'Beat Sheet' },
              ] as Array<{ id: VisualMode; label: string }>
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={visualMode === v.id}
                onClick={() => onChangeVisualMode(v.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  visualMode === v.id
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={muted}
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio synth' : 'Mute audio synth'}
            className="p-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tempo Flow Start Ergonomics Row: Count-in & First-Correct-Note Start */}
      {practiceMode === 'flow' && (
        <div
          data-testid="flow-start-controls"
          className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
              Count-in
            </span>
            <div
              role="group"
              aria-label="Tempo Flow count-in"
              className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938]"
            >
              {(
                [
                  { id: 'off', label: 'Off' },
                  { id: '3s', label: '3s' },
                  { id: '1-measure', label: '1 Bar' },
                ] as ReadonlyArray<{ id: FlowCountInMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={flowCountInMode === opt.id}
                  onClick={() => onChangeFlowCountInMode(opt.id)}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    flowCountInMode === opt.id
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {flowStartOnFirstNote && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                (Timed count-in bypassed while 1st-Note Start is on)
              </span>
            )}
          </div>

          <button
            type="button"
            aria-pressed={flowStartOnFirstNote}
            onClick={onToggleFlowStartOnFirstNote}
            data-testid="flow-first-note-toggle"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap min-h-[36px] ${
              flowStartOnFirstNote
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Start on 1st Correct Note: {flowStartOnFirstNote ? 'On' : 'Off'}
          </button>
        </div>
      )}

      {/* Optional Loop Bar Range Selector */}
      {loopEnabled && (
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2.5 flex flex-wrap items-center gap-4 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-200">Measure Loop Range</span>
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            From Bar
            <input
              type="number"
              min={1}
              max={totalMeasures}
              value={loopStart}
              onChange={(e) => onChangeLoopStart(Math.max(1, Math.min(totalMeasures, Number(e.target.value) || 1)))}
              className="w-16 px-2 py-1 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            To Bar
            <input
              type="number"
              min={1}
              max={totalMeasures}
              value={loopEnd}
              onChange={(e) => onChangeLoopEnd(Math.max(1, Math.min(totalMeasures, Number(e.target.value) || totalMeasures)))}
              className="w-16 px-2 py-1 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>
      )}
    </>
  );
};
