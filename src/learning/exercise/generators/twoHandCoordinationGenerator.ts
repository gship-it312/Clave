import { NoteEvent, Piece, PracticeMode } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  TwoHandCoordinationAnswerPayload,
  TwoHandPartNoteItem,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  KEY_SIGNATURE_CATALOG,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { createSeededRng } from '../seededRandom';
import type { TwoHandSupportedKeyId } from './twoHandCoordination/keyHandPositions';
import {
  DEFAULT_CONSTRAINTS,
  PATTERN_LABELS,
  PATTERN_STAGE_MAP,
  resolveCandidateKeysForConfig,
  resolvePatternAndStage,
  validateTwoHandConfig,
} from './twoHandCoordination/patternRouting';
import {
  DraftHandEvent,
  assertGeneratedEventsMatchKeyInvariants,
  buildStageEvents,
} from './twoHandCoordination/stageEventBuilders';

export const TWO_HAND_COORDINATION_GENERATOR_ID = 'two-hand-coordination-v1';
export const TWO_HAND_COORDINATION_GENERATOR_VERSION = 1;

export type { TwoHandSupportedKeyId };
export { validateTwoHandConfig };

export const twoHandCoordinationGenerator: ExerciseGeneratorDefinition = {
  generatorId: TWO_HAND_COORDINATION_GENERATOR_ID,
  generatorVersion: TWO_HAND_COORDINATION_GENERATOR_VERSION,
  supportedTypes: ['hand-coordination'],
  defaultConstraints: DEFAULT_CONSTRAINTS,
  validateConfig: validateTwoHandConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const validation = validateTwoHandConfig(config);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const rng = createSeededRng(config.seed);
    const { pattern } = resolvePatternAndStage(config, rng.pick);
    const stage = PATTERN_STAGE_MAP[pattern];
    const { candidatePositions, errors } = resolveCandidateKeysForConfig(config, stage);
    if (candidatePositions.length === 0) {
      throw new Error(errors.join(' '));
    }
    const keyPos = rng.pick(candidatePositions);
    const keyMeta = KEY_SIGNATURE_CATALOG[keyPos.keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];

    const timeSignature: [number, number] = [...config.constraints.timeSignature] as [number, number];
    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
    const bars = Math.max(1, config.constraints.bars);
    const totalBeats = Math.round(beatsPerMeasure * bars * 1000) / 1000;
    const tempoBpm = config.constraints.tempoBpm;

    const { rhDraft, lhDraft } = buildStageEvents({
      pattern,
      keyPos,
      beatsPerMeasure,
      bars,
      rngPick: rng.pick,
    });

    assertGeneratedEventsMatchKeyInvariants({
      keyPos,
      rhDraft,
      lhDraft,
      minMidi: config.constraints.minMidi,
      maxMidi: config.constraints.maxMidi,
    });

    const rhOnsetSet = new Set(rhDraft.map((e) => Math.round(e.startBeat * 1000) / 1000));
    const lhOnsetSet = new Set(lhDraft.map((e) => Math.round(e.startBeat * 1000) / 1000));
    const simultaneousBeats = Array.from(rhOnsetSet)
      .filter((b) => lhOnsetSet.has(b))
      .sort((a, b) => a - b);
    const simultaneousBeatSet = new Set(simultaneousBeats);

    const buildPartItem = (
      ev: DraftHandEvent,
      hand: 'right' | 'left',
      idx: number
    ): TwoHandPartNoteItem => {
      const clef: 'treble' | 'bass' = hand === 'right' ? 'treble' : 'bass';
      const spelling = buildPitchSpelling(ev.midi, keyMeta.preferFlats);
      const staff = buildStaffPositionInfo(ev.midi, clef, keyMeta.preferFlats);
      const quantizedStart = Math.round(ev.startBeat * 1000) / 1000;
      const measureIndex = Math.floor((quantizedStart + 1e-6) / beatsPerMeasure);
      const beatInMeasure =
        Math.round((quantizedStart - measureIndex * beatsPerMeasure + 1) * 1000) / 1000;
      const prefix = hand === 'right' ? 'th-rh' : 'th-lh';

      return {
        id: `${prefix}-${idx + 1}`,
        index: idx,
        midi: ev.midi,
        noteName: spelling.formattedName,
        letter: spelling.letter,
        accidental: spelling.accidentalSymbol,
        octave: spelling.octave,
        diatonicFromC4: staff.diatonicFromC4,
        clef,
        hand,
        finger: ev.finger,
        role: ev.role,
        startBeat: quantizedStart,
        durationBeats: ev.durationBeats,
        measureIndex,
        beatInMeasure,
        simultaneousWithOtherHand: simultaneousBeatSet.has(quantizedStart),
      };
    };

    const rightHandNotes = rhDraft.map((ev, i) => buildPartItem(ev, 'right', i));
    const leftHandNotes = lhDraft.map((ev, i) => buildPartItem(ev, 'left', i));

    // Combine chronologically (LH before RH when simultaneous on the same beat)
    const notes: TwoHandPartNoteItem[] = [...leftHandNotes, ...rightHandNotes].sort((a, b) => {
      if (Math.abs(a.startBeat - b.startBeat) > 0.001) return a.startBeat - b.startBeat;
      if (a.hand !== b.hand) return a.hand === 'left' ? -1 : 1;
      return a.midi - b.midi;
    });

    const expectedNotes: NoteEvent[] = notes.map((item) => {
      const spelling = buildPitchSpelling(item.midi, keyMeta.preferFlats);
      const staff = buildStaffPositionInfo(item.midi, item.clef, keyMeta.preferFlats);
      const structured: StructuredMusicalNote = {
        pitch: spelling,
        staff,
        hand: item.hand,
        finger: item.finger,
        startBeat: item.startBeat,
        durationBeats: item.durationBeats,
        velocity: item.hand === 'right' ? 88 : 74,
      };
      return toNoteEvent(structured, item.id);
    });

    const recommendedMode: PracticeMode =
      config.practiceMode ?? (stage <= 3 || config.difficulty <= 5 ? 'wait' : 'flow');

    const id = computeExerciseId({
      generatorId: TWO_HAND_COORDINATION_GENERATOR_ID,
      generatorVersion: TWO_HAND_COORDINATION_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const patternLabel = PATTERN_LABELS[pattern];
    const meterLabel = timeSignature.join('/');
    const piece: Piece = {
      id,
      title: `${patternLabel.replace(/^Stage \d+:\s*/, '')} in ${keyPos.keyLabel}`,
      composer: 'Clave Coordination Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keyPos.keyLabel,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      timeSignature,
      defaultTempo: tempoBpm,
      defaultHand: 'both',
      totalBeats,
      notes: expectedNotes,
      description: `${bars}-bar ${meterLabel} two-hand coordination study (${pattern}) balancing treble melody and bass accompaniment.`,
    };

    const answerPayload: TwoHandCoordinationAnswerPayload = {
      kind: 'two-hand',
      stage,
      pattern,
      patternLabel,
      keyId: keyPos.keyId,
      keyLabel: keyPos.keyLabel,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      preferFlats: keyMeta.preferFlats,
      timeSignature,
      beatsPerMeasure,
      totalBeats,
      bars,
      tempoBpm,
      rightHandNotes,
      leftHandNotes,
      simultaneousBeats,
      notes,
      expectedNotes,
      recommendedMode,
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    const firstRh = rightHandNotes[0];
    const firstLh = leftHandNotes[0];
    const hintText = config.constraints.hintAvailable
      ? `Place your right hand starting on ${firstRh.noteName} (finger ${firstRh.finger}) and your left hand on ${firstLh.noteName} (finger ${firstLh.finger}). ${
          pattern === 'alternating-hands'
            ? 'Read across the barline so each hand answers cleanly in turn.'
            : pattern === 'sustained-bass-melody'
              ? 'Hold the left-hand bass tone down smoothly while the right hand steps above it.'
              : 'Strike simultaneous downbeats together and keep the left-hand accompaniment lighter than the right-hand melody.'
        }`
      : undefined;

    const instructions =
      pattern === 'alternating-hands'
        ? `Play the ${bars}-bar handoff in ${keyPos.keyLabel} (${meterLabel}), passing smoothly between treble (RH) and bass (LH).`
        : recommendedMode === 'wait'
          ? `Play both hands together in ${keyPos.keyLabel} (${meterLabel}) in Wait Mode — strike highlighted simultaneous beats at the same time.`
          : `Perform both hands steadily in ${keyPos.keyLabel} (${meterLabel}) at ${tempoBpm} BPM, keeping the left hand balanced under the melody.`;

    return {
      id,
      fingerprint,
      generatorId: TWO_HAND_COORDINATION_GENERATOR_ID,
      generatorVersion: TWO_HAND_COORDINATION_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: piece.title,
      instructions,
      hintText,
      piece,
      expectedNotes,
      answerPayload,
      evaluationProfile: `two-hand-${pattern}-v1`,
      practiceMode: recommendedMode,
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
