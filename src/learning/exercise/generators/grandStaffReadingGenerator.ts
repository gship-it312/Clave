import { NoteEvent, Piece } from '../../../types/music';
import { isBlackKey } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  GrandStaffAnswerPayload,
  GrandStaffExerciseMode,
  GrandStaffNoteItem,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  FingerNumber,
  StaffClef,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const GRAND_STAFF_GENERATOR_ID = 'grand-staff-v1';
export const GRAND_STAFF_GENERATOR_VERSION = 1;

export function countGrandStaffClefCrossings(
  notes: readonly Pick<GrandStaffNoteItem, 'clef' | 'startBeat' | 'midi'>[]
): number {
  if (notes.length < 2) return 0;
  const ordered = [...notes].sort((a, b) => {
    if (Math.abs(a.startBeat - b.startBeat) > 0.001) return a.startBeat - b.startBeat;
    return a.midi - b.midi;
  });
  let crossings = 0;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].clef !== ordered[i - 1].clef) {
      crossings++;
    }
  }
  return crossings;
}

function getAllowedStaveMidis(
  clef: StaffClef,
  minMidi: number,
  maxMidi: number,
  allowAccidentals: boolean,
  allowLedgerLines: boolean
): number[] {
  // Staff interior ranges: Treble E4 (64)..F5 (77); Bass G2 (43)..A3 (57)
  // With ledger lines on grand staff: Bass typically up to D4/C4 (60), Treble down to C4 (60)/B3 (59)
  const clefMin = clef === 'bass' ? (allowLedgerLines ? 36 : 43) : allowLedgerLines ? 57 : 64;
  const clefMax = clef === 'bass' ? (allowLedgerLines ? 62 : 57) : allowLedgerLines ? 84 : 77;
  const lo = Math.max(minMidi, clefMin);
  const hi = Math.min(maxMidi, clefMax);

  const result: number[] = [];
  for (let m = lo; m <= hi; m++) {
    if (!allowAccidentals && isBlackKey(m)) continue;
    // Keep treble candidates at or above B3 (59) and bass candidates at or below D4 (62)
    if (clef === 'bass' && m > 60 && m > maxMidi) continue;
    result.push(m);
  }
  return result;
}

function getBridgeFinger(midi: number, clef: StaffClef): FingerNumber | undefined {
  if (clef === 'treble') {
    const map: Record<number, FingerNumber> = { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 };
    return map[midi];
  }
  const map: Record<number, FingerNumber> = { 60: 1, 59: 2, 57: 3, 55: 4, 53: 5 };
  return map[midi];
}

function buildGrandStaffNoteItem(params: {
  index: number;
  midi: number;
  clef: StaffClef;
  startBeat: number;
  durationBeats: number;
  preferFlats: boolean;
  finger?: FingerNumber;
}): GrandStaffNoteItem {
  const pitch = buildPitchSpelling(params.midi, params.preferFlats);
  const staff = buildStaffPositionInfo(params.midi, params.clef, params.preferFlats);
  const hand = params.clef === 'treble' ? 'right' : 'left';
  return {
    index: params.index,
    midi: params.midi,
    noteName: pitch.formattedName,
    letter: pitch.letter,
    accidental: pitch.accidentalSymbol,
    octave: pitch.octave,
    diatonicFromC4: staff.diatonicFromC4,
    clef: params.clef,
    hand,
    staffStepFromBottomLine: staff.staffStepFromBottomLine,
    ledgerLines: staff.ledgerLines,
    isMiddleC: params.midi === 60,
    isLedgerLineNote: staff.ledgerLines > 0,
    startBeat: params.startBeat,
    durationBeats: params.durationBeats,
    ...(params.finger !== undefined ? { finger: params.finger } : {}),
  };
}

function itemToNoteEvent(item: GrandStaffNoteItem, id: string): NoteEvent {
  const pitch = buildPitchSpelling(item.midi, item.accidental === 'b');
  const staff = buildStaffPositionInfo(item.midi, item.clef, item.accidental === 'b');
  return toNoteEvent(
    {
      pitch,
      staff,
      hand: item.hand,
      finger: item.finger,
      startBeat: item.startBeat,
      durationBeats: item.durationBeats,
      velocity: 84,
    },
    id
  );
}

function isPreparatoryRequested(config: ExerciseGeneratorConfig): boolean {
  return (
    config.constraints.grandStaffMode === 'preparatory-single-staff' ||
    config.constraints.requireBothStaves === false
  );
}

