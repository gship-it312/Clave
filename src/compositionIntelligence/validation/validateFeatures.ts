import {
  ANALYSIS_SCHEMA_VERSION,
  type CompositionFeatureExtractionResult,
} from '../types';

export interface FeatureValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_CONFIDENCE = new Set(['low', 'medium', 'high']);
const VALID_STATUS = new Set(['measured', 'inferred', 'unknown']);
const VALID_SOURCE = new Set(['midi', 'musicxml', 'abc', 'clave-score', 'inferred', 'unknown']);

/**
 * Self-validates extracted Composition Intelligence features against schema and
 * evidence-honesty invariants (no unsupported pedal, fingering, or ledger-line claims).
 */
export function validateCompositionFeatureExtraction(
  result: CompositionFeatureExtractionResult
): FeatureValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (result.schemaVersion !== ANALYSIS_SCHEMA_VERSION) {
    errors.push(
      `Expected schemaVersion ${ANALYSIS_SCHEMA_VERSION}, got ${result.schemaVersion}.`
    );
  }
  if (!result.analyzerVersion) {
    errors.push('analyzerVersion must be non-empty.');
  }
  if (!result.context.pieceFingerprint) {
    errors.push('pieceFingerprint must be non-empty.');
  }

  const seenIds = new Set<string>();
  for (const ev of result.allEvidence) {
    if (!ev.featureId) {
      errors.push('Found FeatureEvidence with empty featureId.');
    } else if (seenIds.has(ev.featureId)) {
      errors.push(`Duplicate FeatureEvidence featureId: ${ev.featureId}`);
    } else {
      seenIds.add(ev.featureId);
    }

    if (!VALID_STATUS.has(ev.epistemicStatus)) {
      errors.push(`Invalid epistemicStatus "${ev.epistemicStatus}" on ${ev.featureId}.`);
    }
    if (!VALID_CONFIDENCE.has(ev.confidence)) {
      errors.push(`Invalid confidence "${ev.confidence}" on ${ev.featureId}.`);
    }
    if (!VALID_SOURCE.has(ev.source)) {
      errors.push(`Invalid source "${ev.source}" on ${ev.featureId}.`);
    }
    if (!ev.explanation || ev.explanation.trim().length === 0) {
      errors.push(`FeatureEvidence ${ev.featureId} must include a non-empty explanation.`);
    }

    if (ev.measureRange) {
      const [start, end] = ev.measureRange;
      if (start < 1 || end < start || end > result.context.totalMeasures) {
        errors.push(
          `Invalid measureRange [${start}, ${end}] on ${ev.featureId} (totalMeasures=${result.context.totalMeasures}).`
        );
      }
    }
  }

  // Pedal honesty invariant: missing pedal data must yield 'unknown', never "pedal unnecessary"
  const hasExplicitPedal =
    Boolean(result.context.sourceMetadata.hasExplicitPedalData) &&
    (result.context.sourceMetadata.pedalEventCount ?? 0) > 0;
  if (!hasExplicitPedal) {
    if (result.performanceMetadata.sustainPedalStatus !== 'unknown') {
      errors.push('Missing pedal data must yield sustainPedalStatus === "unknown".');
    }
    const pedalEv = result.allEvidence.find((e) => e.featureId === 'sustain-pedal-usage');
    if (!pedalEv || pedalEv.epistemicStatus !== 'unknown') {
      errors.push('sustain-pedal-usage evidence must have epistemicStatus === "unknown" when pedal data is absent.');
    }
    if (
      pedalEv &&
      /pedal\s+(is\s+)?unnecessary|no\s+pedal\s+required/i.test(pedalEv.explanation)
    ) {
      errors.push('sustain-pedal-usage explanation must never claim pedal is unnecessary when absent.');
    }
  }

  // Fingering honesty invariant: never infer fingering without explicit finger tags
  const hasFingerTags = result.context.notes.some(
    (n) => n.finger !== undefined && n.finger >= 1 && n.finger <= 5
  );
  if (!hasFingerTags && result.techniqueMovement.fingeringCoverageStatus !== 'unknown') {
    errors.push('Fingering status must be "unknown" when no explicit finger tags exist.');
  }

  // Ledger-line honesty invariant: MIDI pitch alone does not prove ledger-line reading demand
  if (
    !result.context.sourceMetadata.hasClefLayout &&
    result.pitchReading.ledgerLineReadingStatus !== 'unknown'
  ) {
    errors.push('Ledger-line reading status must be "unknown" when clef layout is unavailable.');
  }

  // Hand assignment confidence propagation
  if (
    result.context.handProvenance.effectiveConfidence === 'low' &&
    result.textureCoordination.handSpecificConfidence !== 'low'
  ) {
    errors.push(
      'Low hand-assignment confidence must propagate to textureCoordination.handSpecificConfidence.'
    );
  }

  // Passage hotspot bounds & boundary estimation provenance
  for (const hotspot of result.passages.hotspots) {
    if (
      hotspot.startMeasure < 1 ||
      hotspot.endMeasure < hotspot.startMeasure ||
      hotspot.endMeasure > result.context.totalMeasures
    ) {
      errors.push(
        `Hotspot range [${hotspot.startMeasure}, ${hotspot.endMeasure}] is out of bounds.`
      );
    }
    if (hotspot.measureBoundariesEstimated !== result.context.measureBoundariesEstimated) {
      errors.push('Hotspot measureBoundariesEstimated does not match context.');
    }
    for (const eid of hotspot.evidenceIds) {
      if (!seenIds.has(eid)) {
        errors.push(`Hotspot references missing evidenceId "${eid}".`);
      }
    }
  }

  if (result.context.notes.length === 0) {
    warnings.push('Piece contains zero notes.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
