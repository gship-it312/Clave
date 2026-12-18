import { getSkillDefinition } from '../../learning/skillCatalog';
import type { ExerciseAttemptSummary } from '../../learning/skillTracker';
import type { SkillErrorCategory } from '../../learning/skillTypes';
import type { NoteAttempt, Piece, PracticeSessionRecord } from '../../types/music';
import { getBeatsPerMeasure } from '../../utils/musicTheory';
import type {
  CompositionAnalysis,
  PiecePracticeSkillFeedbackReport,
  PieceSkillFeedbackDecision,
  SkillRequirement,
} from '../types';

export interface DerivePiecePracticeFeedbackInput {
  piece: Piece;
  analysis: CompositionAnalysis;
  record: PracticeSessionRecord;
  attempts: readonly NoteAttempt[];
  loopRange?: [number, number] | null;
  usedVisualKeyLabels?: boolean;
}

const MAX_UPDATED_SKILLS_PER_SESSION = 4;

const TIMING_DEPENDENT_SKILLS: ReadonlySet<string> = new Set([
  'rhythm-basic-durations',
  'rhythm-triple-meter-3-4',
  'rhythm-syncopation-dotted',
  'harmony-blues-scale-groove',
  'arpeggio-alberti-patterns',
  'scale-major-crossover',
  'scale-harmonic-minor',
  'two-hand-parallel-unison',
  'two-hand-melody-accompaniment',
  'two-hand-polyphonic-counterpoint',
]);

const RIGHT_HAND_SKILLS: ReadonlySet<string> = new Set([
  'treble-clef-lines-spaces',
  'rh-five-finger-c4',
]);

const LEFT_HAND_SKILLS: ReadonlySet<string> = new Set([
  'bass-clef-lines-spaces',
  'lh-five-finger-c3',
]);

const TWO_HAND_SKILLS: ReadonlySet<string> = new Set([
  'grand-staff-middle-c-bridge',
  'two-hand-parallel-unison',
  'two-hand-melody-accompaniment',
  'two-hand-polyphonic-counterpoint',
  'chord-progressions-diatonic',
]);

const SEPARATE_ASSESSMENT_ONLY_SKILLS: ReadonlyMap<string, string> = new Map([
  [
    'sight-reading-elementary',
    'Sight-reading is assessed only on unseen first-attempt passages, not rehearsed studio pieces.',
  ],
  [
    'melody-imitation-memory',
    'Auditory memory is assessed only in ear-to-keyboard recall checks without score notation.',
  ],
  [
    'pedaling-syncopated-legato',
    'Damper-pedal skill evidence requires explicit pedal notation and MIDI CC64 transition checks.',
  ],
]);

function deriveErrorCategories(
  record: PracticeSessionRecord,
  attempts: readonly NoteAttempt[]
): SkillErrorCategory[] {
  const errors = new Set<SkillErrorCategory>();
  const metrics = record.performanceReport?.errorMetrics;
  if (metrics) {
    if (metrics.wrongPitchCount > 0) errors.add('wrong-pitch');
    if (metrics.wrongOctaveCount > 0) errors.add('wrong-octave');
    if (metrics.omissionCount > 0) errors.add('missed-note');
    if (metrics.extraNoteCount > 0) errors.add('extra-note');
    if (record.mode === 'flow') {
      if (metrics.earlyCount > 0) errors.add('early-onset');
      if (metrics.lateCount > 0) errors.add('late-onset');
    }
  } else {
    if (record.missCount > 0) errors.add('missed-note');
    if (record.mode === 'flow') {
      if (record.earlyCount > 0) errors.add('early-onset');
      if (record.lateCount > 0) errors.add('late-onset');
    }
    if (attempts.some((a) => a.playedMidi !== null && a.playedMidi !== a.expectedMidi)) {
      errors.add('wrong-pitch');
    }
  }
  return Array.from(errors);
}

