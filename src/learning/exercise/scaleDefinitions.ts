import {
  AccidentalSymbol,
  FingerNumber,
  FingerTransitionKind,
  KEY_SIGNATURE_CATALOG,
  NoteLetter,
  ScaleDirection,
  ScaleFingeringPattern,
  ScaleMode,
  StaffClef,
  buildPitchSpelling,
} from './musicalContracts';

export interface ScaleDefinitionEntry extends ScaleFingeringPattern {
  id: string;
  keyLabel: string;
  clef: StaffClef;
  sharpsOrFlats: number;
  preferFlats: boolean;
  scaleDegrees: readonly number[];
  transitions: readonly FingerTransitionKind[];
  groupingLabel: string;
  pedagogicalTip: string;
}

const MAJOR_SEMITONE_STEPS = [2, 2, 1, 2, 2, 2, 1] as const;
const HARMONIC_MINOR_SEMITONE_STEPS = [2, 1, 2, 2, 1, 3, 1] as const;
const DIATONIC_LETTERS: readonly NoteLetter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

function buildOrderedPitches(
  startMidi: number,
  semitonePattern: readonly number[],
  octaves: number,
  direction: ScaleDirection
): number[] {
  const up: number[] = [startMidi];
  let cursor = startMidi;
  for (let oct = 0; oct < octaves; oct++) {
    for (const step of semitonePattern) {
      cursor += step;
      up.push(cursor);
    }
  }
  if (direction === 'ascending') return up;
  if (direction === 'descending') return [...up].reverse();
  // ascending-descending turns around at the top tonic without doubling it
  return [...up, ...up.slice(0, -1).reverse()];
}

function computeTransitions(
  pitches: readonly number[],
  fingers: readonly FingerNumber[],
  hand: 'right' | 'left'
): { transitions: FingerTransitionKind[]; crossingIndices: number[] } {
  const transitions: FingerTransitionKind[] = ['anchor'];
  const crossingIndices: number[] = [];

  for (let i = 1; i < pitches.length; i++) {
    const movingUp = pitches[i] > pitches[i - 1];
    const movingDown = pitches[i] < pitches[i - 1];
    const prevFinger = fingers[i - 1];
    const curFinger = fingers[i];

    let kind: FingerTransitionKind = 'step';
    if (hand === 'right') {
      if (movingUp && prevFinger >= 3 && curFinger === 1) {
        kind = 'thumb-under';
        crossingIndices.push(i);
      } else if (movingDown && prevFinger === 1 && curFinger >= 3) {
        kind = 'finger-over';
        crossingIndices.push(i);
      }
    } else {
      if (movingUp && prevFinger === 1 && curFinger >= 3) {
        kind = 'finger-over';
        crossingIndices.push(i);
      } else if (movingDown && prevFinger >= 3 && curFinger === 1) {
        kind = 'thumb-under';
        crossingIndices.push(i);
      }
    }
    transitions.push(kind);
  }

  return { transitions, crossingIndices };
}

function computeScaleDegrees(
  length: number,
  octaves: number,
  direction: ScaleDirection
): number[] {
  const stepsPerOctave = 7;
  const totalUp = octaves * stepsPerOctave + 1;
  const upDegrees = Array.from({ length: totalUp }, (_, i) => (i % 7) + 1);
  if (direction === 'ascending') return upDegrees;
  if (direction === 'descending') return [...upDegrees].reverse();
  const full = [...upDegrees, ...upDegrees.slice(0, -1).reverse()];
  return full.slice(0, length);
}

interface RawScaleSpec {
  keyId: string;
  keyLabel: string;
  mode: ScaleMode;
  hand: 'right' | 'left';
  direction: ScaleDirection;
  octaves: number;
  startMidi: number;
  sharpsOrFlats: number;
  preferFlats: boolean;
  fingers: readonly FingerNumber[];
  groupingLabel: string;
  pedagogicalTip: string;
}

