import type {
  DurationDistribution,
  EvidenceStatus,
  FeatureEvidence,
  MeterFamily,
  NormalizedNote,
  NormalizedPieceContext,
  RhythmMeterFeatures,
} from '../types';

function classifyMeterFamily(timeSignature: [number, number]): MeterFamily {
  const [num, den] = timeSignature;
  if ((den === 8 || den === 16) && num >= 6 && num % 3 === 0) {
    return 'compound';
  }
  if (num === 3 || num === 9) {
    return 'triple';
  }
  if (num === 2 || num === 4) {
    return 'duple';
  }
  return 'irregular';
}

function classifyDurations(notes: readonly NormalizedNote[]): DurationDistribution {
  const dist: DurationDistribution = {
    wholeOrLonger: 0,
    half: 0,
    quarter: 0,
    eighth: 0,
    sixteenthOrFaster: 0,
  };

  for (const note of notes) {
    const d = note.durationBeats;
    if (d >= 3.85) dist.wholeOrLonger++;
    else if (d >= 1.85) dist.half++;
    else if (d >= 0.9) dist.quarter++;
    else if (d >= 0.45) dist.eighth++;
    else dist.sixteenthOrFaster++;
  }

  return dist;
}

function isDottedLikeDuration(durationBeats: number): boolean {
  const targets = [3, 1.5, 0.75, 0.375];
  return targets.some((t) => Math.abs(durationBeats - t) <= 0.04);
}

