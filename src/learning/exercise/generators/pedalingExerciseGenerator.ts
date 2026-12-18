import { NoteEvent, Piece } from '../../../types/music';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  PedalingAnswerPayload,
  PedalingTransitionWindow,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const PEDALING_GENERATOR_ID = 'pedaling-legato-v1';
export const PEDALING_GENERATOR_VERSION = 1;

interface PedalingBarChordSpec {
  symbol: string;
  lhRootMidi: number;
  rhTriadMidis: [number, number, number];
}

const PROGRESSION_TEMPLATES: ReadonlyArray<{
  label: string;
  bars: readonly PedalingBarChordSpec[];
}> = [
  {
    label: 'C major legato pedaling (I – IV – V – I)',
    bars: [
      { symbol: 'C', lhRootMidi: 48, rhTriadMidis: [60, 64, 67] },
      { symbol: 'F', lhRootMidi: 41, rhTriadMidis: [60, 65, 69] },
      { symbol: 'G', lhRootMidi: 43, rhTriadMidis: [59, 62, 67] },
      { symbol: 'C', lhRootMidi: 48, rhTriadMidis: [60, 64, 67] },
    ],
  },
  {
    label: 'C major deceptive & plagal pedal changes (I – V – vi – IV)',
    bars: [
      { symbol: 'C', lhRootMidi: 48, rhTriadMidis: [60, 64, 67] },
      { symbol: 'G', lhRootMidi: 43, rhTriadMidis: [59, 62, 67] },
      { symbol: 'Am', lhRootMidi: 45, rhTriadMidis: [60, 64, 69] },
      { symbol: 'F', lhRootMidi: 41, rhTriadMidis: [60, 65, 69] },
    ],
  },
  {
    label: 'G major legato pedaling (I – vi – IV – V)',
    bars: [
      { symbol: 'G', lhRootMidi: 43, rhTriadMidis: [62, 67, 71] },
      { symbol: 'Em', lhRootMidi: 40, rhTriadMidis: [64, 67, 71] },
      { symbol: 'C', lhRootMidi: 48, rhTriadMidis: [64, 67, 72] },
      { symbol: 'D', lhRootMidi: 50, rhTriadMidis: [62, 66, 69] },
    ],
  },
];

export const pedalingExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: PEDALING_GENERATOR_ID,
  generatorVersion: PEDALING_GENERATOR_VERSION,
  supportedTypes: ['hand-coordination'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 36,
    maxMidi: 76,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 68,
    timeSignature: [4, 4],
    bars: 4,
    hand: 'both',
    hintAvailable: true,
  },

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    if (config.exerciseType !== 'hand-coordination') {
      errors.push(`pedaling-legato-v1 only supports hand-coordination, received ${config.exerciseType}.`);
    }
    if (config.constraints.bars < 2 || config.constraints.bars > 8) {
      errors.push('pedaling-legato-v1 requires between 2 and 8 bars.');
    }
    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    const rng = createSeededRng(config.seed);
    const template = rng.pick(PROGRESSION_TEMPLATES);
    const bars = Math.max(2, Math.min(template.bars.length, config.constraints.bars || 4));
    const tempoBpm = Math.max(52, Math.min(92, config.constraints.tempoBpm || 68));
    const beatsPerMeasure = 4;
    const totalBeats = bars * beatsPerMeasure;

    const notes: NoteEvent[] = [];
    const sustainWindows: PedalingTransitionWindow[] = [];

    for (let barIdx = 0; barIdx < bars; barIdx++) {
      const chord = template.bars[barIdx % template.bars.length];
      const attackBeat = barIdx * beatsPerMeasure;

      notes.push({
        id: `ped-b${barIdx}-lh`,
        midi: chord.lhRootMidi,
        startBeat: attackBeat,
        durationBeats: beatsPerMeasure,
        hand: 'left',
        finger: 5,
      });

      chord.rhTriadMidis.forEach((midi, toneIdx) => {
        notes.push({
          id: `ped-b${barIdx}-rh${toneIdx}`,
          midi,
          startBeat: attackBeat,
          durationBeats: beatsPerMeasure,
          hand: 'right',
          finger: (toneIdx === 0 ? 1 : toneIdx === 1 ? 3 : 5) as 1 | 3 | 5,
        });
      });

      // Syncopated legato release occurs right on/before chord attack; catch immediately after attack
      sustainWindows.push({
        measureIndex: barIdx,
        chordSymbol: chord.symbol,
        attackBeat,
        releaseWindowStartBeat: Math.max(0, attackBeat - 0.35),
        releaseWindowEndBeat: attackBeat + 0.25,
        catchWindowStartBeat: attackBeat + 0.15,
        catchWindowEndBeat: attackBeat + 1.15,
      });
    }

    const isGMajor = template.label.startsWith('G major');
    const piece: Piece = {
      id: `piece-pedaling-${config.seed}`,
      title: `Syncopated Legato Pedaling — ${template.label}`,
      composer: 'Clave Curriculum Study',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: isGMajor ? 'G Major' : 'C Major',
      sharpsOrFlats: isGMajor ? 1 : 0,
      timeSignature: [4, 4],
      defaultTempo: tempoBpm,
      defaultHand: 'both',
      totalBeats,
      notes,
      description: 'Four-bar syncopated damper-pedal release and catch study.',
    };

    const answerPayload: PedalingAnswerPayload = {
      kind: 'pedaling',
      stage: Math.max(1, Math.min(3, Math.ceil(config.difficulty / 3))),
      tempoBpm,
      timeSignature: [4, 4],
      beatsPerMeasure,
      bars,
      totalBeats,
      progressionLabel: template.label,
      sustainWindows,
      expectedNotes: notes,
      recommendedMode: 'flow',
      requiresPhysicalHardwareVerification: true,
      hardwareBoundaryNote:
        'Evaluates MIDI CC64 binary sustain transitions around the user threshold; physical hardware QA is required before enabling learner mastery promotion, and half-pedal acoustic resonance depth or ankle posture cannot be measured over Web MIDI.',
    };

    const id = computeExerciseId({
      generatorId: PEDALING_GENERATOR_ID,
      generatorVersion: PEDALING_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id,
      fingerprint,
      generatorId: PEDALING_GENERATOR_ID,
      generatorVersion: PEDALING_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: `Syncopated Legato Pedaling`,
      instructions:
        'Depress the damper pedal after the opening chord, then lift cleanly on each chord change and catch immediately after playing the next harmony.',
      hintText:
        'Syncopated pedaling means Up-on-the-new-chord, then Down right after your fingers strike the keys.',
      piece,
      expectedNotes: notes,
      answerPayload,
      evaluationProfile: 'pedaling-cc64-transitions',
      practiceMode: 'flow',
      constraints: {
        ...config.constraints,
        tempoBpm,
        timeSignature: [4, 4],
        bars,
        hand: 'both',
      },
      createdAt,
    };
  },
};
