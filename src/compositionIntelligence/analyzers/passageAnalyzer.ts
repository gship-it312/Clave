import type {
  FeatureEvidence,
  MeasureFeatureSummary,
  NormalizedNote,
  NormalizedPieceContext,
  PassageAnalysisFeatures,
  PassageHotspotCandidate,
  PitchReadingFeatures,
} from '../types';

function computePreviousAnchorByNoteId(
  notes: readonly NormalizedNote[]
): Map<string, number> {
  const prevMap = new Map<string, number>();
  const groups: Array<{ startBeat: number; anchorMidi: number; ids: string[] }> = [];

  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(n.startBeat - last.startBeat) <= 0.05) {
      last.ids.push(n.id);
      last.anchorMidi =
        n.hand === 'right'
          ? Math.max(last.anchorMidi, n.midi)
          : Math.min(last.anchorMidi, n.midi);
    } else {
      groups.push({ startBeat: n.startBeat, anchorMidi: n.midi, ids: [n.id] });
    }
  }

  for (let i = 1; i < groups.length; i++) {
    const leap = Math.abs(groups[i].anchorMidi - groups[i - 1].anchorMidi);
    for (const id of groups[i].ids) {
      prevMap.set(id, leap);
    }
  }

  return prevMap;
}

export function analyzePassages(
  context: NormalizedPieceContext,
  pitchReading: PitchReadingFeatures
): PassageAnalysisFeatures {
  const diatonicSet = new Set(pitchReading.diatonicPitchClasses);
  const rhLeapByNote = computePreviousAnchorByNoteId(context.rightNotes);
  const lhLeapByNote = computePreviousAnchorByNoteId(context.leftNotes);

  const measureSummaries: MeasureFeatureSummary[] = context.measures.map((slice) => {
    const rh = slice.notes.filter((n) => n.hand === 'right');
    const lh = slice.notes.filter((n) => n.hand === 'left');

    const rightMinMidi = rh.length > 0 ? Math.min(...rh.map((n) => n.midi)) : null;
    const rightMaxMidi = rh.length > 0 ? Math.max(...rh.map((n) => n.midi)) : null;
    const leftMinMidi = lh.length > 0 ? Math.min(...lh.map((n) => n.midi)) : null;
    const leftMaxMidi = lh.length > 0 ? Math.max(...lh.map((n) => n.midi)) : null;

    let maxChordSpanSemitones = 0;
    for (const cluster of slice.clusters) {
      if (cluster.rightNotes.length > 1) {
        const span =
          Math.max(...cluster.rightNotes.map((n) => n.midi)) -
          Math.min(...cluster.rightNotes.map((n) => n.midi));
        maxChordSpanSemitones = Math.max(maxChordSpanSemitones, span);
      }
      if (cluster.leftNotes.length > 1) {
        const span =
          Math.max(...cluster.leftNotes.map((n) => n.midi)) -
          Math.min(...cluster.leftNotes.map((n) => n.midi));
        maxChordSpanSemitones = Math.max(maxChordSpanSemitones, span);
      }
    }

    let maxLeapSemitones = 0;
    for (const n of slice.notes) {
      const leap = (n.hand === 'right' ? rhLeapByNote.get(n.id) : lhLeapByNote.get(n.id)) ?? 0;
      if (leap > maxLeapSemitones) maxLeapSemitones = leap;
    }

    const offBeatOnsetCount = slice.notes.filter((n) => {
      const frac = n.beatInMeasure - Math.floor(n.beatInMeasure);
      return frac > 0.08 && frac < 0.92;
    }).length;

    const simultaneousTwoHandCount = slice.clusters.filter(
      (c) => c.rightNotes.length > 0 && c.leftNotes.length > 0
    ).length;

    const nonDiatonicCount = slice.notes.filter((n) => !diatonicSet.has(n.pitchClass)).length;
    const notesPerBeat = Number((slice.noteCountSafe ?? slice.notes.length / Math.max(1, slice.durationBeats)).toFixed(3));

    // Normalized local demand index purely from local measure features (independent of total length)
    const densityScore = Math.min(1, notesPerBeat / 4);
    const spanScore = Math.min(1, maxChordSpanSemitones / 14);
    const leapScore = Math.min(1, maxLeapSemitones / 15);
    const twoHandScore = Math.min(1, simultaneousTwoHandCount / 4);
    const syncScore = slice.notes.length > 0 ? Math.min(1, offBeatOnsetCount / slice.notes.length) : 0;
    const accidentalScore = slice.notes.length > 0 ? Math.min(1, nonDiatonicCount / slice.notes.length) : 0;

    const localDemandIndex =
      slice.notes.length === 0
        ? 0
        : Number(
            Math.min(
              1,
              densityScore * 0.28 +
                leapScore * 0.22 +
                spanScore * 0.18 +
                twoHandScore * 0.14 +
                syncScore * 0.1 +
                accidentalScore * 0.08
            ).toFixed(4)
          );

    return {
      measureNumber: slice.measureNumber,
      startBeat: slice.startBeat,
      endBeat: slice.endBeat,
      noteCount: slice.notes.length,
      rightHandNoteCount: rh.length,
      leftHandNoteCount: lh.length,
      notesPerBeat,
      rightMinMidi,
      rightMaxMidi,
      leftMinMidi,
      leftMaxMidi,
      maxChordSpanSemitones,
      maxLeapSemitones,
      offBeatOnsetCount,
      simultaneousTwoHandCount,
      nonDiatonicCount,
      localDemandIndex,
    };
  });

  const nonZero = measureSummaries.filter((m) => m.noteCount > 0);
  const meanDemand =
    nonZero.length > 0
      ? nonZero.reduce((acc, m) => acc + m.localDemandIndex, 0) / nonZero.length
      : 0;
  const maxDemand = nonZero.length > 0 ? Math.max(...nonZero.map((m) => m.localDemandIndex)) : 0;
  const hotspotThreshold = Math.max(0.32, Math.min(0.65, meanDemand + 0.12));

  const elevatedMeasures = measureSummaries.filter(
    (m) => m.noteCount > 0 && (m.localDemandIndex >= hotspotThreshold || (maxDemand >= 0.45 && m.localDemandIndex >= maxDemand * 0.85))
  );

  // Merge adjacent elevated measures into windows (max width 4 measures)
  const windows: MeasureFeatureSummary[][] = [];
  for (const m of elevatedMeasures) {
    const lastWindow = windows[windows.length - 1];
    if (
      lastWindow &&
      m.measureNumber === lastWindow[lastWindow.length - 1].measureNumber + 1 &&
      lastWindow.length < 4
    ) {
      lastWindow.push(m);
    } else {
      windows.push([m]);
    }
  }

  const evidence: FeatureEvidence[] = [];
  const hotspots: PassageHotspotCandidate[] = windows
    .map((win) => {
      const startMeasure = win[0].measureNumber;
      const endMeasure = win[win.length - 1].measureNumber;
      const peakLocalDemandIndex = Number(
        Math.max(...win.map((m) => m.localDemandIndex)).toFixed(4)
      );
      const meanLocalDemandIndex = Number(
        (win.reduce((acc, m) => acc + m.localDemandIndex, 0) / win.length).toFixed(4)
      );

      const peakDensity = Math.max(...win.map((m) => m.notesPerBeat));
      const peakLeap = Math.max(...win.map((m) => m.maxLeapSemitones));
      const peakSpan = Math.max(...win.map((m) => m.maxChordSpanSemitones));
      const totalTwoHand = win.reduce((acc, m) => acc + m.simultaneousTwoHandCount, 0);
      const totalOffBeat = win.reduce((acc, m) => acc + m.offBeatOnsetCount, 0);
      const totalNonDiatonic = win.reduce((acc, m) => acc + m.nonDiatonicCount, 0);

      const reasons: string[] = [];
      if (peakDensity >= 2) reasons.push(`elevated note density (${peakDensity} notes/beat)`);
      if (peakLeap >= 10) reasons.push(`wide melodic leap (${peakLeap} semitones)`);
      if (peakSpan >= 9) reasons.push(`wide simultaneous chord span (${peakSpan} semitones)`);
      if (totalTwoHand >= 2) reasons.push(`frequent two-hand coordination (${totalTwoHand} simultaneous clusters)`);
      if (totalOffBeat >= 2) reasons.push(`off-beat rhythmic activity (${totalOffBeat} off-beat onsets)`);
      if (totalNonDiatonic >= 2) reasons.push(`chromatic/non-diatonic pitches (${totalNonDiatonic} notes)`);
      if (reasons.length === 0) reasons.push('elevated combined local musical demand');

      const featureId = `passage-hotspot-m${startMeasure}-m${endMeasure}`;
      evidence.push({
        featureId,
        value: peakLocalDemandIndex,
        unit: 'demand-index (0-1)',
        epistemicStatus: 'inferred',
        source: context.evidenceSource,
        confidence: context.handProvenance.effectiveConfidence,
        explanation: `Estimated mm. ${startMeasure}–${endMeasure} show elevated local demand (${peakLocalDemandIndex}): ${reasons.join(', ')}.`,
        measureRange: [startMeasure, endMeasure],
        limitations: context.measureBoundariesEstimated
          ? ['Measure numbers are estimated from beat offsets and time signature.']
          : undefined,
      });

      return {
        startMeasure,
        endMeasure,
        peakLocalDemandIndex,
        meanLocalDemandIndex,
        measureBoundariesEstimated: context.measureBoundariesEstimated,
        reasons,
        evidenceIds: [featureId],
      };
    })
    .sort((a, b) => b.peakLocalDemandIndex - a.peakLocalDemandIndex || a.startMeasure - b.startMeasure)
    .slice(0, 6);

  return {
    measureSummaries,
    hotspots,
    measureBoundariesEstimated: context.measureBoundariesEstimated,
    evidence,
  };
}

// Type guard extension avoids unused field complaints while keeping strict types clean
declare module '../types' {
  interface MeasureSlice {
    noteCountSafe?: number;
  }
}
