import React from 'react';
import { AlertTriangle, CheckCircle2, Info, Play, RotateCcw, Square } from 'lucide-react';
import { PedalingEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { GeneratedExercise, PedalingAnswerPayload } from '../learning/exercise/exerciseTypes';
import type { SustainChangeEvent } from '../midi/midiEventNormalizer';
import { GrandStaffView } from './GrandStaffView';

export type PedalingRunPhase = 'ready' | 'active' | 'disconnected' | 'done';

interface PedalingExerciseViewProps {
  exercise: GeneratedExercise;
  payload: PedalingAnswerPayload;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  activeMidiNotes?: Set<number>;
  completedOutcome?: PedalingEvaluationOutcome | null;
  pedalingPhase?: PedalingRunPhase;
  currentBeat?: number;
  sustainConsumerActive?: boolean;
  midiDeviceConnected?: boolean;
  capturedEvents?: readonly SustainChangeEvent[];
  onStartPedaling?: () => void;
  onFinishPedaling?: () => void;
  onRestartPedaling?: () => void;
}

export const PedalingExerciseView: React.FC<PedalingExerciseViewProps> = ({
  exercise,
  payload,
  sustainActive,
  onSustainToggle,
  activeMidiNotes,
  completedOutcome,
  pedalingPhase = 'ready',
  currentBeat = 0,
  sustainConsumerActive = false,
  midiDeviceConnected = false,
  capturedEvents = [],
  onStartPedaling,
  onFinishPedaling,
  onRestartPedaling,
}) => {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <div className="font-semibold">MIDI CC64 Hardware Tested (Half-Pedal &amp; Foot Technique Not Measured)</div>
          <p className="leading-relaxed opacity-90">{payload.hardwareBoundaryNote}</p>
        </div>
      </div>

      {/* Pedal Input Availability & Active Evaluator Routing Banner */}
      <div
        className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
          pedalingPhase === 'disconnected'
            ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
            : midiDeviceConnected
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-300'
        }`}
      >
        <div className="flex items-start gap-2">
          {pedalingPhase === 'disconnected' || !midiDeviceConnected ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-0.5">
            <div className="font-semibold">
              {pedalingPhase === 'disconnected'
                ? 'MIDI Pedal Disconnected Mid-Exercise'
                : midiDeviceConnected
                  ? 'USB MIDI Device Connected (CC64 Ready)'
                  : 'No Physical MIDI Pedal Detected'}
            </div>
            <p className="opacity-90">
              {pedalingPhase === 'disconnected'
                ? 'Unobserved pedal actions were not graded as a failure. Reconnect your USB MIDI pedal and press Restart Pedal Check.'
                : midiDeviceConnected
                  ? 'Physical CC64 events route directly to the active pedaling evaluator while running.'
                  : 'Connect a USB MIDI keyboard with sustain pedal for hardware CC64 assessment, or use Spacebar / the Damper Pedal control below to test timing cleanly.'}
            </p>
          </div>
        </div>
        <div className="font-mono tabular-nums text-[11px] shrink-0">
          Evaluator: {sustainConsumerActive ? 'Subscribed' : 'Idle'}
        </div>
      </div>

      {exercise.piece && (
        <GrandStaffView
          piece={exercise.piece}
          currentBeat={currentBeat}
          handFilter="both"
          judgments={{}}
          activeMidiNotes={activeMidiNotes}
          showNoteNames
          showFingerings
          loopRange={null}
        />
      )}

      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {payload.progressionLabel}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tempo: <span className="font-mono tabular-nums">{payload.tempoBpm} BPM</span> ·{' '}
              {payload.bars} bars · {payload.timeSignature.join('/')} · Beat{' '}
              <span className="font-mono tabular-nums">
                {Math.min(payload.totalBeats, Math.max(0, currentBeat)).toFixed(1)}/{payload.totalBeats}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pedalingPhase !== 'active' && onStartPedaling && (
              <button
                type="button"
                onClick={onStartPedaling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors min-h-[40px]"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {pedalingPhase === 'done' || pedalingPhase === 'disconnected'
                  ? 'Restart Pedal Check'
                  : 'Start Pedal Check'}
              </button>
            )}
            {pedalingPhase === 'active' && onFinishPedaling && (
              <button
                type="button"
                onClick={onFinishPedaling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors min-h-[40px]"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                Finish & Grade
              </button>
            )}
            {pedalingPhase === 'active' && onRestartPedaling && (
              <button
                type="button"
                onClick={onRestartPedaling}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Cancel
              </button>
            )}
            <button
              type="button"
              aria-pressed={sustainActive}
              onClick={() => onSustainToggle(!sustainActive)}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors min-h-[40px] ${
                sustainActive
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Damper Pedal: {sustainActive ? 'Down' : 'Up'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {payload.sustainWindows.map((win) => {
            const evaluated = completedOutcome?.transitions.find(
              (t) => t.measureIndex === win.measureIndex
            );
            return (
              <div
                key={win.measureIndex}
                className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                  <span>Bar {win.measureIndex + 1}</span>
                  <span className="font-mono">{win.chordSymbol}</span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  {win.measureIndex === 0
                    ? `Catch beat ${win.catchWindowStartBeat.toFixed(1)}–${win.catchWindowEndBeat.toFixed(1)}`
                    : `Lift ${win.releaseWindowStartBeat.toFixed(1)}–${win.releaseWindowEndBeat.toFixed(1)} · Catch ${win.catchWindowStartBeat.toFixed(1)}`}
                </div>
                {evaluated && (
                  <div
                    className={`text-[11px] font-medium ${
                      evaluated.status === 'clean'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {evaluated.status}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {capturedEvents.length > 0 && (
          <div className="pt-2 border-t border-[#E4E7EC] dark:border-[#222938] space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Captured Pedal Transitions ({capturedEvents.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {capturedEvents.slice(-8).map((ev, idx) => (
                <span
                  key={`${ev.eventSeq ?? idx}-${ev.timestampMs}`}
                  className="rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-2 py-0.5 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300"
                >
                  #{ev.eventSeq ?? idx + 1} {ev.state.toUpperCase()} ({ev.source})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