function computeEstimatedRestRatio(
  notes: readonly NormalizedNote[],
  totalBeats: number
): number {
  if (totalBeats <= 0 || notes.length === 0) return totalBeats > 0 ? 1 : 0;

  const intervals = notes
    .map((n) => [n.startBeat, Math.min(totalBeats, n.endBeat)] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  if (intervals.length === 0) return 1;

  let covered = 0;
  let curStart = intervals[0][0];
  let curEnd = intervals[0][1];
  for (let i = 1; i < intervals.length; i++) {
    const [s, e] = intervals[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      covered += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  covered += curEnd - curStart;

  const silence = Math.max(0, totalBeats - covered);
  return Number((silence / totalBeats).toFixed(4));
}

export function analyzeRhythmMeter(context: NormalizedPieceContext): RhythmMeterFeatures {
  const meterFamily = classifyMeterFamily(context.timeSignature);
  const durations = classifyDurations(context.notes);

  const dottedLikeCount = context.notes.filter((n) => isDottedLikeDuration(n.durationBeats)).length;
  const dottedLikeRatio =
    context.notes.length > 0 ? Number((dottedLikeCount / context.notes.length).toFixed(4)) : 0;

  const estimatedRestBeatRatio = computeEstimatedRestRatio(context.notes, context.totalBeats);

  let offBeatOnsetCount = 0;
  let syncopationHeuristicCount = 0;

  for (const note of context.notes) {
    const frac = note.beatInMeasure - Math.floor(note.beatInMeasure);
    const isOffBeat = frac > 0.08 && frac < 0.92;
    if (isOffBeat) {
      offBeatOnsetCount++;
      const nextBeatBoundary = Math.floor(note.startBeat) + 1;
      if (note.endBeat > nextBeatBoundary + 0.25) {
        syncopationHeuristicCount++;
      }
    } else if (note.endBeat > (note.measureIndex + 1) * context.beatsPerMeasure + 0.15) {
      // Held across estimated barline
      syncopationHeuristicCount++;
    }
  }

  const offBeatOnsetRatio =
    context.notes.length > 0 ? Number((offBeatOnsetCount / context.notes.length).toFixed(4)) : 0;

  const beatsMap = new Map<number, number>();
  for (const n of context.notes) {
    const beatBucket = Math.floor(n.startBeat);
    beatsMap.set(beatBucket, (beatsMap.get(beatBucket) ?? 0) + 1);
  }
  const effectiveBeats = Math.max(1, context.totalBeats);
  const meanNotesPerBeat = Number((context.notes.length / effectiveBeats).toFixed(3));
  const peakNotesPerBeat = beatsMap.size > 0 ? Math.max(...beatsMap.values()) : 0;

  const measureNoteCounts = context.measures.map((m) => m.notes.length);
  const meanNotesPerMeasure = Number(
    (context.notes.length / Math.max(1, context.totalMeasures)).toFixed(2)
  );
  const peakNotesPerMeasure = measureNoteCounts.length > 0 ? Math.max(...measureNoteCounts) : 0;

  const tupletStatus: EvidenceStatus = context.sourceMetadata.hasExplicitTupletData
    ? 'measured'
    : 'unknown';

  const measureLimitation = context.measureBoundariesEstimated
    ? ['Measure boundaries and barline ties are estimated from beat offsets and time signature.']
    : undefined;

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'rhythm-meter-family',
      value: `${context.timeSignature[0]}/${context.timeSignature[1]} (${meterFamily})`,
      epistemicStatus: 'measured',
      source: context.evidenceSource,
      confidence: 'high',
      explanation: `Time signature ${context.timeSignature[0]}/${context.timeSignature[1]} (${meterFamily} meter, ${context.beatsPerMeasure} quarter-note beats per measure).`,
    },
    {
      featureId: 'rhythm-offbeat-ratio',
      value: offBeatOnsetRatio,
      unit: 'ratio',
      epistemicStatus: 'measured',
      source: context.evidenceSource,
      confidence: context.sourceKind === 'midi' ? 'medium' : 'high',
      explanation: `${offBeatOnsetCount} of ${context.notes.length} note onsets occur off the integer beat grid (${syncopationHeuristicCount} syncopation heuristic events).`,
      limitations: measureLimitation,
    },
    {
      featureId: 'rhythm-mean-notes-per-beat',
      value: meanNotesPerBeat,
      unit: 'notes/beat',
      epistemicStatus: 'measured',
      source: context.evidenceSource,
      confidence: 'high',
      explanation: `Average density is ${meanNotesPerBeat} notes/beat (peak ${peakNotesPerBeat} notes in a single beat).`,
    },
    {
      featureId: 'rhythm-dotted-ratio',
      value: dottedLikeRatio,
      unit: 'ratio',
      epistemicStatus: 'inferred',
      source: context.evidenceSource,
      confidence: context.sourceKind === 'midi' ? 'low' : 'medium',
      explanation: `${dottedLikeCount} notes match dotted-duration beat ratios (3, 1.5, 0.75, or 0.375 beats).`,
      limitations:
        context.sourceKind === 'midi'
          ? ['MIDI note durations may reflect performance staccato/tenuto rather than notated dotted rhythms.']
          : undefined,
    },
    {
      featureId: 'rhythm-tuplets',
      value: tupletStatus === 'measured' ? 'explicit-tuplet-data' : 'unknown',
      epistemicStatus: tupletStatus,
      source: tupletStatus === 'measured' ? context.evidenceSource : 'unknown',
      confidence: tupletStatus === 'measured' ? 'medium' : 'low',
      explanation:
        tupletStatus === 'measured'
          ? 'Tuplet subdivisions are explicitly represented in source metadata.'
          : 'Explicit tuplet groupings are not preserved in the normalized NoteEvent model.',
      limitations: ['Normalized NoteEvent timestamps do not label notated tuplets explicitly.'],
    },
  ];

  return {
    timeSignature: context.timeSignature,
    beatsPerMeasure: context.beatsPerMeasure,
    meterFamily,
    durations,
    dottedLikeCount,
    dottedLikeRatio,
    estimatedRestBeatRatio,
    offBeatOnsetCount,
    offBeatOnsetRatio,
    syncopationHeuristicCount,
    tupletStatus,
    meanNotesPerBeat,
    peakNotesPerBeat,
    meanNotesPerMeasure,
    peakNotesPerMeasure,
    evidence,
  };
}
