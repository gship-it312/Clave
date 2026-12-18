import { validatePiecePlayability } from '../../learning/playabilityValidator';
import type { Piece } from '../../types/music';
import type {
  EvidenceStatus,
  FeatureEvidence,
  NormalizedNote,
  NormalizedPieceContext,
  TechniqueMovementFeatures,
} from '../types';

function computeHandGroupStats(notes: readonly NormalizedNote[]): {
  maxSpan: number;
  typicalSpan: number;
  maxChordSize: number;
  largeLeapCount: number;
  extremeLeapCount: number;
  repeatedNoteCount: number;
  fastSequenceRunCount: number;
  positionShiftCount: number;
} {
  if (notes.length === 0) {
    return {
      maxSpan: 0,
      typicalSpan: 0,
      maxChordSize: 0,
      largeLeapCount: 0,
      extremeLeapCount: 0,
      repeatedNoteCount: 0,
      fastSequenceRunCount: 0,
      positionShiftCount: 0,
    };
  }

  const groups: Array<{ startBeat: number; notes: NormalizedNote[] }> = [];
  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(n.startBeat - last.startBeat) <= 0.05) {
      last.notes.push(n);
    } else {
      groups.push({ startBeat: n.startBeat, notes: [n] });
    }
  }

  const chordSpans: number[] = [];
  let maxSpan = 0;
  let maxChordSize = 0;
  let largeLeapCount = 0;
  let extremeLeapCount = 0;
  let repeatedNoteCount = 0;
  let positionShiftCount = 0;

  let prevAnchorMidi: number | null = null;
  let windowMinMidi = groups[0].notes[0].midi;
  let windowMaxMidi = groups[0].notes[0].midi;

  let currentFastRunLength = 0;
  let fastSequenceRunCount = 0;

  for (const grp of groups) {
    const midis = grp.notes.map((n) => n.midi);
    const span = midis.length > 1 ? Math.max(...midis) - Math.min(...midis) : 0;
    if (midis.length > 1) chordSpans.push(span);
    if (span > maxSpan) maxSpan = span;
    if (midis.length > maxChordSize) maxChordSize = midis.length;

    const anchorMidi =
      grp.notes[0].hand === 'right' ? Math.max(...midis) : Math.min(...midis);

    if (prevAnchorMidi !== null) {
      const diff = Math.abs(anchorMidi - prevAnchorMidi);
      if (diff === 0 && grp.notes.length === 1) {
        repeatedNoteCount++;
      }
      if (diff >= 10) largeLeapCount++;
      if (diff >= 15) extremeLeapCount++;

      // Fast sequence detection: single-note stepwise/triadic motion with <= 0.5 beat duration
      const maxDur = Math.max(...grp.notes.map((n) => n.durationBeats));
      if (grp.notes.length === 1 && maxDur <= 0.5 && diff >= 1 && diff <= 4) {
        currentFastRunLength++;
      } else {
        if (currentFastRunLength >= 4) {
          fastSequenceRunCount++;
        }
        currentFastRunLength = 0;
      }
    }

    // Five-finger / ~7-semitone position shift estimator
    const nextMin = Math.min(windowMinMidi, ...midis);
    const nextMax = Math.max(windowMaxMidi, ...midis);
    if (nextMax - nextMin > 9) {
      positionShiftCount++;
      windowMinMidi = Math.min(...midis);
      windowMaxMidi = Math.max(...midis);
    } else {
      windowMinMidi = nextMin;
      windowMaxMidi = nextMax;
    }

    prevAnchorMidi = anchorMidi;
  }

  if (currentFastRunLength >= 4) {
    fastSequenceRunCount++;
  }

  chordSpans.sort((a, b) => a - b);
  const typicalSpan =
    chordSpans.length > 0 ? chordSpans[Math.floor(chordSpans.length / 2)] : 0;

  return {
    maxSpan,
    typicalSpan,
    maxChordSize,
    largeLeapCount,
    extremeLeapCount,
    repeatedNoteCount,
    fastSequenceRunCount,
    positionShiftCount,
  };
}

