import { midiToNoteName } from '../../utils/musicTheory';
import type {
  EvidenceConfidence,
  EvidenceStatus,
  FeatureEvidence,
  HandPitchRange,
  MelodicIntervalDistribution,
  NormalizedNote,
  NormalizedPieceContext,
  PitchReadingFeatures,
} from '../types';

function computeKeySignaturePitchClasses(sharpsOrFlats: number): number[] {
  const clamped = Math.max(-7, Math.min(7, Math.round(sharpsOrFlats)));
  const pcs = new Set<number>([0, 2, 4, 5, 7, 9, 11]); // C major baseline
  const sharpOrder = [5, 0, 7, 2, 9, 4, 11]; // F, C, G, D, A, E, B
  const flatOrder = [11, 4, 9, 2, 7, 0, 5]; // B, E, A, D, G, C, F

  if (clamped > 0) {
    for (let i = 0; i < clamped; i++) {
      const target = sharpOrder[i];
      pcs.delete(target);
      pcs.add((target + 1) % 12);
    }
  } else if (clamped < 0) {
    for (let i = 0; i < Math.abs(clamped); i++) {
      const target = flatOrder[i];
      pcs.delete(target);
      pcs.add((target + 11) % 12);
    }
  }

  return Array.from(pcs).sort((a, b) => a - b);
}

function computeMedian(sortedValues: readonly number[]): number | null {
  if (sortedValues.length === 0) return null;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) {
    return sortedValues[mid];
  }
  return Math.round((sortedValues[mid - 1] + sortedValues[mid]) / 2);
}

function analyzeHandRange(notes: readonly NormalizedNote[]): HandPitchRange {
  if (notes.length === 0) {
    return {
      noteCount: 0,
      minMidi: null,
      maxMidi: null,
      spanSemitones: 0,
      medianMidi: null,
      registerShiftCount: 0,
      maxRegisterShiftSemitones: 0,
    };
  }

  const midis = notes.map((n) => n.midi);
  const sortedMidis = [...midis].sort((a, b) => a - b);
  const minMidi = sortedMidis[0];
  const maxMidi = sortedMidis[sortedMidis.length - 1];

  // Group near-simultaneous notes to measure sequential center-of-mass register shifts
  const groups: Array<{ startBeat: number; midis: number[] }> = [];
  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(n.startBeat - last.startBeat) <= 0.05) {
      last.midis.push(n.midi);
    } else {
      groups.push({ startBeat: n.startBeat, midis: [n.midi] });
    }
  }

  let registerShiftCount = 0;
  let maxRegisterShiftSemitones = 0;
  let prevCenter: number | null = null;
  for (const grp of groups) {
    const center = grp.midis.reduce((acc, m) => acc + m, 0) / grp.midis.length;
    if (prevCenter !== null) {
      const shift = Math.abs(center - prevCenter);
      if (shift >= 7) {
        registerShiftCount++;
      }
      if (shift > maxRegisterShiftSemitones) {
        maxRegisterShiftSemitones = Math.round(shift);
      }
    }
    prevCenter = center;
  }

  return {
    noteCount: notes.length,
    minMidi,
    maxMidi,
    spanSemitones: maxMidi - minMidi,
    medianMidi: computeMedian(sortedMidis),
    registerShiftCount,
    maxRegisterShiftSemitones,
  };
}

function analyzeMelodicIntervals(
  rightNotes: readonly NormalizedNote[],
  leftNotes: readonly NormalizedNote[]
): MelodicIntervalDistribution {
  const dist: MelodicIntervalDistribution = {
    unison: 0,
    step: 0,
    skip: 0,
    mediumLeap: 0,
    largeLeap: 0,
    octaveOrWider: 0,
    maxIntervalSemitones: 0,
  };

  for (const handNotes of [rightNotes, leftNotes]) {
    const groups: Array<{ startBeat: number; anchorMidi: number; isRight: boolean }> = [];
    for (const n of handNotes) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(n.startBeat - last.startBeat) <= 0.05) {
        last.anchorMidi =
          n.hand === 'right'
            ? Math.max(last.anchorMidi, n.midi)
            : Math.min(last.anchorMidi, n.midi);
      } else {
        groups.push({
          startBeat: n.startBeat,
          anchorMidi: n.midi,
          isRight: n.hand === 'right',
        });
      }
    }

    for (let i = 1; i < groups.length; i++) {
      const interval = Math.abs(groups[i].anchorMidi - groups[i - 1].anchorMidi);
      if (interval > dist.maxIntervalSemitones) {
        dist.maxIntervalSemitones = interval;
      }
      if (interval === 0) dist.unison++;
      else if (interval <= 2) dist.step++;
      else if (interval <= 4) dist.skip++;
      else if (interval <= 7) dist.mediumLeap++;
      else if (interval <= 11) dist.largeLeap++;
      else dist.octaveOrWider++;
    }
  }

  return dist;
}

