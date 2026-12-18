import { DimensionEvaluationResult } from '../../skillTypes';
import {
  AuralEvidenceChannel,
  AuralStageId,
  GeneratedExercise,
  MelodyImitationAnswerPayload,
} from '../exerciseTypes';
import { ExerciseEvaluationOutcome } from './evaluatorMetadata';

export interface MelodyImitationEvaluationOutcome extends ExerciseEvaluationOutcome {
  auralStage?: AuralStageId;
  evidenceChannel?: AuralEvidenceChannel;
  pitchErrorCount: number;
  orderErrorCount: number;
  octaveErrorCount: number;
  rhythmErrorCount: number;
  matchedCount: number;
  creativeResolutionAccepted?: boolean;
  enharmonicAccepted?: boolean;
  chordQualityCorrect?: boolean;
  bassMovementCorrect?: boolean;
  inversionCorrect?: boolean;
  pitchScore?: number;
  rhythmScore?: number;
  harmonicEventResults?: Array<{
    eventIndex: number;
    bassCorrect?: boolean;
    rootCorrect?: boolean;
    qualityCorrect?: boolean;
    romanCorrect?: boolean;
  }>;
  constraintChecks?: Array<{
    id: string;
    label: string;
    required: boolean;
    passed: boolean;
    detail: string;
  }>;
  dimensionResults?: DimensionEvaluationResult[];
}

export interface MelodyImitationAnswerInput {
  selectedChoiceId?: string;
  selectedOptionId?: string;
  playedMidis?: readonly number[];
  playedChordMidis?: readonly number[];
  /** Optional written pitch names (e.g., ['F#4','G4']) for transcription channel verification */
  transcribedPitchNames?: readonly string[];
  /** Stage E constructed melodic dictation events (independent pitch + duration) */
  transcribedEvents?: ReadonlyArray<{ pitchName: string; durationBeats: number }>;
  /** Stage E constructed harmonic dictation answers */
  harmonicAnswers?: ReadonlyArray<{
    eventIndex: number;
    bassNoteName?: string;
    rootLabel?: string;
    quality?: string;
    romanNumeral?: string;
  }>;
  /** Stage G harmonization selection or played chord sequence */
  selectedHarmonizationId?: string;
  harmonizationChordsPlayed?: ReadonlyArray<{ measureIndex: number; chordPitchClasses: readonly number[] }>;
  /** Optional per-note inter-onset intervals in ms when reproducing on keyboard/MIDI */
  playedIntervalsMs?: readonly number[];
  responseMs?: number;
  usedHint?: boolean;
}

export interface MelodyImitationBaseContext {
  auralStage?: AuralStageId;
  evidenceChannel?: AuralEvidenceChannel;
  exerciseId: string;
  targetSkillIds: string[];
  supportingSkillIds: string[];
  usedHint: boolean;
  responseMs: number | null;
}

export function buildMelodyImitationBaseContext(
  exercise: GeneratedExercise,
  payload: MelodyImitationAnswerPayload,
  input: MelodyImitationAnswerInput
): MelodyImitationBaseContext {
  const responseMs =
    input.responseMs !== undefined && Number.isFinite(input.responseMs)
      ? Math.max(0, Math.round(input.responseMs))
      : null;

  return {
    auralStage: payload.auralStage,
    evidenceChannel: payload.evidenceChannel,
    exerciseId: exercise.id,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    usedHint: Boolean(input.usedHint),
    responseMs,
  };
}
