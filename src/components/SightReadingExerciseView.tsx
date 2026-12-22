import React, { useEffect, useState } from 'react';
import { BookOpen, Compass, Eye, Lock } from 'lucide-react';
import {
  ExerciseEvaluationOutcome,
  SightReadingEvaluationOutcome,
} from '../learning/exercise/exerciseEvaluator';
import { GeneratedExercise, SightReadingAnswerPayload } from '../learning/exercise/exerciseTypes';
import { NoteAttempt, PracticeSessionRecord } from '../types/music';
import { PracticeWorkspace } from './PracticeWorkspace';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface SightReadingExerciseViewProps {
  exercise: GeneratedExercise;
  payload: SightReadingAnswerPayload;
  showKeyHighlights?: boolean;
  onToggleKeyHighlights?: (next: boolean) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (midi: number, velocity: number, source: 'mouse' | 'touch' | 'midi' | 'qwerty') => void
  ) => void;
  completedOutcome: ExerciseEvaluationOutcome | null;
  onDetailedSequenceComplete: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
  onExcerptExposed?: (exercise: GeneratedExercise) => void;
  isFirstAttempt?: boolean;
}

function isSightReadingOutcome(
  outcome: ExerciseEvaluationOutcome | null
): outcome is SightReadingEvaluationOutcome {
  return Boolean(
    outcome &&
      'continuityScore' in outcome &&
      typeof (outcome as SightReadingEvaluationOutcome).continuityScore === 'number'
  );
}

