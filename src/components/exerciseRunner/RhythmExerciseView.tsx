import React from 'react';
import { CheckCircle2, Pause, Play, Volume2 } from 'lucide-react';
import {
  ExerciseEvaluationOutcome,
  RhythmEvaluationOutcome,
} from '../../learning/exercise/exerciseEvaluator';
import { RhythmAnswerPayload } from '../../learning/exercise/exerciseTypes';
import { StructuredRhythmEvent } from '../../learning/exercise/musicalContracts';
import { RhythmNotationView, RhythmSymbolGlyph } from '../RhythmNotationView';

interface RhythmExerciseViewProps {
  payload: RhythmAnswerPayload;
  rhythmEvents: StructuredRhythmEvent[];
  completedOutcome: ExerciseEvaluationOutcome | null;
  showRhythmLabels: boolean;
  onToggleRhythmLabels: () => void;
  showRhythmBeats: boolean;
  onToggleRhythmBeats: () => void;
  rhythmPhase: 'ready' | 'count-in' | 'tapping' | 'paused' | 'done';
  countInRemaining: number;
  activeBeatDisplay: number;
  tapTimestamps: number[];
  rhythmTempo: number;
  onChangeRhythmTempo: (bpm: number) => void;
  metronomeOn: boolean;
  onToggleMetronome: () => void;
  rhythmResult: RhythmEvaluationOutcome | null;
  onSelectChoice: (choiceId: string) => void;
  onPlayPreview: () => void;
  onPauseTap: () => void;
  onStartTap: () => void;
  onFinishTap: () => void;
  onRecordTap: () => void;
}

