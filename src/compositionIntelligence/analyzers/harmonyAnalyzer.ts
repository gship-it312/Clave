import type {
  CandidateChordObservation,
  CandidateChordQuality,
  EvidenceConfidence,
  FeatureEvidence,
  HarmonyFeatures,
  NormalizedPieceContext,
} from '../types';

const CHORD_TEMPLATES: Array<{ quality: CandidateChordQuality; intervals: readonly number[] }> = [
  { quality: 'major', intervals: [0, 4, 7] },
  { quality: 'minor', intervals: [0, 3, 7] },
  { quality: 'diminished', intervals: [0, 3, 6] },
  { quality: 'augmented', intervals: [0, 4, 8] },
  { quality: 'dom7', intervals: [0, 4, 7, 10] },
  { quality: 'maj7', intervals: [0, 4, 7, 11] },
  { quality: 'm7', intervals: [0, 3, 7, 10] },
  { quality: 'm7b5', intervals: [0, 3, 6, 10] },
];

function classifyPitchClasses(
  pitchClasses: readonly number[],
  bassPitchClass: number
): { rootPitchClass: number; quality: CandidateChordQuality; inverted: boolean } {
  const uniquePcs = Array.from(new Set(pitchClasses)).sort((a, b) => a - b);
  if (uniquePcs.length === 2) {
    return {
      rootPitchClass: bassPitchClass,
      quality: 'dyad',
      inverted: false,
    };
  }

  for (const candidateRoot of uniquePcs) {
    const normalized = new Set(uniquePcs.map((pc) => (pc - candidateRoot + 12) % 12));
    for (const template of CHORD_TEMPLATES) {
      if (
        normalized.size === template.intervals.length &&
        template.intervals.every((iv) => normalized.has(iv))
      ) {
        return {
          rootPitchClass: candidateRoot,
          quality: template.quality,
          inverted: candidateRoot !== bassPitchClass,
        };
      }
    }
  }

  // Fallback check: rootless/incomplete seventh or triad subset check where all template tones exist
  for (const candidateRoot of uniquePcs) {
    const normalized = new Set(uniquePcs.map((pc) => (pc - candidateRoot + 12) % 12));
    for (const template of CHORD_TEMPLATES) {
      if (template.intervals.every((iv) => normalized.has(iv))) {
        return {
          rootPitchClass: candidateRoot,
          quality: template.quality,
          inverted: candidateRoot !== bassPitchClass,
        };
      }
    }
  }

  return {
    rootPitchClass: bassPitchClass,
    quality: 'other',
    inverted: false,
  };
}

export function analyzeHarmony(context: NormalizedPieceContext): HarmonyFeatures {
  const chordQualityCounts: Record<CandidateChordQuality, number> = {
    dyad: 0,
    major: 0,
    minor: 0,
    diminished: 0,
    augmented: 0,
    dom7: 0,
    maj7: 0,
    m7: 0,
    m7b5: 0,
    other: 0,
  };

  const observations: CandidateChordObservation[] = [];

  const notes = context.notes;
  let noteCursor = 0;
  let activeWindow: typeof notes[number][] = [];

  for (const cluster of context.onsetClusters) {
    const t = cluster.startBeat;
    while (noteCursor < notes.length && notes[noteCursor].startBeat <= t + 0.05) {
      activeWindow.push(notes[noteCursor]);
      noteCursor++;
    }
    // Prune notes that ended before t + 0.05 and started before t - 0.05 (never match future clusters)
    activeWindow = activeWindow.filter(
      (n) => Math.abs(n.startBeat - t) <= 0.05 || n.endBeat > t + 0.05
    );
    const soundingNotes = activeWindow.filter(
      (n) =>
        Math.abs(n.startBeat - t) <= 0.05 ||
        (n.startBeat < t - 0.05 && n.endBeat > t + 0.05)
    );
    const active = soundingNotes.length >= 2 ? soundingNotes : cluster.notes;
    const uniquePcs = Array.from(new Set(active.map((n) => n.pitchClass))).sort((a, b) => a - b);
    if (uniquePcs.length < 2) continue;

    const lowestNote = active.reduce((lowest, n) => (n.midi < lowest.midi ? n : lowest), active[0]);
    const classification = classifyPitchClasses(uniquePcs, lowestNote.pitchClass);
    chordQualityCounts[classification.quality]++;
    observations.push({
      measureNumber: cluster.measureNumber,
      startBeat: cluster.startBeat,
      rootPitchClass: classification.rootPitchClass,
      quality: classification.quality,
      bassPitchClass: lowestNote.pitchClass,
      inverted: classification.inverted,
      pitchClasses: uniquePcs,
    });
  }

  const verticalityCount = observations.length;
  const classifiedChordCount = observations.filter(
    (o) => o.quality !== 'dyad' && o.quality !== 'other'
  ).length;
  const invertedChordCount = observations.filter(
    (o) => o.quality !== 'dyad' && o.quality !== 'other' && o.inverted
  ).length;
  const invertedChordRatio =
    classifiedChordCount > 0 ? Number((invertedChordCount / classifiedChordCount).toFixed(4)) : 0;

  const nonOther = observations.filter((o) => o.quality !== 'other');
  const distinctRootCount = new Set(nonOther.map((o) => o.rootPitchClass)).size;
  let rootTransitionCount = 0;
  for (let i = 1; i < nonOther.length; i++) {
    if (nonOther[i].rootPitchClass !== nonOther[i - 1].rootPitchClass) {
      rootTransitionCount++;
    }
  }

  const harmonicChangeDensityPerMeasure = Number(
    (rootTransitionCount / Math.max(1, context.totalMeasures)).toFixed(3)
  );

  const harmonyConfidence: EvidenceConfidence =
    classifiedChordCount >= 2 ? 'medium' : 'low';

  const evidence: FeatureEvidence[] = [
    {
      featureId: 'harmony-classified-chords',
      value: classifiedChordCount,
      unit: 'chords',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: harmonyConfidence,
      explanation: `Identified ${classifiedChordCount} candidate triads/sevenths across ${verticalityCount} multi-pitch verticalities (${distinctRootCount} distinct roots).`,
      limitations: [
        'Chord labels are inferred from simultaneous and sustained pitch-class sets without harmonic rhythm annotations.',
      ],
    },
    {
      featureId: 'harmony-inversion-ratio',
      value: invertedChordRatio,
      unit: 'ratio',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: harmonyConfidence,
      explanation: `${invertedChordCount} of ${classifiedChordCount} candidate triads/sevenths appear inverted based on lowest sounding bass pitch class.`,
    },
    {
      featureId: 'harmony-change-density',
      value: harmonicChangeDensityPerMeasure,
      unit: 'transitions/measure',
      epistemicStatus: 'inferred',
      source: 'inferred',
      confidence: harmonyConfidence,
      explanation: `Estimated ${rootTransitionCount} root transitions across ${context.totalMeasures} measures (${harmonicChangeDensityPerMeasure} transitions/measure).`,
      limitations: context.measureBoundariesEstimated
        ? ['Measure count used for harmonic density is estimated from time signature.']
        : undefined,
    },
  ];

  return {
    verticalityCount,
    classifiedChordCount,
    chordQualityCounts,
    invertedChordCount,
    invertedChordRatio,
    distinctRootCount,
    rootTransitionCount,
    harmonicChangeDensityPerMeasure,
    sampleChords: observations.slice(0, 32),
    evidence,
  };
}
