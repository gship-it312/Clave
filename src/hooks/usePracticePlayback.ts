import { MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  NoteAttempt,
  NoteJudgment,
  Piece,
  PracticeHandFilter,
  PracticeMode,
  PracticeStep,
  SessionLifecycleState,
} from '../types/music';
import {
  canAcceptAttempt,
  collectMissedFlowNotes,
  computeAccuracyPct,
  transitionSessionState,
} from '../engine/practiceEngine';
import {
  MusicalTimeline,
  createTimeline,
  getBeatAt,
  getBeatRangeForLoop,
  getMetronomeTick,
  getMsPerBeat,
  pauseTimeline,
  seekTimeline,
  setTimelineTempo,
  startOrResumeTimeline,
} from '../engine/timingEngine';
import {
  FlowCountInDisplayState,
  FlowCountInMode,
  FlowLifecyclePhase,
  computeCountInSchedule,
  resolveDefaultFlowCountInMode,
  sampleCountInProgress,
  transitionFlowPhase,
} from '../engine/flowStart';
import { collectDueDemoNotes } from '../engine/practiceSessionHelpers';
import {
  PracticeFeedbackUpdate,
  dispatchAccompanimentPlayback,
  hasFlowSessionProgress,
  resolveFlowToggleFeedback,
} from '../engine/practiceSessionEvaluation';
import { pianoSynth } from '../audio/pianoSynth';

export interface UsePracticePlaybackParams {
  piece: Piece;
  practiceMode: PracticeMode;
  handFilter: PracticeHandFilter;
  tempoBpm: number;
  tempoBpmRef: MutableRefObject<number>;
  metronomeOnRef: MutableRefObject<boolean>;
  mutedRef: MutableRefObject<boolean>;
  activeLoopRange: [number, number] | null;
  steps: PracticeStep[];
  completedSummaryExists: boolean;
  initialCountInMode?: FlowCountInMode;
  initialStartOnFirstNote?: boolean;
  onFlowCountInModeChange?: (mode: FlowCountInMode) => void;
  onFlowStartOnFirstNoteChange?: (enabled: boolean) => void;
  sessionVersionRef: MutableRefObject<number>;
  sessionStatusRef: MutableRefObject<SessionLifecycleState>;
  setSessionStatus: (state: SessionLifecycleState) => void;
  sessionStartTimeRef: MutableRefObject<number>;
  currentStepIdxRef: MutableRefObject<number>;
  setCurrentStepIdx: (idx: number) => void;
  currentBeatRef: MutableRefObject<number>;
  setCurrentBeat: (beat: number) => void;
  judgmentsRef: MutableRefObject<Record<string, NoteJudgment>>;
  setJudgments: (judgments: Record<string, NoteJudgment>) => void;
  recordedNoteIdsRef: MutableRefObject<Set<string>>;
  weakNotesRef: MutableRefObject<Record<number, number>>;
  attemptsRef: MutableRefObject<NoteAttempt[]>;
  streakRef: MutableRefObject<number>;
  setStreak: (streak: number) => void;
  setLiveAccuracy: (accuracy: number) => void;
  satisfiedNoteIdsRef: MutableRefObject<Set<string>>;
  chordPressTimeRef: MutableRefObject<Map<string, number>>;
  applyFeedback: (update: PracticeFeedbackUpdate | null) => void;
  scheduleTimeout: (fn: () => void, delayMs: number) => void;
  resetSessionRef: MutableRefObject<() => void>;
  finishSessionRef: MutableRefObject<() => void>;
}