function buildEntry(spec: RawScaleSpec): ScaleDefinitionEntry {
  const stepPattern =
    spec.mode === 'harmonic-minor' ? HARMONIC_MINOR_SEMITONE_STEPS : MAJOR_SEMITONE_STEPS;
  const pitches = buildOrderedPitches(spec.startMidi, stepPattern, spec.octaves, spec.direction);
  const spellings = pitches.map((m) => buildPitchSpelling(m, spec.preferFlats).formattedName);
  const { transitions, crossingIndices } = computeTransitions(pitches, spec.fingers, spec.hand);
  const scaleDegrees = computeScaleDegrees(pitches.length, spec.octaves, spec.direction);

  return {
    id: `${spec.keyId}:${spec.mode}:${spec.hand}:${spec.direction}:oct${spec.octaves}`,
    keyId: spec.keyId,
    keyLabel: spec.keyLabel,
    mode: spec.mode,
    hand: spec.hand,
    direction: spec.direction,
    octaves: spec.octaves,
    startMidi: spec.startMidi,
    clef: spec.hand === 'right' ? 'treble' : 'bass',
    sharpsOrFlats: spec.sharpsOrFlats,
    preferFlats: spec.preferFlats,
    pitches,
    spellings,
    fingers: spec.fingers,
    crossingIndices,
    scaleDegrees,
    transitions,
    groupingLabel: spec.groupingLabel,
    pedagogicalTip: spec.pedagogicalTip,
  };
}

