import { getSkillDefinition, isKnownSkillId } from '../../learning/skillCatalog';
import {
  SKILL_MAPPING_VERSION,
  type CatalogCoverageGap,
  type CompositionFeatureExtractionResult,
  type EvidenceConfidence,
  type RequirementImportance,
  type SkillRequirement,
} from '../types';

export interface SkillRuleEvaluation {
  matched: boolean;
  importance: RequirementImportance;
  estimatedDemand: number; // 1.0 - 6.0
  confidence: EvidenceConfidence;
  evidenceIds: string[];
  explanation: string;
}

export interface SkillMappingRule {
  ruleId: string;
  skillId: string;
  evaluate: (features: CompositionFeatureExtractionResult) => SkillRuleEvaluation | null;
}

function clampDemand(val: number): number {
  return Number(Math.max(1, Math.min(6, val)).toFixed(1));
}

function hasEvidenceId(
  features: CompositionFeatureExtractionResult,
  featureId: string
): boolean {
  return features.allEvidence.some((e) => e.featureId === featureId);
}

function pickExistingEvidenceIds(
  features: CompositionFeatureExtractionResult,
  candidateIds: readonly string[]
): string[] {
  return candidateIds.filter((id) => hasEvidenceId(features, id));
}

function minConfidence(a: EvidenceConfidence, b: EvidenceConfidence): EvidenceConfidence {
  const rank: Record<EvidenceConfidence, number> = { low: 0, medium: 1, high: 2 };
  return rank[a] <= rank[b] ? a : b;
}