export const RhythmExerciseView: React.FC<RhythmExerciseViewProps> = ({
  payload,
  rhythmEvents,
  completedOutcome,
  showRhythmLabels,
  onToggleRhythmLabels,
  showRhythmBeats,
  onToggleRhythmBeats,
  rhythmPhase,
  countInRemaining,
  activeBeatDisplay,
  tapTimestamps,
  rhythmTempo,
  onChangeRhythmTempo,
  metronomeOn,
  onToggleMetronome,
  rhythmResult,
  onSelectChoice,
  onPlayPreview,
  onPauseTap,
  onStartTap,
  onFinishTap,
  onRecordTap,
}) => {
  return (
    <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Meter:{' '}
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {payload.timeSignature.join('/')}
            </strong>
            <span aria-hidden="true"> · </span>
            Total beats:{' '}
            <span className="font-mono tabular-nums">{payload.totalBeats}</span>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {payload.identifyVariant !== 'identify-symbol' && (
              <button
                type="button"
                aria-pressed={showRhythmLabels}
                onClick={onToggleRhythmLabels}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors min-h-[36px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  showRhythmLabels
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Note Labels {showRhythmLabels ? 'On' : 'Off'}
              </button>
            )}

            {payload.identifyVariant !== 'count-beats' && (
              <button
                type="button"
                aria-pressed={showRhythmBeats}
                onClick={onToggleRhythmBeats}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors min-h-[36px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  showRhythmBeats
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Beat Counts {showRhythmBeats ? 'On' : 'Off'}
              </button>
            )}
          </div>
        </div>

        {payload.mode === 'identify' &&
        (payload.identifyVariant ?? 'match-pattern') === 'match-pattern' &&
        !completedOutcome?.completed ? (
          <div className="rounded-xl border border-dashed border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-4 py-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Ear-to-Notation Rhythm Matching ({payload.timeSignature.join('/')} time)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Press Hear Pattern to listen, then choose the notation measure that matches the rhythm.
            </p>
          </div>
        ) : (
          <RhythmNotationView
            timeSignature={payload.timeSignature}
            beatsPerMeasure={payload.beatsPerMeasure}
            events={rhythmEvents}
            activeBeat={rhythmPhase === 'tapping' ? activeBeatDisplay : null}
            highlightedEventIndex={payload.highlightedEventIndex}
            missingEventIndex={payload.missingEventIndex}
            isSolved={Boolean(completedOutcome?.completed)}
            showLabels={
              showRhythmLabels &&
              (payload.identifyVariant !== 'identify-symbol' ||
                Boolean(completedOutcome?.completed))
            }
            showBeatCounts={
              showRhythmBeats &&
              (payload.identifyVariant !== 'count-beats' ||
                Boolean(completedOutcome?.completed))
            }
          />
        )}
      </div>

      {payload.mode === 'identify' && payload.choices && (
        <div className="space-y-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {payload.identifyVariant === 'identify-symbol'
                ? 'Select the name of the highlighted symbol:'
                : payload.identifyVariant === 'count-beats'
                  ? 'Select the exact beat count:'
                  : payload.identifyVariant === 'complete-measure'
                    ? 'Select the rhythmic value that completes the measure:'
                    : 'Select the matching rhythm notation:'}
            </span>
            {payload.identifyVariant !== 'identify-symbol' && (
              <button
                type="button"
                onClick={onPlayPreview}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hear Pattern
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {payload.choices.map((c) => {
              const isSolvedCorrect =
                Boolean(completedOutcome?.completed) &&
                c.id === payload.expectedChoiceId;

              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={Boolean(completedOutcome?.completed)}
                  onClick={() => onSelectChoice(c.id)}
                  className={`rounded-xl border px-4 py-3 text-left transition-colors min-h-[52px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    isSolvedCorrect
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 hover:border-blue-600 disabled:opacity-65'
                  }`}
                >
                  {c.events && c.events.length > 0 ? (
                    <div className="space-y-1.5">
                      <RhythmNotationView
                        timeSignature={payload.timeSignature}
                        beatsPerMeasure={payload.beatsPerMeasure}
                        events={c.events}
                        compact
                        ariaLabel={c.label}
                      />
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {c.label}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      {c.symbol && <RhythmSymbolGlyph symbol={c.symbol} />}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold tabular-nums">
                          {c.label}
                        </div>
                        {c.detail && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {c.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {payload.mode === 'tap' && (
        <div className="space-y-4 pt-3 border-t border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={
                  rhythmPhase === 'tapping' || rhythmPhase === 'count-in'
                    ? onPauseTap
                    : onStartTap
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[42px]"
              >
                {rhythmPhase === 'tapping' || rhythmPhase === 'count-in' ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    {rhythmPhase === 'done' ? 'Try Again' : 'Start Count-In & Tap'}
                  </>
                )}
              </button>

              {rhythmPhase === 'tapping' && (
                <button
                  type="button"
                  onClick={onFinishTap}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Check Taps
                </button>
              )}

              <button
                type="button"
                onClick={onPlayPreview}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hear Rhythm
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 min-h-[40px]">
                <span className="text-slate-500 dark:text-slate-400">Tempo</span>
                <input
                  type="range"
                  min={48}
                  max={132}
                  value={rhythmTempo}
                  onChange={(e) => onChangeRhythmTempo(Number(e.target.value))}
                  aria-label="Rhythm tempo BPM"
                  className="w-20 accent-blue-600"
                />
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 w-12 text-right">
                  {rhythmTempo} BPM
                </span>
              </label>

              <button
                type="button"
                aria-pressed={metronomeOn}
                onClick={onToggleMetronome}
                className={`rounded-lg border px-3 py-2 font-medium whitespace-nowrap min-h-[40px] ${
                  metronomeOn
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-400'
                }`}
              >
                Metronome {metronomeOn ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={rhythmPhase !== 'tapping' && rhythmPhase !== 'count-in'}
            onPointerDown={(e) => {
              e.preventDefault();
              onRecordTap();
            }}
            className={`w-full rounded-xl border-2 py-8 px-4 text-center transition-colors min-h-[88px] ${
              rhythmPhase === 'tapping'
                ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 text-slate-900 dark:text-slate-100 active:scale-[0.99]'
                : rhythmPhase === 'count-in'
                  ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20 text-slate-800 dark:text-slate-200'
                  : 'border-dashed border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-500 dark:text-slate-400'
            }`}
          >
            <div className="text-base font-display font-semibold">
              {rhythmPhase === 'count-in'
                ? `Count-in: ${countInRemaining}`
                : rhythmPhase === 'tapping'
                  ? 'Tap Here, Press Spacebar, or Play Any Key'
                  : rhythmPhase === 'done'
                    ? `Recorded ${tapTimestamps.length} taps`
                    : 'Press "Start Count-In & Tap" to begin'}
            </div>
            <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Taps recorded: {tapTimestamps.length}
            </div>
          </button>

          {rhythmResult && (
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                <span>Accuracy: {Math.round(rhythmResult.accuracy * 100)}%</span>
                <span>On Beat: {rhythmResult.perfectCount}</span>
                <span>Early: {rhythmResult.earlyCount}</span>
                <span>Late: {rhythmResult.lateCount}</span>
                <span>Missed: {rhythmResult.missedCount}</span>
                <span>Extra: {rhythmResult.extraTapCount}</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">{rhythmResult.measurementNote}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