function getNotesInScope(piece: Piece, loopRange?: [number, number] | null) {
  if (!loopRange) return piece.notes;
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const minBeat = (loopRange[0] - 1) * beatsPerMeasure - 0.001;
  const maxBeat = loopRange[1] * beatsPerMeasure + 0.001;
  return piece.notes.filter((n) => n.startBeat >= minBeat && n.startBeat < maxBeat);
}

function sortRequirementsByPriority(reqs: readonly SkillRequirement[]): SkillRequirement[] {
  const importanceRank: Record<SkillRequirement['importance'], number> = {
    essential: 0,
    useful: 1,
    incidental: 2,
  };
  return [...reqs].sort((a, b) => {
    const rankDiff = importanceRank[a.importance] - importanceRank[b.importance];
    if (rankDiff !== 0) return rankDiff;
    return b.estimatedDemand - a.estimatedDemand;
  });
}

/**
 * Evaluates a completed Repertoire Studio session against `CompositionAnalysis`
 * to produce strictly defensible `SkillEvidence` updates (never mutating `Piece`,
 * never crediting unseen sight-reading/aural skills from rehearsed studio play,
 * and never promoting rhythm/coordination from untimed Wait Mode or mouse clicks).
 */
export function derivePiecePracticeSkillFeedback({
  piece,
  analysis,
  record,
  attempts,
  loopRange = null,
  usedVisualKeyLabels = false,
}: DerivePiecePracticeFeedbackInput): PiecePracticeSkillFeedbackReport {
  const scopeLabel = loopRange
    ? `Measure loop mm. ${loopRange[0]}–${loopRange[1]}`
    : 'Full piece';

  const evaluatedNoteCount = Math.max(
    attempts.length,
    record.perfectCount + record.earlyCount + record.lateCount + record.missCount
  );

  const prioritizedReqs = sortRequirementsByPriority(analysis.skillRequirements);

  const buildEmptyReport = (
    overallNote: string,
    decisions: PieceSkillFeedbackDecision[] = []
  ): PiecePracticeSkillFeedbackReport => ({
    pieceId: piece.id,
    pieceTitle: piece.title,
    evaluatedNoteCount,
    scopeLabel,
    updatedSkillIds: [],
    decisions,
    attemptSummary: null,
    overallNote,
  });

  if (evaluatedNoteCount < 4) {
    return buildEmptyReport(
      `Evaluated ${evaluatedNoteCount} note(s) in ${scopeLabel}. At least 4 evaluated notes are needed before updating skill evidence.`
    );
  }

  const inputSources = record.inputSources ?? [];
  const isMouseOnly =
    inputSources.length > 0 &&
    inputSources.every((src) => src === 'mouse');

  if (isMouseOnly) {
    return buildEmptyReport(
      'Mouse-only clicking does not record piano skill evidence. Play via USB MIDI, QWERTY, or touch keys to update your skill profile.'
    );
  }

  if (analysis.confidence === 'low' && analysis.handProvenance.hasProvisionalAssignments) {
    return buildEmptyReport(
      'Analysis confidence is low due to unreviewed provisional hand splits; skill evidence was not updated.'
    );
  }

  const scopedNotes = getNotesInScope(piece, loopRange);
  const rhCount = scopedNotes.filter((n) => n.hand === 'right').length;
  const lhCount = scopedNotes.filter((n) => n.hand === 'left').length;
  const hasProvisionalHands =
    analysis.handProvenance.hasProvisionalAssignments ||
    analysis.handProvenance.effectiveConfidence === 'low';

  const rhythmDim = record.performanceReport?.dimensions.find(
    (d) => d.dimension === 'rhythm-accuracy'
  );
  const tempoStabilityDim = record.performanceReport?.dimensions.find(
    (d) => d.dimension === 'tempo-stability'
  );
  const hasMeasuredTiming =
    record.mode === 'flow' &&
    (!rhythmDim || rhythmDim.availability !== 'unavailable');

  const tempoRatio = record.tempoBpm / Math.max(1, piece.defaultTempo);
  const isGuidedPractice =
    record.mode === 'wait' || usedVisualKeyLabels || tempoRatio < 0.75;

  const decisions: PieceSkillFeedbackDecision[] = [];
  const acceptedReqs: SkillRequirement[] = [];
  const seenSkillIds = new Set<string>();

  for (const req of prioritizedReqs) {
    if (seenSkillIds.has(req.skillId)) continue;
    seenSkillIds.add(req.skillId);

    const skillTitle = getSkillDefinition(req.skillId)?.title ?? req.skillId;

    const separateOnlyReason = SEPARATE_ASSESSMENT_ONLY_SKILLS.get(req.skillId);
    if (separateOnlyReason) {
      decisions.push({
        skillId: req.skillId,
        skillTitle,
        accepted: false,
        reason: separateOnlyReason,
      });
      continue;
    }

    if (req.importance === 'incidental') {
      decisions.push({
        skillId: req.skillId,
        skillTitle,
        accepted: false,
        reason: 'Only briefly present in this piece (incidental demand); not enough evidence to update skill profile.',
      });
      continue;
    }

    if (req.confidence === 'low') {
      decisions.push({
        skillId: req.skillId,
        skillTitle,
        accepted: false,
        reason: 'Piece evidence confidence for this skill is low; kept out of skill tracking.',
      });
      continue;
    }

    if (TIMING_DEPENDENT_SKILLS.has(req.skillId) && !hasMeasuredTiming) {
      decisions.push({
        skillId: req.skillId,
        skillTitle,
        accepted: false,
        reason: 'Requires timed Tempo Flow mode to record rhythm, tempo, or coordination evidence.',
      });
      continue;
    }

    if (RIGHT_HAND_SKILLS.has(req.skillId)) {
      if (hasProvisionalHands) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Provisional hand split has not been confirmed for hand-specific skill tracking.',
        });
        continue;
      }
      if (record.handFilter === 'left' || rhCount < 4) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Right-hand notes were excluded or too sparse in this practice scope.',
        });
        continue;
      }
    }

    if (LEFT_HAND_SKILLS.has(req.skillId)) {
      if (hasProvisionalHands) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Provisional hand split has not been confirmed for hand-specific skill tracking.',
        });
        continue;
      }
      if (record.handFilter === 'right' || lhCount < 4) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Left-hand notes were excluded or too sparse in this practice scope.',
        });
        continue;
      }
    }

    if (TWO_HAND_SKILLS.has(req.skillId)) {
      if (hasProvisionalHands) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Provisional hand split has not been confirmed for two-hand coordination tracking.',
        });
        continue;
      }
      if (record.handFilter !== 'both' || rhCount < 2 || lhCount < 2) {
        decisions.push({
          skillId: req.skillId,
          skillTitle,
          accepted: false,
          reason: 'Requires Both-hands practice with both treble and bass parts active.',
        });
        continue;
      }
    }

    if (acceptedReqs.length >= MAX_UPDATED_SKILLS_PER_SESSION) {
      decisions.push({
        skillId: req.skillId,
        skillTitle,
        accepted: false,
        reason: 'Skipped to keep piece evidence focused on the top primary skills.',
      });
      continue;
    }

    acceptedReqs.push(req);
    decisions.push({
      skillId: req.skillId,
      skillTitle,
      accepted: true,
      assistanceMode: isGuidedPractice ? 'guided' : 'standard',
      reason: isGuidedPractice
        ? record.mode === 'wait'
          ? 'Recorded as guided Wait Mode pitch reading evidence (does not promote timed mastery).'
          : usedVisualKeyLabels
            ? 'Recorded as guided Tempo Flow evidence with on-screen key labels.'
            : 'Recorded as guided slow-tempo Tempo Flow evidence.'
        : 'Recorded from timed Tempo Flow piece performance.',
    });
  }

  if (acceptedReqs.length === 0) {
    return buildEmptyReport(
      decisions.length > 0
        ? 'No mapped skill profiles were updated from this run because required timing, hand, or assessment conditions were not met.'
        : 'No primary mapped skills matched this piece for skill-profile updates.',
      decisions
    );
  }

  const updatedSkillIds = acceptedReqs.map((r) => r.skillId);
  const accuracy = Math.max(0, Math.min(1, record.accuracyPct / 100));
  const timingStability =
    hasMeasuredTiming &&
    tempoStabilityDim &&
    tempoStabilityDim.availability !== 'unavailable' &&
    typeof tempoStabilityDim.score === 'number'
      ? Math.max(0, Math.min(1, tempoStabilityDim.score))
      : null;

  const dimensionResults = record.performanceReport?.dimensions;
  const measuredDimensions = dimensionResults
    ? dimensionResults
        .filter((d) => d.availability !== 'unavailable')
        .map((d) => d.dimension)
    : undefined;
  const unavailableDimensions = dimensionResults
    ? dimensionResults
        .filter((d) => d.availability === 'unavailable')
        .map((d) => d.dimension)
    : undefined;

  const itemScopeSuffix = loopRange ? `:m${loopRange[0]}-${loopRange[1]}` : '';
  const summary: ExerciseAttemptSummary = {
    id: `piece-practice-${record.id}`,
    exerciseId: `piece:${piece.id}`,
    fingerprint: `piece:${analysis.pieceFingerprint}:${record.mode}:${record.handFilter}${itemScopeSuffix}`,
    generatorId: 'repertoire-studio-v1',
    generatorVersion: 1,
    seed: 1,
    exerciseType:
      record.handFilter === 'both' && rhCount >= 2 && lhCount >= 2
        ? 'hand-coordination'
        : 'note-sequence-performance',
    targetSkillIds: updatedSkillIds,
    supportingSkillIds: [],
    difficulty: Math.max(1, Math.min(10, Math.round(analysis.overallDifficultyScore))),
    correct: accuracy >= 0.75,
    accuracy,
    usedHint: record.mode === 'wait',
    responseMs: null,
    timingStability,
    errorCategories: deriveErrorCategories(record, attempts),
    sessionId: record.id,
    timestampMs: Date.parse(record.completedAt) || Date.now(),
    isTransferAttempt: false,
    unfamiliarContext: false,
    stimulusId: piece.id,
    stimulusSource: 'repertoire',
    stimulusSourceCategory: 'practiced-repertoire',
    isFirstAttempt: false,
    ...(dimensionResults && dimensionResults.length > 0 ? { dimensionResults } : {}),
    evidenceConfidence:
      analysis.confidence === 'high' ? 0.85 : analysis.confidence === 'medium' ? 0.72 : 0.45,
    taskMode: record.mode === 'flow' ? 'repertoire-flow' : 'repertoire-wait',
    evidenceVersion: 1,
    evidenceCategory: 'acquisition',
    sourceCategory: piece.category === 'custom' ? 'userImport' : 'curatedRepertoire',
    itemId: `${piece.id}${itemScopeSuffix}`,
    exposureStatus: 'rehearsed',
    assistanceLevel: isGuidedPractice ? 'guided' : 'none',
    ...(record.performanceReport?.evaluatorVersion
      ? { evaluatorVersion: record.performanceReport.evaluatorVersion }
      : {}),
    ...(measuredDimensions && measuredDimensions.length > 0 ? { measuredDimensions } : {}),
    ...(unavailableDimensions && unavailableDimensions.length > 0
      ? { unavailableDimensions }
      : {}),
  };

  const overallNote = isGuidedPractice
    ? `Updated ${updatedSkillIds.length} skill(s) with guided ${scopeLabel.toLowerCase()} evidence (guided practice supports acquisition without replacing unassisted drills).`
    : `Updated ${updatedSkillIds.length} skill(s) from timed ${scopeLabel.toLowerCase()} performance.`;

  return {
    pieceId: piece.id,
    pieceTitle: piece.title,
    evaluatedNoteCount,
    scopeLabel,
    updatedSkillIds,
    decisions,
    attemptSummary: summary,
    overallNote,
  };
}
