import {
  DIFFICULTY_MODEL_VERSION,
  type CompositionFeatureExtractionResult,
  type DemandingPassageSummary,
  type DifficultyBand,
  type DifficultyDimension,
  type EvidenceConfidence,
} from '../types';

export interface DifficultyProfileResult {
  difficultyModelVersion: string;
  overallDifficulty: DifficultyBand;
  overallDifficultyScore: number;
  typicalDifficulty: DifficultyBand;
  typicalDifficultyScore: number;
  peakDifficulty: DifficultyBand;
  peakDifficultyScore: number;
  dimensions: DifficultyDimension[];
  demandingPassages: DemandingPassageSummary[];
  confidence: EvidenceConfidence;
}

function clampScore(val: number): number {
  return Number(Math.max(1.0, Math.min(6.0, val)).toFixed(2));
}

export function scoreToDifficultyBand(score: number): DifficultyBand {
  if (score < 1.8) return 'Foundational';
  if (score < 2.6) return 'Beginner';
  if (score < 3.4) return 'Early Intermediate';
  if (score < 4.2) return 'Intermediate';
  if (score < 5.0) return 'Upper Intermediate';
  return 'Advanced';
}

function pickEvidence(
  features: CompositionFeatureExtractionResult,
  ids: readonly string[]
): string[] {
  return ids.filter((id) => features.allEvidence.some((e) => e.featureId === id));
}

function minConfidence(a: EvidenceConfidence, b: EvidenceConfidence): EvidenceConfidence {
  const rank: Record<EvidenceConfidence, number> = { low: 0, medium: 1, high: 2 };
  return rank[a] <= rank[b] ? a : b;
}

/**
 * Computes a transparent, length-normalized, outlier-resistant multidimensional
 * difficulty estimate from Phase 1 features without mutating `Piece`.
 */
