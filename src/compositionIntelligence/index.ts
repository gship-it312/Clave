import type { Piece } from '../types/music';
import { analyzeHarmony } from './analyzers/harmonyAnalyzer';
import { analyzePassages } from './analyzers/passageAnalyzer';
import { analyzePerformanceMetadata } from './analyzers/performanceMetadataAnalyzer';
import { analyzePitchReading } from './analyzers/pitchAnalyzer';
import { analyzeRhythmMeter } from './analyzers/rhythmAnalyzer';
import { analyzeStructure } from './analyzers/structureAnalyzer';
import { analyzeTechniqueMovement } from './analyzers/techniqueAnalyzer';
import { analyzeTextureCoordination } from './analyzers/textureAnalyzer';
import { estimateDifficultyProfile, scoreToDifficultyBand } from './difficulty/difficultyModel';
import {
  SKILL_MAPPING_REGISTRY,
  mapFeaturesToSkillRequirements,
} from './mapping/skillMappingRegistry';
import { normalizePieceContext } from './normalize/normalizePieceContext';
import { computePieceContentFingerprint } from './normalize/pieceFingerprint';
import { derivePiecePracticeSkillFeedback } from './feedback/piecePracticeFeedback';
import {
  PLAN_INTENSITY_LIMITS,
  SKILL_TO_GENERATOR_MAP,
  addCustomPreparationPlanStep,
  buildPreparationPlan,
  movePreparationPlanStep,
  regeneratePreparationPlan,
  removePreparationPlanStep,
  resolveGeneratorTypeForSkill,
  setPreparationPlanIntensity,
  setPreparationPlanStatus,
  setPreparationPlanStepStatus,
  summarizePreparationPlan,
} from './planning/preparationPlan';
import { assessLearnerReadiness } from './readiness/learnerReadiness';
import {
  ANALYSIS_SCHEMA_VERSION,
  ANALYZER_VERSION,
  DIFFICULTY_MODEL_VERSION,
  SKILL_MAPPING_VERSION,
  type AnalysisOptions,
  type CompositionAnalysis,
  type CompositionFeatureExtractionResult,
  type EvidenceConfidence,
  type FeatureEvidence,
  type LimitationNotice,
  type NormalizedPieceContext,
} from './types';
import { validateCompositionAnalysis } from './validation/validateAnalysis';
import { validateCompositionFeatureExtraction } from './validation/validateFeatures';

function buildLimitations(context: NormalizedPieceContext): LimitationNotice[] {
  const notices: LimitationNotice[] = [];

  if (context.measureBoundariesEstimated) {
    notices.push({
      code: 'estimated-measure-boundaries',
      area: 'measure-boundaries',
      message:
        'Measure numbers are estimated from beat positions and time signature rather than engraved barlines.',
    });
  }

  if (!context.sourceMetadata.hasExplicitPedalData || (context.sourceMetadata.pedalEventCount ?? 0) === 0) {
    notices.push({
      code: 'missing-pedal-data',
      area: 'pedal',
      message:
        'Sustain pedal intent is unknown because the normalized score contains no pedal controller or notation markings.',
    });
  }

  if (!context.sourceMetadata.hasExplicitArticulationData) {
    notices.push({
      code: 'missing-articulation-data',
      area: 'articulation',
      message:
        'Articulation markings (slurs, staccato, accents) are not preserved in the normalized note stream.',
    });
  }

  if (!context.sourceMetadata.hasExplicitDynamicsData) {
    notices.push({
      code: 'missing-score-dynamics',
      area: 'dynamics',
      message:
        'Written score dynamic markings (p, mf, f, hairpins) are not preserved in the normalized note stream.',
    });
  }

  if (context.sourceMetadata.tempoSource === 'default') {
    notices.push({
      code: 'default-tempo-assumed',
      area: 'tempo',
      message:
        'No MIDI tempo event was found, so playback assumed 90 BPM; tempo and leap-agility difficulty contributions are neutralised.',
    });
  }

  if (!context.sourceMetadata.hasClefLayout) {
    notices.push({
      code: 'no-clef-layout-for-ledger-lines',
      area: 'notation-layout',
      message:
        'Staff reading was not assessed because MIDI/sequence pitch numbers alone do not preserve enharmonic spelling or clef/staff layout needed to confirm treble, bass, or ledger-line demand.',
    });
  }

  if (!context.notes.some((n) => n.finger !== undefined)) {
    notices.push({
      code: 'no-fingering-annotations',
      area: 'fingering',
      message:
        'Source events do not carry fingerings; Clave never fabricates exact fingerings from MIDI pitch data alone.',
    });
  }

  if (context.handProvenance.hasProvisionalAssignments) {
    notices.push({
      code: 'provisional-hand-assignments',
      area: 'hand-assignment',
      message:
        `${context.handProvenance.provisionalNoteCount} notes rely on low-confidence pitch-fallback hand assignments and remain provisional until reviewed.`,
    });
  }

  if (context.duplicateProvenance.duplicateClusterCount > 0) {
    notices.push({
      code: 'duplicate-note-clusters-present',
      area: 'duplicates',
      message:
        `Detected ${context.duplicateProvenance.duplicateClusterCount} suspected near-simultaneous duplicate note cluster(s) (review state: ${context.duplicateProvenance.reviewChoice}); all source notes remain preserved.`,
    });
  }

  notices.push({
    code: 'heuristic-playability-only',
    area: 'playability',
    message:
      'Span, leap, and overlap checks are deterministic heuristics and do not guarantee physical comfort or ergonomic suitability.',
  });

  return notices;
}

