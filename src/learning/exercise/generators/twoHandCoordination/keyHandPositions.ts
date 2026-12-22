import { analyzeWrittenTriad } from '../../harmonyTheory';
import {
  AccidentalSymbol,
  FingerNumber,
  NoteLetter,
  buildPitchSpelling,
  buildStaffPositionInfo,
} from '../../musicalContracts';

export type TwoHandSupportedKeyId = 'c-major' | 'g-major' | 'f-major';

export const SUPPORTED_TWO_HAND_KEYS: ReadonlySet<string> = new Set<TwoHandSupportedKeyId>([
  'c-major',
  'g-major',
  'f-major',
]);

export interface PositionedKeyNote {
  midi: number;
  pitchClass: number;
  letter: NoteLetter;
  accidental: AccidentalSymbol;
  noteName: string;
  finger: FingerNumber;
}

export interface ExplicitTriadVoicing {
  rootLetter: NoteLetter;
  thirdLetter: NoteLetter;
  fifthLetter: NoteLetter;
  tonic: PositionedKeyNote;
  third: PositionedKeyNote;
  fifth: PositionedKeyNote;
}

export interface KeyHandPosition {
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

export interface KeyScaleSpec {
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

export const KEY_SCALE_SPECS: Readonly<Record<TwoHandSupportedKeyId, KeyScaleSpec>> = {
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

export function makePositionedKeyNote(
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

export function buildVerifiedKeyHandPosition(params: {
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

export function resolveForKeyId(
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