const RAW_SCALE_SPECS: readonly RawScaleSpec[] = [
  // C Major — 1 octave
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending',
    octaves: 1,
    startMidi: 60,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Play C–D–E with 1–2–3, then pass finger 1 (thumb) quietly under finger 3 onto F4.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'right',
    direction: 'descending',
    octaves: 1,
    startMidi: 60,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Walk down C5–F4 with 5–4–3–2–1, then cross finger 3 smoothly over your thumb onto E4.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending-descending',
    octaves: 1,
    startMidi: 60,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '1-2-3 | 1-2-3-4-5 | 4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Tuck thumb under onto F4 going up; cross finger 3 over thumb onto E4 coming down.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending',
    octaves: 1,
    startMidi: 48,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Start on finger 5 (C3) up to thumb on G3, then cross finger 3 over the thumb onto A3.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'left',
    direction: 'descending',
    octaves: 1,
    startMidi: 48,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Come down C4–B3–A3 with 1–2–3, then tuck thumb under finger 3 onto G3.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending-descending',
    octaves: 1,
    startMidi: 48,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '5-4-3-2-1 | 3-2-1 | 2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Cross LH finger 3 over onto A3 going up, and tuck thumb under onto G3 coming back down.',
  },

  // C Major — 2 octaves (stage 5)
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending',
    octaves: 2,
    startMidi: 60,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4 | 1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Pass the thumb under after finger 4 on B4 so finger 1 lands cleanly on C5 for the second octave.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'right',
    direction: 'descending',
    octaves: 2,
    startMidi: 60,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1 | 4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross finger 3 over onto E5 and finger 4 over onto B4 at the octave boundary.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending',
    octaves: 2,
    startMidi: 36,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1 | 4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross finger 3 over onto A2, then finger 4 over onto D3 to link both octaves smoothly.',
  },
  {
    keyId: 'c-major',
    keyLabel: 'C Major',
    mode: 'major',
    hand: 'left',
    direction: 'descending',
    octaves: 2,
    startMidi: 36,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4 | 1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Tuck the thumb under after finger 4 on D3 so finger 1 lands cleanly on C3.',
  },

  // G Major — 1 octave (1 sharp: F#)
  {
    keyId: 'g-major',
    keyLabel: 'G Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending',
    octaves: 1,
    startMidi: 67,
    sharpsOrFlats: 1,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Tuck thumb under after B4 onto C5; place finger 4 cleanly on F#5 before finishing with 5 on G5.',
  },
  {
    keyId: 'g-major',
    keyLabel: 'G Major',
    mode: 'major',
    hand: 'right',
    direction: 'descending',
    octaves: 1,
    startMidi: 67,
    sharpsOrFlats: 1,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Keep F#5 under finger 4, land thumb on C5, and cross finger 3 over onto B4.',
  },
  {
    keyId: 'g-major',
    keyLabel: 'G Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending',
    octaves: 1,
    startMidi: 43,
    sharpsOrFlats: 1,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross LH finger 3 over onto E3 after thumb on D3, then play F#3 with finger 2.',
  },
  {
    keyId: 'g-major',
    keyLabel: 'G Major',
    mode: 'major',
    hand: 'left',
    direction: 'descending',
    octaves: 1,
    startMidi: 43,
    sharpsOrFlats: 1,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Play G3–F#3–E3 with 1–2–3, then pass thumb under onto D3.',
  },

  // F Major — 1 octave (1 flat: Bb, RH uses 1-2-3-4-1-2-3-4!)
  {
    keyId: 'f-major',
    keyLabel: 'F Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending',
    octaves: 1,
    startMidi: 65,
    sharpsOrFlats: -1,
    preferFlats: true,
    fingers: [1, 2, 3, 4, 1, 2, 3, 4],
    groupingLabel: '1-2-3-4 | 1-2-3-4',
    pedagogicalTip: 'Keep finger 4 on Bb4 so your thumb avoids the black key and tucks smoothly onto C5; finish on finger 4 (F5).',
  },
  {
    keyId: 'f-major',
    keyLabel: 'F Major',
    mode: 'major',
    hand: 'right',
    direction: 'descending',
    octaves: 1,
    startMidi: 65,
    sharpsOrFlats: -1,
    preferFlats: true,
    fingers: [4, 3, 2, 1, 4, 3, 2, 1],
    groupingLabel: '4-3-2-1 | 4-3-2-1',
    pedagogicalTip: 'Start descending F5 with finger 4 down to C5 (thumb), then cross finger 4 over onto Bb4.',
  },
  {
    keyId: 'f-major',
    keyLabel: 'F Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending',
    octaves: 1,
    startMidi: 41,
    sharpsOrFlats: -1,
    preferFlats: true,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Finger 2 plays Bb2 naturally; pass finger 3 over thumb after C3 onto D3.',
  },
  {
    keyId: 'f-major',
    keyLabel: 'F Major',
    mode: 'major',
    hand: 'left',
    direction: 'descending',
    octaves: 1,
    startMidi: 41,
    sharpsOrFlats: -1,
    preferFlats: true,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Walk down F3–E3–D3 with 1–2–3, tuck thumb onto C3, and use finger 2 on Bb2.',
  },

  // D Major — 1 octave (2 sharps: F#, C#)
  {
    keyId: 'd-major',
    keyLabel: 'D Major',
    mode: 'major',
    hand: 'right',
    direction: 'ascending',
    octaves: 1,
    startMidi: 62,
    sharpsOrFlats: 2,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Finger 3 lands on F#4, then thumb tucks under onto G4; finger 4 plays C#5.',
  },
  {
    keyId: 'd-major',
    keyLabel: 'D Major',
    mode: 'major',
    hand: 'right',
    direction: 'descending',
    octaves: 1,
    startMidi: 62,
    sharpsOrFlats: 2,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross finger 3 over the thumb from G4 onto F#4.',
  },
  {
    keyId: 'd-major',
    keyLabel: 'D Major',
    mode: 'major',
    hand: 'left',
    direction: 'ascending',
    octaves: 1,
    startMidi: 50,
    sharpsOrFlats: 2,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross finger 3 over thumb from A3 onto B3, and keep finger 2 on C#4.',
  },
  {
    keyId: 'd-major',
    keyLabel: 'D Major',
    mode: 'major',
    hand: 'left',
    direction: 'descending',
    octaves: 1,
    startMidi: 50,
    sharpsOrFlats: 2,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Tuck thumb under finger 3 from B3 onto A3, keeping finger 3 on F#3.',
  },

  // A Harmonic Minor — 1 octave (raised 7th degree: G#)
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'right',
    direction: 'ascending',
    octaves: 1,
    startMidi: 69,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Tuck thumb under after C5 onto D5, then stretch comfortably between F5 (3) and raised G#5 (4).',
  },
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'right',
    direction: 'descending',
    octaves: 1,
    startMidi: 69,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Step from G#5 (4) to F5 (3) without twisting, then cross finger 3 over thumb onto C5.',
  },
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'right',
    direction: 'ascending-descending',
    octaves: 1,
    startMidi: 69,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '1-2-3 | 1-2-3-4-5 | 4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Keep the thumb crossing at C5–D5 steady while anticipating the raised G#5 with finger 4.',
  },
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'left',
    direction: 'ascending',
    octaves: 1,
    startMidi: 45,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    groupingLabel: '5-4-3-2-1 | 3-2-1',
    pedagogicalTip: 'Cross LH finger 3 over thumb onto F3, then reach finger 2 cleanly up to raised G#3.',
  },
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'left',
    direction: 'descending',
    octaves: 1,
    startMidi: 45,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '1-2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Play A3–G#3–F3 with 1–2–3, then tuck thumb under finger 3 onto E3.',
  },
  {
    keyId: 'a-minor',
    keyLabel: 'A Harmonic Minor',
    mode: 'harmonic-minor',
    hand: 'left',
    direction: 'ascending-descending',
    octaves: 1,
    startMidi: 45,
    sharpsOrFlats: 0,
    preferFlats: false,
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
    groupingLabel: '5-4-3-2-1 | 3-2-1 | 2-3 | 1-2-3-4-5',
    pedagogicalTip: 'Cross finger 3 over onto F3 going up; tuck thumb under onto E3 coming down.',
  },
];

