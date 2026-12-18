import React, { useCallback } from 'react';
import { pianoSynth } from '../../audio/pianoSynth';
import {
  ExerciseEvaluationOutcome,
  MelodyImitationAnswerInput,
  evaluateChordAnswer,
  evaluateChordProgressionAnswer,
  evaluateGrandStaffAnswer,
  evaluateIntervalAnswer,
  evaluateMelodyImitationAnswer,
  evaluateNoteRecognitionAnswer,
  evaluateRhythmIdentification,
  evaluateScaleAnswer,
  evaluateSeventhChordAnswer,
} from '../../learning/exercise/exerciseEvaluator';
import { GeneratedExercise } from '../../learning/exercise/exerciseTypes';
import { SkillErrorCategory } from '../../learning/skillTypes';

interface UseChoiceAndBuildHandlersParams {
  exercise: GeneratedExercise;
  completedOutcome: ExerciseEvaluationOutcome | null;
  usedHint: boolean;
  selectedBuildMidis: number[];
  startedAtRef: React.MutableRefObject<number>;
  mistakesRef: React.MutableRefObject<SkillErrorCategory[]>;
  previewTimersRef: React.MutableRefObject<number[]>;
  playedMelodyMidisRef: React.MutableRefObject<number[]>;
  melodyNoteTimestampsRef: React.MutableRefObject<number[]>;
  setFeedback: React.Dispatch<React.SetStateAction<string>>;
  setFeedbackTone: React.Dispatch<React.SetStateAction<'neutral' | 'success' | 'warn' | 'error'>>;
  setWrongMidis: React.Dispatch<React.SetStateAction<Set<number>>>;
  recordOutcomeOnce: (outcome: ExerciseEvaluationOutcome, timingStability?: number | null) => void;
}

