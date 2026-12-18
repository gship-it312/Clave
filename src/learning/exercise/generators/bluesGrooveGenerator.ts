import { NoteEvent, Piece } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { computeExerciseId } from '../exerciseRegistry';
import {
  BluesGrooveAnswerPayload,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { BLUES_SCALE_SPECS } from '../harmonyTheory';
import { createSeededRng } from '../seededRandom';

export const BLUES_GROOVE_GENERATOR_ID = 'blues-groove-v1';

interface BluesRunSpec {
  keyId: 'c-blues' | 'a-blues' | 'g-blues';
  rhSequence: ReadonlyArray<{ midi: number; startBeat: number; durationBeats: number; finger: 1 | 2 | 3 | 4 | 5 }>;
  lhShuffleOstinato: ReadonlyArray<{ midis: [number, number]; startBeat: number; durationBeats: number }>;
}

// Explicit triplet-swung pairs (0.67 + 0.33 beats = 1 beat, ratio ~2.03:1) keeping totalBeats strictly bounded
const BLUES_RUNS: readonly BluesRunSpec[] = [
  {
    keyId: 'c-blues',
    rhSequence: [
      { midi: 60, startBeat: 0, durationBeats: 0.67, finger: 1 },
      { midi: 63, startBeat: 0.67, durationBeats: 0.33, finger: 2 },
      { midi: 65, startBeat: 1, durationBeats: 0.67, finger: 3 },
      { midi: 66, startBeat: 1.67, durationBeats: 0.33, finger: 4 },
      { midi: 67, startBeat: 2, durationBeats: 1, finger: 5 },
      { midi: 70, startBeat: 3, durationBeats: 1, finger: 5 },
      { midi: 67, startBeat: 4, durationBeats: 0.67, finger: 4 },
      { midi: 66, startBeat: 4.67, durationBeats: 0.33, finger: 3 },
      { midi: 65, startBeat: 5, durationBeats: 1, finger: 2 },
      { midi: 63, startBeat: 6, durationBeats: 1, finger: 2 },
      { midi: 60, startBeat: 7, durationBeats: 1, finger: 1 },
    ],
    lhShuffleOstinato: [
      { midis: [48, 55], startBeat: 0, durationBeats: 1 },
      { midis: [48, 57], startBeat: 1, durationBeats: 1 },
      { midis: [48, 55], startBeat: 2, durationBeats: 1 },
      { midis: [48, 57], startBeat: 3, durationBeats: 1 },
      { midis: [48, 55], startBeat: 4, durationBeats: 1 },
      { midis: [48, 57], startBeat: 5, durationBeats: 1 },
      { midis: [48, 55], startBeat: 6, durationBeats: 1 },
      { midis: [48, 57], startBeat: 7, durationBeats: 1 },
    ],
  },
  {
    keyId: 'a-blues',
    rhSequence: [
      { midi: 57, startBeat: 0, durationBeats: 0.67, finger: 1 },
      { midi: 60, startBeat: 0.67, durationBeats: 0.33, finger: 2 },
      { midi: 62, startBeat: 1, durationBeats: 0.67, finger: 3 },
      { midi: 63, startBeat: 1.67, durationBeats: 0.33, finger: 4 },
      { midi: 64, startBeat: 2, durationBeats: 1, finger: 5 },
      { midi: 67, startBeat: 3, durationBeats: 1, finger: 5 },
      { midi: 64, startBeat: 4, durationBeats: 0.67, finger: 4 },
      { midi: 63, startBeat: 4.67, durationBeats: 0.33, finger: 3 },
      { midi: 62, startBeat: 5, durationBeats: 1, finger: 2 },
      { midi: 60, startBeat: 6, durationBeats: 1, finger: 2 },
      { midi: 57, startBeat: 7, durationBeats: 1, finger: 1 },
    ],
    lhShuffleOstinato: [
      { midis: [45, 52], startBeat: 0, durationBeats: 1 },
      { midis: [45, 54], startBeat: 1, durationBeats: 1 },
      { midis: [45, 52], startBeat: 2, durationBeats: 1 },
      { midis: [45, 54], startBeat: 3, durationBeats: 1 },
      { midis: [45, 52], startBeat: 4, durationBeats: 1 },
      { midis: [45, 54], startBeat: 5, durationBeats: 1 },
      { midis: [45, 52], startBeat: 6, durationBeats: 1 },
      { midis: [45, 54], startBeat: 7, durationBeats: 1 },
    ],
  },
  {
    keyId: 'g-blues',
    rhSequence: [
      { midi: 55, startBeat: 0, durationBeats: 0.67, finger: 1 },
      { midi: 58, startBeat: 0.67, durationBeats: 0.33, finger: 2 },
      { midi: 60, startBeat: 1, durationBeats: 0.67, finger: 3 },
      { midi: 61, startBeat: 1.67, durationBeats: 0.33, finger: 4 },
      { midi: 62, startBeat: 2, durationBeats: 1, finger: 5 },
      { midi: 65, startBeat: 3, durationBeats: 1, finger: 5 },
      { midi: 62, startBeat: 4, durationBeats: 0.67, finger: 4 },
      { midi: 61, startBeat: 4.67, durationBeats: 0.33, finger: 3 },
      { midi: 60, startBeat: 5, durationBeats: 1, finger: 2 },
      { midi: 58, startBeat: 6, durationBeats: 1, finger: 2 },
      { midi: 55, startBeat: 7, durationBeats: 1, finger: 1 },
    ],
    lhShuffleOstinato: [
      { midis: [43, 50], startBeat: 0, durationBeats: 1 },
      { midis: [43, 52], startBeat: 1, durationBeats: 1 },
      { midis: [43, 50], startBeat: 2, durationBeats: 1 },
      { midis: [43, 52], startBeat: 3, durationBeats: 1 },
      { midis: [43, 50], startBeat: 4, durationBeats: 1 },
      { midis: [43, 52], startBeat: 5, durationBeats: 1 },
      { midis: [43, 50], startBeat: 6, durationBeats: 1 },
      { midis: [43, 52], startBeat: 7, durationBeats: 1 },
    ],
  },
];

export const bluesGrooveGenerator: ExerciseGeneratorDefinition = {
  generatorId: BLUES_GROOVE_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['scale-practice', 'hand-coordination'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 43,
    maxMidi: 84,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 76,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'both',
    hintAvailable: true,
    swingRatioWindow: [1.45, 2.35],
  },
  validateConfig: (config) => {
    const errors: string[] = [];
    if (config.constraints.swingRatioWindow) {
      const [lo, hi] = config.constraints.swingRatioWindow;
      if (lo <= 1 || hi < lo) {
        errors.push('blues-groove swingRatioWindow must satisfy 1 < min <= max.');
      }
    }
    return { valid: errors.length === 0, errors };
  },
  generate: (config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const chosenKeyId =
      config.constraints.bluesKeyId && BLUES_SCALE_SPECS[config.constraints.bluesKeyId]
        ? config.constraints.bluesKeyId
        : rng.pick(
            config.difficulty >= 6 ? ['c-blues', 'a-blues', 'g-blues'] : ['c-blues', 'a-blues']
          );
    const runSpec = BLUES_RUNS.find((r) => r.keyId === chosenKeyId) ?? BLUES_RUNS[0];
    const scaleSpec = BLUES_SCALE_SPECS[runSpec.keyId];
    const mode: BluesGrooveAnswerPayload['mode'] =
      config.exerciseType === 'scale-practice' ? 'blues-scale-run' : 'shuffle-groove';
    const hand: 'right' | 'left' | 'both' =
      mode === 'blues-scale-run'
        ? config.constraints.hand === 'left'
          ? 'left'
          : 'right'
        : 'both';

    const swingWindow: [number, number] = config.constraints.swingRatioWindow ?? [1.45, 2.35];
    const bars = 2;
    const totalBeats = 8;
    const exerciseId = computeExerciseId({
      generatorId: BLUES_GROOVE_GENERATOR_ID,
      generatorVersion: 1,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    // Ensure RH is separated above LH in two-hand groove mode (octave up for G/A if needed)
    const rhShift = mode === 'shuffle-groove' && runSpec.keyId !== 'c-blues' ? 12 : 0;
    const rightHandNotes: NoteEvent[] =
      hand === 'left'
        ? []
        : runSpec.rhSequence.map((n, idx) => ({
            id: `${exerciseId}-rh${idx}`,
            midi: n.midi + rhShift,
            startBeat: n.startBeat,
            durationBeats: n.durationBeats,
            hand: 'right',
            finger: n.finger,
          }));

    const leftHandNotes: NoteEvent[] =
      mode === 'shuffle-groove'
        ? runSpec.lhShuffleOstinato.flatMap((shell, sIdx) =>
            shell.midis.map((m, mIdx) => ({
              id: `${exerciseId}-lh${sIdx}-${mIdx}`,
              midi: m,
              startBeat: shell.startBeat,
              durationBeats: shell.durationBeats,
              hand: 'left' as const,
              finger: mIdx === 0 ? 5 : 2,
            }))
          )
        : hand === 'left'
          ? runSpec.rhSequence.map((n, idx) => ({
              id: `${exerciseId}-lh${idx}`,
              midi: n.midi - 12,
              startBeat: n.startBeat,
              durationBeats: n.durationBeats,
              hand: 'left' as const,
              finger: n.finger,
            }))
          : [];

    const expectedNotes = [...rightHandNotes, ...leftHandNotes].sort(
      (a, b) => a.startBeat - b.startBeat || a.midi - b.midi
    );

    const rootPc = ((scaleSpec.rootMidi % 12) + 12) % 12;
    const targetResolutionPitchClasses = [
      rootPc,
      (rootPc + 3) % 12,
      (rootPc + 7) % 12,
    ];

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `${scaleSpec.label} ${mode === 'shuffle-groove' ? 'Shuffle Groove' : 'Scale Phrase'}`,
      composer: 'Adaptive Blues Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: scaleSpec.label,
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: hand,
      totalBeats,
      notes: expectedNotes,
      description: `${scaleSpec.label} (${scaleSpec.spellings.join('–')}) with triplet swing timing and blue-note tension resolving cleanly.`,
    };

    const payload: BluesGrooveAnswerPayload = {
      kind: 'blues-groove',
      mode,
      bluesKeyId: runSpec.keyId,
      keyLabel: scaleSpec.label,
      preferFlats: true,
      scalePitchClasses: [...scaleSpec.pitchClasses],
      blueNotePitchClass: scaleSpec.blueNotePitchClass,
      targetResolutionPitchClasses,
      swingRatioTarget: 2.0,
      swingRatioWindow: swingWindow,
      allowCreativePhrasing: true,
      tempoBpm: config.constraints.tempoBpm,
      timeSignature: [4, 4],
      bars,
      totalBeats,
      hand,
      rightHandNotes,
      leftHandNotes,
      expectedNotes,
      recommendedMode: 'flow',
    };

    const blueNoteName = midiToNoteName(scaleSpec.rootMidi + 6, true).replace(/-?\d+$/, '');

    return {
      id: exerciseId,
      fingerprint: `blu:${mode}:${runSpec.keyId}:${rightHandNotes.map((n) => `${n.midi}@${n.startBeat}`).join('|')}`,
      generatorId: BLUES_GROOVE_GENERATOR_ID,
      generatorVersion: 1,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: `${scaleSpec.label}: ${mode === 'shuffle-groove' ? '5th/6th Shuffle Groove' : 'Blue-Note Phrase'}`,
      instructions:
        mode === 'shuffle-groove'
          ? `Lock the left-hand alternating 5th–6th shuffle shells against swung right-hand ${scaleSpec.label} phrases highlighting the ${blueNoteName} blue note.`
          : `Play the ${scaleSpec.label} phrase with triplet swing (long–short feel), leaning on the ${blueNoteName} blue note and resolving cleanly to the tonic/fifth.`,
      hintText: `The ${scaleSpec.label} pitches are ${scaleSpec.spellings.join(' – ')} (${blueNoteName} is the blue note). Feel "1-uh 2-uh" triplet swing rather than rigid straight eighths.`,
      piece,
      expectedNotes,
      answerPayload: payload,
      evaluationProfile: `blues-groove-${mode}`,
      practiceMode: 'flow',
      constraints: {
        ...config.constraints,
        hand,
        clef: hand === 'both' ? 'grand' : hand === 'left' ? 'bass' : 'treble',
        minMidi: Math.min(config.constraints.minMidi, ...expectedNotes.map((n) => n.midi)),
        maxMidi: Math.max(config.constraints.maxMidi, ...expectedNotes.map((n) => n.midi)),
        bars,
        timeSignature: [4, 4],
      },
      createdAt,
    };
  },
};
