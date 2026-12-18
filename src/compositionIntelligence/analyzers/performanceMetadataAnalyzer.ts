import type {
  EvidenceStatus,
  FeatureEvidence,
  NormalizedPieceContext,
  PerformanceMetadataFeatures,
} from '../types';

export function analyzePerformanceMetadata(
  context: NormalizedPieceContext
): PerformanceMetadataFeatures {
  const velocities = context.notes
    .map((n) => n.velocity)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const velocityPresentCount = velocities.length;
  const velocityCoverageRatio =
    context.notes.length > 0
      ? Number((velocityPresentCount / context.notes.length).toFixed(4))
      : 0;

  let velocityMin: number | null = null;
  let velocityMax: number | null = null;
  let velocityStdDev: number | null = null;
  let velocityUniformOrSynthetic = true;

  if (velocities.length > 0) {
    velocityMin = Math.min(...velocities);
    velocityMax = Math.max(...velocities);
    const distinctCount = new Set(velocities).size;
    const mean = velocities.reduce((a, b) => a + b, 0) / velocities.length;
    const variance =
      velocities.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / velocities.length;
    velocityStdDev = Number(Math.sqrt(variance).toFixed(2));
    // Synthetic defaults often assign a single constant or 1 per-hand constant (distinct <= 2)
    velocityUniformOrSynthetic = distinctCount <= 2 || velocityMax - velocityMin <= 2;
  }

  const velocityDynamicsStatus: EvidenceStatus =
    velocityPresentCount >= 4 && !velocityUniformOrSynthetic ? 'measured' : 'unknown';

  const hasPedal =
    Boolean(context.sourceMetadata.hasExplicitPedalData) &&
    (context.sourceMetadata.pedalEventCount ?? 0) > 0;
  const sustainPedalStatus: EvidenceStatus = hasPedal ? 'measured' : 'unknown';

  const articulationStatus: EvidenceStatus = context.sourceMetadata.hasExplicitArticulationData
    ? 'measured'
    : 'unknown';

  const scoreDynamicsStatus: EvidenceStatus = context.sourceMetadata.hasExplicitDynamicsData
    ? 'measured'
    : velocityDynamicsStatus === 'measured'
      ? 'inferred'
      : 'unknown';

  const tempoChangeCount = context.sourceMetadata.tempoChangeCount ?? 0;
  const tempoSource = context.sourceMetadata.tempoSource;
  const tempoAssumedDefault = tempoSource === 'default';
  const tempoChangesStatus: EvidenceStatus =
    tempoChangeCount > 0
      ? 'measured'
      : tempoAssumedDefault
        ? 'unknown'
        : context.sourceKind === 'midi'
          ? 'inferred'
          : 'unknown';

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'performance-default-tempo',
      value: context.defaultTempo,
      unit: 'bpm',
      epistemicStatus: tempoAssumedDefault ? 'inferred' : 'measured',
      source: tempoAssumedDefault ? 'inferred' : context.evidenceSource,
      confidence: tempoAssumedDefault
        ? 'low'
        : context.sourceKind === 'midi'
          ? 'medium'
          : 'high',
      explanation: tempoAssumedDefault
        ? `No MIDI tempo event was found; ${context.defaultTempo} BPM was assumed for playback so tempo demand is neutralised.`
        : `Nominal default tempo is ${context.defaultTempo} BPM${tempoChangeCount > 1 ? ` (${tempoChangeCount} tempo events noted in source)` : ''}.`,
      limitations: [
        tempoAssumedDefault
          ? 'Assumed 90 BPM default tempo is excluded from difficulty weighting because the MIDI file had no tempo event.'
          : 'Nominal BPM metadata does not determine difficulty alone or capture unmarked rubato/ritardando.',
      ],
    },
    {
      featureId: 'performance-velocity-dynamics',
      value:
        velocityDynamicsStatus === 'measured' && velocityStdDev !== null
          ? velocityStdDev
          : 'unknown',
      unit: velocityDynamicsStatus === 'measured' ? 'stddev' : undefined,
      epistemicStatus: velocityDynamicsStatus,
      source: velocityDynamicsStatus === 'measured' ? context.evidenceSource : 'unknown',
      confidence: velocityDynamicsStatus === 'measured' ? 'medium' : 'low',
      explanation:
        velocityDynamicsStatus === 'measured'
          ? `Velocity varies across ${velocityPresentCount} notes (range ${velocityMin}–${velocityMax}, std dev ${velocityStdDev}).`
          : velocityPresentCount > 0
            ? 'Velocity values are uniform or synthetic; dynamic contrast cannot be determined reliably.'
            : 'No expressive velocity data is present in the source notes.',
    },
    {
      featureId: 'sustain-pedal-usage',
      value: hasPedal ? (context.sourceMetadata.pedalEventCount ?? 0) : 'unknown',
      unit: hasPedal ? 'events' : undefined,
      epistemicStatus: sustainPedalStatus,
      source: hasPedal ? context.evidenceSource : 'unknown',
      confidence: hasPedal ? 'high' : 'low',
      explanation: hasPedal
        ? `Source includes ${context.sourceMetadata.pedalEventCount} explicit sustain pedal events.`
        : 'Pedal intent is unknown because sustain pedal data is not present in the normalized Piece.',
      limitations: hasPedal
        ? undefined
        : ['Absence of pedal data does not indicate that sustain pedal is omitted or unneeded in performance.'],
    },
    {
      featureId: 'score-articulation',
      value: articulationStatus === 'measured' ? 'explicit' : 'unknown',
      epistemicStatus: articulationStatus,
      source: articulationStatus === 'measured' ? context.evidenceSource : 'unknown',
      confidence: articulationStatus === 'measured' ? 'medium' : 'low',
      explanation:
        articulationStatus === 'measured'
          ? 'Explicit articulation markings were preserved from source notation.'
          : 'Articulation markings (slurs, staccato, accents) are not preserved in the normalized Piece.',
    },
    {
      featureId: 'score-dynamics',
      value: scoreDynamicsStatus === 'unknown' ? 'unknown' : velocityDynamicsStatus === 'measured' ? 'velocity-inferred' : 'explicit',
      epistemicStatus: scoreDynamicsStatus,
      source: scoreDynamicsStatus === 'unknown' ? 'unknown' : context.evidenceSource,
      confidence: scoreDynamicsStatus === 'unknown' ? 'low' : 'medium',
      explanation:
        scoreDynamicsStatus === 'unknown'
          ? 'Explicit dynamic markings are not preserved in the normalized Piece.'
          : 'Dynamic markings or velocity variation are present in the source.',
    },
  ];

  return {
    defaultTempoBpm: context.defaultTempo,
    tempoSource,
    tempoChangeCount,
    tempoChangesStatus,
    velocityPresentCount,
    velocityCoverageRatio,
    velocityMin,
    velocityMax,
    velocityStdDev,
    velocityUniformOrSynthetic,
    velocityDynamicsStatus,
    sustainPedalStatus,
    articulationStatus,
    scoreDynamicsStatus,
    evidence,
  };
}
