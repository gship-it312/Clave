import { midiToNoteName } from '../../../utils/musicTheory';
import {
  CreativeHarmonicBar,
  CreativeStageId,
  CreativeTaskAnswerPayload,
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng, normalizeSeed } from '../seededRandom';

export const CREATIVE_TASK_GENERATOR_ID = 'creative-task-v1';
export const CREATIVE_EVALUATOR_VERSION = '20.1.0-creative';

export const CREATIVE_STAGE_CATALOG: ReadonlyArray<{
  stageId: CreativeStageId;
  label: string;
  shortTitle: string;
  description: string;
}> = [
  {
    stageId: 'C1',
    label: 'C1 — Guided Construction',
    shortTitle: 'Guided Construction',
    description: 'Complete a short musical idea using selected notes and chord tones around a tonal center.',
  },
  {
    stageId: 'C2',
    label: 'C2 — Pattern Variation',
    shortTitle: 'Pattern Variation',
    description: 'Alter rhythm, transposition, or ending while preserving a recognizable motif.',
  },
  {
    stageId: 'C3',
    label: 'C3 — Harmonic Continuation',
    shortTitle: 'Harmonic Continuation',
    description: 'Continue a progression and form a clear cadence using any valid chord voicings or inversions.',
  },
  {
    stageId: 'C4',
    label: 'C4 — Melody Over Harmony',
    shortTitle: 'Melody Over Harmony',
    description: 'Create an expressive melody over a four-bar harmonic progression with rhythmic variety.',
  },
  {
    stageId: 'C5',
    label: 'C5 — Structured Improvisation',
    shortTitle: 'Structured Improvisation',
    description: 'Improvise over a harmonic loop using chord tones, scale motion, and optional chromatic color.',
  },
  {
    stageId: 'C6',
    label: 'C6 — Short Composition (A–B–A)',
    shortTitle: 'Short Composition (A–B–A)',
    description: 'Compose a short three-part A–B–A piece with tonal anchors and clear contrast in Section B.',
  },
  {
    stageId: 'C7',
    label: 'C7 — Independent Brief',
    shortTitle: 'Independent Brief',
    description: 'Respond to an open-ended musical brief using your own harmonic color and self-reflection.',
  },
];

interface KeyPreset {
  keyId: string;
  keyLabel: string;
  tonicPc: number;
  tonicMidi: number;
  mode: 'major' | 'minor' | 'blues';
  sharpsOrFlats: number;
  preferFlats: boolean;
  scalePcs: number[];
  scaleLabel: string;
  chords: {
    I: { roman: string; symbol: string; pcs: number[]; midis: number[]; bass: number };
    IV: { roman: string; symbol: string; pcs: number[]; midis: number[]; bass: number };
    V: { roman: string; symbol: string; pcs: number[]; midis: number[]; bass: number };
    vi: { roman: string; symbol: string; pcs: number[]; midis: number[]; bass: number };
  };
}

