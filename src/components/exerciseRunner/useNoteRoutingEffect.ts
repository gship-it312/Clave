import React, { useEffect } from 'react';
import {
  ExerciseEvaluationOutcome,
  evaluateGrandStaffAnswer,
  evaluateIntervalAnswer,
  evaluateKeyboardFindingInput,
  evaluateNoteRecognitionAnswer,
  evaluateScaleAnswer,
} from '../../learning/exercise/exerciseEvaluator';
import { CreativeStageNoteEvent } from '../../learning/creativeEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { SkillErrorCategory } from '../../learning/skillTypes';
import { getNormalizedInputTimestampMs } from '../../midi/midiEventNormalizer';

interface UseNoteRoutingEffectParams {
  exercise: GeneratedExercise;
  delegatesToPracticeWorkspace: boolean;
  completedOutcome: ExerciseEvaluationOutcome | null;
  foundMidis: Set<number>;
  usedHint: boolean;
  rhythmPhase: 'ready' | 'count-in' | 'tapping' | 'paused' | 'done';
  startedAtRef: React.MutableRefObject<number>;
  mistakesRef: React.MutableRefObject<SkillErrorCategory[]>;
  selectedBuildMidisRef: React.MutableRefObject<number[]>;
  playedMelodyMidisRef: React.MutableRefObject<number[]>;
  melodyNoteTimestampsRef: React.MutableRefObject<number[]>;
  creativeDraftEventsRef: React.MutableRefObject<CreativeStageNoteEvent[]>;
  creativeActiveSectionRef: React.MutableRefObject<'A' | 'B'>;
  creativeBaseOnsetRef: React.MutableRefObject<number | null>;
  registerPracticeNoteHandler: (
    fn: (
      midi: number,
      velocity: number,
      source: 'mouse' | 'touch' | 'midi' | 'qwerty',
      eventTimeMs?: number
    ) => void
  ) => void;
  setFeedback: React.Dispatch<React.SetStateAction<string>>;
  setFeedbackTone: React.Dispatch<React.SetStateAction<'neutral' | 'success' | 'warn' | 'error'>>;
  setWrongMidis: React.Dispatch<React.SetStateAction<Set<number>>>;
  setFoundMidis: React.Dispatch<React.SetStateAction<Set<number>>>;
  setSelectedBuildMidis: React.Dispatch<React.SetStateAction<number[]>>;
  setPlayedMelodyMidis: React.Dispatch<React.SetStateAction<number[]>>;
  setCreativeDraftEvents: React.Dispatch<React.SetStateAction<CreativeStageNoteEvent[]>>;
  recordOutcomeOnce: (outcome: ExerciseEvaluationOutcome, timingStability?: number | null) => void;
  handleSubmitChordBuild: (overrideMidis?: number[]) => void;
  handleSubmitSeventhBuild: (overrideMidis?: number[]) => void;
  handleSubmitMelodyImitation: (overrideMidis?: number[], overrideTimestamps?: number[]) => void;
  recordTap: () => void;
}

