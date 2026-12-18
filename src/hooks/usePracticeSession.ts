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
  collectMissedFlowNotes,
  computeAccuracyPct,
  evaluateFlowNoteInput,
  evaluateWaitStepInput,
  getSessionResetKey,
  getTotalMeasures,
  isDuplicateNoteOnEvent,
  isNoteInPracticeScope,
  normalizeLoopRange,
  summarizeSession,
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
import { resolveInputTimeMs } from '../engine/inputTime';
import { getActiveNotesSnapshot, subscribeActiveNotes } from '../midi/activeNotesStore';
import { describeIntervalError, midiToNoteName } from '../utils/musicTheory';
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
  const [octaveSpan, setOctaveSpan] = useState<2 | 3 | 4>(() => {
    if (typeof window === 'undefined') return 4;
    return window.innerWidth < 640 ? 2 : window.innerWidth < 1024 ? 3 : 4;
  });
  const [baseOctave, setBaseOctave] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 4 : 3
  );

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
  const [isPlayingFlow, setIsPlayingFlow] = useState<boolean>(false);
  const [isDemoPlaying, setIsDemoPlaying] = useState<boolean>(false);
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0);
  const [judgments, setJudgments] = useState<Record<string, NoteJudgment>>({});
  const [wrongMidiNotes, setWrongMidiNotes] = useState<Set<number>>(new Set());
  const [feedbackText, setFeedbackText] = useState<string>('Play the highlighted notes to begin.');
  const [feedbackTone, setFeedbackTone] = useState<'neutral' | 'success' | 'warn' | 'error'>('neutral');
  const [streak, setStreak] = useState<number>(0);
  const [liveAccuracy, setLiveAccuracy] = useState<number>(100);
  const [completedSummary, setCompletedSummary] = useState<PracticeSessionRecord | null>(null);

  // Mutable refs for accurate timing in rAF and MIDI callbacks
  const sessionStatusRef = useRef<SessionLifecycleState>(steps.length === 0 ? 'idle' : 'ready');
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
  const lastMetronomeTickRef = useRef<number>(-1);
  const autoPlayedNotesRef = useRef<Set<string>>(new Set());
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
  const flowTimelineRef = useRef<MusicalTimeline>(createTimeline(0, tempoBpm, false, 0));
  const demoTimelineRef = useRef<MusicalTimeline>(createTimeline(0, tempoBpm, false, 0));
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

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
          step.notes.length > 1 &&
          satisfiedNoteIdsRef.current.size > 0 &&
          satisfiedNoteIdsRef.current.size < step.notes.length
        ) {
          const now = Date.now();
          const stillValid = Array.from(satisfiedNoteIdsRef.current).some((nid) => {
            const noteObj = step.notes.find((n) => n.id === nid);
            if (!noteObj) return false;
            const t = chordPressTimeRef.current.get(nid) || 0;
            return heldNotes.has(noteObj.midi) || now - t <= 280;
          });
          if (!stillValid) {
            const nextJ = { ...judgmentsRef.current };
            for (const nid of satisfiedNoteIdsRef.current) {
              delete nextJ[nid];
            }
            judgmentsRef.current = nextJ;
            setJudgments(nextJ);
            satisfiedNoteIdsRef.current = new Set();
            chordPressTimeRef.current.clear();
            const names = step.notes
              .map((n) => midiToNoteName(n.midi, piece.sharpsOrFlats < 0))
              .join(' + ');
            setFeedbackText(`Press together: ${names}`);
            setFeedbackTone('warn');
          }
        }
      }
    },
    [practiceMode, piece.sharpsOrFlats]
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
    setIsPlayingFlow(false);
    setIsDemoPlaying(false);
    pianoSynth.stopAll();

    const currentSteps = stepsRef.current;
    const nextLifecycle: SessionLifecycleState = currentSteps.length === 0 ? 'idle' : 'ready';
    sessionStatusRef.current = nextLifecycle;
    setSessionStatus(nextLifecycle);

    const firstBeat = currentSteps[0]?.startBeat ?? 0;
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
    lastMetronomeTickRef.current = -1;
    autoPlayedNotesRef.current = new Set();
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : 0;
    flowTimelineRef.current = createTimeline(firstBeat, tempoBpmRef.current, false, nowPerf);
    demoTimelineRef.current = createTimeline(firstBeat, tempoBpmRef.current, false, nowPerf);
    setFeedbackText(
      nextLifecycle === 'idle'
        ? 'No notes match the active hand or loop filter.'
        : practiceMode === 'wait'
          ? 'Wait Mode active — play the highlighted note(s) at your own pace.'
          : 'Press Start Flow to begin tempo-synced practice.'
    );
    setFeedbackTone('neutral');
  }, [clearAllTimers, practiceMode]);

  useEffect(() => {
    resetSession();
  }, [sessionConfigKey, resetSession]);

  const finishSession = useCallback(() => {
    if (!canAcceptAttempt(sessionStatusRef.current)) return;
    const nextState = transitionSessionState(sessionStatusRef.current, 'COMPLETE');
    sessionStatusRef.current = nextState;
    setSessionStatus(nextState);
    setIsPlayingFlow(false);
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
      sustainTransitions: capturedSustain,
    });
    const completedAttempts = [...attemptsRef.current];
    setCompletedSummary(summary);
    setFeedbackText(`Completed · ${summary.accuracyPct}% accuracy · ${summary.maxStreak} note streak`);
    setFeedbackTone('success');
    onReleaseSessionPedalRef.current?.('session-end');
    onSessionComplete(summary);
    onDetailedSessionComplete?.(summary, completedAttempts);
  }, [piece, practiceMode, handFilter, tempoBpm, onSessionComplete, onDetailedSessionComplete]);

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
      if (isDuplicateNoteOnEvent(lastNoteOnByMidiRef.current, midi, now)) {
        return;
      }
      lastNoteOnByMidiRef.current.set(midi, now);

      if (sessionStatusRef.current === 'ready') {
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
          const remaining = step.notes
            .filter((n) => !satisfiedNoteIdsRef.current.has(n.id))
            .map((n) => midiToNoteName(n.midi, piece.sharpsOrFlats < 0))
            .join(' + ');
          if (remaining) {
            setFeedbackText(
              `Holding ${midiToNoteName(midi, piece.sharpsOrFlats < 0)} · Press ${remaining}`
            );
            setFeedbackTone('neutral');
          }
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
              const { maxBeat } = getBeatRangeForLoop(
                piece.timeSignature,
                piece.totalBeats,
                activeLoopRange
              );
              const nextBeatBound = Math.min(
                maxBeat,
                currentSteps[currentStepIdxRef.current + 1]?.startBeat ?? maxBeat
              );
              piece.notes.forEach((n) => {
                if (
                  n.hand !== handFilter &&
                  n.startBeat >= step.startBeat - 0.01 &&
                  n.startBeat < nextBeatBound - 0.01 &&
                  !autoPlayedNotesRef.current.has(n.id)
                ) {
                  autoPlayedNotesRef.current.add(n.id);
                  pianoSynth.noteOn(n.midi, 58);
                  scheduleTimeout(
                    () => pianoSynth.noteOff(n.midi),
                    Math.min(900, n.durationBeats * 450)
                  );
                }
              });
            }

            const chordLabel = step.notes
              .map((n) => midiToNoteName(n.midi, piece.sharpsOrFlats < 0))
              .join(' + ');
            const nextIdx = currentStepIdxRef.current + 1;
            if (nextIdx >= currentSteps.length) {
              setFeedbackText(`Hit ${chordLabel} · Passage complete`);
              setFeedbackTone('success');
              finishSession();
            } else {
              currentStepIdxRef.current = nextIdx;
              setCurrentStepIdx(nextIdx);
              const nextBeat = currentSteps[nextIdx].startBeat;
              currentBeatRef.current = nextBeat;
              setCurrentBeat(nextBeat);
              satisfiedNoteIdsRef.current = new Set();
              chordPressTimeRef.current.clear();
              setFeedbackText(`Hit ${chordLabel}`);
              setFeedbackTone('success');
            }
          } else {
            const remaining = step.notes
              .filter((n) => !satisfiedNoteIdsRef.current.has(n.id))
              .map((n) => midiToNoteName(n.midi, piece.sharpsOrFlats < 0))
              .join(' + ');
            setFeedbackText(
              source === 'mouse'
                ? `Clicked ${midiToNoteName(midi, piece.sharpsOrFlats < 0)} · Click remaining: ${remaining}`
                : `Hold ${midiToNoteName(midi, piece.sharpsOrFlats < 0)} + ${remaining} together`
            );
            setFeedbackTone('success');
          }
        } else {
          if (result.targetNote) {
            weakNotesRef.current[result.targetNote.midi] =
              (weakNotesRef.current[result.targetNote.midi] || 0) + 1;
            setFeedbackText(
              describeIntervalError(midi, result.targetNote.midi, piece.sharpsOrFlats < 0)
            );
            setFeedbackTone('error');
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
      if (!isPlayingFlow) return;
      const { minBeat, maxBeat } = getBeatRangeForLoop(
        piece.timeSignature,
        piece.totalBeats,
        activeLoopRange
      );
      const inputTimeMs = resolveInputTimeMs(eventTimeMs, performance.now());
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

        const offsetLabel =
          flowResult.offsetMs >= 0 ? `+${flowResult.offsetMs}` : `${flowResult.offsetMs}`;
        if (flowResult.judgment === 'perfect') {
          setFeedbackText(
            `Perfect ${midiToNoteName(midi, piece.sharpsOrFlats < 0)} (${offsetLabel} ms)`
          );
          setFeedbackTone('success');
        } else {
          setFeedbackText(
            `${flowResult.judgment === 'early' ? 'Early' : 'Late'} ${midiToNoteName(midi, piece.sharpsOrFlats < 0)} (${offsetLabel} ms)`
          );
          setFeedbackTone('warn');
        }
      } else {
        attemptsRef.current.push(flowResult.attempt);
        setLiveAccuracy(computeAccuracyPct(attemptsRef.current, 100));
        streakRef.current = 0;
        setStreak(0);
        setFeedbackText(
          flowResult.attempt.expectedMidi !== midi
            ? describeIntervalError(midi, flowResult.attempt.expectedMidi, piece.sharpsOrFlats < 0)
            : `Extra note ${midiToNoteName(midi, piece.sharpsOrFlats < 0)}`
        );
        setFeedbackTone('error');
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
      isPlayingFlow,
      finishSession,
      scheduleTimeout,
    ]
  );

  // Sync tempo changes smoothly onto active timelines without restarting playback
  useEffect(() => {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    flowTimelineRef.current = setTimelineTempo(flowTimelineRef.current, tempoBpm, nowMs);
    demoTimelineRef.current = setTimelineTempo(demoTimelineRef.current, tempoBpm, nowMs);
  }, [tempoBpm]);

  // Pause active playback cleanly if tab becomes hidden so throttling never skips bars
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      const nowMs = performance.now();
      if (flowTimelineRef.current.running) {
        flowTimelineRef.current = pauseTimeline(flowTimelineRef.current, nowMs);
        currentBeatRef.current = flowTimelineRef.current.anchorBeat;
        setCurrentBeat(flowTimelineRef.current.anchorBeat);
        setIsPlayingFlow(false);
        pianoSynth.stopAll();
        setFeedbackText('Flow Mode paused while tab was hidden · Press Start Flow to resume.');
        setFeedbackTone('warn');
      }
      if (demoTimelineRef.current.running) {
        demoTimelineRef.current = pauseTimeline(demoTimelineRef.current, nowMs);
        setIsDemoPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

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
    flowTimelineRef.current = startOrResumeTimeline(
      seekTimeline(
        setTimelineTempo(flowTimelineRef.current, tempoBpmRef.current, startNow),
        Math.max(minBeat, currentBeatRef.current),
        startNow
      ),
      startNow
    );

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
        for (const n of piece.notes) {
          if (
            n.hand !== handFilter &&
            n.startBeat >= minBeat - 0.001 &&
            n.startBeat < maxBeat - 0.001 &&
            n.startBeat <= nextBeat &&
            !autoPlayedNotesRef.current.has(n.id)
          ) {
            autoPlayedNotesRef.current.add(n.id);
            pianoSynth.noteOn(n.midi, 56);
            scheduleTimeout(
              () => pianoSynth.noteOff(n.midi),
              Math.min(1200, n.durationBeats * msPerBeat * 0.9)
            );
          }
        }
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
        finishSession();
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
    finishSession,
    scheduleTimeout,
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

      for (const n of piece.notes) {
        if (
          isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
          n.startBeat <= nextBeat &&
          !triggered.has(n.id)
        ) {
          triggered.add(n.id);
          pianoSynth.noteOn(n.midi, n.velocity || 86);
          const tid = window.setTimeout(
            () => pianoSynth.noteOff(n.midi),
            Math.min(1800, n.durationBeats * msPerBeat * 0.9)
          );
          demoTimers.push(tid);
        }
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
  }, [isDemoPlaying, piece, handFilter, activeLoopRange]);

  const targetMidiNotes = useMemo(() => {
    const set = new Set<number>();
    if (practiceMode === 'wait') {
      const step = steps[currentStepIdx];
      if (step) {
        step.notes.forEach((n) => {
          if (!satisfiedNoteIdsRef.current.has(n.id)) set.add(n.midi);
        });
      }
    } else {
      const { minBeat, maxBeat } = getBeatRangeForLoop(
        piece.timeSignature,
        piece.totalBeats,
        activeLoopRange
      );
      for (const n of piece.notes) {
        if (
          isNoteInPracticeScope(n, handFilter, minBeat, maxBeat) &&
          Math.abs(n.startBeat - currentBeat) < 0.35 &&
          !judgments[n.id]
        ) {
          set.add(n.midi);
        }
      }
    }
    return set;
  }, [practiceMode, steps, currentStepIdx, piece, handFilter, activeLoopRange, currentBeat, judgments]);

  const startMidi = (baseOctave + 1) * 12;
  const endMidi = Math.min(108, startMidi + octaveSpan * 12);

  // Auto-fit visible keyboard octaves so no target note is stranded off-screen
  useEffect(() => {
    if (targetMidiNotes.size === 0) return;
    const minTarget = Math.min(...Array.from(targetMidiNotes));
    const maxTarget = Math.max(...Array.from(targetMidiNotes));
    if (minTarget >= startMidi && maxTarget <= endMidi) return;

    const neededSpanOctaves = Math.ceil((maxTarget - minTarget + 1) / 12);
    const nextSpan: 2 | 3 | 4 =
      neededSpanOctaves >= 4 ? 4 : neededSpanOctaves === 3 ? 3 : octaveSpan;
    if (nextSpan > octaveSpan) {
      setOctaveSpan(nextSpan);
    }
    const targetLowOct = Math.max(1, Math.min(5, Math.floor(minTarget / 12) - 1));
    setBaseOctave(targetLowOct);
  }, [targetMidiNotes, startMidi, endMidi, octaveSpan]);

  const handleJumpToBeat = useCallback(
    (beat: number) => {
      if (!canAcceptAttempt(sessionStatusRef.current)) return;
      setIsPlayingFlow(false);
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
      satisfiedNoteIdsRef.current = new Set();
      chordPressTimeRef.current.clear();
      const idx = steps.findIndex((s) => Math.abs(s.startBeat - beat) < 0.05);
      if (idx !== -1) {
        currentStepIdxRef.current = idx;
        setCurrentStepIdx(idx);
      }
    },
    [steps, piece.timeSignature]
  );

  const toggleFlowPlayback = useCallback(() => {
    pianoSynth.unlock();
    setIsDemoPlaying(false);
    if (sessionStatusRef.current === 'completed' || completedSummary) {
      resetSession();
      setIsPlayingFlow(true);
      return;
    }
    setIsPlayingFlow((v) => !v);
  }, [completedSummary, resetSession]);

  const toggleDemoPlayback = useCallback(() => {
    pianoSynth.unlock();
    setIsPlayingFlow(false);
    setIsDemoPlaying((v) => !v);
  }, []);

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