export function analyzeTechniqueMovement(
  piece: Piece,
  context: NormalizedPieceContext
): TechniqueMovementFeatures {
  const playabilitySummary = validatePiecePlayability(piece);
  const rh = computeHandGroupStats(context.rightNotes);
  const lh = computeHandGroupStats(context.leftNotes);

  const largeLeapCount = rh.largeLeapCount + lh.largeLeapCount;
  const extremeLeapCount = rh.extremeLeapCount + lh.extremeLeapCount;
  const repeatedNoteCount = rh.repeatedNoteCount + lh.repeatedNoteCount;
  const repeatedNoteRate =
    context.notes.length > 1
      ? Number((repeatedNoteCount / context.notes.length).toFixed(4))
      : 0;
  const fastSequenceRunCount = rh.fastSequenceRunCount + lh.fastSequenceRunCount;
  const estimatedPositionShiftCount = rh.positionShiftCount + lh.positionShiftCount;

  const fingeringTaggedNoteCount = context.notes.filter(
    (n) => n.finger !== undefined && n.finger >= 1 && n.finger <= 5
  ).length;
  const fingeringCoverageRatio =
    context.notes.length > 0
      ? Number((fingeringTaggedNoteCount / context.notes.length).toFixed(4))
      : 0;
  const fingeringCoverageStatus: EvidenceStatus =
    fingeringTaggedNoteCount > 0 ? 'measured' : 'unknown';

  const handConfidence = context.handProvenance.effectiveConfidence;
  const handLimitation = context.handProvenance.hasProvisionalAssignments
    ? ['Per-hand span and leap measurements depend on provisional pitch-fallback hand assignments.']
    : undefined;

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'technique-max-hand-span',
      value: Math.max(rh.maxSpan, lh.maxSpan),
      unit: 'semitones',
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `Max simultaneous span is ${rh.maxSpan} semitones (RH) and ${lh.maxSpan} semitones (LH).`,
      limitations: [
        'Heuristic span check does not prove physical ergonomic comfort or account for individual hand size.',
        ...(handLimitation ?? []),
      ],
    },
    {
      featureId: 'technique-large-leaps',
      value: largeLeapCount,
      unit: 'leaps',
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `${largeLeapCount} leaps >= 10 semitones (${extremeLeapCount} extreme >= 15 semitones, ${playabilitySummary.consecutiveLargeLeapsCount} consecutive large leaps).`,
      limitations: handLimitation,
    },
    {
      featureId: 'technique-fast-runs',
      value: fastSequenceRunCount,
      unit: 'runs',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: context.sourceKind === 'midi' ? 'low' : 'medium',
      explanation: `Detected ${fastSequenceRunCount} fast stepwise/triadic runs (>= 4 rapid consecutive notes) and ~${estimatedPositionShiftCount} five-finger position shifts.`,
    },
    {
      featureId: 'technique-fingering-coverage',
      value: fingeringTaggedNoteCount > 0 ? fingeringCoverageRatio : 'unknown',
      unit: fingeringTaggedNoteCount > 0 ? 'ratio' : undefined,
      epistemicStatus: fingeringCoverageStatus,
      source: fingeringTaggedNoteCount > 0 ? context.evidenceSource : 'unknown',
      confidence: fingeringTaggedNoteCount > 0 ? 'high' : 'low',
      explanation:
        fingeringTaggedNoteCount > 0
          ? `${fingeringTaggedNoteCount} of ${context.notes.length} notes carry explicit finger markings.`
          : 'No finger markings exist in the source score; exact fingering cannot be inferred from note pitches alone.',
      limitations:
        fingeringTaggedNoteCount > 0
          ? undefined
          : ['Source events carry no finger numbers; Clave does not invent exact fingering from MIDI notes.'],
    },
  ];

  return {
    playabilitySummary,
    maxRightHandSpanSemitones: rh.maxSpan,
    maxLeftHandSpanSemitones: lh.maxSpan,
    typicalRightHandSpanSemitones: rh.typicalSpan,
    typicalLeftHandSpanSemitones: lh.typicalSpan,
    maxRightChordSize: rh.maxChordSize,
    maxLeftChordSize: lh.maxChordSize,
    largeLeapCount,
    extremeLeapCount,
    consecutiveLargeLeapCount: playabilitySummary.consecutiveLargeLeapsCount,
    repeatedNoteCount,
    repeatedNoteRate,
    fastSequenceRunCount,
    estimatedPositionShiftCount,
    fingeringCoverageStatus,
    fingeringTaggedNoteCount,
    fingeringCoverageRatio,
    evidence,
  };
}