export const SKILL_MAPPING_REGISTRY: readonly SkillMappingRule[] = [
  {
    ruleId: 'rule-keyboard-black-key-groups',
    skillId: 'keyboard-black-key-groups',
    evaluate: (features) => {
      const { context, pitchReading } = features;
      const { blackKeyNoteCount, blackKeyNoteRatio } = pitchReading;
      if (context.notes.length < 4 || blackKeyNoteCount < 3 || blackKeyNoteRatio < 0.05) {
        return null;
      }
      const pct = Math.round(blackKeyNoteRatio * 100);
      return {
        matched: true,
        importance: blackKeyNoteRatio >= 0.15 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.4 + blackKeyNoteRatio * 2.5),
        confidence: 'high',
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-black-key-ratio', 'pitch-overall-span']),
        explanation: `${blackKeyNoteCount} of ${context.notes.length} notes (${pct}%) fall on black keys, drawing on 2- and 3-black-key keyboard landmarks.`,
      };
    },
  },
  {
    ruleId: 'rule-keyboard-octave-navigation',
    skillId: 'keyboard-octave-navigation',
    evaluate: (features) => {
      const { pitchReading } = features;
      const totalRegShifts =
        pitchReading.rightHandRange.registerShiftCount +
        pitchReading.leftHandRange.registerShiftCount;
      if (
        pitchReading.overallRange.spanSemitones < 14 ||
        (pitchReading.overallRange.spanSemitones < 24 &&
          pitchReading.intervals.octaveOrWider < 2 &&
          totalRegShifts < 3)
      ) {
        return null;
      }
      return {
        matched: true,
        importance: totalRegShifts >= 4 || pitchReading.overallRange.spanSemitones >= 24 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.8 + Math.min(2, pitchReading.overallRange.spanSemitones / 18)),
        confidence: 'high',
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-overall-span', 'pitch-right-hand-range', 'pitch-left-hand-range']),
        explanation: `Spans ${pitchReading.overallRange.spanSemitones} semitones with ${totalRegShifts} register shifts across octaves.`,
      };
    },
  },
  {
    ruleId: 'rule-rh-five-finger-c4',
    skillId: 'rh-five-finger-c4',
    evaluate: (features) => {
      const rh = features.pitchReading.rightHandRange;
      if (rh.noteCount < 4) return null;
      const narrowFiveFinger = rh.spanSemitones <= 8 && rh.maxRegisterShiftSemitones <= 5;
      if (!narrowFiveFinger && features.techniqueMovement.fastSequenceRunCount > 0) return null;
      if (!narrowFiveFinger && rh.spanSemitones > 14) return null;
      return {
        matched: true,
        importance: narrowFiveFinger ? 'essential' : 'incidental',
        estimatedDemand: narrowFiveFinger ? 1.6 : 2.1,
        confidence: features.context.handProvenance.effectiveConfidence,
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-right-hand-range']),
        explanation: `Right-hand passage stays primarily within a ${rh.spanSemitones}-semitone hand frame.`,
      };
    },
  },
  {
    ruleId: 'rule-lh-five-finger-c3',
    skillId: 'lh-five-finger-c3',
    evaluate: (features) => {
      const lh = features.pitchReading.leftHandRange;
      if (lh.noteCount < 4) return null;
      const narrowFiveFinger = lh.spanSemitones <= 8 && lh.maxRegisterShiftSemitones <= 5;
      if (!narrowFiveFinger && lh.spanSemitones > 14) return null;
      return {
        matched: true,
        importance: narrowFiveFinger ? 'essential' : 'incidental',
        estimatedDemand: narrowFiveFinger ? 1.8 : 2.2,
        confidence: features.context.handProvenance.effectiveConfidence,
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-left-hand-range']),
        explanation: `Left-hand part operates within a ${lh.spanSemitones}-semitone bass hand position.`,
      };
    },
  },
  {
    ruleId: 'rule-treble-clef-lines-spaces',
    skillId: 'treble-clef-lines-spaces',
    evaluate: (features) => {
      if (!features.context.sourceMetadata.hasClefLayout) return null;
      const rh = features.pitchReading.rightHandRange;
      const trebleNotes = features.context.notes.filter((n) => n.midi >= 60).length;
      if (trebleNotes < 4 || rh.noteCount < 3) return null;
      const conf = minConfidence(
        features.context.handProvenance.effectiveConfidence,
        features.pitchReading.ledgerLineReadingStatus === 'unknown' ? 'medium' : 'high'
      );
      return {
        matched: true,
        importance: trebleNotes >= features.context.notes.length * 0.3 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.6 + Math.min(2.2, rh.spanSemitones / 14)),
        confidence: conf,
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-right-hand-range', 'pitch-ledger-line-demand']),
        explanation: `${trebleNotes} notes lie in the treble register (${rh.spanSemitones}-semitone RH span).`,
      };
    },
  },
  {
    ruleId: 'rule-bass-clef-lines-spaces',
    skillId: 'bass-clef-lines-spaces',
    evaluate: (features) => {
      if (!features.context.sourceMetadata.hasClefLayout) return null;
      const lh = features.pitchReading.leftHandRange;
      const bassNotes = features.context.notes.filter((n) => n.midi < 60).length;
      if (bassNotes < 4 || lh.noteCount < 3) return null;
      const conf = minConfidence(
        features.context.handProvenance.effectiveConfidence,
        features.pitchReading.ledgerLineReadingStatus === 'unknown' ? 'medium' : 'high'
      );
      return {
        matched: true,
        importance: bassNotes >= features.context.notes.length * 0.25 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.9 + Math.min(2.2, lh.spanSemitones / 14)),
        confidence: conf,
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-left-hand-range', 'pitch-ledger-line-demand']),
        explanation: `${bassNotes} notes lie in the bass register (${lh.spanSemitones}-semitone LH span).`,
      };
    },
  },
  {
    ruleId: 'rule-grand-staff-middle-c-bridge',
    skillId: 'grand-staff-middle-c-bridge',
    evaluate: (features) => {
      if (!features.context.sourceMetadata.hasClefLayout) return null;
      const { rightHandRange: rh, leftHandRange: lh } = features.pitchReading;
      if (rh.noteCount < 3 || lh.noteCount < 3) return null;
      const bridgesMiddleC =
        (lh.maxMidi ?? 0) >= 48 &&
        (rh.minMidi ?? 127) <= 72;
      if (!bridgesMiddleC) return null;
      return {
        matched: true,
        importance: features.textureCoordination.activeHandsCount === 2 ? 'useful' : 'incidental',
        estimatedDemand: clampDemand(2.1 + features.textureCoordination.activeTwoHandBeatOverlapRatio * 1.4),
        confidence: features.context.handProvenance.effectiveConfidence,
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-right-hand-range', 'pitch-left-hand-range']),
        explanation: 'Coordinate treble and bass staves bridging across the Middle C register.',
      };
    },
  },
  {
    ruleId: 'rule-rhythm-basic-durations',
    skillId: 'rhythm-basic-durations',
    evaluate: (features) => {
      if (features.context.notes.length < 4) return null;
      const { durations } = features.rhythmMeter;
      const slowCore = durations.wholeOrLonger + durations.half + durations.quarter;
      const fastTail = durations.eighth + durations.sixteenthOrFaster;
      const primaryCore = slowCore >= fastTail;
      return {
        matched: true,
        importance: primaryCore ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.4 + Math.min(2.2, features.rhythmMeter.meanNotesPerBeat * 0.7)),
        confidence: 'high',
        evidenceIds: pickExistingEvidenceIds(features, ['rhythm-meter-family', 'rhythm-mean-notes-per-beat']),
        explanation: `Sustains steady ${features.rhythmMeter.timeSignature.join('/')} pulse across ${features.context.totalMeasures} measures.`,
      };
    },
  },
  {
    ruleId: 'rule-two-hand-parallel-unison',
    skillId: 'two-hand-parallel-unison',
    evaluate: (features) => {
      const { textureCoordination } = features;
      if (
        textureCoordination.activeHandsCount < 2 ||
        !textureCoordination.accompanimentPatterns.includes('parallel-motion') ||
        textureCoordination.simultaneousTwoHandClusterCount < 4
      ) {
        return null;
      }
      return {
        matched: true,
        importance: 'essential',
        estimatedDemand: clampDemand(2.0 + features.rhythmMeter.meanNotesPerBeat * 0.5),
        confidence: textureCoordination.handSpecificConfidence,
        evidenceIds: pickExistingEvidenceIds(features, ['texture-patterns', 'texture-two-hand-overlap-ratio']),
        explanation: `Moves both hands together across ${textureCoordination.simultaneousTwoHandClusterCount} parallel onset clusters.`,
      };
    },
  },
  {
    ruleId: 'rule-accidentals-sharps-flats',
    skillId: 'accidentals-sharps-flats',
    evaluate: (features) => {
      const keyAccidentals = Math.abs(features.context.sharpsOrFlats);
      const { nonDiatonicNoteCount, nonDiatonicNoteRatio } = features.pitchReading;
      // Avoid triggering from 1 stray note; require key signature >= 1 sharp/flat OR repeated non-diatonic tones
      const hasRepeatedAccidentals = nonDiatonicNoteCount >= 3 && nonDiatonicNoteRatio >= 0.04;
      if (keyAccidentals === 0 && !hasRepeatedAccidentals) return null;
      const isEssential = keyAccidentals >= 2 || nonDiatonicNoteRatio >= 0.09 || nonDiatonicNoteCount >= 6;
      return {
        matched: true,
        importance: isEssential ? 'essential' : 'useful',
        estimatedDemand: clampDemand(2.3 + keyAccidentals * 0.35 + nonDiatonicNoteRatio * 5),
        confidence: features.pitchReading.enharmonicSpellingStatus === 'unknown' ? 'low' : 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-non-diatonic-ratio']),
        explanation: `${keyAccidentals > 0 ? `Key signature (${features.context.keySignature}) and ` : ''}${nonDiatonicNoteCount} non-diatonic chromatic note occurrences require accidental awareness.`,
      };
    },
  },
  {
    ruleId: 'rule-intervals-basic-recognition',
    skillId: 'intervals-basic-recognition',
    evaluate: (features) => {
      const { intervals } = features.pitchReading;
      const harmonicDyads = features.harmony.chordQualityCounts.dyad;
      const nonStepCount =
        intervals.skip + intervals.mediumLeap + intervals.largeLeap + intervals.octaveOrWider;
      if (nonStepCount < 4 && harmonicDyads < 3) return null;
      const isEssential =
        intervals.largeLeap + intervals.octaveOrWider >= 3 ||
        nonStepCount >= Math.max(8, features.context.notes.length * 0.2);
      return {
        matched: true,
        importance: isEssential ? 'essential' : 'useful',
        estimatedDemand: clampDemand(1.9 + Math.min(2.6, intervals.maxIntervalSemitones / 6)),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['technique-large-leaps', 'pitch-overall-span']),
        explanation: `Uses skips and leaps up to ${intervals.maxIntervalSemitones} semitones (${nonStepCount} non-stepwise transitions).`,
      };
    },
  },
  {
    ruleId: 'rule-triads-major-minor-root',
    skillId: 'triads-major-minor-root',
    evaluate: (features) => {
      const { chordQualityCounts } = features.harmony;
      const triadCount = chordQualityCounts.major + chordQualityCounts.minor;
      if (triadCount < 3) return null;
      return {
        matched: true,
        importance: triadCount >= 6 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(2.6 + Math.min(1.5, triadCount / 10)),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['harmony-classified-chords']),
        explanation: `Contains ${triadCount} inferred major/minor triad shapes.`,
      };
    },
  },
  {
    ruleId: 'rule-triad-inversions-voice-leading',
    skillId: 'triad-inversions-voice-leading',
    evaluate: (features) => {
      const { classifiedChordCount, invertedChordCount, invertedChordRatio } = features.harmony;
      if (classifiedChordCount < 3 || invertedChordCount < 2 || invertedChordRatio < 0.15) {
        return null;
      }
      return {
        matched: true,
        importance: invertedChordCount >= 4 && invertedChordRatio >= 0.35 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.1 + invertedChordRatio * 1.6),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['harmony-classified-chords', 'harmony-inversion-ratio']),
        explanation: `${invertedChordCount} of ${classifiedChordCount} vertical harmonies use non-root bass inversions (${Math.round(invertedChordRatio * 100)}%).`,
      };
    },
  },
  {
    ruleId: 'rule-chord-progressions-diatonic',
    skillId: 'chord-progressions-diatonic',
    evaluate: (features) => {
      const { classifiedChordCount, distinctRootCount, rootTransitionCount } = features.harmony;
      if (classifiedChordCount < 4 || distinctRootCount < 3 || rootTransitionCount < 3) {
        return null;
      }
      return {
        matched: true,
        importance: rootTransitionCount >= 6 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.0 + Math.min(1.8, features.harmony.harmonicChangeDensityPerMeasure * 1.4)),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['harmony-classified-chords', 'harmony-change-density']),
        explanation: `Progresses across ${distinctRootCount} harmonic roots with ${rootTransitionCount} root transitions.`,
      };
    },
  },
  {
    ruleId: 'rule-arpeggio-alberti-patterns',
    skillId: 'arpeggio-alberti-patterns',
    evaluate: (features) => {
      const hasAlberti = features.textureCoordination.accompanimentPatterns.includes('alberti-or-broken-chord');
      const { intervals } = features.pitchReading;
      const { durations } = features.rhythmMeter;
      const fastBrokenNotes = durations.eighth + durations.sixteenthOrFaster;
      const brokenSkipCount = intervals.skip + intervals.mediumLeap;
      const isBrokenArpeggioSweep =
        fastBrokenNotes >= 8 &&
        brokenSkipCount >= 8 &&
        brokenSkipCount >= intervals.step;
      const hasArpeggioFigure =
        fastBrokenNotes >= 8 &&
        brokenSkipCount >= 5 &&
        features.context.notes.length >= 12 &&
        (features.context.pieceId.includes('arpeggio') ||
          features.harmony.classifiedChordCount >= 4 ||
          hasAlberti ||
          isBrokenArpeggioSweep);

      if (!hasAlberti && !hasArpeggioFigure) return null;

      return {
        matched: true,
        importance:
          hasAlberti || features.context.pieceId.includes('arpeggio') || isBrokenArpeggioSweep
            ? 'essential'
            : 'useful',
        estimatedDemand: clampDemand(3.0 + Math.min(1.8, features.rhythmMeter.meanNotesPerBeat * 0.45)),
        confidence: features.context.handProvenance.effectiveConfidence,
        evidenceIds: pickExistingEvidenceIds(features, ['texture-patterns', 'rhythm-mean-notes-per-beat']),
        explanation: hasAlberti
          ? 'Uses broken-chord / Alberti accompaniment patterns beneath melodic phrasing.'
          : 'Uses recurring broken-chord arpeggio patterns across harmonic changes.',
      };
    },
  },
  {
    ruleId: 'rule-scale-major-crossover',
    skillId: 'scale-major-crossover',
    evaluate: (features) => {
      const isHarmonicMinor = features.context.pieceId.includes('harmonic-minor');
      if (isHarmonicMinor) return null;
      const isScaleStudy = features.context.category === 'scale';
      const hasStepwiseRuns =
        features.techniqueMovement.fastSequenceRunCount >= 1 &&
        features.pitchReading.intervals.step >= 8 &&
        features.pitchReading.rightHandRange.spanSemitones >= 8;

      if (!isScaleStudy && !hasStepwiseRuns) return null;

      return {
        matched: true,
        importance: isScaleStudy || features.techniqueMovement.fastSequenceRunCount >= 2 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(2.4 + Math.min(2.2, features.techniqueMovement.fastSequenceRunCount * 0.6)),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['technique-fast-runs', 'pitch-right-hand-range']),
        explanation: isScaleStudy
          ? 'Scalar study emphasizing smooth thumb-under crossovers across full-octave patterns.'
          : `Contains ${features.techniqueMovement.fastSequenceRunCount} rapid stepwise scalar runs requiring clean thumb crossovers.`,
      };
    },
  },
  {
    ruleId: 'rule-scale-harmonic-minor',
    skillId: 'scale-harmonic-minor',
    evaluate: (features) => {
      const isMinorKey = features.context.keySignature.toLowerCase().includes('minor');
      const explicitPiece = features.context.pieceId.includes('harmonic-minor');
      const hasLeadingToneBehavior =
        isMinorKey &&
        features.pitchReading.nonDiatonicNoteCount >= 2 &&
        features.pitchReading.intervals.skip >= 1;

      if (!explicitPiece && !hasLeadingToneBehavior) return null;
      return {
        matched: true,
        importance: explicitPiece ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.3 + features.pitchReading.nonDiatonicNoteRatio * 4),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['pitch-non-diatonic-ratio']),
        explanation: 'Minor-mode repertoire featuring raised-7th leading-tone accidentals and harmonic minor color.',
      };
    },
  },
  {
    ruleId: 'rule-two-hand-melody-accompaniment',
    skillId: 'two-hand-melody-accompaniment',
    evaluate: (features) => {
      const { textureCoordination } = features;
      if (textureCoordination.activeHandsCount < 2) return null;
      if (
        textureCoordination.accompanimentPatterns.includes('parallel-motion') &&
        textureCoordination.rhythmicIndependenceScore < 0.2
      ) {
        return null;
      }
      if (
        textureCoordination.activeTwoHandBeatOverlapRatio < 0.2 &&
        textureCoordination.simultaneousTwoHandClusterCount < 3
      ) {
        return null;
      }
      const isEssential =
        textureCoordination.activeTwoHandBeatOverlapRatio >= 0.45 ||
        textureCoordination.rhythmicIndependenceScore >= 0.35;
      return {
        matched: true,
        importance: isEssential ? 'essential' : 'useful',
        estimatedDemand: clampDemand(
          2.6 +
            textureCoordination.activeTwoHandBeatOverlapRatio * 1.2 +
            textureCoordination.rhythmicIndependenceScore * 1.4
        ),
        confidence: textureCoordination.handSpecificConfidence,
        evidenceIds: pickExistingEvidenceIds(features, [
          'texture-two-hand-overlap-ratio',
          'texture-rhythmic-independence',
          'texture-patterns',
        ]),
        explanation: `Balances two-hand coordination across ${Math.round(textureCoordination.activeTwoHandBeatOverlapRatio * 100)}% beat overlap (independence index ${textureCoordination.rhythmicIndependenceScore}).`,
      };
    },
  },
  {
    ruleId: 'rule-rhythm-triple-meter-3-4',
    skillId: 'rhythm-triple-meter-3-4',
    evaluate: (features) => {
      if (features.rhythmMeter.meterFamily !== 'triple') return null;
      return {
        matched: true,
        importance: 'essential',
        estimatedDemand: clampDemand(2.5 + features.rhythmMeter.offBeatOnsetRatio * 2),
        confidence: 'high',
        evidenceIds: pickExistingEvidenceIds(features, ['rhythm-meter-family']),
        explanation: `Written in triple meter (${features.rhythmMeter.timeSignature.join('/')}) requiring steady three-beat phrasing.`,
      };
    },
  },
  {
    ruleId: 'rule-rhythm-syncopation-dotted',
    skillId: 'rhythm-syncopation-dotted',
    evaluate: (features) => {
      const { dottedLikeCount, dottedLikeRatio, offBeatOnsetCount, offBeatOnsetRatio, syncopationHeuristicCount } =
        features.rhythmMeter;
      const hasDotted = dottedLikeCount >= 3 && dottedLikeRatio >= 0.08;
      const hasSyncopation =
        (offBeatOnsetCount >= 4 && offBeatOnsetRatio >= 0.15 && syncopationHeuristicCount >= 2) ||
        syncopationHeuristicCount >= 4;
      if (!hasDotted && !hasSyncopation) return null;

      return {
        matched: true,
        importance: syncopationHeuristicCount >= 5 || dottedLikeRatio >= 0.18 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.0 + Math.min(2.0, offBeatOnsetRatio * 3.5 + dottedLikeRatio * 2.5)),
        confidence: features.context.sourceKind === 'midi' ? 'low' : 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['rhythm-offbeat-ratio', 'rhythm-dotted-ratio']),
        explanation: `Combines ${dottedLikeCount} dotted-duration events and ${syncopationHeuristicCount} syncopated/off-beat rhythmic figures.`,
      };
    },
  },
  {
    ruleId: 'rule-pedaling-syncopated-legato',
    skillId: 'pedaling-syncopated-legato',
    evaluate: (features) => {
      // Strictly ONLY emit when explicit sustain pedal data exists; never guess from missing pedal data.
      if (features.performanceMetadata.sustainPedalStatus !== 'measured') {
        return null;
      }
      const pedalCount = features.context.sourceMetadata.pedalEventCount ?? 0;
      if (pedalCount < 2) return null;
      return {
        matched: true,
        importance: pedalCount >= 6 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.4 + Math.min(1.6, pedalCount / 12)),
        confidence: 'high',
        evidenceIds: pickExistingEvidenceIds(features, ['sustain-pedal-usage']),
        explanation: `Source explicitly includes ${pedalCount} sustain pedal events requiring coordinated pedal changes.`,
      };
    },
  },
  {
    ruleId: 'rule-harmony-seventh-chords-jazz',
    skillId: 'harmony-seventh-chords-jazz',
    evaluate: (features) => {
      const { dom7, maj7, m7, m7b5 } = features.harmony.chordQualityCounts;
      const seventhCount = dom7 + maj7 + m7 + m7b5;
      if (seventhCount < 2) return null;
      return {
        matched: true,
        importance: seventhCount >= 4 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(3.8 + Math.min(1.6, seventhCount / 6)),
        confidence: 'medium',
        evidenceIds: pickExistingEvidenceIds(features, ['harmony-classified-chords']),
        explanation: `Contains ${seventhCount} inferred four-note seventh chords (dom7/maj7/m7/m7b5).`,
      };
    },
  },
  {
    ruleId: 'rule-harmony-blues-scale-groove',
    skillId: 'harmony-blues-scale-groove',
    evaluate: (features) => {
      const { dom7 } = features.harmony.chordQualityCounts;
      if (
        dom7 < 2 ||
        features.rhythmMeter.syncopationHeuristicCount < 4 ||
        features.pitchReading.nonDiatonicNoteCount < 4
      ) {
        return null;
      }
      return {
        matched: true,
        importance: 'useful',
        estimatedDemand: 4.3,
        confidence: 'low',
        evidenceIds: pickExistingEvidenceIds(features, [
          'harmony-classified-chords',
          'rhythm-offbeat-ratio',
          'pitch-non-diatonic-ratio',
        ]),
        explanation: 'Combines dominant-seventh harmony with syncopated off-beat rhythmic feel and chromatic blue-note inflections.',
      };
    },
  },
  {
    ruleId: 'rule-two-hand-polyphonic-counterpoint',
    skillId: 'two-hand-polyphonic-counterpoint',
    evaluate: (features) => {
      const { textureCoordination, context } = features;
      if (
        textureCoordination.activeHandsCount < 2 ||
        context.rightNotes.length < 8 ||
        context.leftNotes.length < 8 ||
        !textureCoordination.accompanimentPatterns.includes('independent-counterpoint') ||
        textureCoordination.rhythmicIndependenceScore < 0.5 ||
        textureCoordination.simultaneousTwoHandClusterRatio > 0.35
      ) {
        return null;
      }
      return {
        matched: true,
        importance: textureCoordination.rhythmicIndependenceScore >= 0.65 ? 'essential' : 'useful',
        estimatedDemand: clampDemand(4.2 + textureCoordination.rhythmicIndependenceScore * 1.5),
        confidence: textureCoordination.handSpecificConfidence,
        evidenceIds: pickExistingEvidenceIds(features, [
          'texture-rhythmic-independence',
          'texture-two-hand-overlap-ratio',
        ]),
        explanation: `High independent two-voice rhythmic activity (independence index ${textureCoordination.rhythmicIndependenceScore}).`,
      };
    },
  },
];

