import { isKnownSkillId } from '../../learning/skillCatalog';
import { scoreToDifficultyBand } from '../difficulty/difficultyModel';
import {
  ANALYSIS_SCHEMA_VERSION,
  type CompositionAnalysis,
  type DifficultyDimensionId,
} from '../types';

export interface AnalysisValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const EXPECTED_DIMENSION_IDS: readonly DifficultyDimensionId[] = [
  'reading',
  'rhythm',
  'technique',
  'coordination',
  'harmony',
  'structure',
  'tempo-performance',
];

const VALID_BANDS = new Set([
  'Foundational',
  'Beginner',
  'Early Intermediate',
  'Intermediate',
  'Upper Intermediate',
  'Advanced',
]);

const VALID_IMPORTANCE = new Set(['essential', 'useful', 'incidental']);

/**
 * Validates that a Phase 2 CompositionAnalysis preserves all reference integrity,
 * Skill Catalog resolution, difficulty bounds, and evidence-honesty guarantees.
 */
export function validateCompositionAnalysis(
  analysis: CompositionAnalysis
): AnalysisValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (analysis.schemaVersion !== ANALYSIS_SCHEMA_VERSION) {
    errors.push(`Unexpected schemaVersion: ${analysis.schemaVersion}`);
  }
  if (!analysis.pieceFingerprint) {
    errors.push('pieceFingerprint must be non-empty.');
  }
  if (!VALID_BANDS.has(analysis.overallDifficulty)) {
    errors.push(`Invalid overallDifficulty band: ${analysis.overallDifficulty}`);
  }
  if (!VALID_BANDS.has(analysis.typicalDifficulty)) {
    errors.push(`Invalid typicalDifficulty band: ${analysis.typicalDifficulty}`);
  }
  if (!VALID_BANDS.has(analysis.peakDifficulty)) {
    errors.push(`Invalid peakDifficulty band: ${analysis.peakDifficulty}`);
  }

  const evidenceIds = new Set(analysis.featureEvidence.map((e) => e.featureId));

  // Verify all 7 difficulty dimensions & their evidence references
  const dimIds = new Set(analysis.dimensions.map((d) => d.id));
  for (const expectedId of EXPECTED_DIMENSION_IDS) {
    if (!dimIds.has(expectedId)) {
      errors.push(`Missing difficulty dimension: ${expectedId}`);
    }
  }
  for (const dim of analysis.dimensions) {
    if (dim.level < 1 || dim.level > 6) {
      errors.push(`Dimension ${dim.id} level out of range [1, 6]: ${dim.level}`);
    }
    if (dim.band !== scoreToDifficultyBand(dim.level)) {
      errors.push(`Dimension ${dim.id} band (${dim.band}) mismatches level ${dim.level}`);
    }
    if (typeof dim.provisional !== 'boolean') {
      errors.push(`Dimension ${dim.id} missing boolean provisional flag.`);
    }
    if (!dim.explanation || dim.explanation.trim().length === 0) {
      errors.push(`Dimension ${dim.id} requires a non-empty explanation.`);
    }
    for (const eid of dim.evidenceIds) {
      if (!evidenceIds.has(eid)) {
        errors.push(`Dimension ${dim.id} references unknown evidenceId "${eid}".`);
      }
    }
  }

  // Verify every skill requirement maps to a real Skill Catalog ID and cites real evidence
  const seenSkills = new Set<string>();
  for (const req of analysis.skillRequirements) {
    if (!isKnownSkillId(req.skillId)) {
      errors.push(`Skill requirement references non-catalog skillId "${req.skillId}".`);
    }
    if (seenSkills.has(req.skillId)) {
      errors.push(`Duplicate skillId "${req.skillId}" in skillRequirements.`);
    }
    seenSkills.add(req.skillId);

    if (!VALID_IMPORTANCE.has(req.importance)) {
      errors.push(`Invalid importance "${req.importance}" on ${req.skillId}.`);
    }
    if (req.estimatedDemand < 1 || req.estimatedDemand > 6) {
      errors.push(`Invalid estimatedDemand ${req.estimatedDemand} on ${req.skillId}.`);
    }
    if (!req.explanation || req.explanation.trim().length === 0) {
      errors.push(`Skill requirement ${req.skillId} missing explanation.`);
    }
    for (const eid of req.evidenceIds) {
      if (!evidenceIds.has(eid)) {
        errors.push(`Skill requirement ${req.skillId} references unknown evidenceId "${eid}".`);
      }
    }
  }

  // Missing pedal data must never emit a pedaling requirement
  const pedalEv = analysis.featureEvidence.find((e) => e.featureId === 'sustain-pedal-usage');
  if (pedalEv && pedalEv.epistemicStatus === 'unknown') {
    if (seenSkills.has('pedaling-syncopated-legato')) {
      errors.push('Cannot require pedaling-syncopated-legato when sustain pedal data is unknown.');
    }
  }

  // Low hand-assignment confidence must constrain coordination & overall confidence and mark technique/coordination provisional
  if (analysis.handProvenance.effectiveConfidence === 'low') {
    const coordDim = analysis.dimensions.find((d) => d.id === 'coordination');
    const techDim = analysis.dimensions.find((d) => d.id === 'technique');
    if (coordDim && coordDim.confidence === 'high') {
      errors.push('Coordination dimension confidence cannot be high when hand assignment is low.');
    }
    if (coordDim && !coordDim.provisional) {
      errors.push('Coordination dimension must be marked provisional when hand assignment is low.');
    }
    if (techDim && !techDim.provisional) {
      errors.push('Technique dimension must be marked provisional when hand assignment is low.');
    }
    if (analysis.confidence === 'high') {
      errors.push('Overall confidence cannot be high when hand assignment confidence is low.');
    }
  }

  // Verify demanding passages
  for (const passage of analysis.demandingPassages) {
    if (passage.startMeasure < 1 || passage.endMeasure < passage.startMeasure) {
      errors.push(`Invalid demanding passage range [${passage.startMeasure}, ${passage.endMeasure}].`);
    }
    for (const eid of passage.evidenceIds) {
      if (!evidenceIds.has(eid)) {
        errors.push(`Demanding passage references unknown evidenceId "${eid}".`);
      }
    }
  }

  if (analysis.skillRequirements.length === 0) {
    warnings.push('No skill requirements met minimum evidence thresholds.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
