import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NoteAttempt,
  NoteJudgment,
  Piece,
  PracticeHandFilter,
  PracticeMode,
  PracticeSessionRecord,
  PracticeSustainTransition,
  SessionLifecycleState,
} from '../types/music';
import type { SustainChangeEvent } from '../midi/midiEventNormalizer';
import {
  buildPracticeSteps,
  canAcceptAttempt,
  computeAccuracyPct,
  evaluateFlowNoteInput,
  evaluateWaitStepInput,
  getSessionResetKey,
  getTotalMeasures,
  isDuplicateNoteOnEvent,
  normalizeLoopRange,
  summarizeSession,
  transitionSessionState,
} from '../engine/practiceEngine';
import {
  createTimeline,
  getBeatAt,
  getBeatRangeForLoop,
  getMetronomeTick,
  getMsPerBeat,
} from '../engine/timingEngine';
import { resolveInputTimeMs } from '../engine/inputTime';
import {
  FlowCountInMode,
  evaluateArmedFirstNote,
  findArmedTargetStep,
  transitionFlowPhase,
} from '../engine/flowStart';
import {
  computeTargetMidiNotes,
  fitKeyboardWindowToTargets,
  getInitialSessionFeedback,
  resolveInitialKeyboardWindow,
  shouldResetWaitChordHold,
} from '../engine/practiceSessionHelpers';
import {
  PracticeFeedbackUpdate,
  dispatchAccompanimentPlayback,
  formatFlowArmedMissFeedback,
  formatFlowArmedStartFeedback,
  formatFlowRunningHitFeedback,
  formatFlowRunningMissFeedback,
  formatWaitAlreadySatisfiedFeedback,
  formatWaitIncompleteChordFeedback,
  formatWaitMatchFeedback,
  formatWaitMissFeedback,
} from '../engine/practiceSessionEvaluation';
import { usePracticePlayback } from './usePracticePlayback';
import { getActiveNotesSnapshot, subscribeActiveNotes } from '../midi/activeNotesStore';
import { pianoSynth } from '../audio/pianoSynth';

export interface PracticeLoopRequest {
  pieceId?: string;
  startMeasure: number;
  endMeasure: number;
  requestKey: number;
}

export interface UsePracticeSessionParams {
  piece: Piece;
  initialMode?: PracticeMode;
  initialHandFilter?: PracticeHandFilter;
  initialLoopRequest?: PracticeLoopRequest | null;
  initialCountInMode?: FlowCountInMode;
  initialStartOnFirstNote?: boolean;
  onFlowCountInModeChange?: (mode: FlowCountInMode) => void;
  onFlowStartOnFirstNoteChange?: (enabled: boolean) => void;
  activeMidiNotes?: Set<number>;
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
}