function resolveMode(
  config: ExerciseGeneratorConfig,
  rngPick: <T>(items: readonly T[]) => T
): GrandStaffExerciseMode {
  if (isPreparatoryRequested(config)) {
    return 'preparatory-single-staff';
  }
  if (config.constraints.grandStaffMode) {
    return config.constraints.grandStaffMode;
  }

  const d = config.difficulty;
  if (d <= 2) {
    return 'middle-c-bridge';
  }
  if (d === 3) {
    return rngPick(['middle-c-bridge', 'identify-on-grand-staff', 'cross-staff-sequence']);
  }
  if (d === 4) {
    return rngPick(['identify-on-grand-staff', 'cross-staff-sequence', 'identify-on-grand-staff']);
  }
  return rngPick(['two-hand-reading', 'cross-staff-sequence', 'identify-on-grand-staff']);
}

function buildHintForNote(item: GrandStaffNoteItem, mode: GrandStaffExerciseMode): string {
  if (mode === 'preparatory-single-staff') {
    return item.clef === 'treble'
      ? `Preparatory single-staff reading: trace up from treble bottom line E4 (F–A–C–E in spaces, E–G–B–D–F on lines).`
      : `Preparatory single-staff reading: trace from bass bottom line G2 (G–B–D–F–A on lines, A–C–E–G in spaces).`;
  }
  if (item.isMiddleC) {
    return item.clef === 'treble'
      ? 'Middle C (C4) sits on one ledger line just below the treble staff (right hand).'
      : 'Middle C (C4) sits on one ledger line just above the bass staff (left hand).';
  }
  if (item.clef === 'treble') {
    if (item.midi === 62) {
      return 'D4 rests in the space just below the treble bottom line (E4), one step above Middle C.';
    }
    if (item.ledgerLines > 0) {
      return `Count stepwise on the treble ledger lines ${item.diatonicFromC4 < 2 ? 'below E4 (D4, C4, B3...)' : 'above F5 (G5, A5...)'}.`;
    }
    return 'Treble staff (right hand): lines E–G–B–D–F, spaces F–A–C–E.';
  }
  if (item.midi === 59) {
    return 'B3 rests in the space just above the bass top line (A3), one step below Middle C.';
  }
  if (item.ledgerLines > 0) {
    return `Count stepwise on the bass ledger lines ${item.diatonicFromC4 > -2 ? 'above A3 (B3, C4...)' : 'below G2 (F2, E2...)'}.`;
  }
  return 'Bass staff (left hand): lines G–B–D–F–A, spaces A–C–E–G.';
}

function buildGrandStaffChoices(params: {
  target: GrandStaffNoteItem;
  pool: number[];
  choiceCount: number;
  preferFlats: boolean;
  rngShuffle: <T>(items: readonly T[]) => T[];
}): Array<{ id: string; label: string; detail?: string }> {
  const { target, pool, choiceCount, preferFlats, rngShuffle } = params;
  const targetSpell = buildPitchSpelling(target.midi, preferFlats);
  const seen = new Set<string>([targetSpell.formattedName]);
  const distractorMidis: number[] = [];

  // Prioritize nearby white/diatonic neighbors plus common clef/octave distractors (e.g., +/-12 or +/-2 steps)
  const neighbors = [...pool]
    .filter((m) => m !== target.midi)
    .sort((a, b) => Math.abs(a - target.midi) - Math.abs(b - target.midi));

  const octaveTwin = target.midi >= 60 ? target.midi - 12 : target.midi + 12;
  if (octaveTwin >= 36 && octaveTwin <= 84) {
    neighbors.splice(Math.min(2, neighbors.length), 0, octaveTwin);
  }

  for (const m of neighbors) {
    if (seen.size >= choiceCount) break;
    const sp = buildPitchSpelling(m, preferFlats);
    if (!seen.has(sp.formattedName)) {
      seen.add(sp.formattedName);
      distractorMidis.push(m);
    }
  }

  // Fallback neighbor white keys if narrow pool had fewer than choiceCount distinct labels
  const whiteOffsets = [-2, 2, -1, 1, -4, 4, -7, 7, 12, -12];
  for (const off of whiteOffsets) {
    if (seen.size >= choiceCount) break;
    const candidate = Math.max(36, Math.min(84, target.midi + off));
    const sp = buildPitchSpelling(candidate, preferFlats);
    if (!seen.has(sp.formattedName)) {
      seen.add(sp.formattedName);
      distractorMidis.push(candidate);
    }
  }

  const allMidis = [target.midi, ...distractorMidis.slice(0, choiceCount - 1)];
  const items = allMidis.map((m) => {
    const sp = buildPitchSpelling(m, preferFlats);
    return {
      id: sp.formattedName,
      label: sp.formattedName,
      detail: m === 60 ? 'Middle C' : m > 60 ? 'Treble register' : 'Bass register',
    };
  });

  return rngShuffle(items);
}