export const SightReadingExerciseView: React.FC<SightReadingExerciseViewProps> = ({
  exercise,
  payload,
  showKeyHighlights = true,
  onToggleKeyHighlights,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  completedOutcome,
  onDetailedSequenceComplete,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  onTransportStateChange,
  onExcerptExposed,
  isFirstAttempt = payload.isFirstAttempt ?? true,
}) => {
  const [revealedForAttempt, setRevealedForAttempt] = useState<boolean>(!payload.hiddenBeforeStart);
  const exposedIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    setRevealedForAttempt(!payload.hiddenBeforeStart);
    exposedIdRef.current = null;
  }, [exercise.id, payload.hiddenBeforeStart]);

  useEffect(() => {
    if (
      revealedForAttempt &&
      exposedIdRef.current !== exercise.id &&
      payload.curriculumStage === 6 &&
      payload.stimulusSourceCategory === 'unfamiliar-repertoire'
    ) {
      exposedIdRef.current = exercise.id;
      onExcerptExposed?.(exercise);
    }
  }, [revealedForAttempt, exercise, payload.curriculumStage, payload.stimulusSourceCategory, onExcerptExposed]);

  if (!exercise.piece) return null;

  const clefLabel =
    payload.clef === 'grand'
      ? 'Grand Staff'
      : payload.clef === 'treble'
        ? 'Treble Clef'
        : 'Bass Clef';
  const handLabel =
    payload.hand === 'both'
      ? 'Both Hands'
      : payload.hand === 'right'
        ? 'Right Hand'
        : 'Left Hand';
  const keyAccidentalCue =
    payload.keyId === 'd-major'
      ? ' (2 sharps: F#, C#)'
      : payload.keyId === 'g-major'
        ? ' (1 sharp: F#)'
        : payload.keyId === 'f-major'
          ? ' (1 flat: Bb)'
          : payload.keyId === 'a-minor'
            ? ' (no sharps or flats)'
            : '';
  const srOutcome = isSightReadingOutcome(completedOutcome) ? completedOutcome : null;

  const isRepertoireTransfer = payload.stimulusSourceCategory === 'unfamiliar-repertoire';
  const isGeneratedFallback = payload.stimulusSourceCategory === 'unfamiliar-generated';
  const rightsBadge =
    payload.repertoireSourceMeta?.rightsStatus === 'verified-public-domain'
      ? 'Verified Public Domain'
      : payload.repertoireSourceMeta?.rightsStatus === 'user-supplied'
        ? 'User-Supplied Score'
        : payload.repertoireSourceMeta?.rightsStatus === 'clave-original-study'
          ? 'Clave Original Study'
          : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Compass className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              {clefLabel} · {handLabel}
            </span>
            {payload.curriculumStageLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-700 dark:text-slate-200 font-medium">
                  {payload.curriculumStageLabel}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {payload.keyLabel}
              {keyAccidentalCue}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{payload.timeSignature.join('/')} Meter</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {payload.bars} {payload.bars === 1 ? 'Bar' : 'Bars'} ({payload.notes.length} notes)
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 dark:text-slate-400">
              Focus: {payload.dimensionLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200">
              Start: {payload.startingNoteName} (Finger {payload.startingFinger})
            </span>

            {completedOutcome?.completed && onNextExercise && (
              <button
                type="button"
                onClick={onNextExercise}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Continue to Next Exercise
              </button>
            )}
          </div>
        </div>

        {/* WP-19D Explicit Source & Protocol Provenance Banner */}
        {(isRepertoireTransfer || isGeneratedFallback) && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
              isRepertoireTransfer
                ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-blue-950 dark:text-blue-100'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {isRepertoireTransfer && payload.repertoireSourceMeta
                  ? `${payload.repertoireSourceMeta.rightsStatus === 'user-supplied' ? 'User Import' : 'Curated Repertoire'} · ${payload.repertoireSourceMeta.sourceTitle}`
                  : 'Synthetic Pattern · Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire)'}
              </span>
              <span className="font-mono text-[11px] opacity-85">
                {isRepertoireTransfer
                  ? payload.unfamiliarityStatus === 'unfamiliarity-not-verified'
                    ? 'Unfamiliarity Not Verified'
                    : isFirstAttempt
                      ? 'Verified Unfamiliar · First Attempt'
                      : 'Repeat Attempt (Retention Only)'
                  : 'Synthetic Pattern Practice'}
              </span>
            </div>

            {isRepertoireTransfer && payload.repertoireSourceMeta && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] opacity-90">
                <span>Composer: {payload.repertoireSourceMeta.composer}</span>
                <span>Bars {payload.repertoireSourceMeta.excerptRangeBars[0]}–{payload.repertoireSourceMeta.excerptRangeBars[1]}</span>
                {rightsBadge && <span>Provenance: {rightsBadge}</span>}
                <span>
                  Novelty:{' '}
                  {payload.unfamiliarityStatus === 'unfamiliarity-not-verified'
                    ? 'Unfamiliarity not verified'
                    : payload.noveltyCheckPassed
                      ? 'Verified unseen'
                      : 'Previously seen'}
                </span>
                {payload.hintsDisabled && (
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" aria-hidden="true" /> Hints Disabled
                  </span>
                )}
              </div>
            )}

            {isGeneratedFallback && payload.unfamiliarContextReason && (
              <div className="text-[11px] opacity-85">
                {payload.unfamiliarContextReason}
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {payload.hintsDisabled
            ? `Strict sight-reading protocol: hints are off, continue smoothly past slips without stopping, and read directly from the staff in ${payload.keyLabel}.`
            : `Prepare before playing: scan the ${clefLabel.toLowerCase()}, ${payload.keyLabel} key signature, and ${payload.timeSignature.join('/')} meter. Note labels start hidden so you read intervals straight from the staff.`}
        </p>

        {completedOutcome && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium space-y-1.5 ${
              completedOutcome.correct
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div>{completedOutcome.feedback}</div>
            {srOutcome && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums opacity-90">
                <span>Pitch: {Math.round(srOutcome.pitchAccuracy * 100)}%</span>
                <span>Rhythm: {Math.round(srOutcome.rhythmAccuracy * 100)}%</span>
                <span>Continuity: {Math.round(srOutcome.continuityScore * 100)}%</span>
                <span>Pauses: {srOutcome.pauseCount}</span>
                <span>Recoveries: {srOutcome.recoveredAfterErrorCount}</span>
              </div>
            )}
            {completedOutcome.dimensionResults && completedOutcome.dimensionResults.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {completedOutcome.dimensionResults.map((dim) => (
                  <span
                    key={dim.dimension}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-mono ${
                      dim.passed
                        ? 'border-emerald-300 dark:border-emerald-800 bg-white/60 dark:bg-black/20'
                        : 'border-amber-300 dark:border-amber-800 bg-white/60 dark:bg-black/20'
                    }`}
                  >
                    {dim.label ?? dim.dimension}: {dim.passed ? 'Pass' : 'Needs Work'}
                    {dim.score !== undefined ? ` (${Math.round(dim.score * 100)}%)` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {!revealedForAttempt ? (
        <div className="rounded-2xl border border-dashed border-blue-300 dark:border-blue-800 bg-white dark:bg-[#131822] p-8 text-center space-y-4">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
            <Eye className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Unrehearsed Score Hidden Before First Attempt
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              To verify true unrehearsed sight-reading transfer, the score remains hidden until you begin.
              Audio preview and hints are disabled during this check.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRevealedForAttempt(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
            Reveal Unrehearsed Excerpt &amp; Begin Attempt
          </button>
        </div>
      ) : (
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
          showInstructionalKeyHighlights={!payload.hintsDisabled && showKeyHighlights}
          onToggleInstructionalKeyHighlights={!payload.hintsDisabled ? onToggleKeyHighlights : undefined}
          onTransportStateChange={onTransportStateChange}
        />
      )}
    </div>
  );
};
