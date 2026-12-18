import { NoteEvent, Piece, PracticeMode } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  TwoHandCoordinationAnswerPayload,
  TwoHandPartNoteItem,
  TwoHandTexturePattern,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { analyzeWrittenTriad } from '../harmonyTheory';
import {
  AccidentalSymbol,
  FingerNumber,
  KEY_SIGNATURE_CATALOG,
  NoteLetter,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const TWO_HAND_COORDINATION_GENERATOR_ID = 'two-hand-coordination-v1';
export const TWO_HAND_COORDINATION_GENERATOR_VERSION = 1;

export type TwoHandSupportedKeyId = 'c-major' | 'g-major' | 'f-major';

const SUPPORTED_TWO_HAND_KEYS: ReadonlySet<string> = new Set<TwoHandSupportedKeyId>([
  'c-major',
  'g-major',
  'f-major',
]);

const PATTERN_STAGE_MAP: Readonly<Record<TwoHandTexturePattern, number>> = {
  'alternating-hands': 1,
  'simultaneous-anchors': 2,
  'repeated-bass-accompaniment': 3,
  'sustained-bass-melody': 4,
  'patterned-bass-melody': 5,
  'varied-two-hand': 6,
};

const PATTERN_LABELS: Readonly<Record<TwoHandTexturePattern, string>> = {
  'alternating-hands': 'Stage 1: Separate Hand Handoff',
  'simultaneous-anchors': 'Stage 2: Simultaneous Beat Anchors',
  'repeated-bass-accompaniment': 'Stage 3: Repeated Bass Pulse & Melody',
  'sustained-bass-melody': 'Stage 4: Sustained Bass & Moving Melody',
  'patterned-bass-melody': 'Stage 5: Broken-Bass Ostinato & Melody',
  'varied-two-hand': 'Stage 6: Varied Two-Hand Coordination',
};

const DEFAULT_CONSTRAINTS: ExerciseConstraints = {
  clef: 'grand',
  minMidi: 48, // C3
  maxMidi: 72, // C5
  allowAccidentals: false,
  allowLedgerLines: true,
  tempoBpm: 68,
  timeSignature: [4, 4],
  bars: 2,
  hand: 'both',
  hintAvailable: true,
};

interface PositionedKeyNote {
  midi: number;
  pitchClass: number;
  letter: NoteLetter;
  accidental: AccidentalSymbol;
  noteName: string;
  finger: FingerNumber;
}

interface ExplicitTriadVoicing {
  rootLetter: NoteLetter;
  thirdLetter: NoteLetter;
  fifthLetter: NoteLetter;
  tonic: PositionedKeyNote;
  third: PositionedKeyNote;
  fifth: PositionedKeyNote;
}

interface KeyHandPosition {
  keyId: TwoHandSupportedKeyId;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  /** Diatonic pitch classes allowed in this key */
  allowedPitchClasses: ReadonlySet<number>;
  /** Diatonic spelled note-class names (e.g. "F#", "Bb") allowed in this key */
  allowedNoteClassNames: ReadonlySet<string>;
  /** Ordered ascending LH position notes (< 60), each carrying explicit pitch, spelling, and finger */
  lhScaleNotes: readonly PositionedKeyNote[];
  /** Index of the tonic inside lhScaleNotes for stepwise LH patterns */
  lhTonicScaleIndex: number;
  /** Explicit LH tonic triad tones resolved from actual key pitches (never from fixed array indices) */
  lhTriad: ExplicitTriadVoicing;
  /** Ordered ascending RH position notes (>= 60), each carrying explicit pitch, spelling, and finger */
  rhScaleNotes: readonly PositionedKeyNote[];
  /** Index of the tonic inside rhScaleNotes */
  rhTonicScaleIndex: number;
}

interface KeyScaleSpec {
  keyId: TwoHandSupportedKeyId;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  allowedPitchClasses: ReadonlySet<number>;
  allowedNoteClassNames: ReadonlySet<string>;
  rootLetter: NoteLetter;
  thirdLetter: NoteLetter;
  fifthLetter: NoteLetter;
}

const KEY_SCALE_SPECS: Readonly<Record<TwoHandSupportedKeyId, KeyScaleSpec>> = {
  'c-major': {
    keyId: 'c-major',
    keyLabel: 'C Major',
    sharpsOrFlats: 0,
    preferFlats: false,
    allowedPitchClasses: new Set([0, 2, 4, 5, 7, 9, 11]),
    allowedNoteClassNames: new Set(['C', 'D', 'E', 'F', 'G', 'A', 'B']),
    rootLetter: 'C',
    thirdLetter: 'E',
    fifthLetter: 'G',
  },
  'g-major': {
    keyId: 'g-major',
    keyLabel: 'G Major',
    sharpsOrFlats: 1,
    preferFlats: false,
    allowedPitchClasses: new Set([7, 9, 11, 0, 2, 4, 6]),
    allowedNoteClassNames: new Set(['G', 'A', 'B', 'C', 'D', 'E', 'F#']),
    rootLetter: 'G',
    thirdLetter: 'B',
    fifthLetter: 'D',
  },
  'f-major': {
    keyId: 'f-major',
    keyLabel: 'F Major',
    sharpsOrFlats: -1,
    preferFlats: true,
    allowedPitchClasses: new Set([5, 7, 9, 10, 0, 2, 4]),
    allowedNoteClassNames: new Set(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']),
    rootLetter: 'F',
    thirdLetter: 'A',
    fifthLetter: 'C',
  },
};

function makePositionedKeyNote(
  midi: number,
  finger: FingerNumber,
  preferFlats: boolean
): PositionedKeyNote {
  const spelling = buildPitchSpelling(midi, preferFlats);
  return {
    midi: spelling.midi,
    pitchClass: spelling.pitchClass,
    letter: spelling.letter,
    accidental: spelling.accidentalSymbol,
    noteName: spelling.formattedName,
    finger,
  };
}

function buildVerifiedKeyHandPosition(params: {
  spec: KeyScaleSpec;
  lhSpecs: readonly { midi: number; finger: FingerNumber }[];
  lhTriadSpecs: {
    tonic: { midi: number; finger: FingerNumber };
    third: { midi: number; finger: FingerNumber };
    fifth: { midi: number; finger: FingerNumber };
  };
  rhSpecs: readonly { midi: number; finger: FingerNumber }[];
  minMidi: number;
  maxMidi: number;
}): { position: KeyHandPosition | null; error?: string } {
  const { spec, lhSpecs, lhTriadSpecs, rhSpecs, minMidi, maxMidi } = params;
  const lhScaleNotes = lhSpecs.map((s) => makePositionedKeyNote(s.midi, s.finger, spec.preferFlats));
  const rhScaleNotes = rhSpecs.map((s) => makePositionedKeyNote(s.midi, s.finger, spec.preferFlats));

  const tonic = makePositionedKeyNote(lhTriadSpecs.tonic.midi, lhTriadSpecs.tonic.finger, spec.preferFlats);
  const third = makePositionedKeyNote(lhTriadSpecs.third.midi, lhTriadSpecs.third.finger, spec.preferFlats);
  const fifth = makePositionedKeyNote(lhTriadSpecs.fifth.midi, lhTriadSpecs.fifth.finger, spec.preferFlats);

  const lhTriad: ExplicitTriadVoicing = {
    rootLetter: spec.rootLetter,
    thirdLetter: spec.thirdLetter,
    fifthLetter: spec.fifthLetter,
    tonic,
    third,
    fifth,
  };

  // Validate range, hand separation, key membership, and explicit major triad identity
  for (const note of [...lhScaleNotes, tonic, third, fifth]) {
    if (note.midi < minMidi || note.midi >= 60) {
      return {
        position: null,
        error: `${spec.keyLabel} left-hand note ${note.noteName} (${note.midi}) falls outside bass range [${minMidi}, 59].`,
      };
    }
    const noteClassName = `${note.letter}${note.accidental}`;
    if (
      !spec.allowedPitchClasses.has(note.pitchClass) ||
      !spec.allowedNoteClassNames.has(noteClassName)
    ) {
      return {
        position: null,
        error: `${spec.keyLabel} left-hand note ${note.noteName} is not diatonic to ${spec.keyLabel}.`,
      };
    }
  }

  for (const note of rhScaleNotes) {
    if (note.midi < 60 || note.midi > maxMidi) {
      return {
        position: null,
        error: `${spec.keyLabel} right-hand note ${note.noteName} (${note.midi}) falls outside treble range [60, ${maxMidi}].`,
      };
    }
    const noteClassName = `${note.letter}${note.accidental}`;
    if (
      !spec.allowedPitchClasses.has(note.pitchClass) ||
      !spec.allowedNoteClassNames.has(noteClassName)
    ) {
      return {
        position: null,
        error: `${spec.keyLabel} right-hand note ${note.noteName} is not diatonic to ${spec.keyLabel}.`,
      };
    }
  }

  // Verify the LH triad is genuinely a major triad on the exact root letter & key spelling
  const triadWritten = [tonic, third, fifth].map((n) => {
    const staff = buildStaffPositionInfo(n.midi, 'bass', spec.preferFlats);
    return {
      midi: n.midi,
      letter: n.letter,
      accidental: n.accidental,
      octave: Math.floor(n.midi / 12) - 1,
      diatonicFromC4: staff.diatonicFromC4,
    };
  });
  const triadCheck = analyzeWrittenTriad(triadWritten);
  if (
    !triadCheck.valid ||
    triadCheck.quality !== 'major' ||
    triadCheck.rootLetter !== spec.rootLetter
  ) {
    return {
      position: null,
      error: `Invalid left-hand tonic triad for ${spec.keyLabel}: ${triadCheck.errors.join(' ')}`,
    };
  }
  if (
    tonic.letter !== spec.rootLetter ||
    third.letter !== spec.thirdLetter ||
    fifth.letter !== spec.fifthLetter
  ) {
    return {
      position: null,
      error: `${spec.keyLabel} triad spelling mismatch (${tonic.noteName}-${third.noteName}-${fifth.noteName}).`,
    };
  }

  const lhTonicScaleIndex = lhScaleNotes.findIndex((n) => n.midi === tonic.midi);
  const rhTonicScaleIndex = rhScaleNotes.findIndex(
    (n) => ((n.midi % 12) + 12) % 12 === ((tonic.midi % 12) + 12) % 12
  );
  if (lhTonicScaleIndex < 0 || rhTonicScaleIndex < 0) {
    return {
      position: null,
      error: `${spec.keyLabel} hand position must include the tonic pitch in both hands.`,
    };
  }

  return {
    position: {
      keyId: spec.keyId,
      keyLabel: spec.keyLabel,
      sharpsOrFlats: spec.sharpsOrFlats,
      preferFlats: spec.preferFlats,
      allowedPitchClasses: spec.allowedPitchClasses,
      allowedNoteClassNames: spec.allowedNoteClassNames,
      lhScaleNotes,
      lhTonicScaleIndex,
      lhTriad,
      rhScaleNotes,
      rhTonicScaleIndex,
    },
  };
}

function resolveForKeyId(
  keyId: TwoHandSupportedKeyId,
  minMidi: number,
  maxMidi: number
): { position: KeyHandPosition | null; error?: string } {
  const spec = KEY_SCALE_SPECS[keyId];

  if (keyId === 'c-major') {
    if (minMidi > 48) {
      return {
        position: null,
        error: `C Major left-hand position (C3–G3) requires minMidi <= 48 (got ${minMidi}).`,
      };
    }
    if (maxMidi < 67) {
      return {
        position: null,
        error: `C Major right-hand position (C4–G4) requires maxMidi >= 67 (got ${maxMidi}).`,
      };
    }
    return buildVerifiedKeyHandPosition({
      spec,
      lhSpecs: [
        { midi: 48, finger: 5 }, // C3
        { midi: 50, finger: 4 }, // D3
        { midi: 52, finger: 3 }, // E3
        { midi: 53, finger: 2 }, // F3
        { midi: 55, finger: 1 }, // G3
      ],
      lhTriadSpecs: {
        tonic: { midi: 48, finger: 5 }, // C3
        third: { midi: 52, finger: 3 }, // E3
        fifth: { midi: 55, finger: 1 }, // G3
      },
      rhSpecs: [
        { midi: 60, finger: 1 }, // C4
        { midi: 62, finger: 2 }, // D4
        { midi: 64, finger: 3 }, // E4
        { midi: 65, finger: 4 }, // F4
        { midi: 67, finger: 5 }, // G4
      ],
      minMidi,
      maxMidi,
    });
  }

  if (keyId === 'g-major') {
    if (minMidi > 50) {
      return {
        position: null,
        error: `G Major left-hand accompaniment (G-B-D below middle C) requires minMidi <= 50 (got ${minMidi}).`,
      };
    }
    if (maxMidi < 69) {
      return {
        position: null,
        error: `G Major right-hand position (D4–A4 or G4–D5) requires maxMidi >= 69 (got ${maxMidi}).`,
      };
    }

    // Low register [G2..D3] when minMidi <= 43; shifted register [D3, E3, F#3, G3, B3] when 44 <= minMidi <= 50
    const useLowLh = minMidi <= 43;
    const lhSpecs: readonly { midi: number; finger: FingerNumber }[] = useLowLh
      ? [
          { midi: 43, finger: 5 }, // G2
          { midi: 45, finger: 4 }, // A2
          { midi: 47, finger: 3 }, // B2
          { midi: 48, finger: 2 }, // C3
          { midi: 50, finger: 1 }, // D3
        ]
      : [
          { midi: 50, finger: 5 }, // D3 (5th)
          { midi: 52, finger: 4 }, // E3
          { midi: 54, finger: 3 }, // F#3
          { midi: 55, finger: 2 }, // G3 (tonic)
          { midi: 59, finger: 1 }, // B3 (3rd, strictly < C4=60)
        ];

    const lhTriadSpecs = useLowLh
      ? {
          tonic: { midi: 43, finger: 5 as FingerNumber }, // G2
          third: { midi: 47, finger: 3 as FingerNumber }, // B2
          fifth: { midi: 50, finger: 1 as FingerNumber }, // D3
        }
      : {
          tonic: { midi: 55, finger: 2 as FingerNumber }, // G3
          third: { midi: 59, finger: 1 as FingerNumber }, // B3
          fifth: { midi: 50, finger: 5 as FingerNumber }, // D3
        };

    const rhSpecs: readonly { midi: number; finger: FingerNumber }[] =
      maxMidi >= 74
        ? [
            { midi: 67, finger: 1 }, // G4
            { midi: 69, finger: 2 }, // A4
            { midi: 71, finger: 3 }, // B4
            { midi: 72, finger: 4 }, // C5
            { midi: 74, finger: 5 }, // D5
          ]
        : [
            { midi: 62, finger: 1 }, // D4
            { midi: 64, finger: 2 }, // E4
            { midi: 66, finger: 3 }, // F#4
            { midi: 67, finger: 4 }, // G4
            { midi: 69, finger: 5 }, // A4
          ];

    return buildVerifiedKeyHandPosition({
      spec,
      lhSpecs,
      lhTriadSpecs,
      rhSpecs,
      minMidi,
      maxMidi,
    });
  }

  // f-major
  if (minMidi > 48) {
    return {
      position: null,
      error: `F Major left-hand accompaniment (F-A-C below middle C) requires minMidi <= 48 (got ${minMidi}).`,
    };
  }
  if (maxMidi < 72) {
    return {
      position: null,
      error: `F Major right-hand 5-finger position (F4–C5) requires maxMidi >= 72 (got ${maxMidi}).`,
    };
  }

  // Low register [F2..C3] when minMidi <= 41; shifted register [C3, D3, F3, G3, A3] when 42 <= minMidi <= 48
  const useLowLh = minMidi <= 41;
  const lhSpecs: readonly { midi: number; finger: FingerNumber }[] = useLowLh
    ? [
        { midi: 41, finger: 5 }, // F2
        { midi: 43, finger: 4 }, // G2
        { midi: 45, finger: 3 }, // A2
        { midi: 46, finger: 2 }, // Bb2
        { midi: 48, finger: 1 }, // C3
      ]
    : [
        { midi: 48, finger: 5 }, // C3 (5th)
        { midi: 50, finger: 4 }, // D3
        { midi: 53, finger: 3 }, // F3 (tonic)
        { midi: 55, finger: 2 }, // G3
        { midi: 57, finger: 1 }, // A3 (3rd)
      ];

  const lhTriadSpecs = useLowLh
    ? {
        tonic: { midi: 41, finger: 5 as FingerNumber }, // F2
        third: { midi: 45, finger: 3 as FingerNumber }, // A2
        fifth: { midi: 48, finger: 1 as FingerNumber }, // C3
      }
    : {
        tonic: { midi: 53, finger: 3 as FingerNumber }, // F3
        third: { midi: 57, finger: 1 as FingerNumber }, // A3
        fifth: { midi: 48, finger: 5 as FingerNumber }, // C3
      };

  return buildVerifiedKeyHandPosition({
    spec,
    lhSpecs,
    lhTriadSpecs,
    rhSpecs: [
      { midi: 65, finger: 1 }, // F4
      { midi: 67, finger: 2 }, // G4
      { midi: 69, finger: 3 }, // A4
      { midi: 70, finger: 4 }, // Bb4
      { midi: 72, finger: 5 }, // C5
    ],
    minMidi,
    maxMidi,
  });
}

function getExplicitRequestedKeyId(
  config: ExerciseGeneratorConfig
): { explicitKeyId?: TwoHandSupportedKeyId; errors: string[] } {
  const { allowAccidentals, sharpsOrFlats, scaleKeyId } = config.constraints;
  const errors: string[] = [];

  if (scaleKeyId !== undefined && !SUPPORTED_TWO_HAND_KEYS.has(scaleKeyId)) {
    errors.push(
      `Unsupported two-hand key "${scaleKeyId}". Supported keys are c-major, g-major, and f-major.`
    );
  }
  if (sharpsOrFlats !== undefined && sharpsOrFlats !== 0 && sharpsOrFlats !== 1 && sharpsOrFlats !== -1) {
    errors.push(
      `Unsupported two-hand sharpsOrFlats (${sharpsOrFlats}). Supported values are 0 (C Major), 1 (G Major), and -1 (F Major).`
    );
  }

  let keyFromKeySig: TwoHandSupportedKeyId | undefined;
  if (sharpsOrFlats === 0) keyFromKeySig = 'c-major';
  else if (sharpsOrFlats === 1) keyFromKeySig = 'g-major';
  else if (sharpsOrFlats === -1) keyFromKeySig = 'f-major';

  const keyFromId =
    scaleKeyId && SUPPORTED_TWO_HAND_KEYS.has(scaleKeyId)
      ? (scaleKeyId as TwoHandSupportedKeyId)
      : undefined;

  if (keyFromId && keyFromKeySig && keyFromId !== keyFromKeySig) {
    errors.push(
      `Conflicting key constraints: scaleKeyId="${keyFromId}" disagrees with sharpsOrFlats=${sharpsOrFlats}.`
    );
  }

  const explicitKeyId = keyFromId ?? keyFromKeySig;
  if (!allowAccidentals && explicitKeyId && explicitKeyId !== 'c-major') {
    errors.push(
      `Requested key "${explicitKeyId}" requires allowAccidentals=true.`
    );
  }

  return { explicitKeyId, errors };
}

function resolveCandidateKeysForConfig(
  config: ExerciseGeneratorConfig,
  stage: number
): { candidatePositions: KeyHandPosition[]; errors: string[] } {
  const { minMidi, maxMidi, allowAccidentals } = config.constraints;
  const { explicitKeyId, errors } = getExplicitRequestedKeyId(config);
  if (errors.length > 0) {
    return { candidatePositions: [], errors };
  }

  if (explicitKeyId) {
    const resolved = resolveForKeyId(explicitKeyId, minMidi, maxMidi);
    if (!resolved.position) {
      return {
        candidatePositions: [],
        errors: [resolved.error ?? `Key ${explicitKeyId} cannot fit range [${minMidi}, ${maxMidi}].`],
      };
    }
    return { candidatePositions: [resolved.position], errors: [] };
  }

  const candidateIds: TwoHandSupportedKeyId[] =
    allowAccidentals && stage >= 5
      ? ['c-major', 'g-major', 'f-major']
      : ['c-major'];

  const validPositions: KeyHandPosition[] = [];
  const rangeErrors: string[] = [];
  for (const keyId of candidateIds) {
    const resolved = resolveForKeyId(keyId, minMidi, maxMidi);
    if (resolved.position) {
      validPositions.push(resolved.position);
    } else if (resolved.error) {
      rangeErrors.push(resolved.error);
    }
  }

  if (validPositions.length === 0) {
    return { candidatePositions: [], errors: rangeErrors };
  }
  return { candidatePositions: validPositions, errors: [] };
}

function resolvePatternAndStage(
  config: ExerciseGeneratorConfig,
  rngPick: <T>(items: readonly T[]) => T
): { pattern: TwoHandTexturePattern; stage: number } {
  if (config.constraints.twoHandPattern) {
    const p = config.constraints.twoHandPattern;
    return { pattern: p, stage: PATTERN_STAGE_MAP[p] };
  }

  const d = config.difficulty;
  let pattern: TwoHandTexturePattern;
  if (d <= 1) {
    pattern = 'alternating-hands';
  } else if (d === 2) {
    pattern = 'simultaneous-anchors';
  } else if (d === 3) {
    pattern = rngPick(['alternating-hands', 'simultaneous-anchors']);
  } else if (d === 4) {
    pattern = 'repeated-bass-accompaniment';
  } else if (d === 5) {
    pattern = 'sustained-bass-melody';
  } else if (d === 6) {
    pattern = 'patterned-bass-melody';
  } else {
    pattern = 'varied-two-hand';
  }

  return { pattern, stage: PATTERN_STAGE_MAP[pattern] };
}

interface DraftHandEvent {
  midi: number;
  finger: FingerNumber;
  startBeat: number;
  durationBeats: number;
  role: 'melody' | 'accompaniment' | 'unison';
}

function buildRhMelodyBar(params: {
  rhScaleNotes: readonly PositionedKeyNote[];
  beatsPerMeasure: number;
  durations: readonly number[];
  startIdx: number;
  endIdx?: number;
  rngPick: <T>(items: readonly T[]) => T;
}): DraftHandEvent[] {
  const { rhScaleNotes, durations, startIdx, endIdx, rngPick } = params;
  const events: DraftHandEvent[] = [];
  let cursor = 0;
  let currentIdx = Math.max(0, Math.min(rhScaleNotes.length - 1, startIdx));

  for (let i = 0; i < durations.length; i++) {
    const dur = durations[i];
    if (i === 0) {
      const note = rhScaleNotes[currentIdx];
      events.push({
        midi: note.midi,
        finger: note.finger,
        startBeat: cursor,
        durationBeats: dur,
        role: 'melody',
      });
      cursor += dur;
      continue;
    }

    if (i === durations.length - 1 && endIdx !== undefined) {
      const diff = endIdx - currentIdx;
      const targetIdx =
        Math.abs(diff) <= 2 ? endIdx : currentIdx + Math.sign(diff) * 2;
      currentIdx = Math.max(0, Math.min(rhScaleNotes.length - 1, targetIdx));
    } else {
      const candidates = [currentIdx - 1, currentIdx + 1, currentIdx - 2, currentIdx + 2].filter(
        (idx) => idx >= 0 && idx < rhScaleNotes.length && idx !== currentIdx
      );
      const stepwise = candidates.filter((idx) => Math.abs(idx - currentIdx) === 1);
      currentIdx =
        stepwise.length > 0 && rngPick([true, true, false])
          ? rngPick(stepwise)
          : candidates.length > 0
            ? rngPick(candidates)
            : currentIdx;
    }

    const note = rhScaleNotes[currentIdx];
    events.push({
      midi: note.midi,
      finger: note.finger,
      startBeat: Math.round(cursor * 1000) / 1000,
      durationBeats: dur,
      role: 'melody',
    });
    cursor += dur;
  }

  return events;
}

function buildStageEvents(params: {
  pattern: TwoHandTexturePattern;
  keyPos: KeyHandPosition;
  beatsPerMeasure: number;
  bars: number;
  rngPick: <T>(items: readonly T[]) => T;
}): {
  rhDraft: DraftHandEvent[];
  lhDraft: DraftHandEvent[];
} {
  const { pattern, keyPos, beatsPerMeasure, bars, rngPick } = params;
  const rhDraft: DraftHandEvent[] = [];
  const lhDraft: DraftHandEvent[] = [];
  const isThreeFour = beatsPerMeasure === 3;
  const rhTonicIdx = keyPos.rhTonicScaleIndex;
  const lhTonicIdx = keyPos.lhTonicScaleIndex;
  const { tonic, third, fifth } = keyPos.lhTriad;

  if (pattern === 'alternating-hands') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const durations = isThreeFour
        ? rngPick([
            [1, 1, 1],
            [2, 1],
          ])
        : rngPick([
            [1, 1, 2],
            [1, 1, 1, 1],
          ]);

      if (bars === 1) {
        const half = Math.floor(beatsPerMeasure / 2) || 1;
        const rest = beatsPerMeasure - half;
        const rhTonic = keyPos.rhScaleNotes[rhTonicIdx];
        rhDraft.push({
          midi: rhTonic.midi,
          finger: rhTonic.finger,
          startBeat: 0,
          durationBeats: half,
          role: 'melody',
        });
        lhDraft.push({
          midi: tonic.midi,
          finger: tonic.finger,
          startBeat: half,
          durationBeats: rest,
          role: 'accompaniment',
        });
        break;
      }

      if (bar % 2 === 0) {
        const barRh = buildRhMelodyBar({
          rhScaleNotes: keyPos.rhScaleNotes,
          beatsPerMeasure,
          durations,
          startIdx: rhTonicIdx,
          endIdx: Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
          rngPick,
        });
        for (const ev of barRh) {
          rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
        }
      } else {
        // Left-hand answering phrase in bass clef over validated diatonic position
        let cursor = 0;
        let idx = lhTonicIdx;
        for (let i = 0; i < durations.length; i++) {
          const dur = durations[i];
          if (i === durations.length - 1) {
            idx = lhTonicIdx;
          } else if (i > 0) {
            const stepOptions = [idx - 1, idx + 1].filter(
              (c) => c >= 0 && c < keyPos.lhScaleNotes.length
            );
            idx = stepOptions.length > 0 ? rngPick(stepOptions) : idx;
          }
          const note = keyPos.lhScaleNotes[idx];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + cursor,
            durationBeats: dur,
            role: 'accompaniment',
          });
          cursor += dur;
        }
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'simultaneous-anchors') {
    const contraryMode = rngPick([true, false]);
    const rhSteps =
      rhTonicIdx === 0
        ? [0, 1, 2]
        : [rhTonicIdx, Math.max(0, rhTonicIdx - 1), Math.max(0, rhTonicIdx - 2)];
    const lhParallelSteps =
      lhTonicIdx === 0
        ? [0, 1, 2]
        : [lhTonicIdx, Math.max(0, lhTonicIdx - 1), Math.max(0, lhTonicIdx - 2)];
    const lhContrarySteps =
      lhTonicIdx === 0
        ? [0, Math.min(keyPos.lhScaleNotes.length - 1, 4), Math.min(keyPos.lhScaleNotes.length - 1, 3)]
        : [lhTonicIdx, Math.min(keyPos.lhScaleNotes.length - 1, lhTonicIdx + 1), Math.max(0, lhTonicIdx - 1)];

    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const durations = isThreeFour
        ? rngPick([
            [1, 1, 1],
            [2, 1],
          ])
        : rngPick([
            [2, 2],
            [1, 1, 2],
          ]);

      let cursor = 0;
      for (let i = 0; i < durations.length; i++) {
        const dur = durations[i];
        const isLast = bar === bars - 1 && i === durations.length - 1;
        const stepSlot = isLast ? 0 : (i + bar) % 3;

        const rhIdx = isLast ? rhTonicIdx : rhSteps[stepSlot];
        const lhIdx = isLast
          ? lhTonicIdx
          : contraryMode
            ? lhContrarySteps[stepSlot]
            : lhParallelSteps[stepSlot];

        const rhNote = keyPos.rhScaleNotes[rhIdx];
        const lhNote = keyPos.lhScaleNotes[lhIdx];
        rhDraft.push({
          midi: rhNote.midi,
          finger: rhNote.finger,
          startBeat: barOffset + cursor,
          durationBeats: dur,
          role: 'unison',
        });
        lhDraft.push({
          midi: lhNote.midi,
          finger: lhNote.finger,
          startBeat: barOffset + cursor,
          durationBeats: dur,
          role: 'unison',
        });
        cursor += dur;
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'repeated-bass-accompaniment') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [2, 1]
          : rngPick([
              [1, 1, 1],
              [2, 1],
            ])
        : isFinalBar
          ? [1, 1, 2]
          : rngPick([
              [1, 1, 2],
              [1, 1, 1, 1],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 1),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
      for (let beat = 0; beat < beatsPerMeasure; beat++) {
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset + beat,
          durationBeats: 1,
          role: 'accompaniment',
        });
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'sustained-bass-melody') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [1, 2]
          : rngPick([
              [1, 1, 1],
              [2, 1],
            ])
        : isFinalBar
          ? [1, 1, 2]
          : rngPick([
              [1, 1, 1, 1],
              [1, 1, 2],
              [2, 1, 1],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      if (isThreeFour) {
        const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset,
          durationBeats: 3,
          role: 'accompaniment',
        });
      } else if (rngPick([true, false])) {
        const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset,
          durationBeats: 4,
          role: 'accompaniment',
        });
      } else {
        const firstNote = tonic;
        const secondNote = isFinalBar ? tonic : fifth;
        lhDraft.push({
          midi: firstNote.midi,
          finger: firstNote.finger,
          startBeat: barOffset,
          durationBeats: 2,
          role: 'accompaniment',
        });
        lhDraft.push({
          midi: secondNote.midi,
          finger: secondNote.finger,
          startBeat: barOffset + 2,
          durationBeats: 2,
          role: 'accompaniment',
        });
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'patterned-bass-melody') {
    const useBrokenTriad = !isThreeFour && rngPick([true, false]);
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [3]
          : rngPick([
              [2, 1],
              [1, 2],
            ])
        : isFinalBar
          ? [2, 2]
          : rngPick([
              [2, 2],
              [1, 1, 2],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      if (isThreeFour) {
        const bassNotes = isFinalBar ? [tonic, fifth, tonic] : [tonic, fifth, fifth];
        for (let beat = 0; beat < 3; beat++) {
          const note = bassNotes[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      } else if (useBrokenTriad && !isFinalBar) {
        // Broken-chord Alberti-style quarter pattern: tonic - fifth - third - fifth
        const triadPattern = [tonic, fifth, third, fifth];
        for (let beat = 0; beat < 4; beat++) {
          const note = triadPattern[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      } else {
        const bassNotes = isFinalBar ? [tonic, fifth, tonic] : [tonic, fifth, tonic, fifth];
        if (isFinalBar) {
          const durs = [1, 1, 2];
          let cursor = 0;
          for (let i = 0; i < durs.length; i++) {
            const note = bassNotes[i];
            lhDraft.push({
              midi: note.midi,
              finger: note.finger,
              startBeat: barOffset + cursor,
              durationBeats: durs[i],
              role: 'accompaniment',
            });
            cursor += durs[i];
          }
        } else {
          for (let beat = 0; beat < 4; beat++) {
            const note = bassNotes[beat];
            lhDraft.push({
              midi: note.midi,
              finger: note.finger,
              startBeat: barOffset + beat,
              durationBeats: 1,
              role: 'accompaniment',
            });
          }
        }
      }
    }
    return { rhDraft, lhDraft };
  }

  // Stage 6: varied-two-hand (combines broken-bass triad pattern, rhythmic contrast, and sustained resolution)
  for (let bar = 0; bar < bars; bar++) {
    const barOffset = bar * beatsPerMeasure;
    const isFinalBar = bar === bars - 1;

    const rhDurations = isThreeFour
      ? isFinalBar
        ? [2, 1]
        : [1, 1, 1]
      : isFinalBar
        ? [1, 1, 2]
        : rngPick([
            [1, 1, 2],
            [2, 1, 1],
            [1, 1, 1, 1],
          ]);

    const barRh = buildRhMelodyBar({
      rhScaleNotes: keyPos.rhScaleNotes,
      beatsPerMeasure,
      durations: rhDurations,
      startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
      endIdx: isFinalBar ? rhTonicIdx : undefined,
      rngPick,
    });
    for (const ev of barRh) {
      rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
    }

    if (isThreeFour) {
      if (isFinalBar) {
        lhDraft.push({
          midi: tonic.midi,
          finger: tonic.finger,
          startBeat: barOffset,
          durationBeats: 3,
          role: 'accompaniment',
        });
      } else {
        const triadPattern = [tonic, third, fifth];
        for (let beat = 0; beat < 3; beat++) {
          const note = triadPattern[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      }
    } else if (isFinalBar) {
      lhDraft.push({
        midi: fifth.midi,
        finger: fifth.finger,
        startBeat: barOffset,
        durationBeats: 2,
        role: 'accompaniment',
      });
      lhDraft.push({
        midi: tonic.midi,
        finger: tonic.finger,
        startBeat: barOffset + 2,
        durationBeats: 2,
        role: 'accompaniment',
      });
    } else {
      // Bar 0 / intermediate bars: broken triad ostinato (tonic - fifth - third - fifth)
      const triadPattern = [tonic, fifth, third, fifth];
      for (let beat = 0; beat < 4; beat++) {
        const note = triadPattern[beat];
        lhDraft.push({
          midi: note.midi,
          finger: note.finger,
          startBeat: barOffset + beat,
          durationBeats: 1,
          role: 'accompaniment',
        });
      }
    }
  }

  return { rhDraft, lhDraft };
}

function assertGeneratedEventsMatchKeyInvariants(params: {
  keyPos: KeyHandPosition;
  rhDraft: readonly DraftHandEvent[];
  lhDraft: readonly DraftHandEvent[];
  minMidi: number;
  maxMidi: number;
}): void {
  const { keyPos, rhDraft, lhDraft, minMidi, maxMidi } = params;

  for (const ev of rhDraft) {
    if (ev.midi < minMidi || ev.midi > maxMidi || ev.midi < 60) {
      throw new Error(`Generated RH note MIDI ${ev.midi} violates range [max(${minMidi}, 60), ${maxMidi}].`);
    }
    const spelling = buildPitchSpelling(ev.midi, keyPos.preferFlats);
    const noteClass = `${spelling.letter}${spelling.accidentalSymbol}`;
    if (
      !keyPos.allowedPitchClasses.has(spelling.pitchClass) ||
      !keyPos.allowedNoteClassNames.has(noteClass)
    ) {
      throw new Error(`Generated RH note ${spelling.formattedName} is outside key ${keyPos.keyLabel}.`);
    }
  }

  for (const ev of lhDraft) {
    if (ev.midi < minMidi || ev.midi > maxMidi || ev.midi >= 60) {
      throw new Error(`Generated LH note MIDI ${ev.midi} violates range [${minMidi}, min(${maxMidi}, 59)].`);
    }
    const spelling = buildPitchSpelling(ev.midi, keyPos.preferFlats);
    const noteClass = `${spelling.letter}${spelling.accidentalSymbol}`;
    if (
      !keyPos.allowedPitchClasses.has(spelling.pitchClass) ||
      !keyPos.allowedNoteClassNames.has(noteClass)
    ) {
      throw new Error(`Generated LH note ${spelling.formattedName} is outside key ${keyPos.keyLabel}.`);
    }
  }
}

export function validateTwoHandConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { hand, clef, minMidi, maxMidi, timeSignature, bars } = config.constraints;

  if (hand !== 'both') {
    errors.push(`Two-hand coordination generator requires hand="both" (got "${hand}").`);
  }
  if (clef !== undefined && clef !== 'grand') {
    errors.push(`Two-hand coordination requires grand-staff clef ("grand"), got "${clef}".`);
  }

  const [num, den] = timeSignature;
  if (!(den === 4 && (num === 4 || num === 3))) {
    errors.push(
      `Two-hand coordination currently supports 4/4 and 3/4 meters (got ${num}/${den}).`
    );
  }

  if (minMidi > 55) {
    errors.push(
      `minMidi (${minMidi}) is too high to place left-hand bass accompaniment without crossing middle C.`
    );
  }
  if (maxMidi < 67) {
    errors.push(
      `maxMidi (${maxMidi}) is too low to place a 5-finger right-hand treble melody above bass accompaniment.`
    );
  }
  if (bars < 1 || bars > 8) {
    errors.push(`Two-hand coordination bars (${bars}) must be between 1 and 8.`);
  }

  const stage = config.constraints.twoHandPattern
    ? PATTERN_STAGE_MAP[config.constraints.twoHandPattern]
    : config.difficulty >= 7
      ? 6
      : config.difficulty === 6
        ? 5
        : config.difficulty === 5
          ? 4
          : config.difficulty === 4
            ? 3
            : config.difficulty <= 1
              ? 1
              : 2;
  const keyCheck = resolveCandidateKeysForConfig(config, stage);
  if (keyCheck.errors.length > 0 && keyCheck.candidatePositions.length === 0) {
    errors.push(...keyCheck.errors);
  }

  return { valid: errors.length === 0, errors };
}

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