export function estimateDifficultyProfile(
  features: CompositionFeatureExtractionResult
): DifficultyProfileResult {
  const {
    context,
    pitchReading,
    rhythmMeter,
    harmony,
    textureCoordination,
    techniqueMovement,
    structure,
    performanceMetadata,
    passages,
  } = features;

  const noteCount = Math.max(1, context.notes.length);
  const handConfidence = context.handProvenance.effectiveConfidence;
  const handAssignmentProvisional = handConfidence === 'low';
  const tempoAssumedDefault = performanceMetadata.tempoSource === 'default';

  // 1. Reading dimension (key signature, chromaticism, register shifts, hand spans; normalized)
  const keyAccFactor = Math.min(1.4, Math.abs(context.sharpsOrFlats) * 0.28);
  // Require >= 2 non-diatonic notes so 1 stray chromatic tone does not skew reading level
  const effectiveNonDiatonicRatio =
    pitchReading.nonDiatonicNoteCount >= 2 ? Math.min(0.4, pitchReading.nonDiatonicNoteRatio) : 0;
  const chromaticFactor = effectiveNonDiatonicRatio * 3.5;
  const avgHandSpan =
    textureCoordination.activeHandsCount === 2
      ? (pitchReading.rightHandRange.spanSemitones + pitchReading.leftHandRange.spanSemitones) / 2
      : Math.max(pitchReading.rightHandRange.spanSemitones, pitchReading.leftHandRange.spanSemitones);
  const spanReadingFactor = Math.min(1.5, Math.max(0, avgHandSpan - 7) / 14);
  const regShiftsPerMeasure =
    (pitchReading.rightHandRange.registerShiftCount +
      pitchReading.leftHandRange.registerShiftCount) /
    Math.max(1, context.totalMeasures);
  const shiftFactor = Math.min(1.0, regShiftsPerMeasure * 0.55);
  const dualStaffFactor =
    pitchReading.rightHandRange.noteCount >= 3 && pitchReading.leftHandRange.noteCount >= 3
      ? 0.45
      : 0;

  const readingLevel = clampScore(
    1.0 + keyAccFactor + chromaticFactor + spanReadingFactor + shiftFactor + dualStaffFactor
  );
  const readingConfidence = minConfidence(
    handConfidence,
    pitchReading.ledgerLineReadingStatus === 'unknown' ? 'medium' : 'high'
  );

  // 2. Rhythm dimension (normalized note-value ratios, off-beats, syncopation, meter family; NOT raw count)
  const { durations } = rhythmMeter;
  const fastRatio = (durations.eighth * 0.55 + durations.sixteenthOrFaster * 1.15) / noteCount;
  const meterBonus =
    rhythmMeter.meterFamily === 'irregular'
      ? 1.1
      : rhythmMeter.meterFamily === 'compound'
        ? 0.75
        : rhythmMeter.meterFamily === 'triple'
          ? 0.35
          : 0;
  // Steady non-syncopated subdivisions (e.g., regular eighth-note scales or triplets without ties)
  // should not receive the full syncopated off-beat penalty.
  const offBeatSyncWeight =
    rhythmMeter.syncopationHeuristicCount >= 2
      ? 2.8
      : rhythmMeter.syncopationHeuristicCount === 1
        ? 1.4
        : 0.45;
  const offBeatFactor =
    rhythmMeter.offBeatOnsetCount >= 3
      ? Math.min(1.4, rhythmMeter.offBeatOnsetRatio * offBeatSyncWeight)
      : 0;
  const syncFactor =
    rhythmMeter.syncopationHeuristicCount >= 2
      ? Math.min(1.1, (rhythmMeter.syncopationHeuristicCount / Math.max(4, context.totalMeasures)) * 0.65)
      : 0;
  const dottedFactor =
    rhythmMeter.dottedLikeCount >= 3 ? Math.min(0.7, rhythmMeter.dottedLikeRatio * 2.0) : 0;
  const tupletFactor = rhythmMeter.tupletStatus === 'measured' ? 0.55 : 0;
  const densityFactor = Math.min(1.1, Math.max(0, rhythmMeter.meanNotesPerBeat - 0.8) * 0.38);

  const rhythmLevel = clampScore(
    1.0 +
      fastRatio * 1.6 +
      meterBonus +
      offBeatFactor +
      syncFactor +
      dottedFactor +
      tupletFactor +
      densityFactor
  );

  // 3. Technique / movement (65% typical chord span + 35% max span so 1 outlier doesn't dominate)
  const blendedSpan =
    Math.max(techniqueMovement.typicalRightHandSpanSemitones, techniqueMovement.typicalLeftHandSpanSemitones) *
      0.65 +
    Math.max(techniqueMovement.maxRightHandSpanSemitones, techniqueMovement.maxLeftHandSpanSemitones) *
      0.35;
  const chordSizeMax = Math.max(
    techniqueMovement.maxRightChordSize,
    techniqueMovement.maxLeftChordSize
  );
  const chordDensityFactor = chordSizeMax > 1 ? Math.min(1.4, (chordSizeMax - 1) * 0.45) : 0;
  const spanFactor = Math.min(1.3, blendedSpan / 10);
  // Normalize leaps per 16 notes and cap outlier leaps; tempo subtly scales leap agility demand
  const leapsPer16Notes =
    ((techniqueMovement.largeLeapCount + techniqueMovement.consecutiveLargeLeapCount * 0.5) /
      Math.max(16, noteCount)) *
    16;
  const leapTempoScale = tempoAssumedDefault
    ? 1
    : Math.min(1.15, Math.max(0.72, performanceMetadata.defaultTempoBpm / 92));
  const leapFactor = Math.min(1.45, leapsPer16Notes * 0.36 * leapTempoScale);
  const fastRunFactor = Math.min(1.25, techniqueMovement.fastSequenceRunCount * 0.5);
  const shiftPerMeasure = techniqueMovement.estimatedPositionShiftCount / Math.max(1, context.totalMeasures);
  const posShiftFactor = Math.min(0.7, shiftPerMeasure * 0.32);

  const techniqueLevel = clampScore(
    1.0 + chordDensityFactor + spanFactor + leapFactor + fastRunFactor + posShiftFactor
  );

  // 4. Two-hand coordination (single-hand stays at 1.0; weighted by hand-assignment confidence)
  let coordinationLevel = 1.0;
  if (textureCoordination.activeHandsCount >= 2) {
    const hasConcurrent =
      textureCoordination.activeTwoHandBeatOverlapRatio > 0.02 ||
      textureCoordination.simultaneousTwoHandClusterCount > 0;
    if (!hasConcurrent) {
      coordinationLevel = 1.25;
    } else {
      const isParallelOnly =
        textureCoordination.accompanimentPatterns.includes('parallel-motion') &&
        textureCoordination.rhythmicIndependenceScore < 0.2;
      const overlapContrib = textureCoordination.activeTwoHandBeatOverlapRatio * (isParallelOnly ? 1.1 : 1.7);
      const minHandCount = Math.min(context.rightNotes.length, context.leftNotes.length);
      const maxHandCount = Math.max(1, Math.max(context.rightNotes.length, context.leftNotes.length));
      const handBalanceScale = Math.min(1, (minHandCount / maxHandCount) * 2.2);
      const indepContrib = textureCoordination.rhythmicIndependenceScore * 2.5 * handBalanceScale;
      const patternBonus = textureCoordination.accompanimentPatterns.includes('independent-counterpoint')
        ? 0.9
        : textureCoordination.accompanimentPatterns.includes('alberti-or-broken-chord')
          ? 0.55
          : textureCoordination.accompanimentPatterns.includes('alternating-bass-chord')
            ? 0.45
            : 0;
      const crossingContrib = Math.min(0.6, textureCoordination.handCrossingCount * 0.25);

      coordinationLevel = clampScore(1.1 + overlapContrib + indepContrib + patternBonus + crossingContrib);
    }
  }

  // 5. Harmony & patterns (verticality density per measure, distinct roots, inversions, 7ths)
  const { dom7, maj7, m7, m7b5 } = harmony.chordQualityCounts;
  const seventhCount = dom7 + maj7 + m7 + m7b5;
  const chordRate = Math.min(1.4, (harmony.classifiedChordCount / Math.max(1, context.totalMeasures)) * 0.55);
  const rootVariety = Math.min(1.1, Math.max(0, harmony.distinctRootCount - 1) * 0.25);
  const inversionContrib =
    harmony.classifiedChordCount >= 2 ? Math.min(0.9, harmony.invertedChordRatio * 1.1) : 0;
  const seventhContrib = seventhCount >= 2 ? Math.min(1.2, seventhCount * 0.28) : 0;
  const harmonyLevel = clampScore(1.0 + chordRate + rootVariety + inversionContrib + seventhContrib);

  // 6. Structure & memory (contrast + non-repetitive musical span; repetitive drills are damped)
  const nonRepetitionFactor = 1 - Math.min(0.75, structure.motifRepetitionRatio * 0.7);
  const logLengthFactor = Math.min(1.4, Math.log2(Math.max(1, context.totalMeasures)) * 0.38);
  const contrastContrib = Math.min(1.2, Math.max(0, structure.densityContrastRatio - 1) * 0.9);
  const structureLevel = clampScore(1.0 + logLengthFactor * nonRepetitionFactor + contrastContrib);

  // 7. Tempo & performance (tempo interacts with actual subdivision speed/density; never raw BPM alone)
  const effectiveSpeedRatio = Math.min(
    1.2,
    (durations.eighth * 0.5 + durations.sixteenthOrFaster * 1.0) / noteCount +
      Math.max(0, rhythmMeter.meanNotesPerBeat - 1) * 0.22
  );
  const rawTempoExcess = Math.max(0, performanceMetadata.defaultTempoBpm - 60) / 140; // 0..~1.1
  // Slow quarter/half-note pieces stay cautious even at high BPM metadata; assumed default MIDI tempo is neutralised
  const tempoDemandContrib = tempoAssumedDefault
    ? 0
    : rawTempoExcess * (0.4 + effectiveSpeedRatio * 2.2);
  const velocityContrib =
    performanceMetadata.velocityDynamicsStatus === 'measured' &&
    performanceMetadata.velocityStdDev !== null
      ? Math.min(0.8, performanceMetadata.velocityStdDev / 18)
      : 0;
  const pedalContrib =
    performanceMetadata.sustainPedalStatus === 'measured' ? 0.65 : 0;
  const tempoChangeContrib =
    performanceMetadata.tempoChangeCount > 1 ? Math.min(0.6, (performanceMetadata.tempoChangeCount - 1) * 0.25) : 0;
  const tempoPerformanceLevel = clampScore(
    1.0 + tempoDemandContrib + velocityContrib + pedalContrib + tempoChangeContrib
  );

  // Evidence-derived confidences (CI-12)
  const onGridCount = context.notes.filter((n) => {
    const pos = n.beatInMeasure;
    const dist16th = Math.abs(pos - Math.round(pos * 4) / 4);
    const distTriplet = Math.abs(pos - Math.round(pos * 3) / 3);
    return Math.min(dist16th, distTriplet) <= 0.06;
  }).length;
  const onGridRatio = context.notes.length > 0 ? onGridCount / context.notes.length : 0;
  const onGridPct = Math.round(onGridRatio * 100);
  const rhythmConfidence: EvidenceConfidence =
    onGridRatio >= 0.9 && context.notes.length >= 4
      ? 'high'
      : onGridRatio >= 0.72
        ? 'medium'
        : 'low';

  const harmonyClassificationRatio =
    harmony.verticalityCount > 0 ? harmony.classifiedChordCount / harmony.verticalityCount : 0;
  const harmonyClassificationPct = Math.round(harmonyClassificationRatio * 100);
  const harmonyConfidence: EvidenceConfidence =
    harmony.classifiedChordCount >= 6 && harmonyClassificationRatio >= 0.7
      ? 'high'
      : harmony.classifiedChordCount >= 2 && harmonyClassificationRatio >= 0.4
        ? 'medium'
        : 'low';

  const structureConfidence: EvidenceConfidence =
    !structure.measureBoundariesEstimated && structure.recurringMotifCount >= 1
      ? 'high'
      : structure.measureBoundariesEstimated && structure.recurringMotifCount === 0
        ? 'low'
        : 'medium';

  const tempoLimitations: string[] = [];
  if (tempoAssumedDefault) {
    tempoLimitations.push(
      'No MIDI tempo event was present; assumed 90 BPM playback default is excluded from difficulty weighting.'
    );
  }
  if (performanceMetadata.sustainPedalStatus === 'unknown') {
    tempoLimitations.push(
      'Pedaling, written dynamics, and articulation markings are unavailable in the normalized score.'
    );
  }

  const dimensions: DifficultyDimension[] = [
    {
      id: 'reading',
      label: 'Reading',
      level: readingLevel,
      band: scoreToDifficultyBand(readingLevel),
      confidence: readingConfidence,
      provisional: false,
      evidenceIds: pickEvidence(features, [
        'pitch-overall-span',
        'pitch-right-hand-range',
        'pitch-left-hand-range',
        'pitch-non-diatonic-ratio',
        'pitch-ledger-line-demand',
      ]),
      explanation: `Combines ${context.keySignature} signature (${Math.abs(context.sharpsOrFlats)} accidentals), ${pitchReading.nonDiatonicNoteCount} non-diatonic notes, and ${Math.round(avgHandSpan)}-semitone average hand span.`,
      limitations:
        pitchReading.ledgerLineReadingStatus === 'unknown'
          ? ['Ledger-line staff placement cannot be verified from MIDI pitch numbers alone.']
          : undefined,
    },
    {
      id: 'rhythm',
      label: 'Rhythm',
      level: rhythmLevel,
      band: scoreToDifficultyBand(rhythmLevel),
      confidence: rhythmConfidence,
      provisional: false,
      evidenceIds: pickEvidence(features, [
        'rhythm-meter-family',
        'rhythm-offbeat-ratio',
        'rhythm-mean-notes-per-beat',
        'rhythm-dotted-ratio',
      ]),
      explanation: `Reflects ${rhythmMeter.timeSignature.join('/')} (${rhythmMeter.meterFamily}) meter, ${rhythmMeter.meanNotesPerBeat} notes/beat average density, and ${rhythmMeter.offBeatOnsetCount} off-beat onsets. Confidence reflects 16th/triplet grid alignment (${onGridPct}% on-grid: >=90% high, >=72% medium, <72% low).`,
    },
    {
      id: 'technique',
      label: 'Technique & Movement',
      level: techniqueLevel,
      band: scoreToDifficultyBand(techniqueLevel),
      confidence: handConfidence,
      provisional: handAssignmentProvisional,
      evidenceIds: pickEvidence(features, [
        'technique-max-hand-span',
        'technique-large-leaps',
        'technique-fast-runs',
      ]),
      explanation: `Weighted across typical vs. peak hand span (${Math.round(blendedSpan)} semitones blended), ${techniqueMovement.largeLeapCount} large leaps, and ${techniqueMovement.fastSequenceRunCount} fast runs.`,
      limitations: [
        'Does not account for hand ergonomics or missing fingering markings.',
      ],
    },
    {
      id: 'coordination',
      label: 'Two-Hand Coordination',
      level: coordinationLevel,
      band: scoreToDifficultyBand(coordinationLevel),
      confidence: textureCoordination.handSpecificConfidence,
      provisional: handAssignmentProvisional,
      evidenceIds: pickEvidence(features, [
        'texture-two-hand-overlap-ratio',
        'texture-rhythmic-independence',
        'texture-patterns',
      ]),
      explanation:
        textureCoordination.activeHandsCount < 2
          ? 'Single-hand texture with no simultaneous two-hand coordination demand.'
          : `Two hands overlap on ${Math.round(textureCoordination.activeTwoHandBeatOverlapRatio * 100)}% of sounding beats with ${textureCoordination.rhythmicIndependenceScore} rhythmic independence index.`,
      limitations:
        handConfidence === 'low'
          ? ['Hand-assignment provenance relies on pitch-fallback heuristics, lowering coordination confidence.']
          : undefined,
    },
    {
      id: 'harmony',
      label: 'Harmony & Patterns',
      level: harmonyLevel,
      band: scoreToDifficultyBand(harmonyLevel),
      confidence: harmonyConfidence,
      provisional: false,
      evidenceIds: pickEvidence(features, [
        'harmony-classified-chords',
        'harmony-inversion-ratio',
        'harmony-change-density',
      ]),
      explanation: `${harmony.classifiedChordCount} inferred triads/sevenths across ${harmony.distinctRootCount} roots (${Math.round(harmony.invertedChordRatio * 100)}% inverted). Confidence follows classified chord count and verticality coverage (${harmonyClassificationPct}%: >=6 & >=70% high, >=2 & >=40% medium, else low).`,
    },
    {
      id: 'structure',
      label: 'Structure & Memory',
      level: structureLevel,
      band: scoreToDifficultyBand(structureLevel),
      confidence: structureConfidence,
      provisional: false,
      evidenceIds: pickEvidence(features, [
        'structure-estimated-measures',
        'structure-density-contrast',
        'structure-recurring-motifs',
      ]),
      explanation: `Length-normalized across ~${structure.estimatedMeasureCount} measures, ${structure.densityContrastRatio}x section density contrast, and ${structure.recurringMotifCount} recurring motifs. Confidence reflects barline provenance and motif evidence (explicit barlines + recurring motifs = high; estimated barlines with no recurring motifs = low; mixed = medium).`,
    },
    {
      id: 'tempo-performance',
      label: 'Tempo & Performance',
      level: tempoPerformanceLevel,
      band: scoreToDifficultyBand(tempoPerformanceLevel),
      confidence: tempoAssumedDefault
        ? 'low'
        : performanceMetadata.sustainPedalStatus === 'measured' ||
            performanceMetadata.velocityDynamicsStatus === 'measured'
          ? 'medium'
          : 'low',
      provisional: false,
      evidenceIds: pickEvidence(features, [
        'performance-default-tempo',
        'performance-velocity-dynamics',
        'sustain-pedal-usage',
      ]),
      explanation: tempoAssumedDefault
        ? `No MIDI tempo event was found, so ${performanceMetadata.defaultTempoBpm} BPM was assumed for playback and tempo contribution is neutralised (0); written dynamics and pedaling remain ${performanceMetadata.sustainPedalStatus}.`
        : `Nominal ${performanceMetadata.defaultTempoBpm} BPM weighted cautiously by rhythmic subdivision speed; written dynamics and pedaling remain ${performanceMetadata.sustainPedalStatus}.`,
      limitations: tempoLimitations.length > 0 ? tempoLimitations : undefined,
    },
  ];

  // Typical difficulty: normalized weighted mean across the 7 dimensions
  const typicalDifficultyScore = clampScore(
    readingLevel * 0.16 +
      rhythmLevel * 0.19 +
      techniqueLevel * 0.22 +
      coordinationLevel * 0.2 +
      harmonyLevel * 0.1 +
      structureLevel * 0.06 +
      tempoPerformanceLevel * 0.07
  );

  // Peak difficulty: derived from top local passage hotspot + top-2 dimension max (capped against isolated outliers)
  const demandingPassages: DemandingPassageSummary[] = passages.hotspots.map((hotspot) => {
    const passageLevel = clampScore(1.0 + hotspot.peakLocalDemandIndex * 4.8);
    return {
      startMeasure: hotspot.startMeasure,
      endMeasure: hotspot.endMeasure,
      difficultyLevel: passageLevel,
      difficultyBand: scoreToDifficultyBand(passageLevel),
      reasons: [...hotspot.reasons],
      evidenceIds: [...hotspot.evidenceIds],
      measureBoundariesEstimated: hotspot.measureBoundariesEstimated,
    };
  });

  const sortedDims = [...dimensions].sort((a, b) => b.level - a.level);
  const topDimBlend =
    sortedDims.length >= 2
      ? sortedDims[0].level * 0.6 + sortedDims[1].level * 0.4
      : sortedDims[0]?.level ?? typicalDifficultyScore;
  const hotspotPeakLevel =
    demandingPassages.length > 0
      ? Math.max(...demandingPassages.map((p) => p.difficultyLevel))
      : topDimBlend;

  const peakDifficultyScore = clampScore(
    Math.max(typicalDifficultyScore, topDimBlend * 0.65 + hotspotPeakLevel * 0.35)
  );

  // Overall estimate blends typical (78%) with local peak (22%) so single outliers never dominate
  const overallDifficultyScore = clampScore(
    typicalDifficultyScore * 0.78 + peakDifficultyScore * 0.22
  );

  return {
    difficultyModelVersion: DIFFICULTY_MODEL_VERSION,
    overallDifficulty: scoreToDifficultyBand(overallDifficultyScore),
    overallDifficultyScore,
    typicalDifficulty: scoreToDifficultyBand(typicalDifficultyScore),
    typicalDifficultyScore,
    peakDifficulty: scoreToDifficultyBand(peakDifficultyScore),
    peakDifficultyScore,
    dimensions,
    demandingPassages,
    confidence: features.overallConfidence,
  };
}
