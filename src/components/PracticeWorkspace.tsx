import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Headphones,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
import { getMusicalPosition } from '../engine/timingEngine';
import { midiToNoteName } from '../utils/musicTheory';
import { PracticeLoopRequest, usePracticeSession } from '../hooks/usePracticeSession';
import { CompositionAnalysisPanel } from './CompositionAnalysisPanel';
import { GrandStaffView } from './GrandStaffView';
import { PianoRollView } from './PianoRollView';
import { BeatSheetView } from './BeatSheetView';
import { PianoKeyboard } from './PianoKeyboard';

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
}) => {
  const defaultHighlightsOn =
    showInstructionalKeyHighlightsProp ??
    resolveShowInstructionalKeyHighlights(learningState?.preferences);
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

      {/* Practice Control Deck */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        {/* Left Controls: Play / Mode / Hand */}
        <div className="flex flex-wrap items-center gap-2">
          {practiceMode === 'flow' && (
            <button
              type="button"
              disabled={sessionStatus === 'idle'}
              onClick={toggleFlowPlayback}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {isPlayingFlow ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlayingFlow ? 'Pause Flow' : 'Start Flow'}
            </button>
          )}

          <button
            type="button"
            aria-pressed={isDemoPlaying}
            onClick={toggleDemoPlayback}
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
            onClick={resetSession}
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
                onClick={() => setPracticeMode(m)}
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
                onClick={() => setHandFilter(h.id)}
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
              onChange={(e) => setTempoBpm(Number(e.target.value))}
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
            onClick={() => setMetronomeOn((v) => !v)}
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
            onClick={() => setLoopEnabled((v) => !v)}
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
                onClick={() => setVisualMode(v.id)}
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
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio synth' : 'Mute audio synth'}
            className="p-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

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
              onChange={(e) => setLoopStart(Math.max(1, Math.min(totalMeasures, Number(e.target.value) || 1)))}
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
              onChange={(e) => setLoopEnd(Math.max(1, Math.min(totalMeasures, Number(e.target.value) || totalMeasures)))}
              className="w-16 px-2 py-1 rounded-md border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>
      )}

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

      {/* Keyboard Range & Ergonomic Touch Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-0.5">
            <button
              type="button"
              onClick={() => setBaseOctave((o) => Math.max(1, o - 1))}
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
              onClick={() => setBaseOctave((o) => Math.min(5, o + 1))}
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
                onClick={() => setOctaveSpan(span)}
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
            onClick={() => onSustainToggle(!sustainActive)}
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
            onClick={() => {
              const next = !effectiveKeyHighlights;
              if (onToggleInstructionalKeyHighlights) {
                setLocalHighlightOverride(null);
                onToggleInstructionalKeyHighlights(next);
              } else {
                setLocalHighlightOverride(next);
              }
            }}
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
            onClick={() => setShowNoteNames((v) => !v)}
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
            onClick={() => setShowFingerings((v) => !v)}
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
            onClick={() => setShowQwerty((v) => !v)}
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

      {/* Completion Summary Card */}
      {completedSummary && (
        <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  Session Saved · {completedSummary.accuracyPct}% Accuracy
                  {completedSummary.performanceReport
                    ? ` · ${completedSummary.performanceReport.progressionLabel}`
                    : ''}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  Perfect: {completedSummary.perfectCount} · Early: {completedSummary.earlyCount} · Late:{' '}
                  {completedSummary.lateCount} · Missed: {completedSummary.missCount} · Streak:{' '}
                  {completedSummary.maxStreak}
                  {completedSummary.sustainEventCount
                    ? ` · Pedal events: ${completedSummary.sustainEventCount}`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={resetSession}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Practice Again
            </button>
          </div>

          {completedSummary.performanceReport && (
            <div className="pt-3 border-t border-emerald-200/80 dark:border-emerald-800/60 space-y-3">
              {completedSummary.performanceReport.summaryObservations.length > 0 && (
                <div className="text-xs text-slate-800 dark:text-slate-200 space-y-1">
                  {completedSummary.performanceReport.summaryObservations.map((obs, idx) => (
                    <p key={idx}>{obs}</p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {completedSummary.performanceReport.dimensions.map((dim) => {
                  const availabilityLabel =
                    dim.availability === 'unavailable'
                      ? 'Unavailable'
                      : dim.availability === 'estimated'
                        ? 'Estimated'
                        : 'Measured';
                  return (
                    <div
                      key={dim.dimension}
                      className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white/90 dark:bg-[#131822]/90 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {dim.label ?? dim.dimension}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {dim.availability === 'unavailable' || dim.score === undefined
                            ? '—'
                            : `${Math.round(dim.score * 100)}%`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {availabilityLabel}
                        {dim.detail ? ` · ${dim.detail}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {lastSkillFeedback && (
            <div className="pt-3 border-t border-emerald-200/80 dark:border-emerald-800/60 space-y-2 text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Skill evidence update
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {lastSkillFeedback.scopeLabel} · {lastSkillFeedback.evaluatedNoteCount} notes
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                {lastSkillFeedback.overallNote}
              </p>
              {lastSkillFeedback.decisions.length > 0 && (
                <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {lastSkillFeedback.decisions.map((d) => (
                    <li key={d.skillId} className="leading-relaxed">
                      <span className="font-medium text-slate-800 dark:text-slate-100">
                        {d.skillTitle}
                      </span>
                      {' · '}
                      <span
                        className={
                          d.accepted
                            ? 'font-medium text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {d.accepted
                          ? d.assistanceMode === 'guided'
                            ? 'Recorded (guided)'
                            : 'Recorded'
                          : 'Not updated'}
                      </span>
                      {' — '}
                      <span>{d.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
