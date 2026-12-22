import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import {
  NoteAttempt,
  Piece,
  PracticeHandFilter,
  PracticeMode,
  PracticeSessionRecord,
  VisualMode,
} from '../types/music';
import type { SustainChangeEvent } from '../midi/midiEventNormalizer';
import {
  assessLearnerReadiness,
  derivePiecePracticeSkillFeedback,
} from '../compositionIntelligence';
import { getOrAnalyzeComposition } from '../compositionIntelligence/storage/analysisStore';
import type {
  CompositionAnalysis,
  PiecePracticeSkillFeedbackReport,
} from '../compositionIntelligence/types';
import {
  type ExerciseAttemptSummary,
  type PersistedLearningState,
  resolveFlowCountInMode,
  resolveFlowStartOnFirstCorrectNote,
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
import { getMusicalPosition } from '../engine/timingEngine';
import type { FlowCountInMode } from '../engine/flowStart';
import { midiToNoteName } from '../utils/musicTheory';
import { PracticeLoopRequest, usePracticeSession } from '../hooks/usePracticeSession';
import { CompositionAnalysisPanel } from './CompositionAnalysisPanel';
import { GrandStaffView } from './GrandStaffView';
import { PianoRollView } from './PianoRollView';
import { BeatSheetView } from './BeatSheetView';
import { PianoKeyboard } from './PianoKeyboard';
import { ContinuousPracticeDock } from './ContinuousPracticeDock';
import { PracticeControlDeck } from './practiceWorkspace/PracticeControlDeck';
import { KeyboardRangeToolbar } from './practiceWorkspace/KeyboardRangeToolbar';
import { PracticeCompletionCard } from './practiceWorkspace/PracticeCompletionCard';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface PracticeWorkspaceProps {
  piece: Piece;
  initialMode?: PracticeMode;
  initialHandFilter?: PracticeHandFilter;
  initialVisualMode?: VisualMode;
  initialShowNoteNames?: boolean;
  initialLoopRequest?: PracticeLoopRequest | null;
  hideLibraryLink?: boolean;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (
      midi: number,
      velocity: number,
      source: 'mouse' | 'touch' | 'midi' | 'qwerty',
      eventTimeMs?: number
    ) => void
  ) => void;
  registerSustainConsumer?: (handler: (ev: SustainChangeEvent) => void) => () => void;
  onReleaseSessionPedalAndNotes?: (reason: 'session-end' | 'source-switch') => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onDetailedSessionComplete?: (record: PracticeSessionRecord, attempts: NoteAttempt[]) => void;
  onPieceSkillEvidenceRecorded?: (summary: ExerciseAttemptSummary) => void;
  onOpenLibrary: () => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenReview?: () => void;
  learningState?: PersistedLearningState;
  completedLessonIds?: string[];
  showInstructionalKeyHighlights?: boolean;
  onToggleInstructionalKeyHighlights?: (next: boolean) => void;
  onUpdateFlowStartPreferences?: (patch: {
    flowCountInMode?: FlowCountInMode;
    flowStartOnFirstCorrectNote?: boolean;
  }) => void;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
  showMobileContinuousDock?: boolean;
  onBackToPlan?: () => void;
  onOpenNavigationSettings?: () => void;
}