const KEY_PRESETS: readonly KeyPreset[] = [
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    tonicPc: 0,
    tonicMidi: 60,
    mode: 'major',
    sharpsOrFlats: 0,
    preferFlats: false,
    scalePcs: [0, 2, 4, 5, 7, 9, 11],
    scaleLabel: 'C Major (C–D–E–F–G–A–B)',
    chords: {
      I: { roman: 'I', symbol: 'C', pcs: [0, 4, 7], midis: [48, 60, 64, 67], bass: 48 },
      IV: { roman: 'IV', symbol: 'F', pcs: [5, 9, 0], midis: [41, 60, 65, 69], bass: 41 },
      V: { roman: 'V', symbol: 'G', pcs: [7, 11, 2], midis: [43, 59, 62, 67], bass: 43 },
      vi: { roman: 'vi', symbol: 'Am', pcs: [9, 0, 4], midis: [45, 60, 64, 69], bass: 45 },
    },
  },
  {
    keyId: 'g-major',
    keyLabel: 'G Major',
    tonicPc: 7,
    tonicMidi: 67,
    mode: 'major',
    sharpsOrFlats: 1,
    preferFlats: false,
    scalePcs: [7, 9, 11, 0, 2, 4, 6],
    scaleLabel: 'G Major (G–A–B–C–D–E–F#)',
    chords: {
      I: { roman: 'I', symbol: 'G', pcs: [7, 11, 2], midis: [43, 59, 62, 67], bass: 43 },
      IV: { roman: 'IV', symbol: 'C', pcs: [0, 4, 7], midis: [48, 60, 64, 67], bass: 48 },
      V: { roman: 'V', symbol: 'D', pcs: [2, 6, 9], midis: [50, 62, 66, 69], bass: 50 },
      vi: { roman: 'vi', symbol: 'Em', pcs: [4, 7, 11], midis: [40, 59, 64, 67], bass: 40 },
    },
  },
  {
    keyId: 'f-major',
    keyLabel: 'F Major',
    tonicPc: 5,
    tonicMidi: 65,
    mode: 'major',
    sharpsOrFlats: -1,
    preferFlats: true,
    scalePcs: [5, 7, 9, 10, 0, 2, 4],
    scaleLabel: 'F Major (F–G–A–Bb–C–D–E)',
    chords: {
      I: { roman: 'I', symbol: 'F', pcs: [5, 9, 0], midis: [41, 60, 65, 69], bass: 41 },
      IV: { roman: 'IV', symbol: 'Bb', pcs: [10, 2, 5], midis: [46, 58, 62, 65], bass: 46 },
      V: { roman: 'V', symbol: 'C', pcs: [0, 4, 7], midis: [48, 60, 64, 67], bass: 48 },
      vi: { roman: 'vi', symbol: 'Dm', pcs: [2, 5, 9], midis: [50, 62, 65, 69], bass: 50 },
    },
  },
];

export function parseCreativeStage(raw: unknown): CreativeStageId | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase();
  if (
    upper === 'C1' ||
    upper === 'C2' ||
    upper === 'C3' ||
    upper === 'C4' ||
    upper === 'C5' ||
    upper === 'C6' ||
    upper === 'C7'
  ) {
    return upper;
  }
  return undefined;
}

function defaultStageFromDifficulty(difficulty: number, seed: number): CreativeStageId {
  if (difficulty <= 2) return 'C1';
  if (difficulty === 3) return seed % 2 === 0 ? 'C2' : 'C3';
  if (difficulty === 4) return 'C4';
  if (difficulty === 5) return 'C5';
  if (difficulty === 6) return 'C6';
  return 'C7';
}

function makeBar(
  measureIndex: number,
  chord: KeyPreset['chords']['I'],
  beatsPerMeasure: number,
  section?: 'A' | 'B'
): CreativeHarmonicBar {
  return {
    measureIndex,
    ...(section ? { section } : {}),
    romanNumeral: chord.roman,
    chordSymbol: chord.symbol,
    bassMidi: chord.bass,
    chordMidis: [...chord.midis],
    chordPitchClasses: [...chord.pcs],
    startBeat: measureIndex * beatsPerMeasure,
    durationBeats: beatsPerMeasure,
  };
}

const DEFAULT_CONSTRAINTS: ExerciseConstraints = {
  clef: 'treble',
  minMidi: 48,
  maxMidi: 84,
  allowAccidentals: false,
  allowLedgerLines: true,
  tempoBpm: 76,
  timeSignature: [4, 4],
  bars: 4,
  hand: 'right',
  hintAvailable: true,
};

