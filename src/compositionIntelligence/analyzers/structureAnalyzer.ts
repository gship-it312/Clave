import type {
  FeatureEvidence,
  NormalizedNote,
  NormalizedPieceContext,
  SectionDensityBucket,
  StructureFeatures,
} from '../types';

function countRecurringIntervalMotifs(notes: readonly NormalizedNote[]): {
  totalWindows: number;
  recurringPatterns: number;
} {
  // Collapse chords to single anchor per onset so motifs capture melodic contour
  const anchors: number[] = [];
  let prevBeat = -Infinity;
  for (const n of notes) {
    if (Math.abs(n.startBeat - prevBeat) <= 0.05 && anchors.length > 0) {
      anchors[anchors.length - 1] =
        n.hand === 'right'
          ? Math.max(anchors[anchors.length - 1], n.midi)
          : Math.min(anchors[anchors.length - 1], n.midi);
    } else {
      anchors.push(n.midi);
      prevBeat = n.startBeat;
    }
  }

  if (anchors.length < 6) {
    return { totalWindows: 0, recurringPatterns: 0 };
  }

  const intervals: number[] = [];
  for (let i = 1; i < anchors.length; i++) {
    intervals.push(anchors[i] - anchors[i - 1]);
  }

  const windowSize = 4;
  const counts = new Map<string, number>();
  const totalWindows = Math.max(0, intervals.length - windowSize + 1);
  for (let i = 0; i < totalWindows; i++) {
    const key = intervals.slice(i, i + windowSize).join(',');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  let recurringPatterns = 0;
  let repeatedInstances = 0;
  for (const count of counts.values()) {
    if (count >= 2) {
      recurringPatterns++;
      repeatedInstances += count;
    }
  }

  return { totalWindows: Math.max(totalWindows, repeatedInstances), recurringPatterns };
}

export function analyzeStructure(context: NormalizedPieceContext): StructureFeatures {
  const totalMeasures = context.totalMeasures;
  const sectionSize = totalMeasures >= 8 ? 4 : Math.max(1, Math.min(2, totalMeasures));
  const sectionBuckets: SectionDensityBucket[] = [];

  for (let i = 0; i < totalMeasures; i += sectionSize) {
    const slice = context.measures.slice(i, i + sectionSize);
    const noteCount = slice.reduce((acc, m) => acc + m.notes.length, 0);
    const measuresInSection = slice.length;
    sectionBuckets.push({
      sectionIndex: sectionBuckets.length,
      startMeasure: slice[0].measureNumber,
      endMeasure: slice[slice.length - 1].measureNumber,
      noteCount,
      notesPerMeasure: Number((noteCount / Math.max(1, measuresInSection)).toFixed(2)),
    });
  }

  const densities = sectionBuckets.map((b) => b.notesPerMeasure);
  const meanSectionDensity =
    densities.length > 0
      ? Number((densities.reduce((a, b) => a + b, 0) / densities.length).toFixed(2))
      : 0;
  const peakSectionDensity = densities.length > 0 ? Math.max(...densities) : 0;
  const densityContrastRatio =
    meanSectionDensity > 0
      ? Number((peakSectionDensity / meanSectionDensity).toFixed(3))
      : 1;

  const rhMotifs = countRecurringIntervalMotifs(context.rightNotes);
  const lhMotifs = countRecurringIntervalMotifs(context.leftNotes);
  const recurringMotifCount = rhMotifs.recurringPatterns + lhMotifs.recurringPatterns;
  const totalWindows = rhMotifs.totalWindows + lhMotifs.totalWindows;
  const motifRepetitionRatio =
    totalWindows > 0 ? Number(Math.min(1, recurringMotifCount / Math.max(1, totalWindows / 2)).toFixed(4)) : 0;

  const measureNote = context.measureBoundariesEstimated
    ? ['Measure and section boundaries are estimated from beat length and time signature.']
    : undefined;

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'structure-estimated-measures',
      value: totalMeasures,
      unit: 'measures',
      epistemicStatus: context.measureBoundariesEstimated ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: context.measureBoundariesEstimated ? 'medium' : 'high',
      explanation: `Span covers ${context.totalBeats} beats (~${totalMeasures} measures at ${context.beatsPerMeasure} beats/measure).`,
      limitations: measureNote,
    },
    {
      featureId: 'structure-density-contrast',
      value: densityContrastRatio,
      unit: 'ratio',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: 'medium',
      explanation: `Peak section density is ${peakSectionDensity} notes/measure vs. mean ${meanSectionDensity} notes/measure (contrast ${densityContrastRatio}x).`,
      limitations: measureNote,
    },
    {
      featureId: 'structure-recurring-motifs',
      value: recurringMotifCount,
      unit: 'motifs',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: 'medium',
      explanation: `Found ${recurringMotifCount} recurring 4-interval melodic contour motifs across sections.`,
    },
  ];

  return {
    totalBeats: context.totalBeats,
    estimatedMeasureCount: totalMeasures,
    measureBoundariesEstimated: context.measureBoundariesEstimated,
    sectionBuckets,
    meanSectionDensity,
    peakSectionDensity,
    densityContrastRatio,
    recurringMotifCount,
    motifRepetitionRatio,
    evidence,
  };
}
