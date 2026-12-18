import type {
  AccompanimentPatternHint,
  FeatureEvidence,
  NormalizedNote,
  NormalizedPieceContext,
  TextureCoordinationFeatures,
} from '../types';

function mergeIntervalsDuration(notes: readonly NormalizedNote[], maxBeat: number): number {
  const intervals = notes
    .map((n) => [n.startBeat, Math.min(maxBeat, n.endBeat)] as const)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (intervals.length === 0) return 0;

  let total = 0;
  let cs = intervals[0][0];
  let ce = intervals[0][1];
  for (let i = 1; i < intervals.length; i++) {
    const [s, e] = intervals[i];
    if (s <= ce) ce = Math.max(ce, e);
    else {
      total += ce - cs;
      cs = s;
      ce = e;
    }
  }
  return total + (ce - cs);
}

function computeTwoHandOverlapDuration(
  rightNotes: readonly NormalizedNote[],
  leftNotes: readonly NormalizedNote[]
): number {
  if (rightNotes.length === 0 || leftNotes.length === 0) return 0;

  const merge = (notes: readonly NormalizedNote[]): Array<[number, number]> => {
    const sorted = notes
      .map((n) => [n.startBeat, n.endBeat] as [number, number])
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out: Array<[number, number]> = [];
    for (const [s, e] of sorted) {
      const last = out[out.length - 1];
      if (last && s <= last[1]) last[1] = Math.max(last[1], e);
      else out.push([s, e]);
    }
    return out;
  };

  const r = merge(rightNotes);
  const l = merge(leftNotes);
  let i = 0;
  let j = 0;
  let overlap = 0;
  while (i < r.length && j < l.length) {
    const start = Math.max(r[i][0], l[j][0]);
    const end = Math.min(r[i][1], l[j][1]);
    if (end > start) overlap += end - start;
    if (r[i][1] < l[j][1]) i++;
    else j++;
  }
  return overlap;
}

function detectAlbertiLikePattern(leftNotes: readonly NormalizedNote[]): boolean {
  // Look for recurring low-high-mid-high arpeggio / broken-chord cycles in single-note LH sequences
  if (leftNotes.length < 8) return false;
  let matchingWindows = 0;
  for (let i = 0; i <= leftNotes.length - 4; i++) {
    const a = leftNotes[i];
    const b = leftNotes[i + 1];
    const c = leftNotes[i + 2];
    const d = leftNotes[i + 3];
    if (
      b.startBeat > a.startBeat &&
      c.startBeat > b.startBeat &&
      d.startBeat > c.startBeat &&
      b.midi === d.midi &&
      b.midi > c.midi &&
      c.midi > a.midi
    ) {
      matchingWindows++;
    }
  }
  return matchingWindows >= 2;
}

function detectAlternatingBassChord(context: NormalizedPieceContext): boolean {
  const lhClusters = context.onsetClusters.filter((c) => c.leftNotes.length > 0);
  if (lhClusters.length < 4) return false;
  let alternatingTransitions = 0;
  for (let i = 1; i < lhClusters.length; i++) {
    const prev = lhClusters[i - 1].leftNotes.length;
    const curr = lhClusters[i].leftNotes.length;
    if ((prev === 1 && curr >= 2) || (prev >= 2 && curr === 1)) {
      alternatingTransitions++;
    }
  }
  return alternatingTransitions >= 3;
}