export function useNoteRoutingEffect({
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
}: UseNoteRoutingEffectParams) {
  useEffect(() => {
    if (delegatesToPracticeWorkspace) {
      return;
    }

    registerPracticeNoteHandler((midi) => {
      if (completedOutcome?.completed && exercise.answerPayload.kind !== 'rhythm') return;

      if (exercise.answerPayload.kind === 'note-recognition') {
        const responseMs = Date.now() - startedAtRef.current;
        const outcome = evaluateNoteRecognitionAnswer(exercise, {
          playedMidi: midi,
          responseMs,
          usedHint,
        });
        setFeedback(outcome.feedback);
        if (outcome.completed) {
          setFeedbackTone('success');
          setWrongMidis(new Set());
          recordOutcomeOnce(outcome);
        } else {
          mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
          setFeedbackTone('warn');
          setWrongMidis(new Set([midi]));
        }
        return;
      }

      if (exercise.answerPayload.kind === 'keyboard-finding') {
        const responseMs = Date.now() - startedAtRef.current;
        const outcome = evaluateKeyboardFindingInput(exercise, {
          playedMidi: midi,
          alreadyFoundMidis: foundMidis,
          responseMs,
          usedHint,
        });
        setFeedback(outcome.feedback);
        if (outcome.correct) {
          const nextFound = new Set(foundMidis);
          nextFound.add(midi);
          setFoundMidis(nextFound);
          setWrongMidis(new Set());
          setFeedbackTone(outcome.completed ? 'success' : 'neutral');
          if (outcome.completed) {
            recordOutcomeOnce(outcome);
          }
        } else {
          mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
          setWrongMidis(new Set([midi]));
          setFeedbackTone('warn');
        }
        return;
      }

      if (exercise.answerPayload.kind === 'scale' && exercise.answerPayload.mode === 'next-note') {
        const responseMs = Date.now() - startedAtRef.current;
        const outcome = evaluateScaleAnswer(exercise, {
          playedMidi: midi,
          responseMs,
          usedHint,
        });
        setFeedback(outcome.feedback);
        if (outcome.completed) {
          setFeedbackTone('success');
          setWrongMidis(new Set());
          recordOutcomeOnce(outcome);
        } else {
          mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
          setFeedbackTone('warn');
          setWrongMidis(new Set([midi]));
        }
        return;
      }

      if (
        exercise.answerPayload.kind === 'interval' &&
        exercise.answerPayload.mode === 'build-on-keyboard'
      ) {
        const responseMs = Date.now() - startedAtRef.current;
        const outcome = evaluateIntervalAnswer(exercise, {
          playedMidi: midi,
          responseMs,
          usedHint,
        });
        setFeedback(outcome.feedback);
        if (outcome.completed) {
          setFeedbackTone('success');
          setWrongMidis(new Set());
          recordOutcomeOnce(outcome);
        } else {
          mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
          setFeedbackTone('warn');
          setWrongMidis(new Set([midi]));
        }
        return;
      }

      if (
        exercise.answerPayload.kind === 'chord' &&
        exercise.answerPayload.mode === 'build-triad'
      ) {
        const prev = selectedBuildMidisRef.current;
        const exists = prev.includes(midi);
        const next = exists
          ? prev.filter((m) => m !== midi)
          : prev.length >= 3
            ? [...prev.slice(1), midi]
            : [...prev, midi];
        selectedBuildMidisRef.current = next;
        setSelectedBuildMidis(next);
        setWrongMidis(new Set());
        if (next.length === 3) {
          handleSubmitChordBuild(next);
        }
        return;
      }

      if (
        exercise.answerPayload.kind === 'seventh-chord-harmony' &&
        (exercise.answerPayload.mode === 'build-seventh' ||
          exercise.answerPayload.mode === 'build-shell')
      ) {
        const targetCount = exercise.answerPayload.expectedMidis.length;
        const prev = selectedBuildMidisRef.current;
        const exists = prev.includes(midi);
        const next = exists
          ? prev.filter((m) => m !== midi)
          : prev.length >= targetCount
            ? [...prev.slice(1), midi]
            : [...prev, midi];
        selectedBuildMidisRef.current = next;
        setSelectedBuildMidis(next);
        setWrongMidis(new Set());
        if (next.length === targetCount) {
          handleSubmitSeventhBuild(next);
        }
        return;
      }

      if (
        exercise.answerPayload.kind === 'grand-staff' &&
        exercise.answerPayload.mode !== 'cross-staff-sequence' &&
        exercise.answerPayload.mode !== 'two-hand-reading'
      ) {
        const responseMs = Date.now() - startedAtRef.current;
        const outcome = evaluateGrandStaffAnswer(exercise, {
          playedMidi: midi,
          responseMs,
          usedHint,
        });
        setFeedback(outcome.feedback);
        if (outcome.completed) {
          setFeedbackTone('success');
          setWrongMidis(new Set());
          recordOutcomeOnce(outcome);
        } else {
          mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
          setFeedbackTone('warn');
          setWrongMidis(new Set([midi]));
        }
        return;
      }

      if (exercise.answerPayload.kind === 'melody-imitation') {
        const p = exercise.answerPayload;
        const isManualSubmitStage = Boolean(
          p.stageDTask ||
            p.stageEDictation?.subFamily === 'melodic-dictation' ||
            p.stageGCreative
        );

        if (isManualSubmitStage) {
          const maxLen = p.stageGCreative?.subFamily === 'improvise-by-ear' ? 16 : 12;
          const prev = playedMelodyMidisRef.current;
          const prevStamps = melodyNoteTimestampsRef.current;
          const nowTs = Date.now();
          const nextMidis = prev.length >= maxLen ? [...prev.slice(1), midi] : [...prev, midi];
          const nextStamps = prev.length >= maxLen ? [...prevStamps.slice(1), nowTs] : [...prevStamps, nowTs];
          playedMelodyMidisRef.current = nextMidis;
          melodyNoteTimestampsRef.current = nextStamps;
          setPlayedMelodyMidis(nextMidis);
          setWrongMidis(new Set());
          return;
        }

        if (p.mode === 'reproduce') {
          const expectedLen = p.expectedMidis.length;
          const prev = playedMelodyMidisRef.current;
          const prevStamps = melodyNoteTimestampsRef.current;
          const nowTs = Date.now();

          const nextMidis = prev.length >= expectedLen ? [midi] : [...prev, midi];
          const nextStamps = prev.length >= expectedLen ? [nowTs] : [...prevStamps, nowTs];

          playedMelodyMidisRef.current = nextMidis;
          melodyNoteTimestampsRef.current = nextStamps;
          setPlayedMelodyMidis(nextMidis);
          setWrongMidis(new Set());

          if (nextMidis.length === expectedLen) {
            handleSubmitMelodyImitation(nextMidis, nextStamps);
          } else {
            setFeedback(
              `Recorded ${nextMidis.length} of ${expectedLen} notes — keep playing the phrase in order.`
            );
            setFeedbackTone('neutral');
          }
          return;
        }
      }

      if (exercise.answerPayload.kind === 'creative-task') {
        const nowMs = getNormalizedInputTimestampMs();
        if (creativeBaseOnsetRef.current === null) {
          creativeBaseOnsetRef.current = nowMs;
        }
        const onsetMs = Math.max(0, nowMs - creativeBaseOnsetRef.current);
        const prev = creativeDraftEventsRef.current;
        const maxNotes = Math.min(48, exercise.answerPayload.constraints.maxNotes + 4);
        const nextList = prev.map((ev) => ({ ...ev }));
        if (nextList.length > 0) {
          const last = nextList[nextList.length - 1];
          const gap = onsetMs - last.onsetMs;
          if (gap > 140) {
            last.durationMs = Math.max(180, Math.min(2000, gap));
          }
        }
        const appended: CreativeStageNoteEvent = {
          midi,
          onsetMs,
          durationMs: 480,
          ...(exercise.answerPayload.creativeStage === 'C6'
            ? { section: creativeActiveSectionRef.current }
            : {}),
        };
        const trimmed =
          nextList.length >= maxNotes
            ? [...nextList.slice(1), appended]
            : [...nextList, appended];
        creativeDraftEventsRef.current = trimmed;
        setCreativeDraftEvents(trimmed);
        return;
      }

      if (exercise.answerPayload.kind === 'rhythm' && exercise.answerPayload.mode === 'tap') {
        recordTap();
      }
    });
    return () => {
      registerPracticeNoteHandler(() => {});
    };
  }, [
    exercise,
    delegatesToPracticeWorkspace,
    completedOutcome,
    foundMidis,
    usedHint,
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
  ]);

  useEffect(() => {
    if (exercise.answerPayload.kind !== 'rhythm' || exercise.answerPayload.mode !== 'tap') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Space' && !e.repeat && (rhythmPhase === 'tapping' || rhythmPhase === 'count-in')) {
        e.preventDefault();
        recordTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exercise, rhythmPhase, recordTap]);
}