export function usePracticePlayback({
  piece,
  practiceMode,
  handFilter,
  tempoBpm,
  tempoBpmRef,
  metronomeOnRef,
  mutedRef,
  activeLoopRange,
  steps,
  completedSummaryExists,
  initialCountInMode,
  initialStartOnFirstNote = false,
  onFlowCountInModeChange,
  onFlowStartOnFirstNoteChange,
  sessionVersionRef,
  sessionStatusRef,
  setSessionStatus,
  sessionStartTimeRef,
  currentStepIdxRef,
  setCurrentStepIdx,
  currentBeatRef,
  setCurrentBeat,
  judgmentsRef,
  setJudgments,
  recordedNoteIdsRef,
  weakNotesRef,
  attemptsRef,
  streakRef,
  setStreak,
  setLiveAccuracy,
  satisfiedNoteIdsRef,
  chordPressTimeRef,
  applyFeedback,
  scheduleTimeout,
  resetSessionRef,
  finishSessionRef,
}: UsePracticePlaybackParams) {
  const [flowCountInMode, setFlowCountInModeState] = useState<FlowCountInMode>(
    () => initialCountInMode ?? resolveDefaultFlowCountInMode()
  );
  const [flowStartOnFirstNote, setFlowStartOnFirstNoteState] = useState<boolean>(
    Boolean(initialStartOnFirstNote)
  );
  useEffect(() => {
    if (initialCountInMode !== undefined) {
      setFlowCountInModeState(initialCountInMode);
    }
  }, [initialCountInMode]);
  useEffect(() => {
    setFlowStartOnFirstNoteState(Boolean(initialStartOnFirstNote));
  }, [initialStartOnFirstNote]);

  const [flowPhase, setFlowPhase] = useState<FlowLifecyclePhase>('stopped');
  const [countInState, setCountInState] = useState<FlowCountInDisplayState | null>(null);
  const isPlayingFlow = flowPhase === 'running';
  const [isDemoPlaying, setIsDemoPlaying] = useState<boolean>(false);

  const flowPhaseRef = useRef<FlowLifecyclePhase>('stopped');
  const flowCountInModeRef = useRef<FlowCountInMode>(flowCountInMode);
  flowCountInModeRef.current = flowCountInMode;
  const flowStartOnFirstNoteRef = useRef<boolean>(flowStartOnFirstNote);
  flowStartOnFirstNoteRef.current = flowStartOnFirstNote;
  const countInTokenRef = useRef<number>(0);
  const lastMetronomeTickRef = useRef<number>(-1);
  const autoPlayedNotesRef = useRef<Set<string>>(new Set());
  const flowTimelineRef = useRef<MusicalTimeline>(createTimeline(0, tempoBpm, false, 0));
  const demoTimelineRef = useRef<MusicalTimeline>(createTimeline(0, tempoBpm, false, 0));

  const updateFlowPhase = useCallback((nextPhase: FlowLifecyclePhase) => {
    flowPhaseRef.current = nextPhase;
    setFlowPhase(nextPhase);
  }, []);

  const resetPlayback = useCallback(
    (firstBeat: number) => {
      countInTokenRef.current += 1;
      setCountInState(null);
      updateFlowPhase('stopped');
      setIsDemoPlaying(false);
      lastMetronomeTickRef.current = -1;
      autoPlayedNotesRef.current = new Set();
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;
      flowTimelineRef.current = createTimeline(firstBeat, tempoBpmRef.current, false, nowPerf);
      demoTimelineRef.current = createTimeline(firstBeat, tempoBpmRef.current, false, nowPerf);
    },
    [tempoBpmRef, updateFlowPhase]
  );

  const completePlayback = useCallback(() => {
    countInTokenRef.current += 1;
    setCountInState(null);
    updateFlowPhase(
      transitionFlowPhase(flowPhaseRef.current, 'COMPLETE', {
        countInMode: flowCountInModeRef.current,
        startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
      })
    );
  }, [updateFlowPhase]);

  // Sync tempo changes smoothly onto active timelines without restarting playback
  useEffect(() => {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    flowTimelineRef.current = setTimelineTempo(flowTimelineRef.current, tempoBpm, nowMs);
    demoTimelineRef.current = setTimelineTempo(demoTimelineRef.current, tempoBpm, nowMs);
  }, [tempoBpm]);

  // Pause active playback or cancel count-in/arm cleanly if tab becomes hidden
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      const nowMs = performance.now();
      const hasPausedProgress = hasFlowSessionProgress({
        timeSignature: piece.timeSignature,
        totalBeats: piece.totalBeats,
        activeLoopRange,
        attemptsCount: attemptsRef.current.length,
        beat: currentBeatRef.current,
      });
      if (flowPhaseRef.current === 'counting-in' || flowPhaseRef.current === 'armed') {
        countInTokenRef.current += 1;
        setCountInState(null);
        const nextPhase = transitionFlowPhase(flowPhaseRef.current, 'PAUSE_VISIBILITY', {
          countInMode: flowCountInModeRef.current,
          startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
          hasPausedProgress,
        });
        updateFlowPhase(nextPhase);
        applyFeedback({
          text: 'Flow start paused while tab was hidden · Press Start Flow when ready.',
          tone: 'warn',
        });
      } else if (flowTimelineRef.current.running || flowPhaseRef.current === 'running') {
        flowTimelineRef.current = pauseTimeline(flowTimelineRef.current, nowMs);
        currentBeatRef.current = flowTimelineRef.current.anchorBeat;
        setCurrentBeat(flowTimelineRef.current.anchorBeat);
        updateFlowPhase('paused');
        pianoSynth.stopAll();
        applyFeedback({
          text: 'Flow Mode paused while tab was hidden · Press Resume Flow to continue.',
          tone: 'warn',
        });
      }
      if (demoTimelineRef.current.running) {
        demoTimelineRef.current = pauseTimeline(demoTimelineRef.current, nowMs);
        setIsDemoPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [
    piece.timeSignature,
    piece.totalBeats,
    activeLoopRange,
    attemptsRef,
    currentBeatRef,
    setCurrentBeat,
    updateFlowPhase,
    applyFeedback,
  ]);

  // Monotonic Count-In Loop (keeps playhead and score timing completely paused until complete)
  useEffect(() => {
    if (flowPhase !== 'counting-in' || practiceMode !== 'flow') {
      return;
    }
    if (!canAcceptAttempt(sessionStatusRef.current)) {
      countInTokenRef.current += 1;
      setCountInState(null);
      updateFlowPhase('stopped');
      return;
    }

    const capturedVersion = sessionVersionRef.current;
    const capturedToken = ++countInTokenRef.current;
    const schedule = computeCountInSchedule(
      flowCountInMode,
      piece.timeSignature,
      tempoBpmRef.current
    );

    if (schedule.totalDurationMs <= 0 || schedule.ticks.length === 0) {
      setCountInState(null);
      updateFlowPhase(
        transitionFlowPhase(flowPhaseRef.current, 'COUNT_IN_DONE', {
          countInMode: flowCountInModeRef.current,
          startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
        })
      );
      return;
    }

    const startNow = performance.now();
    let lastFiredTickIdx = -1;
    let lastUiBucket = '';
    let rafId = 0;

    const initialSample = sampleCountInProgress(schedule, 0);
    if (initialSample.displayState) {
      setCountInState(initialSample.displayState);
      lastUiBucket = `${initialSample.displayState.beatNumber}:${Math.floor(initialSample.displayState.remainingMs / 100)}`;
    }

    const tick = (now: number) => {
      if (
        sessionVersionRef.current !== capturedVersion ||
        countInTokenRef.current !== capturedToken ||
        flowPhaseRef.current !== 'counting-in' ||
        !canAcceptAttempt(sessionStatusRef.current)
      ) {
        return;
      }

      const elapsed = Math.max(0, now - startNow);
      for (const t of schedule.ticks) {
        if (t.index > lastFiredTickIdx && elapsed >= t.offsetMs - 0.5) {
          lastFiredTickIdx = t.index;
          const audioReady =
            typeof pianoSynth.isAudioReady === 'function' ? pianoSynth.isAudioReady() : true;
          if (metronomeOnRef.current && !mutedRef.current && audioReady) {
            pianoSynth.playMetronomeClick(t.isDownbeat);
          }
        }
      }

      const sample = sampleCountInProgress(schedule, elapsed);
      if (sample.completed) {
        setCountInState(null);
        updateFlowPhase(
          transitionFlowPhase(flowPhaseRef.current, 'COUNT_IN_DONE', {
            countInMode: flowCountInModeRef.current,
            startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
          })
        );
        return;
      }

      if (sample.displayState) {
        const uiBucket = `${sample.displayState.beatNumber}:${Math.floor(sample.displayState.remainingMs / 100)}`;
        if (uiBucket !== lastUiBucket) {
          lastUiBucket = uiBucket;
          setCountInState(sample.displayState);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      setCountInState(null);
    };
  }, [
    flowPhase,
    practiceMode,
    flowCountInMode,
    piece.id,
    piece.timeSignature,
    sessionVersionRef,
    sessionStatusRef,
    tempoBpmRef,
    metronomeOnRef,
    mutedRef,
    updateFlowPhase,
  ]);

  // Tempo Flow Mode animation loop (monotonic performance.now() anchored timeline)
  useEffect(() => {
    if (!isPlayingFlow || practiceMode !== 'flow') return;
    if (!canAcceptAttempt(sessionStatusRef.current)) return;

    const capturedVersion = sessionVersionRef.current;
    const { minBeat, maxBeat } = getBeatRangeForLoop(
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange
    );

    const startNow = performance.now();
    // If armed first-correct-note start already created a running timeline at exact inputTimeMs,
    // preserve that anchor rather than overwriting it on the React effect flush.
    if (!flowTimelineRef.current.running) {
      flowTimelineRef.current = startOrResumeTimeline(
        seekTimeline(
          setTimelineTempo(flowTimelineRef.current, tempoBpmRef.current, startNow),
          Math.max(minBeat, currentBeatRef.current),
          startNow
        ),
        startNow
      );
    }

    let rafId = 0;
    if (sessionStatusRef.current === 'ready') {
      const nextState = transitionSessionState(sessionStatusRef.current, 'START');
      sessionStatusRef.current = nextState;
      setSessionStatus(nextState);
      sessionStartTimeRef.current = Date.now();
    }

    const tick = (now: number) => {
      if (
        sessionVersionRef.current !== capturedVersion ||
        !canAcceptAttempt(sessionStatusRef.current)
      ) {
        return;
      }
      const nextBeat = getBeatAt(flowTimelineRef.current, now);
      const activeTempo = flowTimelineRef.current.tempoBpm;
      const msPerBeat = getMsPerBeat(activeTempo);
      currentBeatRef.current = nextBeat;
      setCurrentBeat(nextBeat);

      const { tickIndex, isDownbeat } = getMetronomeTick(nextBeat, piece.timeSignature);
      if (
        metronomeOnRef.current &&
        nextBeat >= minBeat - 1e-6 &&
        tickIndex > lastMetronomeTickRef.current
      ) {
        lastMetronomeTickRef.current = tickIndex;
        pianoSynth.playMetronomeClick(isDownbeat);
      }

      if (handFilter !== 'both') {
        dispatchAccompanimentPlayback({
          notes: piece.notes,
          handFilter,
          minBeat,
          maxBeat,
          maxStartBeat: nextBeat,
          alreadyPlayedIds: autoPlayedNotesRef.current,
          velocity: 56,
          msPerBeat,
          durationCapMs: 1200,
          noteOn: (m, vel) => pianoSynth.noteOn(m, vel),
          noteOff: (m) => pianoSynth.noteOff(m),
          scheduleTimeout,
        });
      }

      const { missedNotes, missAttempts } = collectMissedFlowNotes({
        notes: piece.notes,
        handFilter,
        minBeat,
        maxBeat,
        nowBeat: nextBeat,
        tempoBpm: activeTempo,
        judgments: judgmentsRef.current,
        recordedNoteIds: recordedNoteIdsRef.current,
        timestampMs: Date.now(),
      });
      if (missedNotes.length > 0) {
        for (let i = 0; i < missedNotes.length; i++) {
          const n = missedNotes[i];
          judgmentsRef.current[n.id] = 'miss';
          recordedNoteIdsRef.current.add(n.id);
          weakNotesRef.current[n.midi] = (weakNotesRef.current[n.midi] || 0) + 1;
          attemptsRef.current.push(missAttempts[i]);
        }
        streakRef.current = 0;
        setJudgments({ ...judgmentsRef.current });
        setStreak(0);
        setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
      }

      if (nextBeat >= maxBeat + 0.5) {
        flowTimelineRef.current = pauseTimeline(flowTimelineRef.current, now);
        finishSessionRef.current();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (flowTimelineRef.current.running) {
        flowTimelineRef.current = pauseTimeline(flowTimelineRef.current, performance.now());
        currentBeatRef.current = flowTimelineRef.current.anchorBeat;
        setCurrentBeat(flowTimelineRef.current.anchorBeat);
      }
      pianoSynth.stopAll();
    };
  }, [
    isPlayingFlow,
    practiceMode,
    piece,
    handFilter,
    activeLoopRange,
    sessionVersionRef,
    sessionStatusRef,
    setSessionStatus,
    sessionStartTimeRef,
    tempoBpmRef,
    metronomeOnRef,
    currentBeatRef,
    setCurrentBeat,
    judgmentsRef,
    setJudgments,
    recordedNoteIdsRef,
    weakNotesRef,
    attemptsRef,
    streakRef,
    setStreak,
    setLiveAccuracy,
    scheduleTimeout,
    finishSessionRef,
  ]);

  // Listen / Auto-Play Demo Loop (shared timingEngine model)
  useEffect(() => {
    if (!isDemoPlaying) return;
    const capturedVersion = sessionVersionRef.current;
    const { minBeat, maxBeat } = getBeatRangeForLoop(
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange
    );

    const startNow = performance.now();
    demoTimelineRef.current = createTimeline(minBeat, tempoBpmRef.current, true, startNow);
    currentBeatRef.current = minBeat;
    setCurrentBeat(minBeat);
    const triggered = new Set<string>();
    const demoTimers: number[] = [];
    let rafId = 0;

    const tick = (now: number) => {
      if (sessionVersionRef.current !== capturedVersion) return;
      const nextBeat = getBeatAt(demoTimelineRef.current, now);
      const msPerBeat = getMsPerBeat(demoTimelineRef.current.tempoBpm);
      currentBeatRef.current = nextBeat;
      setCurrentBeat(nextBeat);

      const dueDemo = collectDueDemoNotes({
        notes: piece.notes,
        handFilter,
        minBeat,
        maxBeat,
        currentBeat: nextBeat,
        alreadyTriggeredIds: triggered,
      });
      for (const n of dueDemo) {
        triggered.add(n.id);
        pianoSynth.noteOn(n.midi, n.velocity || 86);
        const tid = window.setTimeout(
          () => pianoSynth.noteOff(n.midi),
          Math.min(1800, n.durationBeats * msPerBeat * 0.9)
        );
        demoTimers.push(tid);
      }

      if (nextBeat >= maxBeat + 0.5) {
        demoTimelineRef.current = pauseTimeline(demoTimelineRef.current, now);
        setIsDemoPlaying(false);
        setCurrentBeat(minBeat);
        currentBeatRef.current = minBeat;
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      demoTimers.forEach((id) => window.clearTimeout(id));
      demoTimelineRef.current = pauseTimeline(demoTimelineRef.current, performance.now());
      pianoSynth.stopAll();
    };
  }, [
    isDemoPlaying,
    piece,
    handFilter,
    activeLoopRange,
    sessionVersionRef,
    tempoBpmRef,
    currentBeatRef,
    setCurrentBeat,
  ]);

  const handleJumpToBeat = useCallback(
    (beat: number) => {
      if (!canAcceptAttempt(sessionStatusRef.current)) return;
      countInTokenRef.current += 1;
      setCountInState(null);
      setIsDemoPlaying(false);
      pianoSynth.stopAll();
      const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
      flowTimelineRef.current = pauseTimeline(
        seekTimeline(flowTimelineRef.current, beat, nowMs),
        nowMs
      );
      lastMetronomeTickRef.current = getMetronomeTick(beat, piece.timeSignature).tickIndex - 1;
      currentBeatRef.current = beat;
      setCurrentBeat(beat);
      updateFlowPhase(
        transitionFlowPhase(flowPhaseRef.current, 'SEEK', {
          countInMode: flowCountInModeRef.current,
          startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
          hasPausedProgress: hasFlowSessionProgress({
            timeSignature: piece.timeSignature,
            totalBeats: piece.totalBeats,
            activeLoopRange,
            attemptsCount: attemptsRef.current.length,
            beat,
          }),
        })
      );
      satisfiedNoteIdsRef.current = new Set();
      chordPressTimeRef.current.clear();
      const idx = steps.findIndex((s) => Math.abs(s.startBeat - beat) < 0.05);
      if (idx !== -1) {
        currentStepIdxRef.current = idx;
        setCurrentStepIdx(idx);
      }
    },
    [
      steps,
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange,
      sessionStatusRef,
      currentBeatRef,
      setCurrentBeat,
      attemptsRef,
      satisfiedNoteIdsRef,
      chordPressTimeRef,
      currentStepIdxRef,
      setCurrentStepIdx,
      updateFlowPhase,
    ]
  );

  const setFlowCountInMode = useCallback(
    (nextMode: FlowCountInMode) => {
      countInTokenRef.current += 1;
      setCountInState(null);
      if (flowPhaseRef.current === 'counting-in') {
        updateFlowPhase(
          transitionFlowPhase(flowPhaseRef.current, 'CANCEL', {
            countInMode: nextMode,
            startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
            hasPausedProgress: hasFlowSessionProgress({
              timeSignature: piece.timeSignature,
              totalBeats: piece.totalBeats,
              activeLoopRange,
              attemptsCount: attemptsRef.current.length,
              beat: currentBeatRef.current,
            }),
          })
        );
      }
      flowCountInModeRef.current = nextMode;
      setFlowCountInModeState(nextMode);
      onFlowCountInModeChange?.(nextMode);
    },
    [
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange,
      attemptsRef,
      currentBeatRef,
      onFlowCountInModeChange,
      updateFlowPhase,
    ]
  );

  const setFlowStartOnFirstNote = useCallback(
    (enabled: boolean) => {
      countInTokenRef.current += 1;
      setCountInState(null);
      if (flowPhaseRef.current === 'counting-in' || flowPhaseRef.current === 'armed') {
        updateFlowPhase(
          transitionFlowPhase(flowPhaseRef.current, 'CANCEL', {
            countInMode: flowCountInModeRef.current,
            startOnFirstCorrectNote: enabled,
            hasPausedProgress: hasFlowSessionProgress({
              timeSignature: piece.timeSignature,
              totalBeats: piece.totalBeats,
              activeLoopRange,
              attemptsCount: attemptsRef.current.length,
              beat: currentBeatRef.current,
            }),
          })
        );
      }
      flowStartOnFirstNoteRef.current = enabled;
      setFlowStartOnFirstNoteState(enabled);
      onFlowStartOnFirstNoteChange?.(enabled);
    },
    [
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange,
      attemptsRef,
      currentBeatRef,
      onFlowStartOnFirstNoteChange,
      updateFlowPhase,
    ]
  );

  const cancelFlowStart = useCallback(() => {
    if (flowPhaseRef.current !== 'counting-in' && flowPhaseRef.current !== 'armed') return;
    countInTokenRef.current += 1;
    setCountInState(null);
    const nextPhase = transitionFlowPhase(flowPhaseRef.current, 'CANCEL', {
      countInMode: flowCountInModeRef.current,
      startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
      hasPausedProgress: hasFlowSessionProgress({
        timeSignature: piece.timeSignature,
        totalBeats: piece.totalBeats,
        activeLoopRange,
        attemptsCount: attemptsRef.current.length,
        beat: currentBeatRef.current,
      }),
    });
    updateFlowPhase(nextPhase);
    applyFeedback({
      text: flowStartOnFirstNoteRef.current
        ? 'Flow arm cancelled · Press Arm Flow when ready.'
        : 'Count-in cancelled.',
      tone: 'neutral',
    });
  }, [
    piece.timeSignature,
    piece.totalBeats,
    activeLoopRange,
    attemptsRef,
    currentBeatRef,
    updateFlowPhase,
    applyFeedback,
  ]);

  const toggleFlowPlayback = useCallback(() => {
    pianoSynth.unlock();
    setIsDemoPlaying(false);
    if (practiceMode !== 'flow' || sessionStatusRef.current === 'idle') return;

    const wasCompleted = sessionStatusRef.current === 'completed' || completedSummaryExists;
    if (wasCompleted) {
      resetSessionRef.current();
    }

    const currentPhase = wasCompleted ? 'stopped' : flowPhaseRef.current;
    const hasPausedProgress = hasFlowSessionProgress({
      timeSignature: piece.timeSignature,
      totalBeats: piece.totalBeats,
      activeLoopRange,
      attemptsCount: attemptsRef.current.length,
      beat: currentBeatRef.current,
      reset: wasCompleted,
    });

    const nextPhase = transitionFlowPhase(currentPhase, 'PRESS_PRIMARY', {
      countInMode: flowCountInModeRef.current,
      startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
      hasPausedProgress,
    });

    if (currentPhase === 'counting-in' && nextPhase !== 'counting-in') {
      countInTokenRef.current += 1;
      setCountInState(null);
    }
    applyFeedback(resolveFlowToggleFeedback({ currentPhase, nextPhase }));
    updateFlowPhase(nextPhase);
  }, [
    completedSummaryExists,
    practiceMode,
    piece.timeSignature,
    piece.totalBeats,
    activeLoopRange,
    sessionStatusRef,
    resetSessionRef,
    attemptsRef,
    currentBeatRef,
    updateFlowPhase,
    applyFeedback,
  ]);

  const toggleDemoPlayback = useCallback(() => {
    pianoSynth.unlock();
    countInTokenRef.current += 1;
    setCountInState(null);
    updateFlowPhase(
      transitionFlowPhase(flowPhaseRef.current, 'START_DEMO', {
        countInMode: flowCountInModeRef.current,
        startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
        hasPausedProgress: hasFlowSessionProgress({
          timeSignature: piece.timeSignature,
          totalBeats: piece.totalBeats,
          activeLoopRange,
          attemptsCount: attemptsRef.current.length,
          beat: currentBeatRef.current,
        }),
      })
    );
    setIsDemoPlaying((v) => !v);
  }, [
    piece.timeSignature,
    piece.totalBeats,
    activeLoopRange,
    attemptsRef,
    currentBeatRef,
    updateFlowPhase,
  ]);

  return {
    flowCountInMode,
    flowStartOnFirstNote,
    flowPhase,
    countInState,
    isPlayingFlow,
    isDemoPlaying,
    flowPhaseRef,
    flowCountInModeRef,
    flowStartOnFirstNoteRef,
    flowTimelineRef,
    lastMetronomeTickRef,
    autoPlayedNotesRef,
    updateFlowPhase,
    resetPlayback,
    completePlayback,
    handleJumpToBeat,
    setFlowCountInMode,
    setFlowStartOnFirstNote,
    cancelFlowStart,
    toggleFlowPlayback,
    toggleDemoPlayback,
  };
}