export const SCALE_PATTERN_DEFINITIONS: ReadonlyArray<ScaleDefinitionEntry> =
  RAW_SCALE_SPECS.map(buildEntry);

export function lookupScalePattern(params: {
  keyId: string;
  mode: ScaleMode;
  hand: 'right' | 'left';
  direction: ScaleDirection;
  octaves?: number;
}): ScaleDefinitionEntry | null {
  const octaves = params.octaves ?? 1;
  return (
    SCALE_PATTERN_DEFINITIONS.find(
      (entry) =>
        entry.keyId === params.keyId &&
        entry.mode === params.mode &&
        entry.hand === params.hand &&
        entry.direction === params.direction &&
        entry.octaves === octaves
    ) ?? null
  );
}

const TONIC_PITCH_CLASS_BY_LETTER: Readonly<Record<NoteLetter, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * Independently authored piano scale fingering and crossing reference oracle
 * for every supported definition ID. Never derived from RAW_SCALE_SPECS.
 */
export const VERIFIED_SCALE_FINGERING_REFERENCES: Readonly<
  Record<
    string,
    {
      fingers: readonly FingerNumber[];
      crossingIndices: readonly number[];
      crossingTransitions: readonly ('thumb-under' | 'finger-over')[];
    }
  >
> = {
  'c-major:major:right:ascending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'c-major:major:right:descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'c-major:major:right:ascending-descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [3, 12],
    crossingTransitions: ['thumb-under', 'finger-over'],
  },
  'c-major:major:left:ascending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'c-major:major:left:descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'c-major:major:left:ascending-descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [5, 10],
    crossingTransitions: ['finger-over', 'thumb-under'],
  },
  'c-major:major:right:ascending:oct2': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3, 7, 10],
    crossingTransitions: ['thumb-under', 'thumb-under', 'thumb-under'],
  },
  'c-major:major:right:descending:oct2': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5, 8, 12],
    crossingTransitions: ['finger-over', 'finger-over', 'finger-over'],
  },
  'c-major:major:left:ascending:oct2': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5, 8, 12],
    crossingTransitions: ['finger-over', 'finger-over', 'finger-over'],
  },
  'c-major:major:left:descending:oct2': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3, 7, 10],
    crossingTransitions: ['thumb-under', 'thumb-under', 'thumb-under'],
  },
  'g-major:major:right:ascending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'g-major:major:right:descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'g-major:major:left:ascending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'g-major:major:left:descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'f-major:major:right:ascending:oct1': {
    fingers: [1, 2, 3, 4, 1, 2, 3, 4],
    crossingIndices: [4],
    crossingTransitions: ['thumb-under'],
  },
  'f-major:major:right:descending:oct1': {
    fingers: [4, 3, 2, 1, 4, 3, 2, 1],
    crossingIndices: [4],
    crossingTransitions: ['finger-over'],
  },
  'f-major:major:left:ascending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'f-major:major:left:descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'd-major:major:right:ascending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'd-major:major:right:descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'd-major:major:left:ascending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'd-major:major:left:descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'a-minor:harmonic-minor:right:ascending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'a-minor:harmonic-minor:right:descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'a-minor:harmonic-minor:right:ascending-descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [3, 12],
    crossingTransitions: ['thumb-under', 'finger-over'],
  },
  'a-minor:harmonic-minor:left:ascending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1],
    crossingIndices: [5],
    crossingTransitions: ['finger-over'],
  },
  'a-minor:harmonic-minor:left:descending:oct1': {
    fingers: [1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [3],
    crossingTransitions: ['thumb-under'],
  },
  'a-minor:harmonic-minor:left:ascending-descending:oct1': {
    fingers: [5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5],
    crossingIndices: [5, 10],
    crossingTransitions: ['finger-over', 'thumb-under'],
  },
};