export function usePracticeSession({
  piece,
  initialMode = 'wait',
  initialHandFilter,
  initialLoopRequest,
  initialCountInMode,
  initialStartOnFirstNote = false,
  onFlowCountInModeChange,
  onFlowStartOnFirstNoteChange,
  activeMidiNotes,
  registerPracticeNoteHandler,
  registerSustainConsumer,
  onReleaseSessionPedalAndNotes,
  onSessionComplete,
  onDetailedSessionComplete,
}: UsePracticeSessionParams) {
  const resolvedDefaultHand: PracticeHandFilter = initialHandFilter ?? piece.defaultHand ?? 'both';
  const [practiceMode, setPracticeMode] = useState<PracticeMode>(initialMode);
  const [handFilter, setHandFilter] = useState<PracticeHandFilter>(resolvedDefaultHand);
  const [tempoBpm, setTempoBpm] = useState<number>(piece.defaultTempo);
  const [metronomeOn, setMetronomeOn] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  // Responsive keyboard window (defaults narrower on phones so touch targets stay roomy)
  const initialWindow = useMemo(
    () =>
      resolveInitialKeyboardWindow(
        typeof window === 'undefined' ? undefined : window.innerWidth
      ),
    []
  );
  const [octaveSpan, setOctaveSpan] = useState<2 | 3 | 4>(initialWindow.octaveSpan);
  const [baseOctave, setBaseOctave] = useState<number>(initialWindow.baseOctave);

  // A-B Measure Loop
  const totalMeasures = useMemo(() => getTotalMeasures(piece), [piece]);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [loopStart, setLoopStart] = useState<number>(1);
  const [loopEnd, setLoopEnd] = useState<number>(totalMeasures);

  const lastAppliedLoopKeyRef = useRef<number | null>(null);

  const activateMeasureLoop = useCallback(
    (startMeasure: number, endMeasure: number) => {
      const clampedStart = Math.max(1, Math.min(totalMeasures, Math.round(startMeasure)));
      const clampedEnd = Math.max(
        clampedStart,
        Math.min(totalMeasures, Math.round(endMeasure))
      );
      setLoopStart(clampedStart);
      setLoopEnd(clampedEnd);
      setLoopEnabled(true);
    },
    [totalMeasures]
  );

  // Reset controls when switching pieces
  useEffect(() => {
    setTempoBpm(piece.defaultTempo);
    setPracticeMode(initialMode);
    setHandFilter(initialHandFilter ?? piece.defaultHand ?? 'both');
    setLoopEnabled(false);
    setLoopStart(1);
    setLoopEnd(totalMeasures);
  }, [piece.id, piece.defaultTempo, piece.defaultHand, totalMeasures, initialMode, initialHandFilter]);

  // Apply explicit one-click passage loop requests after piece-switch reset
  useEffect(() => {
    if (!initialLoopRequest) return;
    if (initialLoopRequest.pieceId && initialLoopRequest.pieceId !== piece.id) return;
    if (lastAppliedLoopKeyRef.current === initialLoopRequest.requestKey) return;
    lastAppliedLoopKeyRef.current = initialLoopRequest.requestKey;
    activateMeasureLoop(initialLoopRequest.startMeasure, initialLoopRequest.endMeasure);
  }, [initialLoopRequest, piece.id, activateMeasureLoop]);

  const activeLoopRange = useMemo<[number, number] | null>(
    () => normalizeLoopRange(loopEnabled, loopStart, loopEnd, totalMeasures),
    [loopEnabled, loopStart, loopEnd, totalMeasures]
  );

  const steps = useMemo(
    () => buildPracticeSteps(piece, handFilter, activeLoopRange),
    [piece, handFilter, activeLoopRange]
  );

  const sessionConfigKey = useMemo(
    () =>
      getSessionResetKey({
        pieceId: piece.id,
        mode: practiceMode,
        handFilter,
        loopRange: activeLoopRange,
      }),
    [piece.id, practiceMode, handFilter, activeLoopRange]
  );

  // Runtime session state
  const [sessionStatus, setSessionStatus] = useState<SessionLifecycleState>(() =>
    steps.length === 0 ? 'idle' : 'ready'
  );
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0);
  const [judgments, setJudgments] = useState<Record<string, NoteJudgment>>({});
  const [wrongMidiNotes, setWrongMidiNotes] = useState<Set<number>>(new Set());
  const [feedbackText, setFeedbackText] = useState<string>(() =>
    getInitialSessionFeedback({
      lifecycle: steps.length === 0 ? 'idle' : 'ready',
      practiceMode,
      flowStartOnFirstNote: true,
    })
  );
  const [feedbackTone, setFeedbackTone] = useState<'neutral' | 'success' | 'warn' | 'error'>('neutral');
  const [streak, setStreak] = useState<number>(0);
  const [liveAccuracy, setLiveAccuracy] = useState<number>(100);
  const [completedSummary, setCompletedSummary] = useState<PracticeSessionRecord | null>(null);

  // Mutable refs for accurate timing in rAF and MIDI callbacks
  const sessionStatusRef = useRef<SessionLifecycleState>(steps.length === 0 ? 'idle' : 'ready');
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;
  const sessionVersionRef = useRef<number>(0);
  const activeTimersRef = useRef<Set<number>>(new Set());
  const attemptsRef = useRef<NoteAttempt[]>([]);
  const attemptSeqRef = useRef<number>(0);
  const recordedNoteIdsRef = useRef<Set<string>>(new Set());
  const lastNoteOnByMidiRef = useRef<Map<number, number>>(new Map());
  const weakNotesRef = useRef<Record<number, number>>({});
  const maxStreakRef = useRef<number>(0);
  const streakRef = useRef<number>(0);
  const sessionStartTimeRef = useRef<number>(Date.now());
  const satisfiedNoteIdsRef = useRef<Set<string>>(new Set());
  const currentStepIdxRef = useRef<number>(0);
  const currentBeatRef = useRef<number>(0);
  const judgmentsRef = useRef<Record<string, NoteJudgment>>({});
  const activeMidiNotesRef = useRef<Set<number>>(activeMidiNotes ?? getActiveNotesSnapshot());
  const hasExternalActiveMidiRef = useRef<boolean>(activeMidiNotes !== undefined);
  hasExternalActiveMidiRef.current = activeMidiNotes !== undefined;
  const chordPressTimeRef = useRef<Map<string, number>>(new Map());
  const lastStepInputSourceRef = useRef<'mouse' | 'touch' | 'midi' | 'qwerty'>('midi');
  const sustainTransitionsRef = useRef<PracticeSustainTransition[]>([]);
  const onReleaseSessionPedalRef = useRef(onReleaseSessionPedalAndNotes);
  onReleaseSessionPedalRef.current = onReleaseSessionPedalAndNotes;
  const tempoBpmRef = useRef<number>(tempoBpm);
  tempoBpmRef.current = tempoBpm;
  const metronomeOnRef = useRef<boolean>(metronomeOn);
  metronomeOnRef.current = metronomeOn;
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const resetSessionRef = useRef<() => void>(() => {});
  const finishSessionRef = useRef<() => void>(() => {});

  const clearAllTimers = useCallback(() => {
    for (const id of activeTimersRef.current) {
      window.clearTimeout(id);
    }
    activeTimersRef.current.clear();
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const capturedVersion = sessionVersionRef.current;
    const id = window.setTimeout(() => {
      activeTimersRef.current.delete(id);
      if (sessionVersionRef.current !== capturedVersion) return;
      fn();
    }, delayMs);
    activeTimersRef.current.add(id);
  }, []);

  useEffect(() => {
    return () => {
      sessionVersionRef.current += 1;
      clearAllTimers();
      pianoSynth.stopAll();
      onReleaseSessionPedalRef.current?.('source-switch');
    };
  }, [clearAllTimers]);

  const applyFeedback = useCallback((update: PracticeFeedbackUpdate | null) => {
    if (!update) return;
    setFeedbackText(update.text);
    setFeedbackTone(update.tone);
  }, []);

  const {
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
  } = usePracticePlayback({
    piece,
    practiceMode,
    handFilter,
    tempoBpm,
    tempoBpmRef,
    metronomeOnRef,
    mutedRef,
    activeLoopRange,
    steps,
    completedSummaryExists: completedSummary !== null,
    initialCountInMode,
    initialStartOnFirstNote,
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
  });

  const checkIncompleteChordRelease = useCallback(
    (heldNotes: Set<number>) => {
      // In Wait Mode, if a multi-note chord was started via physical keys/multi-touch
      // and keys were released before completing the chord (outside 280ms window), reset cleanly
      if (
        practiceMode === 'wait' &&
        canAcceptAttempt(sessionStatusRef.current) &&
        lastStepInputSourceRef.current !== 'mouse'
      ) {
        const step = stepsRef.current[currentStepIdxRef.current];
        if (
          step &&
          shouldResetWaitChordHold({
            step,
            satisfiedNoteIds: satisfiedNoteIdsRef.current,
            heldNotes,
            chordPressTimes: chordPressTimeRef.current,
            nowMs: Date.now(),
          })
        ) {
          const nextJ = { ...judgmentsRef.current };
          for (const nid of satisfiedNoteIdsRef.current) {
            delete nextJ[nid];
          }
          judgmentsRef.current = nextJ;
          setJudgments(nextJ);
          satisfiedNoteIdsRef.current = new Set();
          chordPressTimeRef.current.clear();
          applyFeedback(formatWaitIncompleteChordFeedback(step, piece.sharpsOrFlats < 0));
        }
      }
    },
    [practiceMode, piece.sharpsOrFlats, applyFeedback]
  );

  useEffect(() => {
    if (activeMidiNotes !== undefined) {
      activeMidiNotesRef.current = activeMidiNotes;
      checkIncompleteChordRelease(activeMidiNotes);
      return;
    }
    activeMidiNotesRef.current = getActiveNotesSnapshot();
    return subscribeActiveNotes(() => {
      const snap = getActiveNotesSnapshot();
      activeMidiNotesRef.current = snap;
      checkIncompleteChordRelease(snap);
    });
  }, [activeMidiNotes, steps, checkIncompleteChordRelease]);

  const resetSession = useCallback(() => {
    sessionVersionRef.current += 1;
    clearAllTimers();
    pianoSynth.stopAll();

    const currentSteps = stepsRef.current;
    const nextLifecycle: SessionLifecycleState = currentSteps.length === 0 ? 'idle' : 'ready';
    sessionStatusRef.current = nextLifecycle;
    setSessionStatus(nextLifecycle);

    const firstBeat = currentSteps[0]?.startBeat ?? 0;
    resetPlayback(firstBeat, practiceMode === 'flow' && nextLifecycle !== 'idle');
    setCurrentStepIdx(0);
    currentStepIdxRef.current = 0;
    setCurrentBeat(firstBeat);
    currentBeatRef.current = firstBeat;
    setJudgments({});
    judgmentsRef.current = {};
    setWrongMidiNotes(new Set());
    satisfiedNoteIdsRef.current = new Set();
    chordPressTimeRef.current.clear();
    attemptsRef.current = [];
    attemptSeqRef.current = 0;
    recordedNoteIdsRef.current.clear();
    lastNoteOnByMidiRef.current.clear();
    weakNotesRef.current = {};
    sustainTransitionsRef.current = [];
    streakRef.current = 0;
    maxStreakRef.current = 0;
    setStreak(0);
    setLiveAccuracy(100);
    setCompletedSummary(null);
    setFeedbackText(
      getInitialSessionFeedback({
        lifecycle: nextLifecycle,
        practiceMode,
        flowStartOnFirstNote: flowStartOnFirstNoteRef.current,
      })
    );
    setFeedbackTone('neutral');
  }, [clearAllTimers, practiceMode, resetPlayback, flowStartOnFirstNoteRef]);

  useEffect(() => {
    resetSession();
  }, [sessionConfigKey, resetSession]);

  const finishSession = useCallback(() => {
    if (!canAcceptAttempt(sessionStatusRef.current)) return;
    const nextState = transitionSessionState(sessionStatusRef.current, 'COMPLETE');
    sessionStatusRef.current = nextState;
    setSessionStatus(nextState);
    completePlayback();
    const durationSec = (Date.now() - sessionStartTimeRef.current) / 1000;
    const capturedSustain = [...sustainTransitionsRef.current];
    const summary = summarizeSession({
      piece,
      mode: practiceMode,
      handFilter,
      tempoBpm,
      attempts: attemptsRef.current,
      maxStreak: maxStreakRef.current,
      durationSec,
      weakNotes: { ...weakNotesRef.current },
      loopRange: activeLoopRange,
      sustainTransitions: capturedSustain,
    });
    const completedAttempts = [...attemptsRef.current];
    setCompletedSummary(summary);
    setFeedbackText(`Completed · ${summary.accuracyPct}% accuracy · ${summary.maxStreak} note streak`);
    setFeedbackTone('success');
    onReleaseSessionPedalRef.current?.('session-end');
    onSessionComplete(summary);
    onDetailedSessionComplete?.(summary, completedAttempts);
  }, [piece, practiceMode, handFilter, tempoBpm, activeLoopRange, onSessionComplete, onDetailedSessionComplete, completePlayback]);

  resetSessionRef.current = resetSession;
  finishSessionRef.current = finishSession;

  // Evaluate incoming note in Wait Mode or Tempo Flow Mode
  const evaluatePlayedNote = useCallback(
    (
      midi: number,
      source: 'mouse' | 'touch' | 'midi' | 'qwerty' = 'midi',
      eventTimeMs?: number,
      velocity?: number
    ) => {
      if (isDemoPlaying) return;
      if (!canAcceptAttempt(sessionStatusRef.current) || completedSummary) return;

      const now = Date.now();
      const inputNowMs =
        typeof performance !== 'undefined'
          ? resolveInputTimeMs(eventTimeMs, performance.now())
          : now;
      if (isDuplicateNoteOnEvent(lastNoteOnByMidiRef.current, midi, inputNowMs)) {
        return;
      }
      lastNoteOnByMidiRef.current.set(midi, inputNowMs);

      if (practiceMode === 'wait' && sessionStatusRef.current === 'ready') {
        const nextState = transitionSessionState(sessionStatusRef.current, 'START');
        sessionStatusRef.current = nextState;
        setSessionStatus(nextState);
        sessionStartTimeRef.current = now;
      }

      if (practiceMode === 'wait') {
        const currentSteps = stepsRef.current;
        const step = currentSteps[currentStepIdxRef.current];
        if (!step) return;
        lastStepInputSourceRef.current = source;

        const result = evaluateWaitStepInput({
          step,
          playedMidi: midi,
          activeHeldMidis: hasExternalActiveMidiRef.current
            ? activeMidiNotesRef.current
            : getActiveNotesSnapshot(),
          satisfiedNoteIds: satisfiedNoteIdsRef.current,
          recordedNoteIds: recordedNoteIdsRef.current,
          timestampMs: now,
          attemptSeq: ++attemptSeqRef.current,
          velocity,
          inputSource: source,
        });

        if (result.outcome === 'already_satisfied') {
          applyFeedback(
            formatWaitAlreadySatisfiedFeedback({
              step,
              satisfiedNoteIds: satisfiedNoteIdsRef.current,
              playedMidi: midi,
              preferFlats: piece.sharpsOrFlats < 0,
            })
          );
          return;
        }

        if (result.outcome === 'matched') {
          for (const note of result.newlySatisfiedNotes) {
            satisfiedNoteIdsRef.current.add(note.id);
            chordPressTimeRef.current.set(note.id, now);
          }

          if (result.newAttempts.length > 0) {
            for (const att of result.newAttempts) {
              recordedNoteIdsRef.current.add(att.noteId);
              attemptsRef.current.push(att);
            }
            setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
          }

          const nextJudgments = { ...judgmentsRef.current };
          for (const nid of satisfiedNoteIdsRef.current) {
            nextJudgments[nid] = 'perfect';
          }
          judgmentsRef.current = nextJudgments;
          setJudgments(nextJudgments);

          if (result.streakDelta > 0) {
            streakRef.current += result.streakDelta;
            if (streakRef.current > maxStreakRef.current) {
              maxStreakRef.current = streakRef.current;
            }
            setStreak(streakRef.current);
          }

          if (result.stepCompleted) {
            if (handFilter !== 'both') {
              const { minBeat, maxBeat } = getBeatRangeForLoop(
                piece.timeSignature,
                piece.totalBeats,
                activeLoopRange
              );
              const nextBeatBound = Math.min(
                maxBeat,
                currentSteps[currentStepIdxRef.current + 1]?.startBeat ?? maxBeat
              );
              dispatchAccompanimentPlayback({
                notes: piece.notes,
                handFilter,
                minBeat,
                maxBeat,
                startBeatFloor: step.startBeat - 0.01,
                maxStartBeat: nextBeatBound - 0.01,
                startBeatCeilingInclusive: false,
                alreadyPlayedIds: autoPlayedNotesRef.current,
                velocity: 58,
                msPerBeat: 500,
                durationCapMs: 900,
                noteOn: (m, vel) => pianoSynth.noteOn(m, vel),
                noteOff: (m) => pianoSynth.noteOff(m),
                scheduleTimeout,
              });
            }

            const nextIdx = currentStepIdxRef.current + 1;
            const isFinalStep = nextIdx >= currentSteps.length;
            applyFeedback(
              formatWaitMatchFeedback({
                step,
                satisfiedNoteIds: satisfiedNoteIdsRef.current,
                playedMidi: midi,
                source,
                stepCompleted: true,
                isFinalStep,
                preferFlats: piece.sharpsOrFlats < 0,
              })
            );
            if (isFinalStep) {
              finishSession();
            } else {
              currentStepIdxRef.current = nextIdx;
              setCurrentStepIdx(nextIdx);
              const nextBeat = currentSteps[nextIdx].startBeat;
              currentBeatRef.current = nextBeat;
              setCurrentBeat(nextBeat);
              satisfiedNoteIdsRef.current = new Set();
              chordPressTimeRef.current.clear();
            }
          } else {
            applyFeedback(
              formatWaitMatchFeedback({
                step,
                satisfiedNoteIds: satisfiedNoteIdsRef.current,
                playedMidi: midi,
                source,
                stepCompleted: false,
                isFinalStep: false,
                preferFlats: piece.sharpsOrFlats < 0,
              })
            );
          }
        } else {
          if (result.targetNote) {
            weakNotesRef.current[result.targetNote.midi] =
              (weakNotesRef.current[result.targetNote.midi] || 0) + 1;
            applyFeedback(
              formatWaitMissFeedback({
                playedMidi: midi,
                targetNote: result.targetNote,
                preferFlats: piece.sharpsOrFlats < 0,
              })
            );
          }
          if (result.newAttempts.length > 0) {
            attemptsRef.current.push(...result.newAttempts);
            setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
          }
          streakRef.current = 0;
          setStreak(0);
          setWrongMidiNotes((prev) => new Set(prev).add(midi));
          scheduleTimeout(() => {
            setWrongMidiNotes((prev) => {
              const next = new Set(prev);
              next.delete(midi);
              return next;
            });
          }, 320);
        }
        return;
      }

      // Tempo Flow Mode evaluation
      if (flowPhaseRef.current === 'counting-in') {
        return;
      }

      const { minBeat, maxBeat } = getBeatRangeForLoop(
        piece.timeSignature,
        piece.totalBeats,
        activeLoopRange
      );

      if (flowPhaseRef.current === 'armed') {
        const targetStep = findArmedTargetStep({
          steps: stepsRef.current,
          currentBeat: currentBeatRef.current,
          recordedNoteIds: recordedNoteIdsRef.current,
        });
        if (!targetStep && recordedNoteIdsRef.current.size > 0) {
          finishSession();
          return;
        }
        const armedEval = evaluateArmedFirstNote({
          targetStep,
          playedMidi: midi,
          activeHeldMidis: hasExternalActiveMidiRef.current
            ? activeMidiNotesRef.current
            : getActiveNotesSnapshot(),
          recordedNoteIds: recordedNoteIdsRef.current,
          handFilter,
          minBeat,
          maxBeat,
          timestampMs: now,
          velocity,
          inputSource: source,
        });

        if (!armedEval.matched || armedEval.triggerBeat === null) {
          applyFeedback(
            formatFlowArmedMissFeedback({
              playedMidi: midi,
              expectedNote: armedEval.expectedNote,
              preferFlats: piece.sharpsOrFlats < 0,
            })
          );
          setWrongMidiNotes((prev) => new Set(prev).add(midi));
          scheduleTimeout(() => {
            setWrongMidiNotes((prev) => {
              const next = new Set(prev);
              next.delete(midi);
              return next;
            });
          }, 260);
          return;
        }

        if (sessionStatusRef.current === 'ready') {
          const nextState = transitionSessionState(sessionStatusRef.current, 'START');
          sessionStatusRef.current = nextState;
          setSessionStatus(nextState);
          sessionStartTimeRef.current = now;
        }

        const inputTimeMs = inputNowMs;
        const triggerBeat = armedEval.triggerBeat;
        flowTimelineRef.current = createTimeline(triggerBeat, tempoBpmRef.current, true, inputTimeMs);
        currentBeatRef.current = triggerBeat;
        setCurrentBeat(triggerBeat);
        lastMetronomeTickRef.current = getMetronomeTick(triggerBeat, piece.timeSignature).tickIndex;

        const nextJ = { ...judgmentsRef.current };
        for (const note of armedEval.matchedNotes) {
          recordedNoteIdsRef.current.add(note.id);
          nextJ[note.id] = 'perfect';
        }
        judgmentsRef.current = nextJ;
        setJudgments(nextJ);

        if (armedEval.newAttempts.length > 0) {
          attemptsRef.current.push(...armedEval.newAttempts);
          setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
          streakRef.current += armedEval.newAttempts.length;
          if (streakRef.current > maxStreakRef.current) {
            maxStreakRef.current = streakRef.current;
          }
          setStreak(streakRef.current);
        }

        if (handFilter !== 'both') {
          dispatchAccompanimentPlayback({
            notes: piece.notes,
            handFilter,
            minBeat,
            maxBeat,
            maxStartBeat: triggerBeat + 0.001,
            alreadyPlayedIds: autoPlayedNotesRef.current,
            velocity: 56,
            msPerBeat: getMsPerBeat(tempoBpmRef.current),
            durationCapMs: 1200,
            noteOn: (m, vel) => pianoSynth.noteOn(m, vel),
            noteOff: (m) => pianoSynth.noteOff(m),
            scheduleTimeout,
          });
        }

        updateFlowPhase(
          transitionFlowPhase(flowPhaseRef.current, 'FIRST_CORRECT_NOTE', {
            countInMode: flowCountInModeRef.current,
            startOnFirstCorrectNote: flowStartOnFirstNoteRef.current,
          })
        );
        applyFeedback(
          formatFlowArmedStartFeedback({
            matchedNotes: armedEval.matchedNotes,
            preferFlats: piece.sharpsOrFlats < 0,
          })
        );
        return;
      }

      if (flowPhaseRef.current !== 'running') return;
      if (sessionStatusRef.current === 'ready') {
        const nextState = transitionSessionState(sessionStatusRef.current, 'START');
        sessionStatusRef.current = nextState;
        setSessionStatus(nextState);
        sessionStartTimeRef.current = now;
      }

      const inputTimeMs = inputNowMs;
      const exactBeat = flowTimelineRef.current.running
        ? getBeatAt(flowTimelineRef.current, inputTimeMs)
        : currentBeatRef.current;

      const flowResult = evaluateFlowNoteInput({
        notes: piece.notes,
        handFilter,
        minBeat,
        maxBeat,
        judgments: judgmentsRef.current,
        recordedNoteIds: recordedNoteIdsRef.current,
        playedMidi: midi,
        nowBeat: exactBeat,
        tempoBpm: flowTimelineRef.current.tempoBpm,
        timestampMs: now,
        attemptSeq: ++attemptSeqRef.current,
        velocity,
        inputSource: source,
      });

      if (flowResult.outcome === 'hit' && flowResult.targetNote) {
        const target = flowResult.targetNote;
        recordedNoteIdsRef.current.add(target.id);
        const nextJ = { ...judgmentsRef.current, [target.id]: flowResult.judgment };
        judgmentsRef.current = nextJ;
        setJudgments(nextJ);

        attemptsRef.current.push(flowResult.attempt);
        setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));

        streakRef.current += 1;
        if (streakRef.current > maxStreakRef.current) maxStreakRef.current = streakRef.current;
        setStreak(streakRef.current);

        applyFeedback(
          formatFlowRunningHitFeedback({
            judgment: flowResult.judgment,
            offsetMs: flowResult.offsetMs,
            playedMidi: midi,
            preferFlats: piece.sharpsOrFlats < 0,
          })
        );
      } else {
        attemptsRef.current.push(flowResult.attempt);
        setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
        streakRef.current = 0;
        setStreak(0);
        applyFeedback(
          formatFlowRunningMissFeedback({
            playedMidi: midi,
            expectedMidi: flowResult.attempt.expectedMidi,
            preferFlats: piece.sharpsOrFlats < 0,
          })
        );
        setWrongMidiNotes((prev) => new Set(prev).add(midi));
        scheduleTimeout(() => {
          setWrongMidiNotes((prev) => {
            const next = new Set(prev);
            next.delete(midi);
            return next;
          });
        }, 260);
      }
    },
    [
      isDemoPlaying,
      completedSummary,
      practiceMode,
      handFilter,
      piece,
      activeLoopRange,
      finishSession,
      scheduleTimeout,
      updateFlowPhase,
      applyFeedback,
      flowPhaseRef,
      flowTimelineRef,
      lastMetronomeTickRef,
      autoPlayedNotesRef,
      flowCountInModeRef,
      flowStartOnFirstNoteRef,
    ]
  );



  // Register handler with root MIDI + QWERTY + Touch pipeline
  useEffect(() => {
    registerPracticeNoteHandler((midi: number, velocity: number, source, eventTimeMs) => {
      evaluatePlayedNote(midi, source, eventTimeMs, velocity);
    });
    return () => {
      registerPracticeNoteHandler(() => {});
    };
  }, [registerPracticeNoteHandler, evaluatePlayedNote]);

  // Subscribe to normalized CC64 + Spacebar + UI sustain events while a repertoire session is active
  useEffect(() => {
    if (!registerSustainConsumer) return;
    if (completedSummary || sessionStatus === 'idle' || sessionStatus === 'completed') return;
    const unregister = registerSustainConsumer((ev) => {
      if (sustainTransitionsRef.current.length >= 200) {
        sustainTransitionsRef.current.shift();
      }
      sustainTransitionsRef.current.push({
        active: ev.active,
        timestampMs: ev.timestampMs,
        source: ev.source,
        value: ev.value,
      });
    });
    return () => {
      unregister();
    };
  }, [registerSustainConsumer, completedSummary, sessionStatus]);



  const armedTargetStep = useMemo(() => {
    if (practiceMode !== 'flow' || flowPhase !== 'armed') return null;
    return findArmedTargetStep({
      steps,
      currentBeat,
      recordedNoteIds: recordedNoteIdsRef.current,
    });
  }, [practiceMode, flowPhase, steps, currentBeat]);

  const targetMidiNotes = useMemo(() => {
    const { minBeat, maxBeat } = getBeatRangeForLoop(
      piece.timeSignature,
      piece.totalBeats,
      activeLoopRange
    );
    return computeTargetMidiNotes({
      practiceMode,
      flowPhase,
      steps,
      currentStepIdx,
      satisfiedNoteIds: satisfiedNoteIdsRef.current,
      armedTargetStep,
      notes: piece.notes,
      handFilter,
      minBeat,
      maxBeat,
      currentBeat,
      judgments,
    });
  }, [
    practiceMode,
    flowPhase,
    steps,
    currentStepIdx,
    armedTargetStep,
    piece,
    handFilter,
    activeLoopRange,
    currentBeat,
    judgments,
  ]);

  const startMidi = (baseOctave + 1) * 12;
  const endMidi = Math.min(108, startMidi + octaveSpan * 12);

  // Auto-fit visible keyboard octaves so no target note is stranded off-screen
  useEffect(() => {
    const fit = fitKeyboardWindowToTargets({
      targetMidiNotes,
      baseOctave,
      octaveSpan,
    });
    if (!fit) return;
    if (fit.nextOctaveSpan !== octaveSpan) {
      setOctaveSpan(fit.nextOctaveSpan);
    }
    if (fit.nextBaseOctave !== baseOctave) {
      setBaseOctave(fit.nextBaseOctave);
    }
  }, [targetMidiNotes, baseOctave, octaveSpan]);



  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      pianoSynth.setMuted(next);
      return next;
    });
  }, []);

  return {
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
    baseOctave,
    setBaseOctave,
    startMidi,
    endMidi,
    resetSession,
    handleJumpToBeat,
  };
}