export function useChoiceAndBuildHandlers({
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
}: UseChoiceAndBuildHandlersParams) {
  const handleRecognitionChoice = (choice: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateNoteRecognitionAnswer(exercise, {
      selectedChoice: choice,
      responseMs,
      usedHint,
    });
    setFeedback(outcome.feedback);
    if (outcome.completed) {
      setFeedbackTone('success');
      if (exercise.answerPayload.kind === 'note-recognition') {
        const midiToRelease = exercise.answerPayload.promptMidi;
        pianoSynth.unlock();
        pianoSynth.noteOn(midiToRelease, 82);
        const releaseId = window.setTimeout(() => {
          pianoSynth.noteOff(midiToRelease);
        }, 420);
        previewTimersRef.current.push(releaseId);
      }
      recordOutcomeOnce(outcome);
    } else {
      mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
      setFeedbackTone('warn');
    }
  };

  const handleRhythmChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateRhythmIdentification(exercise, {
      selectedChoiceId: choiceId,
      responseMs,
      usedHint,
    });
    setFeedback(outcome.feedback);
    if (outcome.completed) {
      setFeedbackTone('success');
      recordOutcomeOnce(outcome);
    } else {
      mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
      setFeedbackTone('warn');
    }
  };

  const handleScaleChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateScaleAnswer(exercise, {
      selectedChoiceId: choiceId,
      responseMs,
      usedHint,
    });
    setFeedback(outcome.feedback);
    if (outcome.completed) {
      setFeedbackTone('success');
      setWrongMidis(new Set());
      if (exercise.answerPayload.kind === 'scale' && exercise.answerPayload.expectedMidi !== undefined) {
        const midiToPlay = exercise.answerPayload.expectedMidi;
        pianoSynth.unlock();
        pianoSynth.noteOn(midiToPlay, 82);
        const releaseId = window.setTimeout(() => pianoSynth.noteOff(midiToPlay), 380);
        previewTimersRef.current.push(releaseId);
      }
      recordOutcomeOnce(outcome);
    } else {
      mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
      setFeedbackTone('warn');
    }
  };

  const handleIntervalChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateIntervalAnswer(exercise, {
      selectedChoiceId: choiceId,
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
    }
  };

  const handleChordChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateChordAnswer(exercise, {
      selectedChoiceId: choiceId,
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
    }
  };

  const handleSubmitChordBuild = useCallback(
    (overrideMidis?: number[]) => {
      if (completedOutcome?.completed) return;
      const midisToCheck = overrideMidis ?? selectedBuildMidis;
      const responseMs = Date.now() - startedAtRef.current;
      const outcome = evaluateChordAnswer(exercise, {
        playedMidis: midisToCheck,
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
        if (exercise.answerPayload.kind === 'chord') {
          const expectedSet = new Set(exercise.answerPayload.expectedMidis);
          setWrongMidis(new Set(midisToCheck.filter((m) => !expectedSet.has(m))));
        }
        setFeedbackTone('warn');
      }
    },
    [
      completedOutcome,
      selectedBuildMidis,
      startedAtRef,
      mistakesRef,
      exercise,
      usedHint,
      setFeedback,
      setFeedbackTone,
      setWrongMidis,
      recordOutcomeOnce,
    ]
  );

  const handleChordProgressionChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateChordProgressionAnswer(exercise, {
      selectedChoiceId: choiceId,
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
    }
  };

  const handleSeventhChordChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateSeventhChordAnswer(exercise, {
      selectedChoiceId: choiceId,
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
    }
  };

  const handleSubmitSeventhBuild = useCallback(
    (overrideMidis?: number[]) => {
      if (completedOutcome?.completed) return;
      const midisToCheck = overrideMidis ?? selectedBuildMidis;
      const responseMs = Date.now() - startedAtRef.current;
      const outcome = evaluateSeventhChordAnswer(exercise, {
        playedMidis: midisToCheck,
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
        if (exercise.answerPayload.kind === 'seventh-chord-harmony') {
          const expectedSet = new Set(exercise.answerPayload.expectedMidis);
          setWrongMidis(new Set(midisToCheck.filter((m) => !expectedSet.has(m))));
        }
        setFeedbackTone('warn');
      }
    },
    [
      completedOutcome,
      selectedBuildMidis,
      startedAtRef,
      mistakesRef,
      exercise,
      usedHint,
      setFeedback,
      setFeedbackTone,
      setWrongMidis,
      recordOutcomeOnce,
    ]
  );

  const handleGrandStaffChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateGrandStaffAnswer(exercise, {
      selectedChoiceId: choiceId,
      responseMs,
      usedHint,
    });
    setFeedback(outcome.feedback);
    if (outcome.completed) {
      setFeedbackTone('success');
      setWrongMidis(new Set());
      if (exercise.answerPayload.kind === 'grand-staff' && exercise.answerPayload.expectedMidi !== undefined) {
        const midiToPlay = exercise.answerPayload.expectedMidi;
        pianoSynth.unlock();
        pianoSynth.noteOn(midiToPlay, 82);
        const releaseId = window.setTimeout(() => pianoSynth.noteOff(midiToPlay), 380);
        previewTimersRef.current.push(releaseId);
      }
      recordOutcomeOnce(outcome);
    } else {
      mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
      setFeedbackTone('warn');
    }
  };

  const handleMelodyChoice = (choiceId: string) => {
    if (completedOutcome?.completed) return;
    const responseMs = Date.now() - startedAtRef.current;
    const outcome = evaluateMelodyImitationAnswer(exercise, {
      selectedChoiceId: choiceId,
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
    }
  };

  const handleSubmitMelodyImitation = useCallback(
    (overrideMidis?: number[], overrideTimestamps?: number[]) => {
      if (completedOutcome?.completed) return;
      const midis = overrideMidis ?? playedMelodyMidisRef.current;
      const stamps = overrideTimestamps ?? melodyNoteTimestampsRef.current;
      const intervalsMs: number[] = [];
      for (let i = 1; i < stamps.length; i++) {
        intervalsMs.push(Math.max(40, stamps[i] - stamps[i - 1]));
      }
      const responseMs = Date.now() - startedAtRef.current;
      const outcome = evaluateMelodyImitationAnswer(exercise, {
        playedMidis: midis,
        ...(intervalsMs.length === midis.length - 1 ? { playedIntervalsMs: intervalsMs } : {}),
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
        if (exercise.answerPayload.kind === 'melody-imitation') {
          const expected = exercise.answerPayload.expectedMidis;
          const wrongList = midis.filter((m, idx) => m !== expected[idx]);
          setWrongMidis(new Set(wrongList));
        }
        setFeedbackTone('warn');
      }
    },
    [
      completedOutcome,
      playedMelodyMidisRef,
      melodyNoteTimestampsRef,
      startedAtRef,
      mistakesRef,
      exercise,
      usedHint,
      setFeedback,
      setFeedbackTone,
      setWrongMidis,
      recordOutcomeOnce,
    ]
  );

  const handleMelodyAnswerSubmit = useCallback(
    (input: Omit<MelodyImitationAnswerInput, 'responseMs' | 'usedHint'>) => {
      if (completedOutcome?.completed) return;
      const responseMs = Date.now() - startedAtRef.current;
      const outcome = evaluateMelodyImitationAnswer(exercise, {
        ...input,
        responseMs,
        usedHint,
      });
      setFeedback(outcome.feedback);
      if (outcome.completed && outcome.correct) {
        setFeedbackTone('success');
        setWrongMidis(new Set());
        recordOutcomeOnce(outcome);
      } else if (outcome.completed) {
        mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
        setFeedbackTone('warn');
        recordOutcomeOnce(outcome);
      } else {
        mistakesRef.current = [...mistakesRef.current, ...outcome.errorCategories];
        setFeedbackTone('warn');
      }
    },
    [
      completedOutcome,
      startedAtRef,
      mistakesRef,
      exercise,
      usedHint,
      setFeedback,
      setFeedbackTone,
      setWrongMidis,
      recordOutcomeOnce,
    ]
  );

  return {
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
  };
}