export const creativeTaskGenerator: ExerciseGeneratorDefinition = {
  generatorId: CREATIVE_TASK_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['melody-imitation', 'hand-coordination'],
  defaultConstraints: DEFAULT_CONSTRAINTS,

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    if (!config.targetSkillIds || config.targetSkillIds.length === 0) {
      errors.push('Creative task requires at least one targetSkillId.');
    }
    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    const seed = normalizeSeed(config.seed);
    const rng = createSeededRng(seed);
    const stage: CreativeStageId =
      config.constraints.creativeStage ??
      parseCreativeStage(config.constraints.pedagogicalStage) ??
      defaultStageFromDifficulty(config.difficulty, seed);

    const stageMeta =
      CREATIVE_STAGE_CATALOG.find((s) => s.stageId === stage) ?? CREATIVE_STAGE_CATALOG[0];
    const preset = KEY_PRESETS[rng.nextInt(0, KEY_PRESETS.length - 1)];
    const tonicName = midiToNoteName(preset.tonicMidi).replace(/\d+$/, '');
    const fifthPc = (preset.tonicPc + 7) % 12;
    const thirdPc = (preset.tonicPc + 4) % 12;
    const beatsPerMeasure = config.constraints.timeSignature?.[0] === 3 ? 3 : 4;
    const timeSignature: [number, number] = [beatsPerMeasure, 4];

    let payload: CreativeTaskAnswerPayload;
    let instructions: string;
    let hintText: string;

    if (stage === 'C1') {
      const promptMidis = [preset.tonicMidi, preset.tonicMidi + 4];
      const allowedC1 = [
        preset.tonicPc,
        (preset.tonicPc + 2) % 12,
        thirdPc,
        fifthPc,
      ];
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C1',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Complete an answering idea starting from ${midiToNoteName(promptMidis[0])}–${midiToNoteName(promptMidis[1])} using the ${tonicName} chord-tone set and resolve back to ${tonicName}.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 2 },
        tempoRangeBpm: [64, 88],
        defaultTempoBpm: 72,
        allowedPitchClasses: allowedC1,
        scaleLabel: `${preset.keyLabel} Five-Tone Core (1–2–3–5)`,
        allowNonDiatonic: false,
        allowIntentionalDissonance: false,
        requireExactVoicing: false,
        rhythmVocabulary: ['quarter', 'half'],
        harmonicContext: [makeBar(0, preset.chords.I, beatsPerMeasure), makeBar(1, preset.chords.I, beatsPerMeasure)],
        seedPromptMidis: promptMidis,
        responseRepresentation: 'midi-events',
        constraints: {
          minNotes: 4,
          maxNotes: 8,
          minDistinctPitchClasses: 3,
          minMidi: 55,
          maxMidi: 79,
          minChordToneRatio: 0.5,
          requiredEndingPitchClasses: [preset.tonicPc],
          mustIncludePitchClasses: [preset.tonicPc, thirdPc],
          weights: {
            phraseLength: 0.2,
            pitchVocabulary: 0.25,
            chordToneAnchor: 0.25,
            tonalResolution: 0.3,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'Why did you choose that closing note to finish the phrase?',
          'Did your melody step smoothly or leap between chord tones?',
        ],
      };
      instructions = `Complete a 4–8 note idea in ${preset.keyLabel} using ${tonicName} chord tones and resolve to ${tonicName}. Any valid melodic shape is welcome.`;
      hintText = `Try echoing ${midiToNoteName(promptMidis[0])}–${midiToNoteName(promptMidis[1])}, stepping onto the 5th, and landing back on ${tonicName}.`;
    } else if (stage === 'C2') {
      const motifSeed = [preset.tonicMidi, preset.tonicMidi + 2, preset.tonicMidi + 4, preset.tonicMidi + 7];
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C2',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Preserve the rising step-step-skip motif (${motifSeed.map((m) => midiToNoteName(m, preset.preferFlats)).join('–')}) while varying rhythm, transposition, or ending.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 2 },
        tempoRangeBpm: [68, 96],
        defaultTempoBpm: 76,
        allowedPitchClasses: preset.scalePcs,
        scaleLabel: preset.scaleLabel,
        allowNonDiatonic: false,
        allowIntentionalDissonance: false,
        requireExactVoicing: false,
        rhythmVocabulary: ['eighth', 'quarter', 'half'],
        harmonicContext: [makeBar(0, preset.chords.I, beatsPerMeasure), makeBar(1, preset.chords.V, beatsPerMeasure)],
        motifSeedMidis: motifSeed,
        responseRepresentation: 'midi-events',
        constraints: {
          minNotes: 4,
          maxNotes: 12,
          minDistinctPitchClasses: 3,
          minMidi: 55,
          maxMidi: 84,
          motifSourceMidis: motifSeed,
          requireMotifPreservation: true,
          requireVariationTransform: true,
          weights: {
            phraseLength: 0.15,
            pitchVocabulary: 0.2,
            motifPreservation: 0.35,
            variationTransform: 0.3,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'What part of the original motif stayed recognizable?',
          'Did you vary the rhythm, starting pitch, or ending direction?',
        ],
      };
      instructions = `Play a variation of ${motifSeed.map((m) => midiToNoteName(m, preset.preferFlats)).join('–')} that keeps the core motif contour while changing its rhythm, octave/transposition, or ending.`;
      hintText = `You can transpose the motif up a step, repeat notes with shorter/longer holds, or add a contrasting ending tail.`;
    } else if (stage === 'C3') {
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C3',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Continue ${preset.chords.I.symbol} → ${preset.chords.IV.symbol} with a two-chord cadence in ${preset.keyLabel} (e.g., ${preset.chords.V.symbol} → ${preset.chords.I.symbol} or ${preset.chords.IV.symbol} → ${preset.chords.I.symbol}). Root position or inversions are equally accepted.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 4 },
        tempoRangeBpm: [60, 84],
        defaultTempoBpm: 68,
        allowedPitchClasses: preset.scalePcs,
        scaleLabel: preset.scaleLabel,
        allowNonDiatonic: false,
        allowIntentionalDissonance: true,
        requireExactVoicing: false,
        rhythmVocabulary: ['half', 'whole'],
        harmonicContext: [
          makeBar(0, preset.chords.I, beatsPerMeasure),
          makeBar(1, preset.chords.IV, beatsPerMeasure),
        ],
        responseRepresentation: 'chord-progression-events',
        constraints: {
          minNotes: 6,
          maxNotes: 18,
          minDistinctPitchClasses: 4,
          minMidi: 36,
          maxMidi: 84,
          minProgressionChords: 2,
          chordClustersExpected: true,
          requiredCadenceChordPcs: preset.chords.I.pcs,
          weights: {
            chordVocabulary: 0.3,
            harmonicContinuation: 0.35,
            cadenceResolution: 0.35,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'Which chord inversions or voicings felt smoothest under your hand?',
          'Did your cadence settle clearly back onto the tonic chord?',
        ],
      };
      instructions = `Play 2+ continuation chords after ${preset.chords.I.symbol} → ${preset.chords.IV.symbol}, resolving to a ${preset.chords.I.symbol} cadence in any inversion or voicing.`;
      hintText = `Play a 3-note ${preset.chords.V.symbol} chord (or ${preset.chords.IV.symbol}) followed by any voicing of ${preset.chords.I.symbol}.`;
    } else if (stage === 'C4') {
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C4',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Create an original melody over ${preset.chords.I.symbol} – ${preset.chords.V.symbol} – ${preset.chords.vi.symbol} – ${preset.chords.IV.symbol} in ${preset.keyLabel}, balancing chord tones with rhythmic variety.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 4 },
        tempoRangeBpm: [68, 96],
        defaultTempoBpm: 76,
        allowedPitchClasses: preset.scalePcs,
        scaleLabel: preset.scaleLabel,
        allowNonDiatonic: false,
        allowIntentionalDissonance: false,
        requireExactVoicing: false,
        rhythmVocabulary: ['eighth', 'quarter', 'dotted-quarter', 'half'],
        harmonicContext: [
          makeBar(0, preset.chords.I, beatsPerMeasure),
          makeBar(1, preset.chords.V, beatsPerMeasure),
          makeBar(2, preset.chords.vi, beatsPerMeasure),
          makeBar(3, preset.chords.IV, beatsPerMeasure),
        ],
        responseRepresentation: 'midi-events',
        constraints: {
          minNotes: 6,
          maxNotes: 18,
          minDistinctPitchClasses: 4,
          minMidi: 55,
          maxMidi: 84,
          minChordToneRatio: 0.45,
          minRhythmicContrastRatio: 1.4,
          requiredEndingPitchClasses: [preset.tonicPc, fifthPc, thirdPc],
          weights: {
            phraseLength: 0.15,
            scaleFit: 0.25,
            chordToneTarget: 0.3,
            rhythmicVariety: 0.15,
            phraseEnding: 0.15,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'Where did your melody outline chord tones vs passing notes?',
          'How did shorter and longer note values shape your phrase?',
        ],
      };
      instructions = `Compose a 6–18 note melody in ${preset.keyLabel} over ${preset.chords.I.symbol}–${preset.chords.V.symbol}–${preset.chords.vi.symbol}–${preset.chords.IV.symbol} mixing shorter and longer durations.`;
      hintText = `Emphasize chord tones from each bar (${preset.chords.I.symbol}, ${preset.chords.V.symbol}, ${preset.chords.vi.symbol}, ${preset.chords.IV.symbol}) and contrast quarters with longer half notes.`;
    } else if (stage === 'C5') {
      const b3 = (preset.tonicPc + 3) % 12;
      const b5 = (preset.tonicPc + 6) % 12;
      const b7 = (preset.tonicPc + 10) % 12;
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C5',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Improvise freely over a 4-bar groove in ${preset.keyLabel}. Chromatic passing tones, blue notes, and expressive dissonances are welcome alongside chord-tone anchors.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'blues',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature: [4, 4], beatsPerMeasure: 4, bars: 4 },
        tempoRangeBpm: [72, 108],
        defaultTempoBpm: 82,
        allowedPitchClasses: Array.from(new Set([...preset.scalePcs, b3, b5, b7])),
        scaleLabel: `${preset.keyLabel} with Chromatic / Blue Color (${midiToNoteName(preset.tonicMidi + 3).replace(/\d+$/, '')}, ${midiToNoteName(preset.tonicMidi + 6).replace(/\d+$/, '')})`,
        allowNonDiatonic: true,
        allowIntentionalDissonance: true,
        requireExactVoicing: false,
        rhythmVocabulary: ['eighth', 'quarter', 'syncopated', 'half'],
        harmonicContext: [
          makeBar(0, preset.chords.I, 4),
          makeBar(1, preset.chords.IV, 4),
          makeBar(2, preset.chords.I, 4),
          makeBar(3, preset.chords.V, 4),
        ],
        responseRepresentation: 'midi-events',
        constraints: {
          minNotes: 6,
          maxNotes: 24,
          minDistinctPitchClasses: 4,
          minMidi: 55,
          maxMidi: 86,
          minChordToneRatio: 0.35,
          maxNonDiatonicRatio: 0.45,
          minRhythmicContrastRatio: 1.35,
          requiredEndingPitchClasses: [preset.tonicPc, fifthPc],
          weights: {
            phraseLength: 0.15,
            chordToneGrounding: 0.3,
            chromaticBalance: 0.2,
            rhythmicVariety: 0.15,
            resolution: 0.2,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence', 'transfer'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'Where did you use chromatic color or tension, and how did you resolve it?',
          'Which chord tone anchor helped keep your improvisation grounded?',
        ],
      };
      instructions = `Improvise a 6–24 note solo over the ${preset.chords.I.symbol}–${preset.chords.IV.symbol}–${preset.chords.I.symbol}–${preset.chords.V.symbol} loop. Non-diatonic passing and blue notes are permitted; resolve on ${tonicName} or ${midiToNoteName(preset.tonicMidi + 7).replace(/\d+$/, '')}.`;
      hintText = `Mix chord tones with chromatic neighbor or blue notes (${midiToNoteName(preset.tonicMidi + 3).replace(/\d+$/, '')}) and resolve cleanly at the end.`;
    } else if (stage === 'C6') {
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C6',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Compose a short A–B–A ternary piece in ${preset.keyLabel}: establish a home theme in Section A, create tonal/register/rhythmic contrast in Section B, and return to A.`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: preset.keyLabel,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 6 },
        tempoRangeBpm: [66, 96],
        defaultTempoBpm: 76,
        allowedPitchClasses: preset.scalePcs,
        scaleLabel: preset.scaleLabel,
        allowNonDiatonic: true,
        allowIntentionalDissonance: true,
        requireExactVoicing: false,
        rhythmVocabulary: ['eighth', 'quarter', 'half'],
        harmonicContext: [
          makeBar(0, preset.chords.I, beatsPerMeasure, 'A'),
          makeBar(1, preset.chords.V, beatsPerMeasure, 'A'),
          makeBar(2, preset.chords.vi, beatsPerMeasure, 'B'),
          makeBar(3, preset.chords.IV, beatsPerMeasure, 'B'),
          makeBar(4, preset.chords.I, beatsPerMeasure, 'A'),
          makeBar(5, preset.chords.I, beatsPerMeasure, 'A'),
        ],
        requiredForm: 'A-B-A',
        responseRepresentation: 'aba-form-events',
        constraints: {
          minNotes: 9,
          maxNotes: 32,
          minDistinctPitchClasses: 4,
          minMidi: 48,
          maxMidi: 86,
          requiredFormSections: ['A', 'B'],
          requireSectionContrast: true,
          requiredEndingPitchClasses: [preset.tonicPc],
          weights: {
            formStructure: 0.35,
            sectionContrast: 0.3,
            tonalAnchor: 0.2,
            pitchVariety: 0.15,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'How did you make Section B contrast with Section A (register, harmony, or rhythm)?',
          'Did the return to Section A feel cohesive without repeating every note mechanically?',
        ],
      };
      instructions = `Build a short A–B–A piece in ${preset.keyLabel}. Tag notes in Section A, contrasting Section B, and returning Section A, ending on ${tonicName}.`;
      hintText = `Try setting Section A around ${tonicName} chord tones, shifting Section B higher or toward ${preset.chords.vi.symbol}, then returning to A.`;
    } else {
      // C7 — Independent brief
      payload = {
        kind: 'creative-task',
        taskMode: 'creative',
        creativeStage: 'C7',
        creativeStageLabel: stageMeta.label,
        briefSummary: `Independent Musical Brief: Create an original 8+ note study exploring expressive contrast (chromatic color, dissonance/resolution, or free voicings are all accepted).`,
        tonalContext: {
          keyId: preset.keyId,
          keyLabel: `${preset.keyLabel} (Optional Center)`,
          tonicPitchClass: preset.tonicPc,
          mode: 'major',
          sharpsOrFlats: preset.sharpsOrFlats,
          preferFlats: preset.preferFlats,
        },
        meter: { timeSignature, beatsPerMeasure, bars: 4 },
        tempoRangeBpm: [56, 120],
        defaultTempoBpm: 76,
        allowedPitchClasses: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        scaleLabel: 'Unrestricted Pitch Palette (Chromatic & Dissonant Choices Permitted)',
        allowNonDiatonic: true,
        allowIntentionalDissonance: true,
        requireExactVoicing: false,
        rhythmVocabulary: ['eighth', 'quarter', 'dotted-quarter', 'half', 'chord'],
        harmonicContext: [],
        responseRepresentation: 'midi-events',
        constraints: {
          minNotes: 8,
          maxNotes: 40,
          minDistinctPitchClasses: 4,
          minMidi: 36,
          maxMidi: 96,
          minRhythmicContrastRatio: 1.25,
          weights: {
            phraseLength: 0.35,
            pitchPalette: 0.35,
            rhythmicContrast: 0.3,
          },
        },
        targetSkillIds: config.targetSkillIds,
        evidenceChannels: ['creation', 'independence'],
        evaluatorVersion: CREATIVE_EVALUATOR_VERSION,
        reflectionPrompts: [
          'What musical mood or character were you aiming for in this piece?',
          'Which harmonic color, dissonance, or rhythmic gesture worked best, and what would you revise in Version 2?',
        ],
      };
      instructions = `Compose an original 8+ note miniature using at least 4 pitch classes and contrasting note durations. Expressive dissonance and non-diatonic tones are welcome; use reflection for artistic choices.`;
      hintText = `Experiment freely across the keyboard, then save your draft to the Creative Portfolio with notes for a future revision.`;
    }

    const title = `${stageMeta.label} (${preset.keyLabel})`;

    return {
      id: '',
      fingerprint: '',
      generatorId: CREATIVE_TASK_GENERATOR_ID,
      generatorVersion: 1,
      seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      answerPayload: payload,
      evaluationProfile: `creative-${stage.toLowerCase()}-deterministic`,
      practiceMode: 'flow',
      constraints: {
        ...config.constraints,
        clef: stage === 'C3' || stage === 'C6' ? 'grand' : 'treble',
        timeSignature,
        bars: payload.meter.bars,
        tempoBpm: payload.defaultTempoBpm,
        creativeStage: stage,
      },
      pedagogicalStage: stage,
      pedagogicalStageLabel: stageMeta.label,
      taskMode: 'creative',
      assessedDimensions: payload.constraints
        ? Object.keys(payload.constraints.weights)
        : ['constraints'],
      createdAt,
    };
  },
};
