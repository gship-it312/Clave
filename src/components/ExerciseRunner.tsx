import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pianoSynth } from '../audio/pianoSynth';
import { getMsPerBeat } from '../engine/timingEngine';
import {
  ExerciseEvaluationOutcome,
  PedalingEvaluationOutcome,
  RhythmEvaluationOutcome,
  evaluateCreativeTaskAnswer,
  evaluatePedalingPerformance,
  evaluateRhythmPerformance,
  summarizeSequencePerformanceExercise,
} from '../learning/exercise/exerciseEvaluator';
import { CreativeStageNoteEvent } from '../learning/creativeEvaluator';
import { GeneratedExercise } from '../learning/exercise/exerciseTypes';
import {
  resolveEquivalentInputGuide,
  resolveMeasuredTargetsSummary,
  resolveProvenanceLabel,
  resolveTargetSkillTitle,
} from '../learning/exerciseDisclosures';
import { buildStructuredRhythmEvents } from '../learning/exercise/rhythmNotation';
import { ExerciseAttemptSummary } from '../learning/skillTracker';
import { SkillErrorCategory } from '../learning/skillTypes';
import { SustainChangeEvent, getNormalizedInputTimestampMs } from '../midi/midiEventNormalizer';
import { CreativePortfolioArtifact } from '../storage/progressStore';
import { NoteAttempt, Piece, PracticeSessionRecord } from '../types/music';
import { PedalingRunPhase } from './PedalingExerciseView';
import { ExerciseHeaderBanner } from './exerciseRunner/ExerciseHeaderBanner';
import { ExercisePayloadBody } from './exerciseRunner/ExercisePayloadBody';
import { makeAttemptSummary } from './exerciseRunner/makeAttemptSummary';
import { useChoiceAndBuildHandlers } from './exerciseRunner/useChoiceAndBuildHandlers';
import { useNoteRoutingEffect } from './exerciseRunner/useNoteRoutingEffect';
import type { PracticeTransportState } from '../learning/practiceNavigation';

interface ExerciseRunnerProps {
  exercise: GeneratedExercise;
  sessionId?: string;
  recommendationReason?: string;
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
  onAttemptRecorded: (summary: ExerciseAttemptSummary, outcome: ExerciseEvaluationOutcome) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onNextExercise?: () => void;
  canGoPrevious?: boolean;
  onPreviousExercise?: () => void;
  onRegenerateVariation?: () => void;
  onSkipExercise?: () => void;
  onEndBlock?: () => void;
  hintsDefaultOn?: boolean;
  keyHighlightsDefaultOn?: boolean;
  compactMobileLayout?: boolean;
  initialCompletedOutcome?: ExerciseEvaluationOutcome | null;
  initialAttemptRecorded?: boolean;
  onTransportStateChange?: (state: PracticeTransportState | null) => void;
  onRegisterRunnerActions?: (actions: { repeat: () => void } | null) => void;
  registerSustainConsumer?: (handler: (ev: SustainChangeEvent) => void) => () => void;
  midiDeviceConnected?: boolean;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  onExcerptExposed?: (exercise: GeneratedExercise) => void;
  targetSkillTitle?: string;
}

