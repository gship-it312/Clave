import { NoteEvent, Piece } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { computeExerciseId } from '../exerciseIdentity';
import {
  ChordProgressionAnswerPayload,
  ChordProgressionBarItem,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { countCommonToneRetention } from '../harmonyTheory';
import { KEY_SIGNATURE_CATALOG } from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const CHORD_PROGRESSION_GENERATOR_ID = 'chord-progression-v1';

interface ProgressionBarSpec {
  romanNumeral: string;
  chordSymbol: string;
  rootLabel: string;
  quality: 'major' | 'minor' | 'diminished';
  inversion: 0 | 1 | 2;
  bassMidi: number;
  rhMidis: [number, number, number];
}

interface ProgressionTemplate {
  id: string;
  formula: string;
  keyId: 'c-major' | 'g-major' | 'f-major';
  minDifficulty: number;
  steps: [ProgressionBarSpec, ProgressionBarSpec, ProgressionBarSpec, ProgressionBarSpec];
}

const PROGRESSION_TEMPLATES: readonly ProgressionTemplate[] = [
  {
    id: 'c-I-IV-V-I',
    formula: 'I–IV–V–I',
    keyId: 'c-major',
    minDifficulty: 3,
    steps: [
      { romanNumeral: 'I', chordSymbol: 'C', rootLabel: 'C', quality: 'major', inversion: 0, bassMidi: 48, rhMidis: [60, 64, 67] },
      { romanNumeral: 'IV', chordSymbol: 'F', rootLabel: 'F', quality: 'major', inversion: 2, bassMidi: 41, rhMidis: [60, 65, 69] },
      { romanNumeral: 'V', chordSymbol: 'G', rootLabel: 'G', quality: 'major', inversion: 1, bassMidi: 43, rhMidis: [59, 62, 67] },
      { romanNumeral: 'I', chordSymbol: 'C', rootLabel: 'C', quality: 'major', inversion: 0, bassMidi: 48, rhMidis: [60, 64, 67] },
    ],
  },
  {
    id: 'c-I-V-vi-IV',
    formula: 'I–V–vi–IV',
    keyId: 'c-major',
    minDifficulty: 4,
    steps: [
      { romanNumeral: 'I', chordSymbol: 'C', rootLabel: 'C', quality: 'major', inversion: 0, bassMidi: 48, rhMidis: [60, 64, 67] },
      { romanNumeral: 'V', chordSymbol: 'G', rootLabel: 'G', quality: 'major', inversion: 1, bassMidi: 43, rhMidis: [59, 62, 67] },
      { romanNumeral: 'vi', chordSymbol: 'Am', rootLabel: 'A', quality: 'minor', inversion: 1, bassMidi: 45, rhMidis: [60, 64, 69] },
      { romanNumeral: 'IV', chordSymbol: 'F', rootLabel: 'F', quality: 'major', inversion: 2, bassMidi: 41, rhMidis: [60, 65, 69] },
    ],
  },
  {
    id: 'g-I-IV-V-I',
    formula: 'I–IV–V–I',
    keyId: 'g-major',
    minDifficulty: 5,
    steps: [
      { romanNumeral: 'I', chordSymbol: 'G', rootLabel: 'G', quality: 'major', inversion: 1, bassMidi: 43, rhMidis: [59, 62, 67] },
      { romanNumeral: 'IV', chordSymbol: 'C', rootLabel: 'C', quality: 'major', inversion: 0, bassMidi: 48, rhMidis: [60, 64, 67] },
      { romanNumeral: 'V', chordSymbol: 'D', rootLabel: 'D', quality: 'major', inversion: 2, bassMidi: 50, rhMidis: [57, 62, 66] },
      { romanNumeral: 'I', chordSymbol: 'G', rootLabel: 'G', quality: 'major', inversion: 1, bassMidi: 43, rhMidis: [59, 62, 67] },
    ],
  },
  {
    id: 'f-I-vi-IV-V',
    formula: 'I–vi–IV–V',
    keyId: 'f-major',
    minDifficulty: 5,
    steps: [
      { romanNumeral: 'I', chordSymbol: 'F', rootLabel: 'F', quality: 'major', inversion: 2, bassMidi: 41, rhMidis: [60, 65, 69] },
      { romanNumeral: 'vi', chordSymbol: 'Dm', rootLabel: 'D', quality: 'minor', inversion: 0, bassMidi: 50, rhMidis: [62, 65, 69] },
      { romanNumeral: 'IV', chordSymbol: 'Bb', rootLabel: 'Bb', quality: 'major', inversion: 1, bassMidi: 46, rhMidis: [62, 65, 70] },
      { romanNumeral: 'V', chordSymbol: 'C', rootLabel: 'C', quality: 'major', inversion: 0, bassMidi: 48, rhMidis: [60, 64, 67] },
    ],
  },
];

const FORMULA_OPTIONS: ReadonlyArray<{ formula: string; label: string; detail: string }> = [
  { formula: 'I–IV–V–I', label: 'I – IV – V – I', detail: 'Tonic – Subdominant – Dominant – Tonic authentic cadence' },
  { formula: 'I–V–vi–IV', label: 'I – V – vi – IV', detail: 'Tonic – Dominant – Submediant – Subdominant progression' },
  { formula: 'I–vi–IV–V', label: 'I – vi – IV – V', detail: 'Tonic – Submediant – Subdominant – Dominant cadence' },
  { formula: 'I–ii–V–I', label: 'I – ii – V – I', detail: 'Tonic – Supertonic minor – Dominant – Tonic progression' },
];

export const chordProgressionGenerator: ExerciseGeneratorDefinition = {
  generatorId: CHORD_PROGRESSION_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['hand-coordination', 'chord-identification'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 41,
    maxMidi: 81,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 68,
    timeSignature: [4, 4],
    bars: 4,
    hand: 'both',
    hintAvailable: true,
    requireExactVoicing: false,
  },
  validateConfig: (config) => {
    const errors: string[] = [];
    if (config.constraints.bars < 2) {
      errors.push('chord-progression-v1 requires at least 2 bars.');
    }
    return { valid: errors.length === 0, errors };
  },
  generate: (config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const eligible = PROGRESSION_TEMPLATES.filter((t) => {
      const fitsMin = config.constraints.minMidi <= Math.min(...t.steps.map((s) => s.bassMidi));
      const fitsMax = config.constraints.maxMidi >= Math.max(...t.steps.flatMap((s) => s.rhMidis));
      return t.minDifficulty <= Math.max(3, config.difficulty) && fitsMin && fitsMax;
    });
    const template = rng.pick(eligible.length > 0 ? eligible : [PROGRESSION_TEMPLATES[0]]);
    const keySpec = KEY_SIGNATURE_CATALOG[template.keyId];
    const beatsPerMeasure = 4;
    const bars = 4;
    const totalBeats = bars * beatsPerMeasure;
    const tempoBpm = config.constraints.tempoBpm;
    const requireExactVoicing = Boolean(config.constraints.requireExactVoicing);

    const mode: ChordProgressionAnswerPayload['mode'] =
      config.exerciseType === 'chord-identification' ? 'identify-progression' : 'perform-progression';

    const exerciseId = computeExerciseId({
      generatorId: CHORD_PROGRESSION_GENERATOR_ID,
      generatorVersion: 1,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const notes: NoteEvent[] = [];
    const steps: ChordProgressionBarItem[] = [];

    template.steps.forEach((step, idx) => {
      const startBeat = idx * beatsPerMeasure;
      const durationBeats = beatsPerMeasure;
      const commonTonesFromPrev =
        idx === 0 ? 0 : countCommonToneRetention(template.steps[idx - 1].rhMidis, step.rhMidis);

      const chordPitchClasses = Array.from(
        new Set(step.rhMidis.map((m) => ((m % 12) + 12) % 12))
      );

      steps.push({
        measureIndex: idx,
        romanNumeral: step.romanNumeral,
        chordSymbol: step.chordSymbol,
        rootLabel: step.rootLabel,
        quality: step.quality,
        inversion: step.inversion,
        bassMidi: step.bassMidi,
        bassNoteName: midiToNoteName(step.bassMidi, keySpec.preferFlats),
        rhMidis: [...step.rhMidis],
        rhNoteNames: step.rhMidis.map((m) => midiToNoteName(m, keySpec.preferFlats)),
        chordPitchClasses,
        commonTonesFromPrev,
        startBeat,
        durationBeats,
      });

      const includeLeft = config.constraints.hand === 'both' || config.constraints.hand === 'left';
      const includeRight = config.constraints.hand === 'both' || config.constraints.hand === 'right';

      if (includeLeft) {
        notes.push({
          id: `${exerciseId}-b${idx}-lh`,
          midi: step.bassMidi,
          startBeat,
          durationBeats,
          hand: 'left',
          finger: 5,
        });
      }
      if (includeRight) {
        const fingers: readonly [1 | 2 | 3, 2 | 3, 5] =
          step.inversion === 1 ? [1, 2, 5] : [1, 3, 5];
        step.rhMidis.forEach((m, rIdx) => {
          notes.push({
            id: `${exerciseId}-b${idx}-rh${rIdx}`,
            midi: m,
            startBeat,
            durationBeats,
            hand: 'right',
            finger: fingers[rIdx],
          });
        });
      }
    });

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `Diatonic Progression: ${template.formula} in ${keySpec.label}`,
      composer: 'Adaptive Harmonic Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      timeSignature: [4, 4],
      defaultTempo: tempoBpm,
      defaultHand: config.constraints.hand,
      totalBeats,
      notes,
      description: `Voice-led ${template.formula} chord progression in ${keySpec.label} preserving common tones between right-hand voicings over left-hand chord roots.`,
    };

    const choices =
      mode === 'identify-progression'
        ? rng.shuffle(
            FORMULA_OPTIONS.map((opt) => ({
              id: opt.formula,
              label: opt.label,
              detail: opt.detail,
            }))
          )
        : undefined;

    const payload: ChordProgressionAnswerPayload = {
      kind: 'chord-progression',
      mode,
      keyId: template.keyId,
      keyLabel: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      preferFlats: keySpec.preferFlats,
      timeSignature: [4, 4],
      beatsPerMeasure,
      bars,
      totalBeats,
      tempoBpm,
      progressionFormula: template.formula,
      requireExactVoicing,
      steps,
      notes,
      expectedNotes: notes,
      recommendedMode: 'wait',
      choices,
      expectedChoiceId: mode === 'identify-progression' ? template.formula : undefined,
    };

    const fingerprint = `cp:${mode}:${template.keyId}:${steps.map((s) => s.chordSymbol).join('-')}`;

    return {
      id: exerciseId,
      fingerprint,
      generatorId: CHORD_PROGRESSION_GENERATOR_ID,
      generatorVersion: 1,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title:
        mode === 'identify-progression'
          ? `Identify Roman Numerals (${keySpec.label})`
          : `Play Voice-Led ${template.formula} (${keySpec.label})`,
      instructions:
        mode === 'identify-progression'
          ? `Read the four-bar bass roots and smooth right-hand voicings in ${keySpec.label}, then select the matching Roman numeral progression.`
          : `Play the left-hand chord roots with smooth voice-led right-hand triads across ${steps.map((s) => s.chordSymbol).join(' → ')}. Keep shared notes stationary between chords.`,
      hintText: `Notice how adjacent right-hand chords share ${Math.max(...steps.map((s) => s.commonTonesFromPrev))} common tone(s) so your hand moves smoothly instead of jumping.`,
      piece,
      expectedNotes: notes,
      answerPayload: payload,
      evaluationProfile: `chord-progression-${mode}`,
      practiceMode: 'wait',
      constraints: {
        ...config.constraints,
        clef: 'grand',
        bars,
        timeSignature: [4, 4],
      },
      createdAt,
    };
  },
};
