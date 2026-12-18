import { NoteEvent, Piece } from '../../../types/music';
import { computeExerciseId } from '../exerciseRegistry';
import {
  CounterpointMotionType,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  PolyphonicCounterpointAnswerPayload,
  PolyphonicVoiceStream,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { KEY_SIGNATURE_CATALOG } from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const POLYPHONIC_COUNTERPOINT_GENERATOR_ID = 'polyphonic-counterpoint-v1';

interface CounterpointTemplate {
  keyId: 'c-major' | 'g-major' | 'f-major';
  motionType: CounterpointMotionType;
  motionLabel: string;
  stage: number;
  upperEntryBeat: number;
  lowerEntryBeat: number;
  upperNotes: ReadonlyArray<{ midi: number; startBeat: number; durationBeats: number; finger: 1 | 2 | 3 | 4 | 5 }>;
  lowerNotes: ReadonlyArray<{ midi: number; startBeat: number; durationBeats: number; finger: 1 | 2 | 3 | 4 | 5 }>;
}

const COUNTERPOINT_TEMPLATES: readonly CounterpointTemplate[] = [
  {
    keyId: 'c-major',
    motionType: 'imitative',
    motionLabel: 'Stage 1: Staggered Two-Part Imitation (C Major)',
    stage: 1,
    upperEntryBeat: 0,
    lowerEntryBeat: 2,
    upperNotes: [
      { midi: 64, startBeat: 0, durationBeats: 1, finger: 1 },
      { midi: 65, startBeat: 1, durationBeats: 1, finger: 2 },
      { midi: 67, startBeat: 2, durationBeats: 2, finger: 4 },
      { midi: 69, startBeat: 4, durationBeats: 1, finger: 5 },
      { midi: 67, startBeat: 5, durationBeats: 1, finger: 4 },
      { midi: 64, startBeat: 6, durationBeats: 2, finger: 1 },
    ],
    lowerNotes: [
      { midi: 52, startBeat: 2, durationBeats: 1, finger: 3 },
      { midi: 53, startBeat: 3, durationBeats: 1, finger: 2 },
      { midi: 55, startBeat: 4, durationBeats: 2, finger: 1 },
      { midi: 48, startBeat: 6, durationBeats: 2, finger: 5 },
    ],
  },
  {
    keyId: 'c-major',
    motionType: 'contrary',
    motionLabel: 'Stage 2: Contrary Motion with Rhythmic Independence (C Major)',
    stage: 2,
    upperEntryBeat: 0,
    lowerEntryBeat: 0,
    upperNotes: [
      { midi: 64, startBeat: 0, durationBeats: 1, finger: 1 },
      { midi: 65, startBeat: 1, durationBeats: 1, finger: 2 },
      { midi: 67, startBeat: 2, durationBeats: 2, finger: 4 },
      { midi: 69, startBeat: 4, durationBeats: 1, finger: 5 },
      { midi: 67, startBeat: 5, durationBeats: 1, finger: 4 },
      { midi: 65, startBeat: 6, durationBeats: 1, finger: 3 },
      { midi: 64, startBeat: 7, durationBeats: 1, finger: 1 },
    ],
    lowerNotes: [
      { midi: 55, startBeat: 0, durationBeats: 2, finger: 1 },
      { midi: 53, startBeat: 2, durationBeats: 1, finger: 2 },
      { midi: 52, startBeat: 3, durationBeats: 1, finger: 3 },
      { midi: 50, startBeat: 4, durationBeats: 2, finger: 4 },
      { midi: 48, startBeat: 6, durationBeats: 2, finger: 5 },
    ],
  },
  {
    keyId: 'g-major',
    motionType: 'oblique',
    motionLabel: 'Stage 3: Oblique & Staggered Counterpoint (G Major)',
    stage: 3,
    upperEntryBeat: 1,
    lowerEntryBeat: 0,
    upperNotes: [
      { midi: 67, startBeat: 1, durationBeats: 1, finger: 1 },
      { midi: 69, startBeat: 2, durationBeats: 1, finger: 2 },
      { midi: 71, startBeat: 3, durationBeats: 1, finger: 3 },
      { midi: 74, startBeat: 4, durationBeats: 2, finger: 5 },
      { midi: 71, startBeat: 6, durationBeats: 1, finger: 3 },
      { midi: 67, startBeat: 7, durationBeats: 1, finger: 1 },
    ],
    lowerNotes: [
      { midi: 43, startBeat: 0, durationBeats: 4, finger: 5 },
      { midi: 48, startBeat: 4, durationBeats: 1, finger: 2 },
      { midi: 50, startBeat: 5, durationBeats: 1, finger: 1 },
      { midi: 43, startBeat: 6, durationBeats: 2, finger: 5 },
    ],
  },
];

export const polyphonicCounterpointGenerator: ExerciseGeneratorDefinition = {
  generatorId: POLYPHONIC_COUNTERPOINT_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['hand-coordination'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 43,
    maxMidi: 81,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 70,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'both',
    hintAvailable: true,
  },
  validateConfig: (config) => {
    const errors: string[] = [];
    if (config.constraints.bars < 2) {
      errors.push('polyphonic-counterpoint-v1 requires at least 2 bars.');
    }
    return { valid: errors.length === 0, errors };
  },
  generate: (config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const eligible = COUNTERPOINT_TEMPLATES.filter((t) => {
      if (config.difficulty <= 6) return t.stage <= 2;
      return true;
    });
    const tpl = rng.pick(eligible.length > 0 ? eligible : COUNTERPOINT_TEMPLATES);
    const keySpec = KEY_SIGNATURE_CATALOG[tpl.keyId];
    const bars = 2;
    const beatsPerMeasure = 4;
    const totalBeats = bars * beatsPerMeasure;
    const tempoBpm = config.constraints.tempoBpm;

    const exerciseId = computeExerciseId({
      generatorId: POLYPHONIC_COUNTERPOINT_GENERATOR_ID,
      generatorVersion: 1,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const upperNotes: NoteEvent[] = tpl.upperNotes.map((n, idx) => ({
      id: `${exerciseId}-u${idx}`,
      midi: n.midi,
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
      hand: 'right',
      finger: n.finger,
    }));

    const lowerNotes: NoteEvent[] = tpl.lowerNotes.map((n, idx) => ({
      id: `${exerciseId}-l${idx}`,
      midi: n.midi,
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
      hand: 'left',
      finger: n.finger,
    }));

    const voices: [PolyphonicVoiceStream, PolyphonicVoiceStream] = [
      {
        voiceId: 'upper',
        hand: 'right',
        clef: 'treble',
        entryBeat: tpl.upperEntryBeat,
        notes: upperNotes,
      },
      {
        voiceId: 'lower',
        hand: 'left',
        clef: 'bass',
        entryBeat: tpl.lowerEntryBeat,
        notes: lowerNotes,
      },
    ];

    const expectedNotes = [...upperNotes, ...lowerNotes].sort(
      (a, b) => a.startBeat - b.startBeat || b.midi - a.midi
    );

    const upperOnsets = new Set(upperNotes.map((n) => n.startBeat));
    const lowerOnsets = new Set(lowerNotes.map((n) => n.startBeat));
    let independentOnsetCount = 0;
    for (const b of upperOnsets) {
      if (!lowerOnsets.has(b)) independentOnsetCount++;
    }
    for (const b of lowerOnsets) {
      if (!upperOnsets.has(b)) independentOnsetCount++;
    }

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: tpl.motionLabel,
      composer: 'Adaptive Counterpoint Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      timeSignature: [4, 4],
      defaultTempo: tempoBpm,
      defaultHand: 'both',
      totalBeats,
      notes: expectedNotes,
      description: `Independent upper and lower contrapuntal lines using ${tpl.motionType} motion without voice overlap.`,
    };

    const payload: PolyphonicCounterpointAnswerPayload = {
      kind: 'polyphonic-counterpoint',
      stage: tpl.stage,
      motionType: tpl.motionType,
      motionLabel: tpl.motionLabel,
      keyId: tpl.keyId,
      keyLabel: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      preferFlats: keySpec.preferFlats,
      timeSignature: [4, 4],
      beatsPerMeasure,
      bars,
      totalBeats,
      tempoBpm,
      voices,
      independentOnsetCount,
      expectedNotes,
      recommendedMode: 'flow',
    };

    const fingerprint = `ctr:${tpl.motionType}:${tpl.keyId}:u[${upperNotes.map((n) => `${n.midi}@${n.startBeat}`).join('|')}]:l[${lowerNotes.map((n) => `${n.midi}@${n.startBeat}`).join('|')}]`;

    return {
      id: exerciseId,
      fingerprint,
      generatorId: POLYPHONIC_COUNTERPOINT_GENERATOR_ID,
      generatorVersion: 1,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: tpl.motionLabel,
      instructions: `Follow both independent melodic streams in ${keySpec.label}. Keep sustained tones held while the answering voice enters on offset beats.`,
      hintText: `Notice the ${tpl.motionType} relationship: count each hand's entrance beat (${tpl.upperEntryBeat + 1} for RH, ${tpl.lowerEntryBeat + 1} for LH) separately before combining.`,
      piece,
      expectedNotes,
      answerPayload: payload,
      evaluationProfile: `polyphonic-${tpl.motionType}`,
      practiceMode: 'flow',
      constraints: {
        ...config.constraints,
        clef: 'grand',
        hand: 'both',
        bars,
        timeSignature: [4, 4],
      },
      createdAt,
    };
  },
};