function computeOverallConfidence(context: NormalizedPieceContext): EvidenceConfidence {
  if (context.notes.length === 0) return 'low';
  if (context.handProvenance.effectiveConfidence === 'low') return 'low';
  if (
    context.sourceKind === 'clave-score' ||
    context.sourceKind === 'musicxml' ||
    context.handProvenance.effectiveConfidence === 'high'
  ) {
    return context.measureBoundariesEstimated && context.sourceKind === 'midi'
      ? 'medium'
      : 'high';
  }
  return 'medium';
}

/**
 * Extracts deterministic Composition Intelligence features and typed evidence from an
 * immutable `Piece` without mutating `piece` or its `notes`.
 */
export function extractCompositionFeatures(
  piece: Piece,
  options: AnalysisOptions = {}
): CompositionFeatureExtractionResult {
  const context = normalizePieceContext(piece, options);
  const pitchReading = analyzePitchReading(context);
  const rhythmMeter = analyzeRhythmMeter(context);
  const harmony = analyzeHarmony(context);
  const textureCoordination = analyzeTextureCoordination(context);
  const techniqueMovement = analyzeTechniqueMovement(piece, context);
  const structure = analyzeStructure(context);
  const performanceMetadata = analyzePerformanceMetadata(context);
  const passages = analyzePassages(context, pitchReading);

  const provenanceEvidence: FeatureEvidence[] = [
    {
      featureId: 'provenance-hand-assignment',
      value: context.handProvenance.effectiveConfidence,
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: context.handProvenance.effectiveConfidence,
      explanation: `Hand provenance across ${context.handProvenance.totalNotes} notes: track-label=${context.handProvenance.trackLabelCount}, clef-voice=${context.handProvenance.clefVoiceCount}, track-average=${context.handProvenance.trackAverageCount}, pitch-fallback=${context.handProvenance.pitchFallbackCount}, user-override=${context.handProvenance.userOverrideCount}.`,
    },
    {
      featureId: 'provenance-duplicate-notes',
      value: context.duplicateProvenance.duplicateClusterCount,
      unit: 'clusters',
      epistemicStatus: 'measured',
      source: context.evidenceSource,
      confidence: 'high',
      explanation: `Detected ${context.duplicateProvenance.duplicateClusterCount} suspected duplicate pitch cluster(s); review choice=${context.duplicateProvenance.reviewChoice}; original notes preserved=${context.duplicateProvenance.preservesAllOriginalNotes}.`,
    },
  ];

  const allEvidence: FeatureEvidence[] = [
    ...provenanceEvidence,
    ...pitchReading.evidence,
    ...rhythmMeter.evidence,
    ...harmony.evidence,
    ...textureCoordination.evidence,
    ...techniqueMovement.evidence,
    ...structure.evidence,
    ...performanceMetadata.evidence,
    ...passages.evidence,
  ];

  const limitations = buildLimitations(context);
  const overallConfidence = computeOverallConfidence(context);

  return {
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    analyzerVersion: ANALYZER_VERSION,
    context,
    pitchReading,
    rhythmMeter,
    harmony,
    textureCoordination,
    techniqueMovement,
    structure,
    performanceMetadata,
    passages,
    allEvidence,
    limitations,
    overallConfidence,
  };
}