export function validateGrandStaffConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const {
    clef,
    minMidi,
    maxMidi,
    allowAccidentals,
    allowLedgerLines,
    requireBothStaves,
    grandStaffMode,
    preparatoryClef,
    hand,
  } = config.constraints;

  const preparatory =
    grandStaffMode === 'preparatory-single-staff' || requireBothStaves === false;

  if (preparatory) {
    const targetClef: StaffClef =
      preparatoryClef ??
      (clef === 'bass'
        ? 'bass'
        : clef === 'treble'
          ? 'treble'
          : hand === 'left'
            ? 'bass'
            : 'treble');
    const candidates = getAllowedStaveMidis(
      targetClef,
      minMidi,
      maxMidi,
      allowAccidentals,
      allowLedgerLines
    );
    if (candidates.length === 0) {
      errors.push(
        `No valid preparatory ${targetClef}-staff pitches exist in [${minMidi}, ${maxMidi}] with allowLedgerLines=${allowLedgerLines}.`
      );
    }
    return { valid: errors.length === 0, errors };
  }

  if (clef && clef !== 'grand') {
    errors.push(
      `Grand-staff exercise requires clef "grand" across both staves (received "${clef}"). Pass grandStaffMode="preparatory-single-staff" for explicit single-staff prep.`
    );
  }
  if (hand !== 'both') {
    errors.push(
      `Grand-staff exercise requires hand="both" so treble and bass staves both participate (received "${hand}").`
    );
  }

  const bassCandidates = getAllowedStaveMidis(
    'bass',
    minMidi,
    Math.min(maxMidi, 60),
    allowAccidentals,
    allowLedgerLines
  );
  const trebleCandidates = getAllowedStaveMidis(
    'treble',
    Math.max(minMidi, 60),
    maxMidi,
    allowAccidentals,
    allowLedgerLines
  );

  if (bassCandidates.length === 0 || trebleCandidates.length === 0) {
    errors.push(
      `Grand-staff range [${minMidi}, ${maxMidi}] must contain playable pitches on BOTH bass (<= C4) and treble (>= C4) staves (found bass=${bassCandidates.length}, treble=${trebleCandidates.length}).`
    );
  }

  return { valid: errors.length === 0, errors };
}