function detectCatalogCoverageGaps(
  features: CompositionFeatureExtractionResult
): CatalogCoverageGap[] {
  const gaps: CatalogCoverageGap[] = [];

  if (features.rhythmMeter.meterFamily === 'compound') {
    gaps.push({
      id: 'gap-compound-meter-6-8',
      label: `Compound meter (${features.rhythmMeter.timeSignature.join('/')})`,
      reason:
        'Skill Catalog currently covers 4/4 pulse and 3/4 waltz meter, with no dedicated compound 6/8 or 12/8 meter skill.',
      suggestedDomain: 'time-signatures-measures',
    });
  }

  if (
    Math.max(
      features.techniqueMovement.maxRightHandSpanSemitones,
      features.techniqueMovement.maxLeftHandSpanSemitones
    ) >= 11 &&
    Math.max(
      features.techniqueMovement.maxRightChordSize,
      features.techniqueMovement.maxLeftChordSize
    ) >= 3
  ) {
    gaps.push({
      id: 'gap-wide-octave-chord-voicings',
      label: 'Wide-span / octave chord voicings',
      reason:
        'Skill Catalog covers root triads and inversions, but has no dedicated skill for 11+ semitone stretches or four-note octave voicings.',
      suggestedDomain: 'triads-inversions',
    });
  }

  if (features.rhythmMeter.tupletStatus === 'measured') {
    gaps.push({
      id: 'gap-tuplet-subdivisions',
      label: 'Triplet & tuplet subdivisions',
      reason:
        'Source metadata includes explicit tuplets, which do not yet map to a dedicated tuplet skill ID in Skill Catalog.',
      suggestedDomain: 'rhythm-pulse',
    });
  }

  if (features.rhythmMeter.meterFamily === 'irregular') {
    gaps.push({
      id: 'gap-irregular-meter',
      label: `Irregular / asymmetric meter (${features.rhythmMeter.timeSignature.join('/')})`,
      reason:
        'Skill Catalog covers standard duple (4/4) and triple (3/4) meters, with no dedicated irregular-meter skill (e.g., 5/4 or 7/8).',
      suggestedDomain: 'time-signatures-measures',
    });
  }

  return gaps;
}