export function validateScalePatternDefinition(entry: ScaleDefinitionEntry): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const len = entry.pitches.length;
  const expectedLen =
    entry.direction === 'ascending-descending'
      ? entry.octaves * 14 + 1
      : entry.octaves * 7 + 1;

  if (len !== expectedLen) {
    errors.push(`${entry.id}: expected ${expectedLen} notes, got ${len}.`);
  }
  if (
    entry.spellings.length !== len ||
    entry.fingers.length !== len ||
    entry.transitions.length !== len ||
    entry.scaleDegrees.length !== len
  ) {
    errors.push(`${entry.id}: parallel arrays length mismatch.`);
    return { valid: false, errors };
  }

  const expectedClef: StaffClef = entry.hand === 'right' ? 'treble' : 'bass';
  if (entry.clef !== expectedClef) {
    errors.push(`${entry.id}: clef "${entry.clef}" disagrees with hand "${entry.hand}".`);
  }

  const keyDef = KEY_SIGNATURE_CATALOG[entry.keyId];
  if (!keyDef) {
    errors.push(`${entry.id}: unknown keyId "${entry.keyId}".`);
  } else {
    if (entry.sharpsOrFlats !== keyDef.sharpsOrFlats) {
      errors.push(
        `${entry.id}: sharpsOrFlats ${entry.sharpsOrFlats} disagrees with key signature ${keyDef.sharpsOrFlats}.`
      );
    }
    if (entry.preferFlats !== keyDef.preferFlats) {
      errors.push(
        `${entry.id}: preferFlats=${entry.preferFlats} disagrees with key signature preferFlats=${keyDef.preferFlats}.`
      );
    }
    const expectedModeClass = entry.mode === 'major' ? 'major' : 'minor';
    if (keyDef.mode !== expectedModeClass) {
      errors.push(`${entry.id}: mode "${entry.mode}" disagrees with keyId "${entry.keyId}".`);
    }
    const expectedTonicPc = TONIC_PITCH_CLASS_BY_LETTER[keyDef.tonicLetter];
    if (((entry.startMidi % 12) + 12) % 12 !== expectedTonicPc) {
      errors.push(
        `${entry.id}: startMidi ${entry.startMidi} pitch class does not match tonic ${keyDef.tonicLetter}.`
      );
    }
  }

  // Octave boundary start/end span checks
  const expectedTopMidi = entry.startMidi + entry.octaves * 12;
  if (entry.direction === 'ascending') {
    if (entry.pitches[0] !== entry.startMidi || entry.pitches[len - 1] !== expectedTopMidi) {
      errors.push(
        `${entry.id}: ascending ${entry.octaves}-octave scale must span [${entry.startMidi}..${expectedTopMidi}].`
      );
    }
  } else if (entry.direction === 'descending') {
    if (entry.pitches[0] !== expectedTopMidi || entry.pitches[len - 1] !== entry.startMidi) {
      errors.push(
        `${entry.id}: descending ${entry.octaves}-octave scale must span [${expectedTopMidi}..${entry.startMidi}].`
      );
    }
  } else {
    const peakIdx = entry.octaves * 7;
    if (
      entry.pitches[0] !== entry.startMidi ||
      entry.pitches[peakIdx] !== expectedTopMidi ||
      entry.pitches[len - 1] !== entry.startMidi
    ) {
      errors.push(
        `${entry.id}: ascending-descending ${entry.octaves}-octave scale must peak at ${expectedTopMidi} and return to ${entry.startMidi}.`
      );
    }
    for (let i = 0; i < peakIdx; i++) {
      if (entry.pitches[i] !== entry.pitches[len - 1 - i]) {
        errors.push(`${entry.id}: pitch turnaround asymmetry at index ${i}.`);
      }
      if (entry.fingers[i] !== entry.fingers[len - 1 - i]) {
        errors.push(`${entry.id}: finger reversal asymmetry at index ${i}.`);
      }
    }
  }

  if (entry.transitions[0] !== 'anchor') {
    errors.push(`${entry.id}: first transition must be "anchor", got "${entry.transitions[0]}".`);
  }

  const expectedSteps =
    entry.mode === 'harmonic-minor' ? HARMONIC_MINOR_SEMITONE_STEPS : MAJOR_SEMITONE_STEPS;
  const expectedDegrees = computeScaleDegrees(len, entry.octaves, entry.direction);
  const expectedAccidental: AccidentalSymbol =
    entry.sharpsOrFlats > 0 ? '#' : entry.sharpsOrFlats < 0 ? 'b' : '';
  const detectedCrossings: number[] = [];

  for (let i = 0; i < len; i++) {
    const f = entry.fingers[i];
    if (!Number.isInteger(f) || f < 1 || f > 5) {
      errors.push(`${entry.id}: invalid finger ${f} at index ${i}.`);
    }
    if (entry.scaleDegrees[i] !== expectedDegrees[i]) {
      errors.push(
        `${entry.id}: scale degree ${entry.scaleDegrees[i]} at ${i}, expected ${expectedDegrees[i]}.`
      );
    }

    const spelling = buildPitchSpelling(entry.pitches[i], entry.preferFlats);
    if (spelling.formattedName !== entry.spellings[i]) {
      errors.push(
        `${entry.id}: spelling mismatch at ${i} (${entry.spellings[i]} vs ${spelling.formattedName}).`
      );
    }

    if (keyDef) {
      if (entry.mode === 'harmonic-minor') {
        const isRaisedSeventh = entry.scaleDegrees[i] === 7;
        const expectedHarmonicAccidental: AccidentalSymbol = isRaisedSeventh ? '#' : '';
        if (spelling.accidentalSymbol !== expectedHarmonicAccidental) {
          errors.push(
            `${entry.id}: harmonic minor degree ${entry.scaleDegrees[i]} (${spelling.formattedName}) has accidental "${spelling.accidentalSymbol}", expected "${expectedHarmonicAccidental}".`
          );
        }
      } else {
        const shouldAlter = keyDef.alteredLetters.includes(spelling.letter);
        const expectedLetterAccidental: AccidentalSymbol = shouldAlter ? expectedAccidental : '';
        if (spelling.accidentalSymbol !== expectedLetterAccidental) {
          errors.push(
            `${entry.id}: note ${spelling.formattedName} disagrees with key signature ${keyDef.label}.`
          );
        }
      }
    }

    if (i > 0) {
      const diff = entry.pitches[i] - entry.pitches[i - 1];
      const movingUp = diff > 0;
      const expectedStepIdx = movingUp
        ? (i - 1) % 7
        : entry.direction === 'descending'
          ? 6 - ((i - 1) % 7)
          : 6 - ((i - 1 - entry.octaves * 7) % 7);
      const expectedSemis = movingUp
        ? expectedSteps[expectedStepIdx]
        : -expectedSteps[expectedStepIdx];
      if (diff !== expectedSemis) {
        errors.push(
          `${entry.id}: interval at ${i - 1}->${i} is ${diff} semitones, expected ${expectedSemis}.`
        );
      }

      // Diatonic letter step must advance by +1 or -1 without skipping or repeating letters
      const prevLetter = buildPitchSpelling(entry.pitches[i - 1], entry.preferFlats).letter;
      const curLetter = spelling.letter;
      const prevIdx = DIATONIC_LETTERS.indexOf(prevLetter);
      const curIdx = DIATONIC_LETTERS.indexOf(curLetter);
      const expectedLetterIdx = movingUp ? (prevIdx + 1) % 7 : (prevIdx + 6) % 7;
      if (curIdx !== expectedLetterIdx) {
        errors.push(
          `${entry.id}: diatonic letter step error ${prevLetter}->${curLetter} at index ${i}.`
        );
      }

      // Check finger continuity & anatomical crossing semantics
      const prevFinger = entry.fingers[i - 1];
      const transition = entry.transitions[i];
      if (transition === 'thumb-under') {
        detectedCrossings.push(i);
        const validDirection = entry.hand === 'right' ? movingUp : !movingUp;
        if (!validDirection || !(prevFinger === 3 || prevFinger === 4) || f !== 1) {
          errors.push(
            `${entry.id}: invalid thumb-under ${prevFinger}->${f} (${entry.hand} hand, movingUp=${movingUp}) at index ${i}.`
          );
        }
      } else if (transition === 'finger-over') {
        detectedCrossings.push(i);
        const validDirection = entry.hand === 'right' ? !movingUp : movingUp;
        if (!validDirection || prevFinger !== 1 || !(f === 3 || f === 4)) {
          errors.push(
            `${entry.id}: invalid finger-over ${prevFinger}->${f} (${entry.hand} hand, movingUp=${movingUp}) at index ${i}.`
          );
        }
      } else if (transition === 'step') {
        const expectedDelta =
          entry.hand === 'right'
            ? movingUp
              ? 1
              : -1
            : movingUp
              ? -1
              : 1;
        if (f - prevFinger !== expectedDelta) {
          errors.push(
            `${entry.id}: non-crossing finger jump ${prevFinger}->${f} at index ${i}.`
          );
        }
      } else {
        errors.push(`${entry.id}: unexpected transition "${transition}" at index ${i}.`);
      }
    }
  }

  if (
    detectedCrossings.length !== entry.crossingIndices.length ||
    detectedCrossings.some((idx, pos) => entry.crossingIndices[pos] !== idx)
  ) {
    errors.push(
      `${entry.id}: crossingIndices [${entry.crossingIndices.join(',')}] disagrees with transition crossings [${detectedCrossings.join(',')}].`
    );
  }

  // Independent reference-oracle verification (never derived from entry.fingers)
  const reference = VERIFIED_SCALE_FINGERING_REFERENCES[entry.id];
  if (!reference) {
    errors.push(`${entry.id}: unverified scale pattern has no independent fingering reference.`);
  } else {
    if (
      reference.fingers.length !== entry.fingers.length ||
      reference.fingers.some((rf, idx) => entry.fingers[idx] !== rf)
    ) {
      errors.push(
        `${entry.id}: fingers [${entry.fingers.join(',')}] disagree with verified reference [${reference.fingers.join(',')}].`
      );
    }
    if (
      reference.crossingIndices.length !== entry.crossingIndices.length ||
      reference.crossingIndices.some((ci, idx) => entry.crossingIndices[idx] !== ci)
    ) {
      errors.push(
        `${entry.id}: crossingIndices [${entry.crossingIndices.join(',')}] disagree with verified reference [${reference.crossingIndices.join(',')}].`
      );
    }
    reference.crossingIndices.forEach((ci, idx) => {
      const expectedKind = reference.crossingTransitions[idx];
      if (entry.transitions[ci] !== expectedKind) {
        errors.push(
          `${entry.id}: crossing transition at ${ci} is "${entry.transitions[ci]}", reference requires "${expectedKind}".`
        );
      }
    });
  }

  return { valid: errors.length === 0, errors };
}