/**
 * Builds a complete, explainable `CompositionAnalysis` from pre-extracted Phase 1 features.
 */
export function analyzeFromExtractedFeatures(
  features: CompositionFeatureExtractionResult
): CompositionAnalysis {
  const { mappingVersion, skillRequirements, catalogGaps } =
    mapFeaturesToSkillRequirements(features);
  const difficultyProfile = estimateDifficultyProfile(features);

  return {
    schemaVersion: features.schemaVersion,
    pieceId: features.context.pieceId,
    pieceFingerprint: features.context.pieceFingerprint,
    analyzerVersion: features.analyzerVersion,
    mappingVersion,
    difficultyModelVersion: difficultyProfile.difficultyModelVersion,
    overallDifficulty: difficultyProfile.overallDifficulty,
    overallDifficultyScore: difficultyProfile.overallDifficultyScore,
    typicalDifficulty: difficultyProfile.typicalDifficulty,
    typicalDifficultyScore: difficultyProfile.typicalDifficultyScore,
    peakDifficulty: difficultyProfile.peakDifficulty,
    peakDifficultyScore: difficultyProfile.peakDifficultyScore,
    dimensions: difficultyProfile.dimensions,
    skillRequirements,
    catalogGaps,
    featureEvidence: [...features.allEvidence],
    demandingPassages: difficultyProfile.demandingPassages,
    limitations: features.limitations.map((l) => l.message),
    confidence: difficultyProfile.confidence,
    handProvenance: features.context.handProvenance,
    duplicateProvenance: features.context.duplicateProvenance,
  };
}

/**
 * Runs the full deterministic Composition Intelligence pipeline (Phase 1 feature
 * extraction + Phase 2 skill mapping & multidimensional difficulty estimation) on
 * an immutable `Piece`. Never mutates `piece` or `piece.difficulty`.
 */
export function analyzeComposition(
  piece: Piece,
  options: AnalysisOptions = {}
): CompositionAnalysis {
  const features = extractCompositionFeatures(piece, options);
  return analyzeFromExtractedFeatures(features);
}

export {
  ANALYSIS_SCHEMA_VERSION,
  ANALYZER_VERSION,
  DIFFICULTY_MODEL_VERSION,
  SKILL_MAPPING_VERSION,
  SKILL_MAPPING_REGISTRY,
  computePieceContentFingerprint,
  normalizePieceContext,
  analyzePitchReading,
  analyzeRhythmMeter,
  analyzeHarmony,
  analyzeTextureCoordination,
  analyzeTechniqueMovement,
  analyzeStructure,
  analyzePerformanceMetadata,
  analyzePassages,
  mapFeaturesToSkillRequirements,
  estimateDifficultyProfile,
  scoreToDifficultyBand,
  validateCompositionFeatureExtraction,
  validateCompositionAnalysis,
  assessLearnerReadiness,
  PLAN_INTENSITY_LIMITS,
  SKILL_TO_GENERATOR_MAP,
  buildPreparationPlan,
  regeneratePreparationPlan,
  resolveGeneratorTypeForSkill,
  setPreparationPlanIntensity,
  setPreparationPlanStatus,
  movePreparationPlanStep,
  setPreparationPlanStepStatus,
  addCustomPreparationPlanStep,
  removePreparationPlanStep,
  summarizePreparationPlan,
  derivePiecePracticeSkillFeedback,
};

export * from './types';