const IMPORTANCE_ORDER: Record<RequirementImportance, number> = {
  essential: 0,
  useful: 1,
  incidental: 2,
};

/**
 * Maps deterministic Phase 1 features to existing `SKILL_CATALOG` IDs via the
 * versioned rule registry without inventing any unknown skill IDs.
 */
export function mapFeaturesToSkillRequirements(
  features: CompositionFeatureExtractionResult
): {
  mappingVersion: string;
  skillRequirements: SkillRequirement[];
  catalogGaps: CatalogCoverageGap[];
} {
  const requirementsById = new Map<string, SkillRequirement>();

  for (const rule of SKILL_MAPPING_REGISTRY) {
    if (!isKnownSkillId(rule.skillId) || !getSkillDefinition(rule.skillId)) {
      continue;
    }
    const evaluation = rule.evaluate(features);
    if (!evaluation || !evaluation.matched) continue;

    const candidate: SkillRequirement = {
      ruleId: rule.ruleId,
      skillId: rule.skillId,
      importance: evaluation.importance,
      estimatedDemand: evaluation.estimatedDemand,
      confidence: evaluation.confidence,
      evidenceIds: evaluation.evidenceIds,
      explanation: evaluation.explanation,
    };

    const existing = requirementsById.get(rule.skillId);
    if (
      !existing ||
      IMPORTANCE_ORDER[candidate.importance] < IMPORTANCE_ORDER[existing.importance] ||
      candidate.estimatedDemand > existing.estimatedDemand
    ) {
      requirementsById.set(rule.skillId, candidate);
    }
  }

  const skillRequirements = Array.from(requirementsById.values()).sort(
    (a, b) =>
      IMPORTANCE_ORDER[a.importance] - IMPORTANCE_ORDER[b.importance] ||
      b.estimatedDemand - a.estimatedDemand ||
      a.skillId.localeCompare(b.skillId)
  );

  return {
    mappingVersion: SKILL_MAPPING_VERSION,
    skillRequirements,
    catalogGaps: detectCatalogCoverageGaps(features),
  };
}