export const ExerciseRunner: React.FC<ExerciseRunnerProps> = ({
  exercise,
  sessionId,
  recommendationReason,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  onAttemptRecorded,
  onSessionComplete,
  onOpenLibrary,
  onNextExercise,
  canGoPrevious = false,
  onPreviousExercise,
  onRegenerateVariation,
  onSkipExercise,
  onEndBlock,
  hintsDefaultOn = false,
  keyHighlightsDefaultOn = true,
  compactMobileLayout = false,
  initialCompletedOutcome = null,
  initialAttemptRecorded = false,
  onTransportStateChange,
  onRegisterRunnerActions,
  registerSustainConsumer,
  midiDeviceConnected = false,
  onSaveCreativeArtifact,
  onExcerptExposed,
  targetSkillTitle,
}) => {
  const [showHint, setShowHint] = useState(hintsDefaultOn);
  const [usedHint, setUsedHint] = useState(hintsDefaultOn);
  const [showKeyHighlights, setShowKeyHighlights] = useState(keyHighlightsDefaultOn);
  const [showReason, setShowReason] = useState(true);
  const [feedback, setFeedback] = useState<string>(
    initialCompletedOutcome?.feedback ?? exercise.instructions
  );
  const [feedbackTone, setFeedbackTone] = useState<'neutral' | 'success' | 'warn' | 'error'>(
    initialCompletedOutcome
      ? initialCompletedOutcome.correct
        ? 'success'
        : 'warn'
      : 'neutral'
  );
  const [completedOutcome, setCompletedOutcome] = useState<ExerciseEvaluationOutcome | null>(
    initialCompletedOutcome
  );
  const [recordedAlready, setRecordedAlready] = useState(initialAttemptRecorded);
  const [attemptIteration, setAttemptIteration] = useState(0);
  const attemptIterationRef = useRef(0);
  const [workspaceTransport, setWorkspaceTransport] = useState<PracticeTransportState | null>(null);

  const startedAtRef = useRef<number>(Date.now());
  const mistakesRef = useRef<SkillErrorCategory[]>([]);

  const [foundMidis, setFoundMidis] = useState<Set<number>>(new Set());
  const [wrongMidis, setWrongMidis] = useState<Set<number>>(new Set());
  const [selectedBuildMidis, setSelectedBuildMidis] = useState<number[]>([]);
  const selectedBuildMidisRef = useRef<number[]>([]);
  selectedBuildMidisRef.current = selectedBuildMidis;
  const [playedMelodyMidis, setPlayedMelodyMidis] = useState<number[]>([]);
  const playedMelodyMidisRef = useRef<number[]>([]);
  playedMelodyMidisRef.current = playedMelodyMidis;
  const melodyNoteTimestampsRef = useRef<number[]>([]);
  const [creativeDraftEvents, setCreativeDraftEvents] = useState<CreativeStageNoteEvent[]>([]);
  const creativeDraftEventsRef = useRef<CreativeStageNoteEvent[]>([]);
  creativeDraftEventsRef.current = creativeDraftEvents;
  const [creativeActiveSection, setCreativeActiveSection] = useState<'A' | 'B'>('A');
  const creativeActiveSectionRef = useRef<'A' | 'B'>('A');
  creativeActiveSectionRef.current = creativeActiveSection;
  const creativeBaseOnsetRef = useRef<number | null>(null);
  const [kbStartOctave, setKbStartOctave] = useState<number>(3);

  const [rhythmTempo, setRhythmTempo] = useState<number>(exercise.constraints.tempoBpm);
  const [metronomeOn, setMetronomeOn] = useState<boolean>(true);
  const [showRhythmLabels, setShowRhythmLabels] = useState<boolean>(
    exercise.difficulty <= 2 &&
      !(
        exercise.answerPayload.kind === 'rhythm' &&
        exercise.answerPayload.mode === 'identify' &&
        exercise.answerPayload.identifyVariant === 'identify-symbol'
      )
  );
  const [showRhythmBeats, setShowRhythmBeats] = useState<boolean>(
    exercise.difficulty <= 3 &&
      !(
        exercise.answerPayload.kind === 'rhythm' &&
        exercise.answerPayload.mode === 'identify' &&
        exercise.answerPayload.identifyVariant === 'count-beats'
      )
  );
  const [rhythmPhase, setRhythmPhase] = useState<'ready' | 'count-in' | 'tapping' | 'paused' | 'done'>('ready');
  const [countInRemaining, setCountInRemaining] = useState<number>(0);
  const [activeBeatDisplay, setActiveBeatDisplay] = useState<number>(0);
  const [tapTimestamps, setTapTimestamps] = useState<number[]>([]);
  const [rhythmResult, setRhythmResult] = useState<RhythmEvaluationOutcome | null>(null);

  const rhythmTimerRef = useRef<number | null>(null);
  const previewTimersRef = useRef<number[]>([]);
  const rhythmStartMsRef = useRef<number>(0);
  const tapTimestampsRef = useRef<number[]>([]);
  const rhythmTempoRef = useRef<number>(rhythmTempo);
  rhythmTempoRef.current = rhythmTempo;

  const [pedalingPhase, setPedalingPhase] = useState<PedalingRunPhase>('ready');
  const [pedalingBeat, setPedalingBeat] = useState<number>(0);
  const [capturedPedalEvents, setCapturedPedalEvents] = useState<SustainChangeEvent[]>([]);
  const [pedalingOutcome, setPedalingOutcome] = useState<PedalingEvaluationOutcome | null>(null);
  const pedalingStartMsRef = useRef<number>(0);
  const pedalingTimerRef = useRef<number | null>(null);
  const capturedPedalEventsRef = useRef<SustainChangeEvent[]>([]);

  const stopPedalingTimer = useCallback(() => {
    if (pedalingTimerRef.current !== null) {
      window.clearInterval(pedalingTimerRef.current);
      pedalingTimerRef.current = null;
    }
  }, []);

  const stopRhythmTimers = useCallback(() => {
    if (rhythmTimerRef.current !== null) {
      window.clearInterval(rhythmTimerRef.current);
      rhythmTimerRef.current = null;
    }
    if (previewTimersRef.current.length > 0) {
      previewTimersRef.current.forEach((id) => window.clearTimeout(id));
      previewTimersRef.current = [];
      pianoSynth.stopAll();
    }
  }, []);

  const prevExerciseIdRef = useRef<string>(exercise.id);
  const initialOutcomeRef = useRef<ExerciseEvaluationOutcome | null>(initialCompletedOutcome);
  const initialRecordedRef = useRef<boolean>(initialAttemptRecorded);
  initialOutcomeRef.current = initialCompletedOutcome;
  initialRecordedRef.current = initialAttemptRecorded;

  useEffect(() => {
    const isNewExercise = prevExerciseIdRef.current !== exercise.id;
    prevExerciseIdRef.current = exercise.id;
    if (!isNewExercise) {
      setShowHint(hintsDefaultOn);
      setShowKeyHighlights(keyHighlightsDefaultOn);
      return;
    }

    stopRhythmTimers();
    stopPedalingTimer();
    startedAtRef.current = Date.now();
    mistakesRef.current = [];
    setShowHint(hintsDefaultOn);
    setUsedHint(hintsDefaultOn);
    setShowKeyHighlights(keyHighlightsDefaultOn);
    const restoredOutcome = initialOutcomeRef.current;
    setFeedback(restoredOutcome?.feedback ?? exercise.instructions);
    setFeedbackTone(
      restoredOutcome ? (restoredOutcome.correct ? 'success' : 'warn') : 'neutral'
    );
    setCompletedOutcome(restoredOutcome);
    setRecordedAlready(Boolean(initialRecordedRef.current));
    setAttemptIteration(0);
    attemptIterationRef.current = 0;
    setFoundMidis(new Set());
    setWrongMidis(new Set());
    selectedBuildMidisRef.current = [];
    setSelectedBuildMidis([]);
    playedMelodyMidisRef.current = [];
    melodyNoteTimestampsRef.current = [];
    setPlayedMelodyMidis([]);
    setRhythmTempo(exercise.constraints.tempoBpm);
    setShowRhythmLabels(
      exercise.difficulty <= 2 &&
        !(
          exercise.answerPayload.kind === 'rhythm' &&
          exercise.answerPayload.mode === 'identify' &&
          exercise.answerPayload.identifyVariant === 'identify-symbol'
        )
    );
    setShowRhythmBeats(
      exercise.difficulty <= 3 &&
        !(
          exercise.answerPayload.kind === 'rhythm' &&
          exercise.answerPayload.mode === 'identify' &&
          exercise.answerPayload.identifyVariant === 'count-beats'
        )
    );
    setRhythmPhase('ready');
    setCountInRemaining(0);
    setActiveBeatDisplay(0);
    setTapTimestamps([]);
    tapTimestampsRef.current = [];
    setRhythmResult(null);
    setPedalingPhase('ready');
    setPedalingBeat(0);
    setCapturedPedalEvents([]);
    capturedPedalEventsRef.current = [];
    setPedalingOutcome(null);
    setCreativeDraftEvents([]);
    creativeDraftEventsRef.current = [];
    setCreativeActiveSection('A');
    creativeActiveSectionRef.current = 'A';
    creativeBaseOnsetRef.current = null;
    setWorkspaceTransport(null);

    if (exercise.answerPayload.kind === 'keyboard-finding') {
      const minExpected = Math.min(...exercise.answerPayload.expectedMidis);
      setKbStartOctave(Math.max(2, Math.min(4, Math.floor(minExpected / 12) - 1)));
    } else if (exercise.answerPayload.kind === 'note-recognition') {
      const targetOct = Math.floor(exercise.answerPayload.promptMidi / 12) - 1;
      setKbStartOctave(Math.max(2, Math.min(4, targetOct - 1)));
    }
  }, [exercise, hintsDefaultOn, keyHighlightsDefaultOn, stopRhythmTimers, stopPedalingTimer]);

  useEffect(() => {
    return () => {
      stopRhythmTimers();
      stopPedalingTimer();
    };
  }, [stopRhythmTimers, stopPedalingTimer]);

  const recordOutcomeOnce = useCallback(
    (outcome: ExerciseEvaluationOutcome, timingStability: number | null = null) => {
      setCompletedOutcome(outcome);
      if (recordedAlready) return;
      setRecordedAlready(true);
      const summary = makeAttemptSummary({
        exercise,
        outcome,
        sessionId,
        timingStability,
        hadMistakesBeforeSolve: mistakesRef.current.length > 0 && outcome.errorCategories.length === 0,
        priorErrors: mistakesRef.current,
      });
      onAttemptRecorded(summary, outcome);
    },
    [exercise, sessionId, recordedAlready, onAttemptRecorded]
  );

  const singleNotePiece = useMemo<Piece | null>(() => {
    if (exercise.answerPayload.kind !== 'note-recognition') return null;
    const payload = exercise.answerPayload;
    return {
      id: `${exercise.id}-staff`,
      title: exercise.title,
      composer: 'Adaptive Exercise',
      category: 'etude',
      difficulty: exercise.difficultyLabel,
      keySignature: payload.preferFlats ? 'F Major' : 'C Major',
      sharpsOrFlats: payload.preferFlats ? -1 : 0,
      timeSignature: [4, 4],
      defaultTempo: 80,
      defaultHand: payload.clef === 'treble' ? 'right' : 'left',
      totalBeats: 4,
      notes: [
        {
          id: `${exercise.id}-n1`,
          midi: payload.promptMidi,
          startBeat: 0,
          durationBeats: 4,
          hand: payload.clef === 'treble' ? 'right' : 'left',
        },
      ],
      description: exercise.instructions,
    };
  }, [exercise]);

  const rhythmEvents = useMemo(() => {
    if (exercise.answerPayload.kind !== 'rhythm') return [];
    const p = exercise.answerPayload;
    if (p.events && p.events.length > 0) return p.events;
    return buildStructuredRhythmEvents({
      timeSignature: p.timeSignature,
      onsetBeats: p.onsetBeats,
      durationsBeats: p.durationsBeats,
      isRestAt: p.isRestAt,
      tiedFromPrevious: p.tiedFromPrevious,
    });
  }, [exercise.answerPayload]);

  const handleToggleHint = () => {
    setShowHint((prev) => {
      const next = !prev;
      if (next) setUsedHint(true);
      return next;
    });
  };

  const {
    handleRecognitionChoice,
    handleRhythmChoice,
    handleScaleChoice,
    handleIntervalChoice,
    handleChordChoice,
    handleSubmitChordBuild,
    handleChordProgressionChoice,
    handleSeventhChordChoice,
    handleSubmitSeventhBuild,
    handleGrandStaffChoice,
    handleMelodyChoice,
    handleSubmitMelodyImitation,
    handleMelodyAnswerSubmit,
  } = useChoiceAndBuildHandlers({
    exercise,
    completedOutcome,
    usedHint,
    selectedBuildMidis,
    startedAtRef,
    mistakesRef,
    previewTimersRef,
    playedMelodyMidisRef,
    melodyNoteTimestampsRef,
    setFeedback,
    setFeedbackTone,
    setWrongMidis,
    recordOutcomeOnce,
  });

  const playRhythmPreview = useCallback(() => {
    if (exercise.answerPayload.kind !== 'rhythm') return;
    if (previewTimersRef.current.length > 0) {
      previewTimersRef.current.forEach((id) => window.clearTimeout(id));
      previewTimersRef.current = [];
      pianoSynth.stopAll();
    }
    const payload = exercise.answerPayload;
    pianoSynth.unlock();
    const msPerBeat = getMsPerBeat(rhythmTempoRef.current);
    payload.onsetBeats.forEach((beat, idx) => {
      if (payload.isRestAt[idx] || payload.tiedFromPrevious?.[idx]) return;
      const startId = window.setTimeout(() => {
        pianoSynth.noteOn(60, 84);
        const stopId = window.setTimeout(() => pianoSynth.noteOff(60), Math.min(260, msPerBeat * 0.6));
        previewTimersRef.current.push(stopId);
      }, Math.round(beat * msPerBeat));
      previewTimersRef.current.push(startId);
    });
  }, [exercise]);

  const finishRhythmTap = useCallback(
    (capturedTaps: number[]) => {
      stopRhythmTimers();
      if (exercise.answerPayload.kind !== 'rhythm') return;
      const outcome = evaluateRhythmPerformance(exercise, {
        tapTimestampsMs: capturedTaps,
        timelineStartMs: rhythmStartMsRef.current,
        countInBeats: exercise.answerPayload.countInBeats ?? exercise.answerPayload.beatsPerMeasure,
        tempoBpm: rhythmTempoRef.current,
        usedHint,
      });
      setRhythmResult(outcome);
      setRhythmPhase('done');
      setFeedback(outcome.feedback);
      setFeedbackTone(outcome.correct ? 'success' : 'warn');
      recordOutcomeOnce(outcome, outcome.timingStability);
    },
    [exercise, stopRhythmTimers, usedHint, recordOutcomeOnce]
  );

  const startRhythmTap = useCallback(() => {
    if (exercise.answerPayload.kind !== 'rhythm') return;
    stopRhythmTimers();
    pianoSynth.unlock();

    const payload = exercise.answerPayload;
    const countInBeats = payload.countInBeats ?? payload.beatsPerMeasure;
    const msPerBeat = getMsPerBeat(rhythmTempoRef.current);
    const startMs = performance.now();
    rhythmStartMsRef.current = startMs;
    tapTimestampsRef.current = [];
    setTapTimestamps([]);
    setRhythmResult(null);
    setRhythmPhase('count-in');
    setCountInRemaining(countInBeats);
    setFeedback(`Count in (${countInBeats} beats), then tap the written rhythm.`);
    setFeedbackTone('neutral');

    let lastTick = -1;
    rhythmTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startMs;
      const beatFromStart = elapsed / msPerBeat;
      const currentTick = Math.floor(beatFromStart);

      if (currentTick > lastTick) {
        lastTick = currentTick;
        if (metronomeOn) {
          const beatInMeasure =
            ((currentTick % payload.beatsPerMeasure) + payload.beatsPerMeasure) %
            payload.beatsPerMeasure;
          pianoSynth.playMetronomeClick(beatInMeasure === 0);
        }
      }

      if (beatFromStart < countInBeats) {
        setRhythmPhase('count-in');
        setCountInRemaining(Math.max(1, Math.ceil(countInBeats - beatFromStart)));
      } else {
        const patternBeat = beatFromStart - countInBeats;
        setRhythmPhase('tapping');
        setActiveBeatDisplay(patternBeat);
        if (patternBeat >= payload.totalBeats + 0.75) {
          finishRhythmTap([...tapTimestampsRef.current]);
        }
      }
    }, 25);
  }, [exercise, metronomeOn, stopRhythmTimers, finishRhythmTap]);

  const recordTap = useCallback(() => {
    if (rhythmPhase !== 'tapping' && rhythmPhase !== 'count-in') return;
    const now = performance.now();
    const next = [...tapTimestampsRef.current, now];
    tapTimestampsRef.current = next;
    setTapTimestamps(next);
  }, [rhythmPhase]);

  const delegatesToPracticeWorkspace =
    exercise.answerPayload.kind === 'sequence-performance' ||
    exercise.answerPayload.kind === 'sight-reading' ||
    exercise.answerPayload.kind === 'two-hand' ||
    exercise.answerPayload.kind === 'arpeggio-pattern' ||
    exercise.answerPayload.kind === 'blues-groove' ||
    exercise.answerPayload.kind === 'polyphonic-counterpoint' ||
    (exercise.answerPayload.kind === 'chord-progression' &&
      exercise.answerPayload.mode === 'perform-progression') ||
    (exercise.answerPayload.kind === 'seventh-chord-harmony' &&
      exercise.answerPayload.mode === 'perform-ii-v-i') ||
    (exercise.answerPayload.kind === 'scale' && exercise.answerPayload.mode === 'play-scale') ||
    (exercise.answerPayload.kind === 'grand-staff' &&
      (exercise.answerPayload.mode === 'cross-staff-sequence' ||
        exercise.answerPayload.mode === 'two-hand-reading'));

  useNoteRoutingEffect({
    exercise,
    delegatesToPracticeWorkspace,
    completedOutcome,
    foundMidis,
    usedHint,
    rhythmPhase,
    startedAtRef,
    mistakesRef,
    selectedBuildMidisRef,
    playedMelodyMidisRef,
    melodyNoteTimestampsRef,
    creativeDraftEventsRef,
    creativeActiveSectionRef,
    creativeBaseOnsetRef,
    registerPracticeNoteHandler,
    setFeedback,
    setFeedbackTone,
    setWrongMidis,
    setFoundMidis,
    setSelectedBuildMidis,
    setPlayedMelodyMidis,
    setCreativeDraftEvents,
    recordOutcomeOnce,
    handleSubmitChordBuild,
    handleSubmitSeventhBuild,
    handleSubmitMelodyImitation,
    recordTap,
  });

  const handleSequenceDetailedComplete = useCallback(
    (record: PracticeSessionRecord, attempts: NoteAttempt[]) => {
      onSessionComplete(record);
      const outcome = summarizeSequencePerformanceExercise({
        exercise,
        attempts,
        maxStreak: record.maxStreak,
        durationSec: record.durationSec,
        usedHint,
      });
      if (
        attemptIterationRef.current > 0 &&
        exercise.answerPayload.kind === 'sight-reading' &&
        exercise.answerPayload.curriculumStage === 6 &&
        exercise.answerPayload.stimulusSourceCategory === 'unfamiliar-repertoire'
      ) {
        outcome.isFirstAttempt = false;
        outcome.invalidationReason =
          'Subsequent repeat attempt of the same excerpt does not overwrite first-attempt transfer.';
        if (outcome.transferEvidence) {
          outcome.transferEvidence = {
            ...outcome.transferEvidence,
            verified: false,
          };
        }
      }
      setFeedback(outcome.feedback);
      setFeedbackTone(outcome.correct ? 'success' : 'warn');
      recordOutcomeOnce(outcome);
    },
    [exercise, onSessionComplete, usedHint, recordOutcomeOnce]
  );

  const finishPedaling = useCallback(() => {
    stopPedalingTimer();
    if (exercise.answerPayload.kind !== 'pedaling') return;
    const outcome = evaluatePedalingPerformance(exercise, {
      sustainEvents: [...capturedPedalEventsRef.current],
      timelineStartMs: pedalingStartMsRef.current,
      tempoBpm: exercise.answerPayload.tempoBpm,
      usedHint,
    });
    setPedalingOutcome(outcome);
    setPedalingPhase(outcome.disconnectedMidExercise ? 'disconnected' : 'done');
    setFeedback(outcome.feedback);
    if (outcome.disconnectedMidExercise || !outcome.completed) {
      setFeedbackTone('warn');
      return;
    }
    setFeedbackTone(outcome.correct ? 'success' : 'warn');
    recordOutcomeOnce(outcome);
  }, [exercise, stopPedalingTimer, usedHint, recordOutcomeOnce]);

  const startPedaling = useCallback(() => {
    if (exercise.answerPayload.kind !== 'pedaling') return;
    stopPedalingTimer();
    pianoSynth.unlock();
    const payload = exercise.answerPayload;
    const msPerBeat = getMsPerBeat(payload.tempoBpm);
    const startMs = getNormalizedInputTimestampMs();
    pedalingStartMsRef.current = startMs;
    capturedPedalEventsRef.current = [];
    setCapturedPedalEvents([]);
    setPedalingOutcome(null);
    setPedalingBeat(0);
    setPedalingPhase('active');
    setFeedback('Pedal check active — coordinate damper pedal lifts and catches cleanly on each bar change.');
    setFeedbackTone('neutral');

    pedalingTimerRef.current = window.setInterval(() => {
      const elapsed = getNormalizedInputTimestampMs() - startMs;
      const beat = elapsed / msPerBeat;
      setPedalingBeat(beat);
      if (beat >= payload.totalBeats + 0.5) {
        finishPedaling();
      }
    }, 30);
  }, [exercise, stopPedalingTimer, finishPedaling]);

  const cancelPedaling = useCallback(() => {
    stopPedalingTimer();
    setPedalingPhase('ready');
    setPedalingBeat(0);
    capturedPedalEventsRef.current = [];
    setCapturedPedalEvents([]);
    setFeedback(exercise.instructions);
    setFeedbackTone('neutral');
  }, [exercise.instructions, stopPedalingTimer]);

  const prevMidiConnectedRef = useRef<boolean>(midiDeviceConnected);
  useEffect(() => {
    const wasConnected = prevMidiConnectedRef.current;
    prevMidiConnectedRef.current = midiDeviceConnected;
    if (
      wasConnected &&
      !midiDeviceConnected &&
      exercise.answerPayload.kind === 'pedaling' &&
      pedalingPhase === 'active'
    ) {
      const disconnectEv: SustainChangeEvent = {
        eventType: 'sustain-change',
        active: false,
        state: 'up',
        value: 0,
        threshold: 64,
        channel: 0,
        deviceId: 'system-disconnect',
        timestampMs: getNormalizedInputTimestampMs(),
        source: 'system-disconnect',
      };
      const next = [...capturedPedalEventsRef.current, disconnectEv];
      capturedPedalEventsRef.current = next;
      setCapturedPedalEvents(next);
      stopPedalingTimer();
      setPedalingPhase('disconnected');
      setFeedback(
        'MIDI pedal connection dropped mid-exercise. Reconnect your USB MIDI controller and press Restart Pedal Check — unobserved actions were not graded as failures.'
      );
      setFeedbackTone('warn');
    }
  }, [midiDeviceConnected, exercise, pedalingPhase, stopPedalingTimer]);

  useEffect(() => {
    if (
      exercise.answerPayload.kind !== 'pedaling' ||
      pedalingPhase !== 'active' ||
      !registerSustainConsumer
    ) {
      return;
    }

    const unregister = registerSustainConsumer((ev) => {
      const prev = capturedPedalEventsRef.current;
      if (ev.source === 'system-disconnect') {
        const next = [...prev, ev];
        capturedPedalEventsRef.current = next;
        setCapturedPedalEvents(next);
        stopPedalingTimer();
        setPedalingPhase('disconnected');
        setFeedback(
          'MIDI pedal connection dropped mid-exercise. Reconnect your USB MIDI controller and press Restart Pedal Check — unobserved actions were not graded as failures.'
        );
        setFeedbackTone('warn');
        return;
      }

      const lastNonDisconnect = [...prev].reverse().find((item) => item.source !== 'system-disconnect');
      if (lastNonDisconnect && lastNonDisconnect.active === ev.active) {
        return;
      }

      const next = [...prev, ev];
      capturedPedalEventsRef.current = next;
      setCapturedPedalEvents(next);
    });

    return () => {
      unregister();
    };
  }, [exercise, pedalingPhase, registerSustainConsumer, stopPedalingTimer]);

  const handleRepeat = useCallback(() => {
    stopRhythmTimers();
    stopPedalingTimer();
    if (workspaceTransport?.repeat) {
      workspaceTransport.repeat();
    }
    if (completedOutcome?.completed) {
      const nextIter = attemptIterationRef.current + 1;
      attemptIterationRef.current = nextIter;
      setAttemptIteration(nextIter);
    }
    startedAtRef.current = Date.now();
    mistakesRef.current = [];
    setFeedback(exercise.instructions);
    setFeedbackTone('neutral');
    setCompletedOutcome(null);
    setRecordedAlready(false);
    setFoundMidis(new Set());
    setWrongMidis(new Set());
    selectedBuildMidisRef.current = [];
    setSelectedBuildMidis([]);
    playedMelodyMidisRef.current = [];
    melodyNoteTimestampsRef.current = [];
    setPlayedMelodyMidis([]);
    setRhythmPhase('ready');
    setTapTimestamps([]);
    tapTimestampsRef.current = [];
    setRhythmResult(null);
    setPedalingPhase('ready');
    setPedalingBeat(0);
    setCapturedPedalEvents([]);
    capturedPedalEventsRef.current = [];
    setPedalingOutcome(null);
    setCreativeDraftEvents([]);
    creativeDraftEventsRef.current = [];
    setCreativeActiveSection('A');
    creativeActiveSectionRef.current = 'A';
    creativeBaseOnsetRef.current = null;
  }, [stopRhythmTimers, stopPedalingTimer, workspaceTransport, completedOutcome?.completed, exercise.instructions]);

  useEffect(() => {
    if (!onRegisterRunnerActions) return;
    onRegisterRunnerActions({ repeat: handleRepeat });
    return () => {
      onRegisterRunnerActions(null);
    };
  }, [onRegisterRunnerActions, handleRepeat]);

  const effectiveTransportState = useMemo<PracticeTransportState>(() => {
    if (delegatesToPracticeWorkspace && workspaceTransport) {
      return {
        ...workspaceTransport,
        repeat: handleRepeat,
      };
    }
    if (exercise.answerPayload.kind === 'rhythm') {
      if (exercise.answerPayload.mode === 'tap') {
        const isRunning = rhythmPhase === 'tapping' || rhythmPhase === 'count-in';
        return {
          hasPlayPause: true,
          isPlaying: isRunning,
          playPauseLabel: isRunning ? 'Pause' : rhythmPhase === 'paused' ? 'Resume' : 'Start',
          togglePlayPause: isRunning
            ? () => {
                stopRhythmTimers();
                setRhythmPhase('paused');
              }
            : startRhythmTap,
          repeat: handleRepeat,
        };
      }
      if (exercise.answerPayload.identifyVariant !== 'identify-symbol') {
        return {
          hasPlayPause: true,
          isPlaying: false,
          playPauseLabel: 'Hear',
          togglePlayPause: playRhythmPreview,
          repeat: handleRepeat,
        };
      }
    }
    if (exercise.answerPayload.kind === 'pedaling') {
      const isRunning = pedalingPhase === 'active';
      return {
        hasPlayPause: true,
        isPlaying: isRunning,
        playPauseLabel: isRunning ? 'Stop' : 'Start',
        togglePlayPause: isRunning ? cancelPedaling : startPedaling,
        repeat: handleRepeat,
      };
    }
    return {
      hasPlayPause: false,
      isPlaying: false,
      playPauseLabel: 'Play',
      repeat: handleRepeat,
    };
  }, [
    delegatesToPracticeWorkspace,
    workspaceTransport,
    exercise.answerPayload,
    rhythmPhase,
    pedalingPhase,
    stopRhythmTimers,
    startRhythmTap,
    playRhythmPreview,
    cancelPedaling,
    startPedaling,
    handleRepeat,
  ]);

  useEffect(() => {
    if (!onTransportStateChange) return;
    onTransportStateChange(effectiveTransportState);
  }, [onTransportStateChange, effectiveTransportState]);

  useEffect(() => {
    return () => {
      onTransportStateChange?.(null);
    };
  }, [onTransportStateChange]);

  const kbStartMidi = kbStartOctave * 12 + 12;
  const kbEndMidi = Math.min(96, kbStartMidi + 24);

  const provenanceLabel = useMemo(() => resolveProvenanceLabel(exercise), [exercise]);
  const resolvedSkillTitle = useMemo(
    () => resolveTargetSkillTitle(exercise, targetSkillTitle),
    [exercise, targetSkillTitle]
  );
  const measuredTargets = useMemo(() => resolveMeasuredTargetsSummary(exercise), [exercise]);
  const equivalentInputGuide = useMemo(() => resolveEquivalentInputGuide(exercise), [exercise]);

  const outcomeDimensions = useMemo(() => completedOutcome?.performanceReport?.dimensions ?? completedOutcome?.dimensionResults ?? [], [completedOutcome]);
  const outcomeObservations = useMemo<string[]>(() => (completedOutcome?.performanceReport?.summaryObservations ?? []).slice(0, 2), [completedOutcome]);
  const handleToggleReason = useCallback(() => setShowReason((v) => !v), []);
  const handleToggleKeyHighlights = useCallback(() => setShowKeyHighlights((prev) => !prev), []);
  const handleShiftOctaveDown = useCallback(() => setKbStartOctave((o) => Math.max(1, o - 1)), []);
  const handleShiftOctaveUp = useCallback(() => setKbStartOctave((o) => Math.min(5, o + 1)), []);
  const handleToggleRhythmLabels = useCallback(() => setShowRhythmLabels((v) => !v), []);
  const handleToggleRhythmBeats = useCallback(() => setShowRhythmBeats((v) => !v), []);
  const handleToggleMetronome = useCallback(() => setMetronomeOn((v) => !v), []);
  const handlePauseRhythmTap = useCallback(() => { stopRhythmTimers(); setRhythmPhase('paused'); }, [stopRhythmTimers]);
  const handleFinishRhythmTap = useCallback(() => finishRhythmTap([...tapTimestampsRef.current]), [finishRhythmTap]);

  return (
    <div className="space-y-4">
      <ExerciseHeaderBanner
        exercise={exercise}
        provenanceLabel={provenanceLabel}
        resolvedSkillTitle={resolvedSkillTitle ?? null}
        measuredTargets={measuredTargets}
        equivalentInputGuide={equivalentInputGuide}
        recommendationReason={recommendationReason}
        showReason={showReason}
        onToggleReason={handleToggleReason}
        showHint={showHint}
        onToggleHint={handleToggleHint}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={handleToggleKeyHighlights}
        onRepeat={handleRepeat}
        onRegenerateVariation={onRegenerateVariation}
        onSkipExercise={onSkipExercise}
        onEndBlock={onEndBlock}
        delegatesToPracticeWorkspace={delegatesToPracticeWorkspace}
        feedback={feedback}
        feedbackTone={feedbackTone}
        completedOutcome={completedOutcome}
        onNextExercise={onNextExercise}
        canGoPrevious={canGoPrevious}
        onPreviousExercise={onPreviousExercise}
        compactMobileLayout={compactMobileLayout}
        outcomeDimensions={outcomeDimensions}
        outcomeObservations={outcomeObservations}
      />

      <ExercisePayloadBody
        exercise={exercise}
        singleNotePiece={singleNotePiece}
        showKeyHighlights={showKeyHighlights}
        onToggleKeyHighlights={setShowKeyHighlights}
        activeMidiNotes={activeMidiNotes}
        sustainActive={sustainActive}
        onSustainToggle={onSustainToggle}
        onTriggerNoteOn={onTriggerNoteOn}
        onTriggerNoteOff={onTriggerNoteOff}
        registerPracticeNoteHandler={registerPracticeNoteHandler}
        onSessionComplete={onSessionComplete}
        onOpenLibrary={onOpenLibrary}
        onNextExercise={onNextExercise}
        onTransportStateChange={setWorkspaceTransport}
        onExcerptExposed={onExcerptExposed}
        onSaveCreativeArtifact={onSaveCreativeArtifact}
        midiDeviceConnected={midiDeviceConnected}
        hasRegisterSustainConsumer={Boolean(registerSustainConsumer)}
        completedOutcome={completedOutcome}
        foundMidis={foundMidis}
        wrongMidis={wrongMidis}
        selectedBuildMidis={selectedBuildMidis}
        playedMelodyMidis={playedMelodyMidis}
        kbStartMidi={kbStartMidi}
        kbEndMidi={kbEndMidi}
        onShiftOctaveDown={handleShiftOctaveDown}
        onShiftOctaveUp={handleShiftOctaveUp}
        attemptIteration={attemptIteration}
        rhythmEvents={rhythmEvents}
        showRhythmLabels={showRhythmLabels}
        onToggleRhythmLabels={handleToggleRhythmLabels}
        showRhythmBeats={showRhythmBeats}
        onToggleRhythmBeats={handleToggleRhythmBeats}
        rhythmPhase={rhythmPhase}
        countInRemaining={countInRemaining}
        activeBeatDisplay={activeBeatDisplay}
        tapTimestamps={tapTimestamps}
        rhythmTempo={rhythmTempo}
        onChangeRhythmTempo={setRhythmTempo}
        metronomeOn={metronomeOn}
        onToggleMetronome={handleToggleMetronome}
        rhythmResult={rhythmResult}
        onPlayRhythmPreview={playRhythmPreview}
        onPauseRhythmTap={handlePauseRhythmTap}
        onStartRhythmTap={startRhythmTap}
        onFinishRhythmTap={handleFinishRhythmTap}
        onRecordTap={recordTap}
        pedalingPhase={pedalingPhase}
        pedalingBeat={pedalingBeat}
        pedalingOutcome={pedalingOutcome}
        capturedPedalEvents={capturedPedalEvents}
        onStartPedaling={startPedaling}
        onFinishPedaling={finishPedaling}
        onRestartPedaling={cancelPedaling}
        creativeDraftEvents={creativeDraftEvents}
        creativeActiveSection={creativeActiveSection}
        onChangeCreativeActiveSection={setCreativeActiveSection}
        onUndoCreativeNote={() => {
          const next = creativeDraftEventsRef.current.slice(0, -1);
          creativeDraftEventsRef.current = next;
          setCreativeDraftEvents(next);
          if (next.length === 0) creativeBaseOnsetRef.current = null;
        }}
        onClearCreativeDraft={() => {
          creativeDraftEventsRef.current = [];
          creativeBaseOnsetRef.current = null;
          setCreativeDraftEvents([]);
          setFeedback(exercise.instructions);
          setFeedbackTone('neutral');
        }}
        onSubmitCreativeDraft={(reflectionNotes) => {
          const outcome = evaluateCreativeTaskAnswer(exercise, {
            events: creativeDraftEventsRef.current,
            reflectionNotes,
            usedHint,
            responseMs: Date.now() - startedAtRef.current,
          });
          setFeedback(outcome.feedback);
          setFeedbackTone(outcome.correct ? 'success' : 'warn');
          if (outcome.completed) {
            recordOutcomeOnce(outcome);
          }
        }}
        onDetailedSequenceComplete={handleSequenceDetailedComplete}
        onRecognitionChoice={handleRecognitionChoice}
        onRhythmChoice={handleRhythmChoice}
        onScaleChoice={handleScaleChoice}
        onIntervalChoice={handleIntervalChoice}
        onChordChoice={handleChordChoice}
        onSubmitChordBuild={() => handleSubmitChordBuild()}
        onClearBuildMidis={() => {
          selectedBuildMidisRef.current = [];
          setSelectedBuildMidis([]);
          setWrongMidis(new Set());
        }}
        onChordProgressionChoice={handleChordProgressionChoice}
        onSeventhChordChoice={handleSeventhChordChoice}
        onSubmitSeventhBuild={() => handleSubmitSeventhBuild()}
        onGrandStaffChoice={handleGrandStaffChoice}
        onMelodyChoice={handleMelodyChoice}
        onClearPlayedMelody={() => {
          playedMelodyMidisRef.current = [];
          melodyNoteTimestampsRef.current = [];
          setPlayedMelodyMidis([]);
          setWrongMidis(new Set());
          setFeedback(exercise.instructions);
          setFeedbackTone('neutral');
        }}
        onSubmitMelodyImitation={() => handleSubmitMelodyImitation()}
        onMelodyAnswerSubmit={handleMelodyAnswerSubmit}
      />
    </div>
  );
};