export const grandStaffReadingGenerator: ExerciseGeneratorDefinition = {
  generatorId: GRAND_STAFF_GENERATOR_ID,
  generatorVersion: GRAND_STAFF_GENERATOR_VERSION,
  supportedTypes: ['staff-note-identification'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 43, // G2
    maxMidi: 77, // F5
    allowAccidentals: false,
    allowLedgerLines: true,
    requireBothStaves: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 1,
    hand: 'both',
    hintAvailable: true,
    choiceCount: 4,
  },
  validateConfig: validateGrandStaffConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const {
      minMidi,
      maxMidi,
      allowAccidentals,
      allowLedgerLines,
      sharpsOrFlats = 0,
      tempoBpm,
      timeSignature,
      bars,
    } = config.constraints;

    const preferFlats = sharpsOrFlats < 0;
    const mode = resolveMode(config, rng.pick);
    const isPreparatory = mode === 'preparatory-single-staff';
    const choiceCount = Math.max(2, Math.min(8, config.constraints.choiceCount ?? 4));

    const id = computeExerciseId({
      generatorId: GRAND_STAFF_GENERATOR_ID,
      generatorVersion: GRAND_STAFF_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const bassPool = getAllowedStaveMidis(
      'bass',
      minMidi,
      Math.min(maxMidi, 60),
      allowAccidentals,
      allowLedgerLines
    );
    const treblePool = getAllowedStaveMidis(
      'treble',
      Math.max(minMidi, 60),
      maxMidi,
      allowAccidentals,
      allowLedgerLines
    );

    let items: GrandStaffNoteItem[];
    let targetNoteIndex: number | undefined;
    let choices: Array<{ id: string; label: string; detail?: string }> | undefined;
    let expectedChoiceId: string | undefined;
    let title: string;
    let instructions: string;
    let hintText: string | undefined;
    let totalBeats: number;

    if (mode === 'preparatory-single-staff') {
      const prepClef: StaffClef =
        config.constraints.preparatoryClef ??
        (config.constraints.clef === 'bass'
          ? 'bass'
          : config.constraints.clef === 'treble'
            ? 'treble'
            : config.constraints.hand === 'left'
              ? 'bass'
              : 'treble');
      const pool = getAllowedStaveMidis(
        prepClef,
        minMidi,
        maxMidi,
        allowAccidentals,
        allowLedgerLines
      );
      totalBeats = 4;
      const chosenMidis: number[] = [];
      for (let i = 0; i < 4; i++) {
        chosenMidis.push(rng.pick(pool));
      }
      items = chosenMidis.map((m, idx) =>
        buildGrandStaffNoteItem({
          index: idx,
          midi: m,
          clef: prepClef,
          startBeat: idx,
          durationBeats: 1,
          preferFlats,
          finger: getBridgeFinger(m, prepClef),
        })
      );
      targetNoteIndex = rng.nextInt(0, items.length - 1);
      const target = items[targetNoteIndex];
      choices = buildGrandStaffChoices({
        target,
        pool,
        choiceCount,
        preferFlats,
        rngShuffle: rng.shuffle,
      });
      expectedChoiceId = target.noteName;
      title = `Preparatory Single-Staff Reading (${prepClef === 'treble' ? 'Treble' : 'Bass'} Clef)`;
      instructions = `Preparatory single-staff warm-up on the ${prepClef} staff: identify or play the highlighted note.`;
      hintText = config.constraints.hintAvailable ? buildHintForNote(target, mode) : undefined;
    } else if (mode === 'middle-c-bridge') {
      // Focused Middle-C bridge pool: A3(57), B3(59), C4(60), D4(62), E4(64) plus fallback inside range
      const bridgeBass = bassPool.filter((m) => m >= 55 && m <= 60);
      const bridgeTreble = treblePool.filter((m) => m >= 60 && m <= 65);
      const activeBass = bridgeBass.length > 0 ? bridgeBass : bassPool;
      const activeTreble = bridgeTreble.length > 0 ? bridgeTreble : treblePool;

      totalBeats = 4;
      const startOnBass = rng.chance(0.5);
      const phraseSpecs: Array<{ midi: number; clef: StaffClef }> = [];

      if (startOnBass) {
        const b1 = rng.pick(activeBass);
        const b2 = activeBass.includes(60) && b1 !== 60 && rng.chance(0.55) ? 60 : rng.pick(activeBass);
        const t1 = activeTreble.includes(60) && b2 !== 60 && rng.chance(0.6) ? 60 : rng.pick(activeTreble);
        const t2 = rng.pick(activeTreble.filter((m) => m !== t1).length > 0 ? activeTreble.filter((m) => m !== t1) : activeTreble);
        phraseSpecs.push(
          { midi: b1, clef: 'bass' },
          { midi: b2, clef: 'bass' },
          { midi: t1, clef: 'treble' },
          { midi: t2, clef: 'treble' }
        );
      } else {
        const t1 = rng.pick(activeTreble);
        const t2 = activeTreble.includes(60) && t1 !== 60 && rng.chance(0.55) ? 60 : rng.pick(activeTreble);
        const b1 = activeBass.includes(60) && t2 !== 60 && rng.chance(0.6) ? 60 : rng.pick(activeBass);
        const b2 = rng.pick(activeBass.filter((m) => m !== b1).length > 0 ? activeBass.filter((m) => m !== b1) : activeBass);
        phraseSpecs.push(
          { midi: t1, clef: 'treble' },
          { midi: t2, clef: 'treble' },
          { midi: b1, clef: 'bass' },
          { midi: b2, clef: 'bass' }
        );
      }

      items = phraseSpecs.map((spec, idx) =>
        buildGrandStaffNoteItem({
          index: idx,
          midi: spec.midi,
          clef: spec.clef,
          startBeat: idx,
          durationBeats: 1,
          preferFlats,
          finger: getBridgeFinger(spec.midi, spec.clef),
        })
      );

      // Bias target selection toward Middle C or ledger-adjacent notes
      const bridgePreferredIndices = items
        .map((n, idx) => (n.isMiddleC || n.isLedgerLineNote || n.midi === 59 || n.midi === 62 ? idx : -1))
        .filter((idx) => idx >= 0);
      targetNoteIndex =
        bridgePreferredIndices.length > 0 && rng.chance(0.8)
          ? rng.pick(bridgePreferredIndices)
          : rng.nextInt(0, items.length - 1);

      const target = items[targetNoteIndex];
      const mergedPool = Array.from(new Set([...activeBass, ...activeTreble]));
      choices = buildGrandStaffChoices({
        target,
        pool: mergedPool,
        choiceCount,
        preferFlats,
        rngShuffle: rng.shuffle,
      });
      expectedChoiceId = target.noteName;
      title = target.isMiddleC
        ? `Middle C Bridge (${target.clef === 'treble' ? 'Treble Ledger Below' : 'Bass Ledger Above'})`
        : 'Grand Staff & Middle C Bridge';
      instructions = `Read across both staves around Middle C and identify or play the highlighted note on the ${target.clef} staff (${target.hand === 'right' ? 'Right Hand' : 'Left Hand'}).`;
      hintText = config.constraints.hintAvailable ? buildHintForNote(target, mode) : undefined;
    } else if (mode === 'identify-on-grand-staff') {
      totalBeats = 4;
      const b1 = rng.pick(bassPool);
      const b2 = rng.pick(bassPool);
      const t1 = rng.pick(treblePool);
      const t2 = rng.pick(treblePool);

      const orderedSpecs: Array<{ midi: number; clef: StaffClef }> = rng.shuffle([
        { midi: b1, clef: 'bass' },
        { midi: b2, clef: 'bass' },
        { midi: t1, clef: 'treble' },
        { midi: t2, clef: 'treble' },
      ]);
      // Ensure adjacent alternating crossing when possible
      if (orderedSpecs[0].clef === orderedSpecs[1].clef && orderedSpecs[2].clef !== orderedSpecs[0].clef) {
        const tmp = orderedSpecs[1];
        orderedSpecs[1] = orderedSpecs[2];
        orderedSpecs[2] = tmp;
      }

      items = orderedSpecs.map((spec, idx) =>
        buildGrandStaffNoteItem({
          index: idx,
          midi: spec.midi,
          clef: spec.clef,
          startBeat: idx,
          durationBeats: 1,
          preferFlats,
          finger: getBridgeFinger(spec.midi, spec.clef),
        })
      );

      const ledgerIndices = items
        .map((n, idx) => (n.isLedgerLineNote ? idx : -1))
        .filter((idx) => idx >= 0);
      targetNoteIndex =
        ledgerIndices.length > 0 && rng.chance(0.55)
          ? rng.pick(ledgerIndices)
          : rng.nextInt(0, items.length - 1);

      const target = items[targetNoteIndex];
      const mergedPool = Array.from(new Set([...bassPool, ...treblePool]));
      choices = buildGrandStaffChoices({
        target,
        pool: mergedPool,
        choiceCount,
        preferFlats,
        rngShuffle: rng.shuffle,
      });
      expectedChoiceId = target.noteName;
      title = target.isLedgerLineNote
        ? `Grand Staff Ledger-Line Reading (${target.clef === 'treble' ? 'Treble' : 'Bass'})`
        : 'Grand Staff Note Recognition';
      instructions = `Look at which staff carries the highlighted beat and identify or play the ${target.clef}-clef note.`;
      hintText = config.constraints.hintAvailable ? buildHintForNote(target, mode) : undefined;
    } else if (mode === 'cross-staff-sequence') {
      const length = config.difficulty >= 4 ? 8 : 4;
      totalBeats = Math.max(4, length);

      // Build melodic contour crossing Middle C between LH (bass) and RH (treble)
      const safeBass = bassPool.filter((m) => m >= 52 && m <= 60);
      const safeTreble = treblePool.filter((m) => m >= 60 && m <= 71);
      const bChoices = safeBass.length > 0 ? safeBass : bassPool;
      const tChoices = safeTreble.length > 0 ? safeTreble : treblePool;

      const sortedBassAsc = [...bChoices].sort((a, b) => a - b);
      const sortedTrebleAsc = [...tChoices].sort((a, b) => a - b);

      const ascendingCross = rng.chance(0.5);
      const specs: Array<{ midi: number; clef: StaffClef }> = [];

      if (length === 4) {
        const bPair =
          sortedBassAsc.length >= 2
            ? sortedBassAsc.slice(-2)
            : [sortedBassAsc[0], sortedBassAsc[0]];
        const tPair =
          sortedTrebleAsc.length >= 2
            ? sortedTrebleAsc.slice(0, 2)
            : [sortedTrebleAsc[0], sortedTrebleAsc[0]];

        if (ascendingCross) {
          specs.push(
            { midi: bPair[0], clef: 'bass' },
            { midi: bPair[1], clef: 'bass' },
            { midi: tPair[0], clef: 'treble' },
            { midi: tPair[1], clef: 'treble' }
          );
        } else {
          specs.push(
            { midi: tPair[1], clef: 'treble' },
            { midi: tPair[0], clef: 'treble' },
            { midi: bPair[1], clef: 'bass' },
            { midi: bPair[0], clef: 'bass' }
          );
        }
      } else {
        // 8-beat cross-staff arch around Middle C
        const bLow = sortedBassAsc[Math.max(0, sortedBassAsc.length - 4)];
        const bMid = sortedBassAsc[Math.max(0, sortedBassAsc.length - 3)];
        const bTop = sortedBassAsc[Math.max(0, sortedBassAsc.length - 2)];
        const bBridge = sortedBassAsc[sortedBassAsc.length - 1];
        const tBridge = sortedTrebleAsc[0];
        const tStep = sortedTrebleAsc[Math.min(sortedTrebleAsc.length - 1, 1)];
        const tHigh = sortedTrebleAsc[Math.min(sortedTrebleAsc.length - 1, 2)];

        if (ascendingCross) {
          specs.push(
            { midi: bLow, clef: 'bass' },
            { midi: bMid, clef: 'bass' },
            { midi: bTop, clef: 'bass' },
            { midi: bBridge, clef: 'bass' },
            { midi: tBridge, clef: 'treble' },
            { midi: tStep, clef: 'treble' },
            { midi: tHigh, clef: 'treble' },
            { midi: tStep, clef: 'treble' }
          );
        } else {
          specs.push(
            { midi: tHigh, clef: 'treble' },
            { midi: tStep, clef: 'treble' },
            { midi: tBridge, clef: 'treble' },
            { midi: bBridge, clef: 'bass' },
            { midi: bTop, clef: 'bass' },
            { midi: bMid, clef: 'bass' },
            { midi: bBridge, clef: 'bass' },
            { midi: tBridge, clef: 'treble' }
          );
        }
      }

      items = specs.map((spec, idx) =>
        buildGrandStaffNoteItem({
          index: idx,
          midi: spec.midi,
          clef: spec.clef,
          startBeat: idx,
          durationBeats: 1,
          preferFlats,
          finger: getBridgeFinger(spec.midi, spec.clef),
        })
      );

      title = 'Cross-Staff Reading Around Middle C';
      instructions =
        'Read smoothly across the grand staff without note-name labels: play the bass-clef notes with your left hand and cross into the treble-clef notes with your right hand.';
      hintText = config.constraints.hintAvailable
        ? 'Track the stem/staff switch across the dashed Middle C bridge: bass clef uses left hand (<= C4), treble clef uses right hand (>= C4).'
        : undefined;
    } else {
      // two-hand-reading: sustained bass anchors in LH paired with stepwise treble melody in RH
      const measureCount = Math.max(1, Math.min(2, bars >= 2 || config.difficulty >= 6 ? 2 : 1));
      totalBeats = measureCount * 4;

      const lhAnchorsPool = bassPool.filter((m) => m >= 43 && m <= 57);
      const rhMelodyPool = treblePool.filter((m) => m >= 60 && m <= 72);
      const lhChoices = lhAnchorsPool.length > 0 ? lhAnchorsPool : bassPool;
      const rhChoices = rhMelodyPool.length > 0 ? rhMelodyPool : treblePool;

      const specs: Array<{
        midi: number;
        clef: StaffClef;
        startBeat: number;
        durationBeats: number;
      }> = [];

      for (let bar = 0; bar < measureCount; bar++) {
        const barStart = bar * 4;
        const lhBass1 = bar === 0 && lhChoices.includes(48) ? 48 : rng.pick(lhChoices);
        const lhBass2 = rng.pick(lhChoices.filter((m) => m !== lhBass1).length > 0 ? lhChoices.filter((m) => m !== lhBass1) : lhChoices);
        specs.push({ midi: lhBass1, clef: 'bass', startBeat: barStart, durationBeats: 2 });
        specs.push({ midi: lhBass2, clef: 'bass', startBeat: barStart + 2, durationBeats: 2 });

        let prevIdx = rng.nextInt(0, rhChoices.length - 1);
        for (let beat = 0; beat < 4; beat++) {
          const stepDelta = beat === 0 ? 0 : rng.pick([-1, 0, 1]);
          prevIdx = Math.max(0, Math.min(rhChoices.length - 1, prevIdx + stepDelta));
          specs.push({
            midi: rhChoices[prevIdx],
            clef: 'treble',
            startBeat: barStart + beat,
            durationBeats: 1,
          });
        }
      }

      specs.sort((a, b) => {
        if (a.startBeat !== b.startBeat) return a.startBeat - b.startBeat;
        return a.midi - b.midi;
      });

      items = specs.map((spec, idx) =>
        buildGrandStaffNoteItem({
          index: idx,
          midi: spec.midi,
          clef: spec.clef,
          startBeat: spec.startBeat,
          durationBeats: spec.durationBeats,
          preferFlats,
          finger: getBridgeFinger(spec.midi, spec.clef),
        })
      );

      title = 'Two-Hand Grand Staff Reading';
      instructions =
        'Read both staves together: hold each bass half note with your left hand while playing the treble quarter-note melody with your right hand.';
      hintText = config.constraints.hintAvailable
        ? 'Look down to the bass clef at beats 1 and 3 to align each left-hand bass anchor under the treble melody.'
        : undefined;
    }

    const expectedNotes: NoteEvent[] = items.map((item, idx) =>
      itemToNoteEvent(item, `${id}-n${idx}`)
    );

    const stavesSet = new Set<'treble' | 'bass'>(items.map((i) => i.clef));
    const stavesIncluded = Array.from(stavesSet).sort() as Array<'treble' | 'bass'>;
    const crossingsCount = countGrandStaffClefCrossings(items);
    const includesMiddleCRegion = items.some((i) => i.midi >= 57 && i.midi <= 64);

    const targetItem =
      targetNoteIndex !== undefined ? items[targetNoteIndex] : undefined;

    const answerPayload: GrandStaffAnswerPayload = {
      kind: 'grand-staff',
      mode,
      isPreparatorySingleStaff: isPreparatory,
      stavesIncluded,
      crossingsCount,
      includesMiddleCRegion,
      preferFlats,
      notes: items,
      ...(targetNoteIndex !== undefined ? { targetNoteIndex } : {}),
      ...(targetItem
        ? {
            expectedMidi: targetItem.midi,
            expectedNoteName: targetItem.noteName,
            expectedClef: targetItem.clef,
            expectedHand: targetItem.hand,
          }
        : {}),
      ...(choices ? { choices } : {}),
      ...(expectedChoiceId ? { expectedChoiceId } : {}),
      expectedNotes,
      recommendedMode: 'wait',
    };

    const piece: Piece = {
      id,
      title,
      composer: 'Clave Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: sharpsOrFlats < 0 ? 'F Major' : sharpsOrFlats > 0 ? 'G Major' : 'C Major',
      sharpsOrFlats,
      timeSignature,
      defaultTempo: tempoBpm,
      defaultHand: isPreparatory ? (items[0]?.hand ?? 'right') : 'both',
      totalBeats,
      notes: expectedNotes,
      description: instructions,
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    const isPerformanceMode = mode === 'cross-staff-sequence' || mode === 'two-hand-reading';

    return {
      id,
      fingerprint,
      generatorId: GRAND_STAFF_GENERATOR_ID,
      generatorVersion: GRAND_STAFF_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      expectedNotes,
      answerPayload,
      evaluationProfile: isPerformanceMode
        ? 'grand-staff-performance-v1'
        : 'grand-staff-reading-v1',
      practiceMode: config.practiceMode ?? 'wait',
      constraints: {
        ...config.constraints,
        clef: isPreparatory ? items[0]?.clef ?? 'treble' : 'grand',
        hand: isPreparatory ? items[0]?.hand ?? 'right' : 'both',
        requireBothStaves: !isPreparatory,
      },
      createdAt,
    };
  },
};