export function analyzePitchReading(context: NormalizedPieceContext): PitchReadingFeatures {
  const preferFlats = context.sharpsOrFlats < 0;
  const overallRange = analyzeHandRange(context.notes);
  const rightHandRange = analyzeHandRange(context.rightNotes);
  const leftHandRange = analyzeHandRange(context.leftNotes);
  const diatonicPitchClasses = computeKeySignaturePitchClasses(context.sharpsOrFlats);
  const diatonicSet = new Set(diatonicPitchClasses);

  const nonDiatonicNoteCount = context.notes.filter((n) => !diatonicSet.has(n.pitchClass)).length;
  const nonDiatonicNoteRatio =
    context.notes.length > 0 ? Number((nonDiatonicNoteCount / context.notes.length).toFixed(4)) : 0;

  const blackKeyNoteCount = context.notes.filter((n) => n.isBlackKey).length;
  const blackKeyNoteRatio =
    context.notes.length > 0 ? Number((blackKeyNoteCount / context.notes.length).toFixed(4)) : 0;

  const intervals = analyzeMelodicIntervals(context.rightNotes, context.leftNotes);

  const hasNotationEnharmonic =
    context.sourceKind === 'musicxml' ||
    context.sourceKind === 'abc' ||
    context.sourceKind === 'clave-score';
  const enharmonicSpellingStatus: EvidenceStatus = hasNotationEnharmonic ? 'inferred' : 'unknown';

  const hasClefLayout = Boolean(context.sourceMetadata.hasClefLayout);
  const ledgerLineReadingStatus: EvidenceStatus = hasClefLayout ? 'inferred' : 'unknown';

  const handConfidence: EvidenceConfidence = context.handProvenance.effectiveConfidence;
  const handLimitation = context.handProvenance.hasProvisionalAssignments
    ? ['Hand assignment includes low-confidence pitch-fallback estimates; per-hand ranges may change after review.']
    : undefined;

  const evidence: FeatureEvidence[] = [];

  if (overallRange.minMidi !== null && overallRange.maxMidi !== null) {
    evidence.push({
      featureId: 'pitch-overall-span',
      value: overallRange.spanSemitones,
      unit: 'semitones',
      epistemicStatus: 'measured',
      source: context.evidenceSource,
      confidence: 'high',
      explanation: `Overall pitch span is ${overallRange.spanSemitones} semitones (${midiToNoteName(overallRange.minMidi, preferFlats)} to ${midiToNoteName(overallRange.maxMidi, preferFlats)}).`,
    });
  }

  if (rightHandRange.minMidi !== null && rightHandRange.maxMidi !== null) {
    evidence.push({
      featureId: 'pitch-right-hand-range',
      value: `${midiToNoteName(rightHandRange.minMidi, preferFlats)}-${midiToNoteName(rightHandRange.maxMidi, preferFlats)}`,
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `Assigned right-hand notes span ${rightHandRange.spanSemitones} semitones (${midiToNoteName(rightHandRange.minMidi, preferFlats)} to ${midiToNoteName(rightHandRange.maxMidi, preferFlats)}).`,
      limitations: handLimitation,
    });
  }

  if (leftHandRange.minMidi !== null && leftHandRange.maxMidi !== null) {
    evidence.push({
      featureId: 'pitch-left-hand-range',
      value: `${midiToNoteName(leftHandRange.minMidi, preferFlats)}-${midiToNoteName(leftHandRange.maxMidi, preferFlats)}`,
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `Assigned left-hand notes span ${leftHandRange.spanSemitones} semitones (${midiToNoteName(leftHandRange.minMidi, preferFlats)} to ${midiToNoteName(leftHandRange.maxMidi, preferFlats)}).`,
      limitations: handLimitation,
    });
  }

  evidence.push({
    featureId: 'pitch-black-key-ratio',
    value: blackKeyNoteRatio,
    unit: 'ratio',
    epistemicStatus: 'measured',
    source: context.evidenceSource,
    confidence: 'high',
    explanation: `${blackKeyNoteCount} of ${context.notes.length} notes (${Math.round(blackKeyNoteRatio * 100)}%) fall on black keys.`,
  });

  evidence.push({
    featureId: 'pitch-non-diatonic-ratio',
    value: nonDiatonicNoteRatio,
    unit: 'ratio',
    epistemicStatus: 'inferred',
    source: context.evidenceSource,
    confidence: hasNotationEnharmonic ? 'medium' : 'low',
    explanation: `${nonDiatonicNoteCount} of ${context.notes.length} notes fall outside the ${context.keySignature} key signature pitch-class set.`,
    limitations: hasNotationEnharmonic
      ? undefined
      : ['MIDI/sequence pitch numbers do not preserve enharmonic spelling (sharps vs. flats).'],
  });

  evidence.push({
    featureId: 'pitch-ledger-line-demand',
    value: hasClefLayout ? 'clef-layout-available' : 'unknown',
    epistemicStatus: ledgerLineReadingStatus,
    source: hasClefLayout ? context.evidenceSource : 'unknown',
    confidence: hasClefLayout ? 'medium' : 'low',
    explanation: hasClefLayout
      ? 'Clef context is available from score metadata, though exact engraved staff placement is estimated.'
      : 'Ledger-line reading demand cannot be established from MIDI pitch range alone without staff/clef layout.',
    limitations: [
      'MIDI pitch range alone does not prove ledger-line reading demand (clef changes, 8va markings, or staff distribution may apply).',
    ],
  });

  return {
    overallRange,
    rightHandRange,
    leftHandRange,
    blackKeyNoteCount,
    blackKeyNoteRatio,
    diatonicPitchClasses,
    nonDiatonicNoteCount,
    nonDiatonicNoteRatio,
    enharmonicSpellingStatus,
    ledgerLineReadingStatus,
    intervals,
    evidence,
  };
}
