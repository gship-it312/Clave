import { NoteEvent, Piece } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { computeExerciseId } from '../exerciseRegistry';
import {
  ArpeggioPatternAnswerPayload,
  ArpeggioPatternNoteItem,
  ArpeggioPatternType,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { KEY_SIGNATURE_CATALOG } from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const ARPEGGIO_PATTERN_GENERATOR_ID = 'arpeggio-pattern-v1';

interface ChordShape {
  symbol: string;
  lhTriad: [number, number, number];
  rhTriad: [number, number, number];
  rhOctave: [number, number, number, number];
  melodyPair: [number, number];
}

const ARPEGGIO_BANKS: Readonly<Record<'c-major' | 'g-major' | 'f-major', readonly ChordShape[]>> = {
  'c-major': [
    { symbol: 'C', lhTriad: [48, 52, 55], rhTriad: [60, 64, 67], rhOctave: [60, 64, 67, 72], melodyPair: [64, 67] },
    { symbol: 'F', lhTriad: [41, 45, 48], rhTriad: [65, 69, 72], rhOctave: [65, 69, 72, 77], melodyPair: [69, 65] },
    { symbol: 'G', lhTriad: [43, 47, 50], rhTriad: [59, 62, 67], rhOctave: [62, 67, 71, 74], melodyPair: [67, 62] },
    { symbol: 'C', lhTriad: [48, 52, 55], rhTriad: [60, 64, 67], rhOctave: [60, 64, 67, 72], melodyPair: [64, 60] },
  ],
  'g-major': [
    { symbol: 'G', lhTriad: [43, 47, 50], rhTriad: [67, 71, 74], rhOctave: [67, 71, 74, 79], melodyPair: [71, 74] },
    { symbol: 'C', lhTriad: [48, 52, 55], rhTriad: [60, 64, 67], rhOctave: [60, 64, 67, 72], melodyPair: [67, 64] },
  ],
  'f-major': [
    { symbol: 'F', lhTriad: [41, 45, 48], rhTriad: [65, 69, 72], rhOctave: [65, 69, 72, 77], melodyPair: [69, 72] },
    { symbol: 'Bb', lhTriad: [46, 50, 53], rhTriad: [62, 65, 70], rhOctave: [62, 65, 70, 74], melodyPair: [70, 65] },
  ],
};

function selectPatternType(config: ExerciseGeneratorConfig): { patternType: ArpeggioPatternType; stage: number; label: string } {
  if (config.exerciseType === 'hand-coordination') {
    return {
      patternType: 'alberti-with-melody',
      stage: 5,
      label: 'Stage 5: Alberti Bass Accompaniment with Upper Melody',
    };
  }
  if (config.difficulty <= 3) {
    return {
      patternType: 'blocked-to-broken',
      stage: 1,
      label: 'Stage 1: Blocked Anchor to Broken Triad',
    };
  }
  if (config.difficulty === 4) {
    return {
      patternType: 'three-note-broken',
      stage: 2,
      label: 'Stage 2: Three-Note Broken Arpeggio',
    };
  }
  if (config.difficulty === 5) {
    return {
      patternType: 'four-note-octave',
      stage: 3,
      label: 'Stage 3: Four-Note Octave Arpeggio',
    };
  }
  return {
    patternType: 'alberti-bass',
    stage: 4,
    label: 'Stage 4: Alberti Bass (Low–High–Middle–High)',
  };
}

export const arpeggioPatternGenerator: ExerciseGeneratorDefinition = {
  generatorId: ARPEGGIO_PATTERN_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['hand-coordination', 'note-sequence-performance'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 41,
    maxMidi: 81,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'both',
    hintAvailable: true,
  },
  validateConfig: (config) => {
    const errors: string[] = [];
    if (config.constraints.bars < 2) {
      errors.push('arpeggio-pattern-v1 requires at least 2 bars.');
    }
    return { valid: errors.length === 0, errors };
  },
  generate: (config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const { patternType, stage, label } = selectPatternType(config);
    const keyOptions: Array<'c-major' | 'g-major' | 'f-major'> =
      config.difficulty >= 5 ? ['c-major', 'g-major', 'f-major'] : ['c-major'];
    const keyId = rng.pick(keyOptions);
    const keySpec = KEY_SIGNATURE_CATALOG[keyId];
    const bank = ARPEGGIO_BANKS[keyId];

    const bars = 2;
    const beatsPerMeasure = 4;
    const totalBeats = bars * beatsPerMeasure;
    const tempoBpm = config.constraints.tempoBpm;

    const hand: 'right' | 'left' | 'both' =
      patternType === 'alberti-with-melody'
        ? 'both'
        : config.constraints.hand === 'both'
          ? patternType === 'alberti-bass'
            ? 'left'
            : 'right'
          : config.constraints.hand;

    const exerciseId = computeExerciseId({
      generatorId: ARPEGGIO_PATTERN_GENERATOR_ID,
      generatorVersion: 1,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const sequenceItems: ArpeggioPatternNoteItem[] = [];
    const chordPair = [bank[0], bank[1 % bank.length]];

    const pushItem = (params: {
      midi: number;
      h: 'right' | 'left';
      finger: 1 | 2 | 3 | 4 | 5;
      chordSymbol: string;
      patternRole: ArpeggioPatternNoteItem['patternRole'];
      startBeat: number;
      durationBeats: number;
      measureIndex: number;
    }) => {
      const idx = sequenceItems.length;
      sequenceItems.push({
        id: `${exerciseId}-n${idx}`,
        index: idx,
        midi: params.midi,
        noteName: midiToNoteName(params.midi, keySpec.preferFlats),
        hand: params.h,
        clef: params.h === 'right' ? 'treble' : 'bass',
        finger: params.finger,
        chordSymbol: params.chordSymbol,
        patternRole: params.patternRole,
        startBeat: params.startBeat,
        durationBeats: params.durationBeats,
        measureIndex: params.measureIndex,
      });
    };

    chordPair.forEach((chord, barIdx) => {
      const barStart = barIdx * beatsPerMeasure;
      if (patternType === 'blocked-to-broken') {
        const tri = hand === 'left' ? chord.lhTriad : chord.rhTriad;
        const f: [1 | 5, 3, 1 | 5] = hand === 'left' ? [5, 3, 1] : [1, 3, 5];
        if (barIdx === 0) {
          // Blocked shape in bar 1 (two half-note blocks)
          for (const offset of [0, 2]) {
            tri.forEach((m, i) => {
              pushItem({
                midi: m,
                h: hand === 'left' ? 'left' : 'right',
                finger: f[i],
                chordSymbol: chord.symbol,
                patternRole: 'blocked',
                startBeat: barStart + offset,
                durationBeats: 2,
                measureIndex: barIdx,
              });
            });
          }
        } else {
          // Broken chord in bar 2: 1-3-5-3
          const roles: ArpeggioPatternNoteItem['patternRole'][] = ['low', 'middle', 'high', 'middle'];
          const pat = [tri[0], tri[1], tri[2], tri[1]];
          const patF = [f[0], f[1], f[2], f[1]];
          pat.forEach((m, beatIdx) => {
            pushItem({
              midi: m,
              h: hand === 'left' ? 'left' : 'right',
              finger: patF[beatIdx],
              chordSymbol: chord.symbol,
              patternRole: roles[beatIdx],
              startBeat: barStart + beatIdx,
              durationBeats: 1,
              measureIndex: barIdx,
            });
          });
        }
      } else if (patternType === 'three-note-broken') {
        const tri = hand === 'left' ? chord.lhTriad : chord.rhTriad;
        const f: [1 | 5, 3, 1 | 5] = hand === 'left' ? [5, 3, 1] : [1, 3, 5];
        const pat = [tri[0], tri[1], tri[2], tri[1]];
        const roles: ArpeggioPatternNoteItem['patternRole'][] = ['low', 'middle', 'high', 'middle'];
        const patF = [f[0], f[1], f[2], f[1]];
        pat.forEach((m, beatIdx) => {
          pushItem({
            midi: m,
            h: hand === 'left' ? 'left' : 'right',
            finger: patF[beatIdx],
            chordSymbol: chord.symbol,
            patternRole: roles[beatIdx],
            startBeat: barStart + beatIdx,
            durationBeats: 1,
            measureIndex: barIdx,
          });
        });
      } else if (patternType === 'four-note-octave') {
        const oct = hand === 'left'
          ? [chord.lhTriad[0], chord.lhTriad[1], chord.lhTriad[2], chord.lhTriad[0] + 12]
          : chord.rhOctave;
        const octF: [1 | 5, 2 | 3, 2 | 3 | 4, 1 | 5] = hand === 'left' ? [5, 3, 2, 1] : [1, 2, 3, 5];
        const roles: ArpeggioPatternNoteItem['patternRole'][] = ['low', 'middle', 'high', 'octave'];
        oct.forEach((m, beatIdx) => {
          pushItem({
            midi: m,
            h: hand === 'left' ? 'left' : 'right',
            finger: octF[beatIdx],
            chordSymbol: chord.symbol,
            patternRole: roles[beatIdx],
            startBeat: barStart + beatIdx,
            durationBeats: 1,
            measureIndex: barIdx,
          });
        });
      } else if (patternType === 'alberti-bass') {
        const tri = hand === 'right' ? chord.rhTriad : chord.lhTriad;
        const f: [1 | 5, 3, 1 | 5] = hand === 'right' ? [1, 3, 5] : [5, 3, 1];
        // Low - High - Middle - High pattern per half-bar (8th notes or quarter notes; quarters for clarity)
        const pat = [tri[0], tri[2], tri[1], tri[2]];
        const patF = [f[0], f[2], f[1], f[2]];
        const roles: ArpeggioPatternNoteItem['patternRole'][] = ['low', 'high', 'middle', 'high'];
        pat.forEach((m, beatIdx) => {
          pushItem({
            midi: m,
            h: hand === 'right' ? 'right' : 'left',
            finger: patF[beatIdx],
            chordSymbol: chord.symbol,
            patternRole: roles[beatIdx],
            startBeat: barStart + beatIdx,
            durationBeats: 1,
            measureIndex: barIdx,
          });
        });
      } else {
        // alberti-with-melody: LH low-high-middle-high + RH sustained 2-beat melody tones
        const tri = chord.lhTriad;
        const pat = [tri[0], tri[2], tri[1], tri[2]];
        const patF: Array<5 | 3 | 1> = [5, 1, 3, 1];
        const roles: ArpeggioPatternNoteItem['patternRole'][] = ['low', 'high', 'middle', 'high'];
        pat.forEach((m, beatIdx) => {
          pushItem({
            midi: m,
            h: 'left',
            finger: patF[beatIdx],
            chordSymbol: chord.symbol,
            patternRole: roles[beatIdx],
            startBeat: barStart + beatIdx,
            durationBeats: 1,
            measureIndex: barIdx,
          });
        });
        chord.melodyPair.forEach((m, mIdx) => {
          pushItem({
            midi: m,
            h: 'right',
            finger: mIdx === 0 ? 3 : 5,
            chordSymbol: chord.symbol,
            patternRole: 'melody',
            startBeat: barStart + mIdx * 2,
            durationBeats: 2,
            measureIndex: barIdx,
          });
        });
      }
    });

    const expectedNotes: NoteEvent[] = sequenceItems.map((it) => ({
      id: it.id,
      midi: it.midi,
      startBeat: it.startBeat,
      durationBeats: it.durationBeats,
      hand: it.hand,
      finger: it.finger,
    }));

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `${label} (${keySpec.label})`,
      composer: 'Adaptive Pattern Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      timeSignature: [4, 4],
      defaultTempo: tempoBpm,
      defaultHand: hand,
      totalBeats,
      notes: expectedNotes,
      description: `${label} in ${keySpec.label}. Keep the broken-chord pulse even without rushing top or bottom notes.`,
    };

    const payload: ArpeggioPatternAnswerPayload = {
      kind: 'arpeggio-pattern',
      patternType,
      patternLabel: label,
      stage,
      keyId,
      keyLabel: keySpec.label,
      sharpsOrFlats: keySpec.sharpsOrFlats,
      preferFlats: keySpec.preferFlats,
      timeSignature: [4, 4],
      beatsPerMeasure,
      bars,
      totalBeats,
      tempoBpm,
      hand,
      sequenceItems,
      expectedMidis: sequenceItems.map((i) => i.midi),
      expectedNotes,
      recommendedMode: patternType === 'blocked-to-broken' ? 'wait' : 'flow',
      ergonomicDisclosure:
        'Evaluates pattern order, chord-tone pitch accuracy, rhythmic evenness, and hand separation — does not measure wrist rotation, arm weight, or physical finger tension.',
    };

    const fingerprint = `arp:${patternType}:${keyId}:${hand}:${sequenceItems.slice(0, 8).map((n) => `${n.noteName}@${n.startBeat}`).join('|')}`;

    return {
      id: exerciseId,
      fingerprint,
      generatorId: ARPEGGIO_PATTERN_GENERATOR_ID,
      generatorVersion: 1,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: `${label} (${keySpec.label})`,
      instructions:
        patternType === 'alberti-with-melody'
          ? `Play the left-hand Alberti pattern (low–high–middle–high) steadily underneath the lyrical right-hand melody across ${chordPair.map((c) => c.symbol).join(' → ')}.`
          : `Play the ${patternType.replace(/-/g, ' ')} chord pattern evenly in tempo across ${chordPair.map((c) => c.symbol).join(' → ')}.`,
      hintText:
        patternType === 'alberti-bass' || patternType === 'alberti-with-melody'
          ? 'Alberti bass always follows Bottom (5) → Top (1) → Middle (3) → Top (1) with steady even beats.'
          : 'Keep all chord tones lightly prepared over the keys before stepping through the pattern.',
      piece,
      expectedNotes,
      answerPayload: payload,
      evaluationProfile: `arpeggio-${patternType}`,
      practiceMode: payload.recommendedMode,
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