export const PracticeWorkspace: React.FC<PracticeWorkspaceProps> = ({
  piece,
  initialMode = 'wait',
  initialHandFilter,
  initialVisualMode = 'roll',
  initialShowNoteNames = true,
  initialLoopRequest = null,
  hideLibraryLink = false,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  registerSustainConsumer,
  onReleaseSessionPedalAndNotes,
  onSessionComplete,
  onDetailedSessionComplete,
  onPieceSkillEvidenceRecorded,
  onOpenLibrary,
  onPracticeSkill,
  onOpenLesson,
  onOpenReview,
  learningState,
  completedLessonIds,
  showInstructionalKeyHighlights: showInstructionalKeyHighlightsProp,
  onToggleInstructionalKeyHighlights,
  onUpdateFlowStartPreferences,
  onTransportStateChange,
  showMobileContinuousDock = false,
  onBackToPlan,
  onOpenNavigationSettings,
}) => {
  const defaultHighlightsOn =
    showInstructionalKeyHighlightsProp ??
    resolveShowInstructionalKeyHighlights(learningState?.preferences);
  const initialCountInMode = useMemo(
    () => resolveFlowCountInMode(learningState?.preferences),
    [learningState?.preferences]
  );
  const initialStartOnFirstNote = useMemo(
    () => resolveFlowStartOnFirstCorrectNote(learningState?.preferences),
    [learningState?.preferences]
  );
  const [localHighlightOverride, setLocalHighlightOverride] = useState<boolean | null>(null);
  const effectiveKeyHighlights = localHighlightOverride ?? defaultHighlightsOn;
  const [visualMode, setVisualMode] = useState<VisualMode>(initialVisualMode);
  const [showNoteNames, setShowNoteNames] = useState<boolean>(initialShowNoteNames);
  const [showFingerings, setShowFingerings] = useState<boolean>(true);
  const [showQwerty, setShowQwerty] = useState<boolean>(false);
  const [analysisOpen, setAnalysisOpen] = useState<boolean>(false);
  const [analysisState, setAnalysisState] = useState<{
    pieceId: string;
    analysis: CompositionAnalysis;
    fromCache: boolean;
  } | null>(null);
  const [lastSkillFeedback, setLastSkillFeedback] =
    useState<PiecePracticeSkillFeedbackReport | null>(null);

  const showNoteNamesRef = useRef<boolean>(showNoteNames);
  showNoteNamesRef.current = showNoteNames;
  const activeLoopRangeRef = useRef<[number, number] | null>(null);
  const onDetailedSessionCompleteRef = useRef(onDetailedSessionComplete);
  onDetailedSessionCompleteRef.current = onDetailedSessionComplete;
  const onPieceSkillEvidenceRef = useRef(onPieceSkillEvidenceRecorded);
  onPieceSkillEvidenceRef.current = onPieceSkillEvidenceRecorded;

  const handleStudioDetailedComplete = useCallback(
    (record: PracticeSessionRecord, completedAttempts: NoteAttempt[]) => {
      onDetailedSessionCompleteRef.current?.(record, completedAttempts);
      if (!onPieceSkillEvidenceRef.current) return;
      const result = getOrAnalyzeComposition(piece, {
        sourceKind: piece.category === 'custom' ? undefined : 'clave-score',
      });
      const feedback = derivePiecePracticeSkillFeedback({
        piece,
        analysis: result.analysis,
        record,
        attempts: completedAttempts,
        loopRange: activeLoopRangeRef.current,
        usedVisualKeyLabels: showNoteNamesRef.current,
      });
      setLastSkillFeedback(feedback);
      if (feedback.attemptSummary) {
        onPieceSkillEvidenceRef.current(feedback.attemptSummary);
      }
    },
    [piece]
  );

  useEffect(() => {
    setAnalysisOpen(false);
    setAnalysisState(null);
    setLastSkillFeedback(null);
    setLocalHighlightOverride(null);
  }, [piece.id]);

  useEffect(() => {
    setLocalHighlightOverride(null);
  }, [defaultHighlightsOn]);

  const {
    practiceMode,
    setPracticeMode,
    handFilter,
    setHandFilter,
    tempoBpm,
    setTempoBpm,
    metronomeOn,
    setMetronomeOn,
    muted,
    toggleMute,
    totalMeasures,
    loopEnabled,
    setLoopEnabled,
    loopStart,
    setLoopStart,
    loopEnd,
    setLoopEnd,
    activeLoopRange,
    activateMeasureLoop,
    steps,
    sessionStatus,
    flowPhase,
    flowCountInMode,
    setFlowCountInMode,
    flowStartOnFirstNote,
    setFlowStartOnFirstNote,
    countInState,
    armedTargetStep,
    cancelFlowStart,
    isPlayingFlow,
    toggleFlowPlayback,
    isDemoPlaying,
    toggleDemoPlayback,
    currentStepIdx,
    currentBeat,
    judgments,
    wrongMidiNotes,
    feedbackText,
    feedbackTone,
    streak,
    liveAccuracy,
    completedSummary,
    targetMidiNotes,
    octaveSpan,
    setOctaveSpan,
    setBaseOctave,
    startMidi,
    endMidi,
    resetSession,
    handleJumpToBeat,
  } = usePracticeSession({
    piece,
    initialMode,
    initialHandFilter,
    initialLoopRequest,
    initialCountInMode,
    initialStartOnFirstNote,
    onFlowCountInModeChange: (nextMode) =>
      onUpdateFlowStartPreferences?.({ flowCountInMode: nextMode }),
    onFlowStartOnFirstNoteChange: (enabled) =>
      onUpdateFlowStartPreferences?.({ flowStartOnFirstCorrectNote: enabled }),
    activeMidiNotes,
    registerPracticeNoteHandler,
    registerSustainConsumer,
    onReleaseSessionPedalAndNotes,
    onSessionComplete,
    onDetailedSessionComplete: handleStudioDetailedComplete,
  });

  activeLoopRangeRef.current = activeLoopRange;

  useEffect(() => {
    if (!completedSummary) {
      setLastSkillFeedback(null);
    }
  }, [completedSummary]);

  const flowCanToggle = practiceMode === 'flow' && sessionStatus !== 'idle';
  const flowPrimaryButtonLabel =
    flowPhase === 'running'
      ? 'Pause Flow'
      : flowPhase === 'counting-in'
        ? countInState
          ? `Cancel (${countInState.currentLabel})`
          : 'Cancel Count-in'
        : flowPhase === 'armed'
          ? 'Cancel Arm'
          : flowPhase === 'paused'
            ? 'Resume Flow'
            : flowStartOnFirstNote
              ? 'Arm Flow'
              : 'Start Flow';
  const flowDockLabel =
    flowPhase === 'running'
      ? 'Pause'
      : flowPhase === 'counting-in'
        ? countInState
          ? `Cancel (${countInState.currentLabel})`
          : 'Cancel'
        : flowPhase === 'armed'
          ? 'Armed'
          : flowPhase === 'paused'
            ? 'Resume'
            : flowStartOnFirstNote
              ? 'Arm'
              : 'Start';

  const transportState = useMemo<PracticeTransportState>(
    () => ({
      hasPlayPause: true,
      isPlaying: flowCanToggle
        ? flowPhase === 'running' || flowPhase === 'counting-in' || flowPhase === 'armed'
        : isDemoPlaying,
      playPauseLabel: flowCanToggle ? flowDockLabel : isDemoPlaying ? 'Stop' : 'Listen',
      togglePlayPause: flowCanToggle ? toggleFlowPlayback : toggleDemoPlayback,
      repeat: resetSession,
    }),
    [
      flowCanToggle,
      flowPhase,
      flowDockLabel,
      isDemoPlaying,
      toggleFlowPlayback,
      toggleDemoPlayback,
      resetSession,
    ]
  );

  useEffect(() => {
    if (!onTransportStateChange) return;
    onTransportStateChange(transportState);
  }, [onTransportStateChange, transportState]);

  useEffect(() => {
    return () => {
      onTransportStateChange?.(null);
    };
  }, [onTransportStateChange]);

  const handleToggleAnalysis = () => {
    if (analysisOpen) {
      setAnalysisOpen(false);
      return;
    }
    const result = getOrAnalyzeComposition(piece, {
      sourceKind: piece.category === 'custom' ? undefined : 'clave-score',
    });
    setAnalysisState({
      pieceId: piece.id,
      analysis: result.analysis,
      fromCache: result.fromCache,
    });
    setAnalysisOpen(true);
  };

  const learnerReadiness = useMemo(() => {
    if (!analysisOpen || !analysisState || analysisState.pieceId !== piece.id || !learningState) {
      return null;
    }
    return assessLearnerReadiness(analysisState.analysis, learningState, {
      completedLessonIds,
    });
  }, [analysisOpen, analysisState, piece.id, learningState, completedLessonIds]);

  return (
    <div className="space-y-4">
      {/* Piece Title & Live Telemetry Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {piece.title}
            </h1>
            {!hideLibraryLink && (
              <button
                type="button"
                onClick={onOpenLibrary}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Change study
              </button>
            )}
            <button
              type="button"
              aria-expanded={analysisOpen}
              onClick={handleToggleAnalysis}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              {analysisOpen ? 'Hide difficulty & skills' : 'Analyze difficulty & skills'}
            </button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{piece.composer}</span>
            <span aria-hidden="true">·</span>
            <span>{piece.keySignature}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {piece.timeSignature[0]}/{piece.timeSignature[1]}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{totalMeasures} measures</span>
          </div>
        </div>

        {/* Live Session Metrics (Tabular Numerals) */}
        <div className="flex items-center gap-6 text-sm">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">Accuracy</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {liveAccuracy}%
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">Streak</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {streak}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">Step</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {practiceMode === 'wait'
                ? `${Math.min(currentStepIdx + 1, Math.max(1, steps.length))}/${Math.max(1, steps.length)}`
                : `Bar ${Math.min(totalMeasures, getMusicalPosition(currentBeat, piece.timeSignature).measure)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Opt-in, Dismissible Difficulty & Skill Analysis Panel */}
      {analysisOpen && analysisState && analysisState.pieceId === piece.id && (
        <CompositionAnalysisPanel
          piece={piece}
          analysis={analysisState.analysis}
          learnerReadiness={learnerReadiness}
          learningState={learningState}
          fromCache={analysisState.fromCache}
          showPlayNow={false}
          onClose={() => setAnalysisOpen(false)}
          onPlayNow={() => setAnalysisOpen(false)}
          onPracticePassage={(_targetPiece, startMeasure, endMeasure) => {
            activateMeasureLoop(startMeasure, endMeasure);
            setAnalysisOpen(false);
          }}
          onPracticeSkill={
            onPracticeSkill
              ? (skillId) => {
                  setAnalysisOpen(false);
                  onPracticeSkill(skillId);
                }
              : undefined
          }
          onOpenLesson={
            onOpenLesson
              ? (lessonId) => {
                  setAnalysisOpen(false);
                  onOpenLesson(lessonId);
                }
              : undefined
          }
          onOpenReview={
            onOpenReview
              ? () => {
                  setAnalysisOpen(false);
                  onOpenReview();
                }
              : undefined
          }
        />
      )}

      {/* Pre-task transparency strip: what this mode checks & equivalent inputs */}
      <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white/80 dark:bg-[#131822]/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">What this checks: </span>
          <span>
            {practiceMode === 'flow'
              ? `Pitch accuracy · Onset rhythm timing (±65 ms on-time) · Tempo stability${handFilter === 'both' && piece.notes.some((n) => n.hand === 'right') && piece.notes.some((n) => n.hand === 'left') ? ' · Two-hand coordination' : ''}`
              : 'Pitch accuracy · Note sequence completion (tempo & dynamics unavailable in self-paced Wait Mode)'}
          </span>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {piece.category === 'custom' ? 'User Import' : 'Curated Repertoire'} · USB MIDI, QWERTY, or Touch keys
        </div>
      </div>

      <PracticeControlDeck
        practiceMode={practiceMode}
        onChangePracticeMode={setPracticeMode}
        handFilter={handFilter}
        onChangeHandFilter={setHandFilter}
        sessionStatus={sessionStatus}
        flowPhase={flowPhase}
        isPlayingFlow={isPlayingFlow}
        flowPrimaryButtonLabel={flowPrimaryButtonLabel}
        onToggleFlowPlayback={toggleFlowPlayback}
        isDemoPlaying={isDemoPlaying}
        onToggleDemoPlayback={toggleDemoPlayback}
        onResetSession={resetSession}
        tempoBpm={tempoBpm}
        onChangeTempoBpm={setTempoBpm}
        metronomeOn={metronomeOn}
        onToggleMetronome={() => setMetronomeOn((v) => !v)}
        loopEnabled={loopEnabled}
        onToggleLoop={() => setLoopEnabled((v) => !v)}
        loopStart={loopStart}
        loopEnd={loopEnd}
        totalMeasures={totalMeasures}
        onChangeLoopStart={setLoopStart}
        onChangeLoopEnd={setLoopEnd}
        visualMode={visualMode}
        onChangeVisualMode={setVisualMode}
        muted={muted}
        onToggleMute={toggleMute}
        flowCountInMode={flowCountInMode}
        onChangeFlowCountInMode={setFlowCountInMode}
        flowStartOnFirstNote={flowStartOnFirstNote}
        onToggleFlowStartOnFirstNote={() => setFlowStartOnFirstNote(!flowStartOnFirstNote)}
      />

      {/* Real-Time Feedback Banner (Color + Explicit Text Label) */}
      <div
        role="status"
        aria-live="polite"
        className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-2 ${
          feedbackTone === 'success'
            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
            : feedbackTone === 'warn'
              ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
              : feedbackTone === 'error'
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200'
        }`}
      >
        <span>{feedbackText}</span>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          Target:{' '}
          {!effectiveKeyHighlights
            ? 'Hidden (Key Hints Off)'
            : targetMidiNotes.size > 0
              ? Array.from(targetMidiNotes)
                  .sort((a, b) => a - b)
                  .map((m) => {
                    const override = piece.notes.find(
                      (n) => n.midi === m && n.preferFlats !== undefined
                    )?.preferFlats;
                    return midiToNoteName(m, override ?? piece.sharpsOrFlats < 0);
                  })
                  .join(' + ')
              : '—'}
        </span>
      </div>

      <KeyboardRangeToolbar
        startMidi={startMidi}
        endMidi={endMidi}
        octaveSpan={octaveSpan}
        sustainActive={sustainActive}
        effectiveKeyHighlights={effectiveKeyHighlights}
        showNoteNames={showNoteNames}
        showFingerings={showFingerings}
        showQwerty={showQwerty}
        onShiftOctaveDown={() => setBaseOctave((o) => Math.max(1, o - 1))}
        onShiftOctaveUp={() => setBaseOctave((o) => Math.min(5, o + 1))}
        onChangeOctaveSpan={setOctaveSpan}
        onToggleSustain={() => onSustainToggle(!sustainActive)}
        onToggleKeyHighlights={() => {
          const next = !effectiveKeyHighlights;
          if (onToggleInstructionalKeyHighlights) {
            setLocalHighlightOverride(null);
            onToggleInstructionalKeyHighlights(next);
          } else {
            setLocalHighlightOverride(next);
          }
        }}
        onToggleNoteNames={() => setShowNoteNames((v) => !v)}
        onToggleFingerings={() => setShowFingerings((v) => !v)}
        onToggleQwerty={() => setShowQwerty((v) => !v)}
      />

      {/* Prominent Count-In or Armed Status Overlay directly above notation stage & keyboard */}
      {practiceMode === 'flow' && flowPhase === 'counting-in' && countInState && (
        <div
          role="status"
          aria-live="assertive"
          data-testid="flow-count-in-banner"
          className="rounded-2xl border-2 border-blue-500/80 dark:border-blue-500/70 bg-blue-50/90 dark:bg-blue-950/40 px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-blue-600 text-white flex items-center justify-center font-display font-bold text-3xl tabular-nums shrink-0 shadow-xs">
              {countInState.currentLabel}
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Count-in · Place your hands on the keys
              </div>
              <div className="mt-0.5 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                {countInState.mode === '3s' ? '3-second countdown' : `${piece.timeSignature[0]}/${piece.timeSignature[1]} measure count-in`}
                {' · Beat '}
                {countInState.beatNumber}/{countInState.totalBeats}
                {metronomeOn ? ' · Click active' : ' · Visual only (click off)'}
              </div>
              <div className="mt-2 h-1.5 w-44 sm:w-56 rounded-full bg-blue-200 dark:bg-blue-900 overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-400"
                  style={{ width: `${Math.round(countInState.progress * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={cancelFlowStart}
            data-testid="flow-cancel-count-in"
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Cancel
          </button>
        </div>
      )}

      {practiceMode === 'flow' && flowPhase === 'armed' && (
        <div
          role="status"
          aria-live="polite"
          data-testid="flow-armed-banner"
          className="rounded-2xl border-2 border-amber-500/80 dark:border-amber-500/70 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Play className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Ready — play the first correct note
              </div>
              <div className="mt-0.5 text-xs text-slate-700 dark:text-slate-200">
                {effectiveKeyHighlights && armedTargetStep
                  ? `Play ${armedTargetStep.notes
                      .map((n) =>
                        midiToNoteName(n.midi, n.preferFlats ?? piece.sharpsOrFlats < 0)
                      )
                      .join(' + ')} (Bar ${armedTargetStep.measure}) to start Tempo Flow.`
                  : `Timeline is paused in Bar ${armedTargetStep?.measure ?? 1} until your first correct note (MIDI, QWERTY, or Touch).`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={cancelFlowStart}
            data-testid="flow-cancel-armed"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Cancel Arm
          </button>
        </div>
      )}

      {/* Primary Visual Stage: Sheet Music, Beat Sheet, Falling Notes Waterfall, or Split */}
      {(visualMode === 'staff' || visualMode === 'split') && (
        <GrandStaffView
          piece={piece}
          currentBeat={currentBeat}
          handFilter={handFilter}
          judgments={judgments}
          activeMidiNotes={activeMidiNotes}
          showNoteNames={showNoteNames}
          showFingerings={showFingerings}
          loopRange={activeLoopRange}
        />
      )}

      {visualMode === 'sheet' && (
        <BeatSheetView
          piece={piece}
          currentBeat={currentBeat}
          handFilter={handFilter}
          judgments={judgments}
          onSelectBeat={handleJumpToBeat}
        />
      )}

      {/* Docked Falling Notes + Interactive Piano Keyboard Unit */}
      <div className="flex flex-col">
        {(visualMode === 'roll' || visualMode === 'split') && (
          <PianoRollView
            piece={piece}
            currentBeat={currentBeat}
            startMidi={startMidi}
            endMidi={endMidi}
            handFilter={handFilter}
            judgments={judgments}
            activeMidiNotes={activeMidiNotes}
            showNoteNames={showNoteNames}
            showFingerings={showFingerings}
          />
        )}

        <PianoKeyboard
          startMidi={startMidi}
          endMidi={endMidi}
          targetMidiNotes={targetMidiNotes}
          activeMidiNotes={activeMidiNotes}
          wrongMidiNotes={wrongMidiNotes}
          showKeyLabels={showNoteNames}
          showQwertyHints={showQwerty}
          showTargetHighlights={effectiveKeyHighlights}
          dockedToRoll={visualMode === 'roll' || visualMode === 'split'}
          onNoteOn={onTriggerNoteOn}
          onNoteOff={onTriggerNoteOff}
        />
      </div>

      {completedSummary && (
        <PracticeCompletionCard
          completedSummary={completedSummary}
          lastSkillFeedback={lastSkillFeedback}
          skillEvidenceTitle="Skill evidence update"
          onResetSession={resetSession}
        />
      )}

      {showMobileContinuousDock && onOpenNavigationSettings && (
        <ContinuousPracticeDock
          mode="repertoire"
          canGoPrevious={false}
          onRepeat={resetSession}
          transport={transportState}
          onBackToPlan={onBackToPlan}
          onOpenControls={onOpenNavigationSettings}
        />
      )}
    </div>
  );
};