export function analyzeTextureCoordination(
  context: NormalizedPieceContext
): TextureCoordinationFeatures {
  const hasRight = context.rightNotes.length > 0;
  const hasLeft = context.leftNotes.length > 0;
  const activeHandsCount = (hasRight ? 1 : 0) + (hasLeft ? 1 : 0);

  const totalClusters = context.onsetClusters.length;
  const simultaneousTwoHandClusterCount = context.onsetClusters.filter(
    (c) => c.rightNotes.length > 0 && c.leftNotes.length > 0
  ).length;
  const simultaneousTwoHandClusterRatio =
    totalClusters > 0
      ? Number((simultaneousTwoHandClusterCount / totalClusters).toFixed(4))
      : 0;

  const independentOnsetCount = totalClusters - simultaneousTwoHandClusterCount;
  const independentOnsetRatio =
    totalClusters > 0 ? Number((independentOnsetCount / totalClusters).toFixed(4)) : 0;

  const totalSoundingBeats = mergeIntervalsDuration(context.notes, Math.max(context.totalBeats, 1));
  const twoHandOverlapBeats = computeTwoHandOverlapDuration(context.rightNotes, context.leftNotes);
  const activeTwoHandBeatOverlapRatio =
    totalSoundingBeats > 0
      ? Number(Math.min(1, twoHandOverlapBeats / totalSoundingBeats).toFixed(4))
      : 0;

  let differingDurationPairs = 0;
  for (const cluster of context.onsetClusters) {
    if (cluster.rightNotes.length > 0 && cluster.leftNotes.length > 0) {
      const rDur = Math.max(...cluster.rightNotes.map((n) => n.durationBeats));
      const lDur = Math.max(...cluster.leftNotes.map((n) => n.durationBeats));
      if (Math.abs(rDur - lDur) > 0.2) {
        differingDurationPairs++;
      }
    }
  }
  const differingDurationRatio =
    simultaneousTwoHandClusterCount > 0
      ? differingDurationPairs / simultaneousTwoHandClusterCount
      : 0;

  const hasConcurrentTwoHandActivity =
    activeTwoHandBeatOverlapRatio > 0.02 || simultaneousTwoHandClusterCount > 0;
  const concurrencyScale = hasConcurrentTwoHandActivity
    ? Math.min(1, activeTwoHandBeatOverlapRatio * 2 + (simultaneousTwoHandClusterCount > 0 ? 0.35 : 0))
    : 0;

  const rhythmicIndependenceScore =
    activeHandsCount < 2 || !hasConcurrentTwoHandActivity
      ? 0
      : Number(
          Math.min(
            1,
            (independentOnsetRatio * 0.65 + differingDurationRatio * 0.35) * concurrencyScale
          ).toFixed(4)
        );

  let handCrossingCount = 0;
  let rhCursor = 0;
  let activeRh: NormalizedNote[] = [];
  for (const lh of context.leftNotes) {
    // Prune RH notes that can never overlap this or any later LH note
    if (activeRh.length > 0) {
      activeRh = activeRh.filter(
        (rh) => rh.startBeat >= lh.startBeat - 0.05 || rh.endBeat > lh.startBeat - 0.05
      );
    }
    while (
      rhCursor < context.rightNotes.length &&
      context.rightNotes[rhCursor].startBeat <= lh.endBeat + 0.05
    ) {
      const candidate = context.rightNotes[rhCursor];
      if (candidate.startBeat >= lh.startBeat - 0.05 || candidate.endBeat > lh.startBeat - 0.05) {
        activeRh.push(candidate);
      }
      rhCursor++;
    }
    for (const rh of activeRh) {
      const overlaps =
        Math.min(lh.endBeat, rh.endBeat) - Math.max(lh.startBeat, rh.startBeat) > 0.05 ||
        Math.abs(lh.startBeat - rh.startBeat) <= 0.05;
      if (overlaps && lh.midi > rh.midi) {
        handCrossingCount++;
        break;
      }
    }
  }

  const patterns: AccompanimentPatternHint[] = [];
  if (activeHandsCount === 1) {
    patterns.push('single-hand-line');
  } else {
    const multiNoteClusters = context.onsetClusters.filter((c) => c.notes.length >= 3).length;
    if (
      simultaneousTwoHandClusterRatio >= 0.7 &&
      multiNoteClusters >= Math.max(2, totalClusters * 0.4)
    ) {
      patterns.push('block-chords');
    }
    if (detectAlbertiLikePattern(context.leftNotes)) {
      patterns.push('alberti-or-broken-chord');
    }
    if (detectAlternatingBassChord(context)) {
      patterns.push('alternating-bass-chord');
    }
    const hasAlberti = patterns.includes('alberti-or-broken-chord');
    const hasAlternatingBass = patterns.includes('alternating-bass-chord');
    const hasBlockChords = patterns.includes('block-chords');
    const parallelPairs = context.onsetClusters.filter(
      (c) =>
        c.rightNotes.length === 1 &&
        c.leftNotes.length === 1 &&
        Math.abs(c.rightNotes[0].durationBeats - c.leftNotes[0].durationBeats) <= 0.1
    ).length;
    const isParallelMotion = totalClusters >= 4 && parallelPairs / totalClusters >= 0.7;
    if (isParallelMotion) {
      patterns.push('parallel-motion');
    }

    const rhOnlyClusters = context.onsetClusters.filter(
      (c) => c.rightNotes.length > 0 && c.leftNotes.length === 0
    ).length;
    const lhOnlyClusters = context.onsetClusters.filter(
      (c) => c.leftNotes.length > 0 && c.rightNotes.length === 0
    ).length;
    const distinctLhPitches = new Set(context.leftNotes.map((n) => n.midi)).size;
    const distinctRhPitches = new Set(context.rightNotes.map((n) => n.midi)).size;

    if (
      !hasAlberti &&
      !hasAlternatingBass &&
      !hasBlockChords &&
      !isParallelMotion &&
      rhythmicIndependenceScore >= 0.5 &&
      simultaneousTwoHandClusterRatio <= 0.35 &&
      rhOnlyClusters >= 4 &&
      lhOnlyClusters >= 4 &&
      context.leftNotes.length >= 6 &&
      context.rightNotes.length >= 6 &&
      distinctLhPitches >= 3 &&
      distinctRhPitches >= 3
    ) {
      patterns.push('independent-counterpoint');
    } else if (
      context.rightNotes.length > context.leftNotes.length * 1.25 ||
      context.leftNotes.length > context.rightNotes.length * 1.25
    ) {
      patterns.push('melody-plus-accompaniment');
    }
  }

  const handConfidence = context.handProvenance.effectiveConfidence;
  const handLimitation = context.handProvenance.hasProvisionalAssignments
    ? ['Texture and two-hand coordination confidence is reduced because hand assignment relies on pitch-fallback heuristics.']
    : undefined;

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'texture-two-hand-overlap-ratio',
      value: activeTwoHandBeatOverlapRatio,
      unit: 'ratio',
      epistemicStatus: context.handProvenance.hasProvisionalAssignments ? 'inferred' : 'measured',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `Assigned right and left hands overlap across ${Math.round(activeTwoHandBeatOverlapRatio * 100)}% of active sounding beats (${simultaneousTwoHandClusterCount} simultaneous two-hand onsets).`,
      limitations: handLimitation,
    },
    {
      featureId: 'texture-rhythmic-independence',
      value: rhythmicIndependenceScore,
      unit: 'index (0-1)',
      epistemicStatus: 'inferred',
      source: context.evidenceSource,
      confidence: handConfidence,
      explanation: `Rhythmic independence index is ${rhythmicIndependenceScore} (${independentOnsetCount} independent-hand onset clusters out of ${totalClusters}).`,
      limitations: handLimitation,
    },
    {
      featureId: 'texture-patterns',
      value: patterns.join(', ') || 'mixed',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: handConfidence,
      explanation: `Detected texture pattern indicators: ${patterns.join(', ') || 'mixed'}.`,
      limitations: handLimitation,
    },
  ];

  return {
    activeHandsCount,
    simultaneousTwoHandClusterCount,
    simultaneousTwoHandClusterRatio,
    activeTwoHandBeatOverlapRatio,
    independentOnsetCount,
    independentOnsetRatio,
    rhythmicIndependenceScore,
    handCrossingCount,
    accompanimentPatterns: patterns,
    handSpecificConfidence: handConfidence,
    evidence,
  };
}
