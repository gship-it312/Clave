import { buildStaffPositionInfo, FingerNumber, NoteLetter, StaffClef } from './musicalContracts';

export type HarmonyAccidental = '' | '#' | 'b' | '##' | 'bb';

export interface WrittenPitch {
  midi: number;
  pitchClass: number;
  octave: number;
  letter: NoteLetter;
  accidental: HarmonyAccidental;
  noteName: string;
  diatonicFromC4: number;
  clef: StaffClef;
  staffStepFromBottomLine: number;
  ledgerLines: number;
}

export type IntervalQuality = 'perfect' | 'major' | 'minor' | 'augmented' | 'diminished';

export interface IntervalDefinition {
  id: string;
  semitones: number;
  genericSize: number; // 1 = unison .. 8 = octave .. 10 = 10th
  quality: IntervalQuality;
  shortLabel: string;
  label: string;
  stage: 1 | 2 | 3 | 4 | 5;
}

export type TriadQuality = 'major' | 'minor' | 'diminished' | 'augmented';
export type TriadInversion = 0 | 1 | 2;
export type ChordToneRole = 'root' | 'third' | 'fifth';

export interface WrittenTriadAnalysis {
  valid: boolean;
  rootLetter?: NoteLetter;
  rootAccidental?: HarmonyAccidental;
  rootLabel?: string;
  quality?: TriadQuality;
  inversion?: TriadInversion;
  inversionLabel?: string;
  chordSymbol?: string;
  chordDisplayName?: string;
  rolesByIndex?: readonly [ChordToneRole, ChordToneRole, ChordToneRole];
  errors: string[];
}

const LETTERS: readonly NoteLetter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_TO_INDEX: Readonly<Record<NoteLetter, number>> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
};
const LETTER_TO_NATURAL_PC: Readonly<Record<NoteLetter, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function accidentalToSemitoneOffset(accidental: HarmonyAccidental): number {
  switch (accidental) {
    case '#':
      return 1;
    case 'b':
      return -1;
    case '##':
      return 2;
    case 'bb':
      return -2;
    default:
      return 0;
  }
}

function semitoneOffsetToAccidental(offset: number): HarmonyAccidental | null {
  switch (offset) {
    case 0:
      return '';
    case 1:
      return '#';
    case -1:
      return 'b';
    case 2:
      return '##';
    case -2:
      return 'bb';
    default:
      return null;
  }
}

export function createWrittenPitch(
  letter: NoteLetter,
  accidental: HarmonyAccidental,
  octave: number,
  clefOverride?: StaffClef
): WrittenPitch {
  const naturalPc = LETTER_TO_NATURAL_PC[letter];
  const offset = accidentalToSemitoneOffset(accidental);
  const midi = (octave + 1) * 12 + naturalPc + offset;
  const diatonicFromC4 = (octave - 4) * 7 + LETTER_TO_INDEX[letter];
  const clef: StaffClef = clefOverride ?? (midi >= 60 ? 'treble' : 'bass');
  const bottomLineOffset = clef === 'treble' ? 2 : -10;
  const staffStepFromBottomLine = diatonicFromC4 - bottomLineOffset;

  let ledgerLines = 0;
  if (staffStepFromBottomLine < 0) {
    ledgerLines = Math.floor(Math.abs(staffStepFromBottomLine) / 2);
  } else if (staffStepFromBottomLine > 8) {
    ledgerLines = Math.floor((staffStepFromBottomLine - 8) / 2);
  } else {
    // Keep helper aligned with buildStaffPositionInfo on standard natural/single accidentals
    const baseInfo = buildStaffPositionInfo(midi, clef, accidental === 'b' || accidental === 'bb');
    if (accidental === '' || accidental === '#' || accidental === 'b') {
      ledgerLines = baseInfo.ledgerLines;
    }
  }

  return {
    midi,
    pitchClass: ((midi % 12) + 12) % 12,
    octave,
    letter,
    accidental,
    noteName: `${letter}${accidental}${octave}`,
    diatonicFromC4,
    clef,
    staffStepFromBottomLine,
    ledgerLines,
  };
}

export function parseWrittenNoteName(
  noteName: string,
  clefOverride?: StaffClef
): WrittenPitch | null {
  const match = /^([A-G])(##|bb|[#b]?)(-?\d+)$/.exec(noteName.trim());
  if (!match) return null;
  const letter = match[1] as NoteLetter;
  const accidental = (match[2] ?? '') as HarmonyAccidental;
  const octave = parseInt(match[3], 10);
  if (!Number.isInteger(octave)) return null;
  return createWrittenPitch(letter, accidental, octave, clefOverride);
}

/**
 * Staged interval vocabulary following WP 10.2 learning sequence:
 * 1: Unison & Octave
 * 2: Seconds & Thirds
 * 3: Fourths & Fifths
 * 4: Sixths & Sevenths
 * 5: Compound intervals (9ths, 10ths)
 */
export const INTERVAL_DEFINITIONS: ReadonlyArray<IntervalDefinition> = [
  { id: 'P1', semitones: 0, genericSize: 1, quality: 'perfect', shortLabel: 'P1', label: 'Perfect Unison', stage: 1 },
  { id: 'P8', semitones: 12, genericSize: 8, quality: 'perfect', shortLabel: 'P8', label: 'Perfect Octave', stage: 1 },
  { id: 'm2', semitones: 1, genericSize: 2, quality: 'minor', shortLabel: 'm2', label: 'Minor 2nd', stage: 2 },
  { id: 'M2', semitones: 2, genericSize: 2, quality: 'major', shortLabel: 'M2', label: 'Major 2nd', stage: 2 },
  { id: 'm3', semitones: 3, genericSize: 3, quality: 'minor', shortLabel: 'm3', label: 'Minor 3rd', stage: 2 },
  { id: 'M3', semitones: 4, genericSize: 3, quality: 'major', shortLabel: 'M3', label: 'Major 3rd', stage: 2 },
  { id: 'P4', semitones: 5, genericSize: 4, quality: 'perfect', shortLabel: 'P4', label: 'Perfect 4th', stage: 3 },
  { id: 'P5', semitones: 7, genericSize: 5, quality: 'perfect', shortLabel: 'P5', label: 'Perfect 5th', stage: 3 },
  { id: 'm6', semitones: 8, genericSize: 6, quality: 'minor', shortLabel: 'm6', label: 'Minor 6th', stage: 4 },
  { id: 'M6', semitones: 9, genericSize: 6, quality: 'major', shortLabel: 'M6', label: 'Major 6th', stage: 4 },
  { id: 'm7', semitones: 10, genericSize: 7, quality: 'minor', shortLabel: 'm7', label: 'Minor 7th', stage: 4 },
  { id: 'M7', semitones: 11, genericSize: 7, quality: 'major', shortLabel: 'M7', label: 'Major 7th', stage: 4 },
  { id: 'm9', semitones: 13, genericSize: 9, quality: 'minor', shortLabel: 'm9', label: 'Minor 9th', stage: 5 },
  { id: 'M9', semitones: 14, genericSize: 9, quality: 'major', shortLabel: 'M9', label: 'Major 9th', stage: 5 },
  { id: 'm10', semitones: 15, genericSize: 10, quality: 'minor', shortLabel: 'm10', label: 'Minor 10th', stage: 5 },
  { id: 'M10', semitones: 16, genericSize: 10, quality: 'major', shortLabel: 'M10', label: 'Major 10th', stage: 5 },
];

const INTERVAL_BY_KEY = new Map<string, IntervalDefinition>(
  INTERVAL_DEFINITIONS.map((def) => [`${def.genericSize}:${def.semitones}`, def])
);

const INTERVAL_BY_ID = new Map<string, IntervalDefinition>(
  INTERVAL_DEFINITIONS.map((def) => [def.id, def])
);

export function getIntervalDefinitionById(id: string): IntervalDefinition | undefined {
  return INTERVAL_BY_ID.get(id);
}

/**
 * Computes the exact spelled target pitch from an anchor pitch, interval definition, and direction.
 * Rejects intervals requiring double-sharps or double-flats to keep early notation clean.
 */
export function computeWrittenIntervalTarget(
  anchor: WrittenPitch,
  interval: IntervalDefinition,
  direction: 'ascending' | 'descending',
  allowDoubleAccidentals = false
): WrittenPitch | null {
  const stepDelta = interval.genericSize - 1;
  const signedSteps = direction === 'ascending' ? stepDelta : -stepDelta;
  const targetDiatonic = anchor.diatonicFromC4 + signedSteps;
  const targetOctave = 4 + Math.floor(targetDiatonic / 7);
  const letterIdx = ((targetDiatonic % 7) + 7) % 7;
  const targetLetter = LETTERS[letterIdx];

  const targetMidi =
    direction === 'ascending'
      ? anchor.midi + interval.semitones
      : anchor.midi - interval.semitones;
  const naturalTargetMidi = (targetOctave + 1) * 12 + LETTER_TO_NATURAL_PC[targetLetter];
  const accOffset = targetMidi - naturalTargetMidi;
  const acc = semitoneOffsetToAccidental(accOffset);
  if (acc === null) return null;
  if (!allowDoubleAccidentals && (acc === '##' || acc === 'bb')) return null;

  return createWrittenPitch(targetLetter, acc, targetOctave, anchor.clef);
}

/**
 * Verifies an interval directly from the two written pitches' diatonic steps and MIDI numbers,
 * distinguishing enharmonic spelling differences (e.g. C-Eb vs C-D#).
 */
export function analyzeWrittenInterval(
  anchor: Pick<WrittenPitch, 'midi' | 'diatonicFromC4'>,
  target: Pick<WrittenPitch, 'midi' | 'diatonicFromC4'>
): {
  interval: IntervalDefinition;
  direction: 'ascending' | 'descending' | 'unison';
  semitones: number;
  genericSize: number;
} | null {
  const semitones = Math.abs(target.midi - anchor.midi);
  const diatonicSpan = Math.abs(target.diatonicFromC4 - anchor.diatonicFromC4);
  const genericSize = diatonicSpan + 1;

  if (target.midi > anchor.midi && target.diatonicFromC4 < anchor.diatonicFromC4) {
    return null;
  }
  if (target.midi < anchor.midi && target.diatonicFromC4 > anchor.diatonicFromC4) {
    return null;
  }

  const def = INTERVAL_BY_KEY.get(`${genericSize}:${semitones}`);
  if (!def) return null;

  const direction: 'ascending' | 'descending' | 'unison' =
    target.midi === anchor.midi
      ? 'unison'
      : target.midi > anchor.midi
        ? 'ascending'
        : 'descending';

  return {
    interval: def,
    direction,
    semitones,
    genericSize,
  };
}

export interface TriadRootSpec {
  id: string;
  letter: NoteLetter;
  accidental: HarmonyAccidental;
  label: string;
  preferFlats: boolean;
  beginnerTier: 1 | 2;
}

export const TRIAD_ROOT_SPECS: ReadonlyArray<TriadRootSpec> = [
  { id: 'C', letter: 'C', accidental: '', label: 'C', preferFlats: false, beginnerTier: 1 },
  { id: 'F', letter: 'F', accidental: '', label: 'F', preferFlats: true, beginnerTier: 1 },
  { id: 'G', letter: 'G', accidental: '', label: 'G', preferFlats: false, beginnerTier: 1 },
  { id: 'D', letter: 'D', accidental: '', label: 'D', preferFlats: false, beginnerTier: 1 },
  { id: 'A', letter: 'A', accidental: '', label: 'A', preferFlats: false, beginnerTier: 1 },
  { id: 'E', letter: 'E', accidental: '', label: 'E', preferFlats: false, beginnerTier: 1 },
  { id: 'Bb', letter: 'B', accidental: 'b', label: 'Bb', preferFlats: true, beginnerTier: 2 },
  { id: 'Eb', letter: 'E', accidental: 'b', label: 'Eb', preferFlats: true, beginnerTier: 2 },
  { id: 'Ab', letter: 'A', accidental: 'b', label: 'Ab', preferFlats: true, beginnerTier: 2 },
  { id: 'Db', letter: 'D', accidental: 'b', label: 'Db', preferFlats: true, beginnerTier: 2 },
  { id: 'F#', letter: 'F', accidental: '#', label: 'F#', preferFlats: false, beginnerTier: 2 },
  { id: 'B', letter: 'B', accidental: '', label: 'B', preferFlats: false, beginnerTier: 2 },
];

const TRIAD_QUALITY_OFFSETS: Readonly<Record<TriadQuality, readonly [number, number, number]>> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  diminished: [0, 3, 6],
  augmented: [0, 4, 8],
};

export function formatTriadQualityLabel(quality: TriadQuality): string {
  switch (quality) {
    case 'major':
      return 'Major';
    case 'minor':
      return 'Minor';
    case 'diminished':
      return 'Diminished';
    case 'augmented':
      return 'Augmented';
  }
}

export function formatInversionLabel(inversion: TriadInversion): string {
  switch (inversion) {
    case 0:
      return 'Root Position';
    case 1:
      return '1st Inversion';
    case 2:
      return '2nd Inversion';
  }
}

export function formatChordSymbol(
  rootLabel: string,
  quality: TriadQuality,
  inversion: TriadInversion,
  bassLabel: string
): string {
  const qualitySuffix =
    quality === 'major' ? '' : quality === 'minor' ? 'm' : quality === 'diminished' ? 'dim' : 'aug';
  const base = `${rootLabel}${qualitySuffix}`;
  return inversion === 0 ? base : `${base}/${bassLabel}`;
}

export function getTriadFingering(
  hand: 'right' | 'left',
  inversion: TriadInversion
): readonly [FingerNumber, FingerNumber, FingerNumber] {
  if (hand === 'right') {
    return inversion === 1 ? [1, 2, 5] : [1, 3, 5];
  }
  return inversion === 2 ? [5, 2, 1] : [5, 3, 1];
}

/**
 * Constructs a canonical 3-note triad with exact tertian spelling (R - 3rd - 5th letters)
 * and verified inversion voicing. Returns null if double-accidentals would be required.
 */
export function buildTriadWrittenPitches(params: {
  rootLetter: NoteLetter;
  rootAccidental: HarmonyAccidental;
  quality: TriadQuality;
  inversion: TriadInversion;
  rootOctave: number;
  clef: StaffClef;
}): {
  notes: readonly [WrittenPitch, WrittenPitch, WrittenPitch];
  roles: readonly [ChordToneRole, ChordToneRole, ChordToneRole];
} | null {
  const { rootLetter, rootAccidental, quality, inversion, rootOctave, clef } = params;
  const rootBase = createWrittenPitch(rootLetter, rootAccidental, rootOctave, clef);
  const offsets = TRIAD_QUALITY_OFFSETS[quality];

  const thirdIntervalId = quality === 'major' || quality === 'augmented' ? 'M3' : 'm3';
  const fifthIntervalId = quality === 'diminished' ? undefined : quality === 'augmented' ? undefined : 'P5';

  // Compute root-position third and fifth using exact diatonic steps (2 and 4)
  const thirdInterval = INTERVAL_BY_ID.get(thirdIntervalId)!;
  const thirdBase = computeWrittenIntervalTarget(rootBase, thirdInterval, 'ascending', false);
  if (!thirdBase) return null;

  let fifthBase: WrittenPitch | null = null;
  if (fifthIntervalId) {
    fifthBase = computeWrittenIntervalTarget(rootBase, INTERVAL_BY_ID.get(fifthIntervalId)!, 'ascending', false);
  } else {
    // Handle diminished (step 4, 6 semitones) and augmented (step 4, 8 semitones) explicitly
    const targetDiatonic = rootBase.diatonicFromC4 + 4;
    const oct = 4 + Math.floor(targetDiatonic / 7);
    const letter = LETTERS[((targetDiatonic % 7) + 7) % 7];
    const targetMidi = rootBase.midi + offsets[2];
    const naturalMidi = (oct + 1) * 12 + LETTER_TO_NATURAL_PC[letter];
    const acc = semitoneOffsetToAccidental(targetMidi - naturalMidi);
    if (acc !== null && acc !== '##' && acc !== 'bb') {
      fifthBase = createWrittenPitch(letter, acc, oct, clef);
    }
  }
  if (!fifthBase) return null;

  if (inversion === 0) {
    return {
      notes: [rootBase, thirdBase, fifthBase],
      roles: ['root', 'third', 'fifth'],
    };
  }
  if (inversion === 1) {
    const rootUpper = createWrittenPitch(rootBase.letter, rootBase.accidental, rootBase.octave + 1, clef);
    return {
      notes: [thirdBase, fifthBase, rootUpper],
      roles: ['third', 'fifth', 'root'],
    };
  }
  const rootUpper = createWrittenPitch(rootBase.letter, rootBase.accidental, rootBase.octave + 1, clef);
  const thirdUpper = createWrittenPitch(thirdBase.letter, thirdBase.accidental, thirdBase.octave + 1, clef);
  return {
    notes: [fifthBase, rootUpper, thirdUpper],
    roles: ['fifth', 'root', 'third'],
  };
}

/**
 * Analyzes 3 written notes from their actual pitches and letter names to verify
 * triad quality, inversion, and tertian spelling (never trusting a string label
 * and never confusing enharmonic pitch-class equivalents like C-D#-G).
 */
export function analyzeWrittenTriad(
  rawNotes: ReadonlyArray<Pick<WrittenPitch, 'midi' | 'letter' | 'accidental' | 'octave' | 'diatonicFromC4'>>
): WrittenTriadAnalysis {
  if (rawNotes.length !== 3) {
    return { valid: false, errors: [`Triad must contain exactly 3 notes (got ${rawNotes.length}).`] };
  }

  const sorted = [...rawNotes].sort((a, b) => a.midi - b.midi);
  if (sorted[0].midi === sorted[1].midi || sorted[1].midi === sorted[2].midi) {
    return { valid: false, errors: ['Triad notes must be three distinct pitches.'] };
  }

  const step1 = sorted[1].diatonicFromC4 - sorted[0].diatonicFromC4;
  const step2 = sorted[2].diatonicFromC4 - sorted[1].diatonicFromC4;

  let inversion: TriadInversion | null;
  let rootIdx: number;
  let roles: readonly [ChordToneRole, ChordToneRole, ChordToneRole];

  if (step1 === 2 && step2 === 2) {
    inversion = 0;
    rootIdx = 0;
    roles = ['root', 'third', 'fifth'];
  } else if (step1 === 2 && step2 === 3) {
    inversion = 1;
    rootIdx = 2;
    roles = ['third', 'fifth', 'root'];
  } else if (step1 === 3 && step2 === 2) {
    inversion = 2;
    rootIdx = 1;
    roles = ['fifth', 'root', 'third'];
  } else {
    return {
      valid: false,
      errors: [
        `Written spelling does not form a valid stacked triad (diatonic steps ${step1}, ${step2} across ${sorted.map((n) => `${n.letter}${n.accidental}${n.octave}`).join('-')}).`,
      ],
    };
  }

  // Normalize pitch classes relative to the identified written root
  const rootNote = sorted[rootIdx];
  const rootPc = ((rootNote.midi % 12) + 12) % 12;
  const thirdNote = sorted[(rootIdx + 1) % 3];
  const fifthNote = sorted[(rootIdx + 2) % 3];
  const thirdOffset = (((thirdNote.midi - rootNote.midi) % 12) + 12) % 12;
  const fifthOffset = (((fifthNote.midi - rootNote.midi) % 12) + 12) % 12;

  let quality: TriadQuality | null = null;
  if (thirdOffset === 4 && fifthOffset === 7) quality = 'major';
  else if (thirdOffset === 3 && fifthOffset === 7) quality = 'minor';
  else if (thirdOffset === 3 && fifthOffset === 6) quality = 'diminished';
  else if (thirdOffset === 4 && fifthOffset === 8) quality = 'augmented';

  if (!quality) {
    return {
      valid: false,
      errors: [
        `Semitone intervals [0, ${thirdOffset}, ${fifthOffset}] from root ${rootNote.letter}${rootNote.accidental} (pc=${rootPc}) do not form a valid triad.`,
      ],
    };
  }

  const rootLabel = `${rootNote.letter}${rootNote.accidental}`;
  const bassLabel = `${sorted[0].letter}${sorted[0].accidental}`;
  const inversionLabel = formatInversionLabel(inversion);
  const chordSymbol = formatChordSymbol(rootLabel, quality, inversion, bassLabel);
  const chordDisplayName = `${rootLabel} ${formatTriadQualityLabel(quality)} (${inversionLabel})`;

  return {
    valid: true,
    rootLetter: rootNote.letter,
    rootAccidental: rootNote.accidental,
    rootLabel,
    quality,
    inversion,
    inversionLabel,
    chordSymbol,
    chordDisplayName,
    rolesByIndex: roles,
    errors: [],
  };
}

// ---------------------------------------------------------------------------
// Clave 17 Extensions: Seventh Chords, Shell Voicings, Diatonic Progressions, Blues Scales
// ---------------------------------------------------------------------------

export type SeventhChordQuality = 'maj7' | 'dom7' | 'm7' | 'm7b5';
export type SeventhChordInversion = 0 | 1 | 2 | 3;
export type SeventhChordToneRole = 'root' | 'third' | 'fifth' | 'seventh';

const SEVENTH_QUALITY_OFFSETS: Readonly<
  Record<SeventhChordQuality, readonly [number, number, number, number]>
> = {
  maj7: [0, 4, 7, 11],
  dom7: [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
};

export function formatSeventhChordQualityLabel(quality: SeventhChordQuality): string {
  switch (quality) {
    case 'maj7':
      return 'Major 7th';
    case 'dom7':
      return 'Dominant 7th';
    case 'm7':
      return 'Minor 7th';
    case 'm7b5':
      return 'Half-Diminished 7th';
  }
}

export function formatSeventhChordSymbol(
  rootLabel: string,
  quality: SeventhChordQuality,
  inversion: SeventhChordInversion = 0,
  bassLabel?: string
): string {
  const suffix =
    quality === 'maj7' ? 'maj7' : quality === 'dom7' ? '7' : quality === 'm7' ? 'm7' : 'm7b5';
  const base = `${rootLabel}${suffix}`;
  return inversion === 0 || !bassLabel ? base : `${base}/${bassLabel}`;
}

export function buildSeventhChordWrittenPitches(params: {
  rootLetter: NoteLetter;
  rootAccidental: HarmonyAccidental;
  quality: SeventhChordQuality;
  inversion: SeventhChordInversion;
  rootOctave: number;
  clef: StaffClef;
}): {
  notes: readonly [WrittenPitch, WrittenPitch, WrittenPitch, WrittenPitch];
  roles: readonly [
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
  ];
} | null {
  const { rootLetter, rootAccidental, quality, inversion, rootOctave, clef } = params;
  const rootBase = createWrittenPitch(rootLetter, rootAccidental, rootOctave, clef);
  const offsets = SEVENTH_QUALITY_OFFSETS[quality];

  const makeChordTone = (diatonicDelta: number, semitoneDelta: number): WrittenPitch | null => {
    const targetDiatonic = rootBase.diatonicFromC4 + diatonicDelta;
    const oct = 4 + Math.floor(targetDiatonic / 7);
    const letter = LETTERS[((targetDiatonic % 7) + 7) % 7];
    const targetMidi = rootBase.midi + semitoneDelta;
    const naturalMidi = (oct + 1) * 12 + LETTER_TO_NATURAL_PC[letter];
    const acc = semitoneOffsetToAccidental(targetMidi - naturalMidi);
    if (acc === null || acc === '##' || acc === 'bb') return null;
    return createWrittenPitch(letter, acc, oct, clef);
  };

  const thirdBase = makeChordTone(2, offsets[1]);
  const fifthBase = makeChordTone(4, offsets[2]);
  const seventhBase = makeChordTone(6, offsets[3]);
  if (!thirdBase || !fifthBase || !seventhBase) return null;

  const raiseOctave = (p: WrittenPitch) =>
    createWrittenPitch(p.letter, p.accidental, p.octave + 1, clef);

  if (inversion === 0) {
    return {
      notes: [rootBase, thirdBase, fifthBase, seventhBase],
      roles: ['root', 'third', 'fifth', 'seventh'],
    };
  }
  if (inversion === 1) {
    return {
      notes: [thirdBase, fifthBase, seventhBase, raiseOctave(rootBase)],
      roles: ['third', 'fifth', 'seventh', 'root'],
    };
  }
  if (inversion === 2) {
    return {
      notes: [fifthBase, seventhBase, raiseOctave(rootBase), raiseOctave(thirdBase)],
      roles: ['fifth', 'seventh', 'root', 'third'],
    };
  }
  return {
    notes: [
      seventhBase,
      raiseOctave(rootBase),
      raiseOctave(thirdBase),
      raiseOctave(fifthBase),
    ],
    roles: ['seventh', 'root', 'third', 'fifth'],
  };
}

export interface WrittenSeventhChordAnalysis {
  valid: boolean;
  rootLetter?: NoteLetter;
  rootAccidental?: HarmonyAccidental;
  rootLabel?: string;
  quality?: SeventhChordQuality;
  inversion?: SeventhChordInversion;
  chordSymbol?: string;
  chordDisplayName?: string;
  rolesByIndex?: readonly [
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
  ];
  errors: string[];
}

export function analyzeWrittenSeventhChord(
  rawNotes: ReadonlyArray<Pick<WrittenPitch, 'midi' | 'letter' | 'accidental' | 'octave' | 'diatonicFromC4'>>
): WrittenSeventhChordAnalysis {
  if (rawNotes.length !== 4) {
    return {
      valid: false,
      errors: [`Seventh chord must contain exactly 4 notes (got ${rawNotes.length}).`],
    };
  }

  const sorted = [...rawNotes].sort((a, b) => a.midi - b.midi);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].midi === sorted[i - 1].midi) {
      return { valid: false, errors: ['Seventh chord notes must be 4 distinct pitches.'] };
    }
  }

  const s1 = sorted[1].diatonicFromC4 - sorted[0].diatonicFromC4;
  const s2 = sorted[2].diatonicFromC4 - sorted[1].diatonicFromC4;
  const s3 = sorted[3].diatonicFromC4 - sorted[2].diatonicFromC4;

  let inversion: SeventhChordInversion | null;
  let rootIdx: number;
  let roles: readonly [
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
    SeventhChordToneRole,
  ];

  if (s1 === 2 && s2 === 2 && s3 === 2) {
    inversion = 0;
    rootIdx = 0;
    roles = ['root', 'third', 'fifth', 'seventh'];
  } else if (s1 === 2 && s2 === 2 && s3 === 1) {
    inversion = 1;
    rootIdx = 3;
    roles = ['third', 'fifth', 'seventh', 'root'];
  } else if (s1 === 2 && s2 === 1 && s3 === 2) {
    inversion = 2;
    rootIdx = 2;
    roles = ['fifth', 'seventh', 'root', 'third'];
  } else if (s1 === 1 && s2 === 2 && s3 === 2) {
    inversion = 3;
    rootIdx = 1;
    roles = ['seventh', 'root', 'third', 'fifth'];
  } else {
    return {
      valid: false,
      errors: [
        `Written notes do not form a stacked 7th chord (diatonic steps ${s1}, ${s2}, ${s3}).`,
      ],
    };
  }

  const rootNote = sorted[rootIdx];
  const thirdNote = sorted[(rootIdx + 1) % 4];
  const fifthNote = sorted[(rootIdx + 2) % 4];
  const seventhNote = sorted[(rootIdx + 3) % 4];

  const o3 = (((thirdNote.midi - rootNote.midi) % 12) + 12) % 12;
  const o5 = (((fifthNote.midi - rootNote.midi) % 12) + 12) % 12;
  const o7 = (((seventhNote.midi - rootNote.midi) % 12) + 12) % 12;

  let quality: SeventhChordQuality | null = null;
  if (o3 === 4 && o5 === 7 && o7 === 11) quality = 'maj7';
  else if (o3 === 4 && o5 === 7 && o7 === 10) quality = 'dom7';
  else if (o3 === 3 && o5 === 7 && o7 === 10) quality = 'm7';
  else if (o3 === 3 && o5 === 6 && o7 === 10) quality = 'm7b5';

  if (!quality) {
    return {
      valid: false,
      errors: [
        `Intervals [0, ${o3}, ${o5}, ${o7}] from ${rootNote.letter}${rootNote.accidental} do not match maj7/dom7/m7/m7b5.`,
      ],
    };
  }

  const rootLabel = `${rootNote.letter}${rootNote.accidental}`;
  const bassLabel = `${sorted[0].letter}${sorted[0].accidental}`;
  const chordSymbol = formatSeventhChordSymbol(rootLabel, quality, inversion, bassLabel);
  const invLabel =
    inversion === 0
      ? 'Root Position'
      : inversion === 1
        ? '1st Inversion'
        : inversion === 2
          ? '2nd Inversion'
          : '3rd Inversion';

  return {
    valid: true,
    rootLetter: rootNote.letter,
    rootAccidental: rootNote.accidental,
    rootLabel,
    quality,
    inversion,
    chordSymbol,
    chordDisplayName: `${rootLabel} ${formatSeventhChordQualityLabel(quality)} (${invLabel})`,
    rolesByIndex: roles,
    errors: [],
  };
}

export interface ShellVoicingSpec {
  rootPc: number;
  quality: SeventhChordQuality;
  bassMidi: number;
  thirdMidi: number;
  seventhMidi: number;
}

/**
 * Verifies a 3-note or 2-note shell voicing (LH bass optional + RH 3rd & 7th guide tones).
 */
export function verifySeventhShellVoicing(params: {
  playedMidis: readonly number[];
  rootPc: number;
  quality: SeventhChordQuality;
  requireBassRoot?: boolean;
}): {
  valid: boolean;
  hasBassRoot: boolean;
  hasThird: boolean;
  hasSeventh: boolean;
  missingRoles: string[];
} {
  const offsets = SEVENTH_QUALITY_OFFSETS[params.quality];
  const expectedRootPc = ((params.rootPc % 12) + 12) % 12;
  const expectedThirdPc = (expectedRootPc + offsets[1]) % 12;
  const expectedSeventhPc = (expectedRootPc + offsets[3]) % 12;

  const playedPcs = new Set(params.playedMidis.map((m) => ((m % 12) + 12) % 12));
  const sorted = [...params.playedMidis].sort((a, b) => a - b);

  const hasThird = playedPcs.has(expectedThirdPc);
  const hasSeventh = playedPcs.has(expectedSeventhPc);
  const hasBassRoot =
    sorted.length > 0 && ((sorted[0] % 12) + 12) % 12 === expectedRootPc;

  const missingRoles: string[] = [];
  if (params.requireBassRoot && !hasBassRoot) missingRoles.push('bass root');
  if (!hasThird) missingRoles.push('3rd guide tone');
  if (!hasSeventh) missingRoles.push('7th guide tone');

  return {
    valid: missingRoles.length === 0,
    hasBassRoot,
    hasThird,
    hasSeventh,
    missingRoles,
  };
}

/**
 * Verifies smooth ii -> V -> I guide-tone resolution:
 * - ii7 7th resolves down by 1 semitone (minor 2nd) to V7 3rd (while ii7 3rd stays as common tone -> V7 7th)
 * - V7 7th resolves down by 1 or 2 semitones to Imaj7 3rd (while V7 3rd holds or moves by semitone to Imaj7 7th)
 */
export function verifyIiViGuideToneResolution(params: {
  iiGuideMidis: readonly [number, number];
  vGuideMidis: readonly [number, number];
  iGuideMidis: readonly [number, number];
}): { valid: boolean; reason?: string } {
  const maxStep1 = Math.max(
    Math.min(
      Math.abs(params.vGuideMidis[0] - params.iiGuideMidis[0]),
      Math.abs(params.vGuideMidis[0] - params.iiGuideMidis[1])
    ),
    Math.min(
      Math.abs(params.vGuideMidis[1] - params.iiGuideMidis[0]),
      Math.abs(params.vGuideMidis[1] - params.iiGuideMidis[1])
    )
  );
  const maxStep2 = Math.max(
    Math.min(
      Math.abs(params.iGuideMidis[0] - params.vGuideMidis[0]),
      Math.abs(params.iGuideMidis[0] - params.vGuideMidis[1])
    ),
    Math.min(
      Math.abs(params.iGuideMidis[1] - params.vGuideMidis[0]),
      Math.abs(params.iGuideMidis[1] - params.vGuideMidis[1])
    )
  );

  if (maxStep1 > 2) {
    return { valid: false, reason: `ii -> V guide-tone leap (${maxStep1}st) exceeds smooth voice leading.` };
  }
  if (maxStep2 > 2) {
    return { valid: false, reason: `V -> I guide-tone leap (${maxStep2}st) exceeds smooth voice leading.` };
  }
  return { valid: true };
}

export interface BluesScaleSpec {
  keyId: string;
  label: string;
  rootMidi: number;
  pitchClasses: readonly number[];
  blueNotePitchClass: number;
  spellings: readonly string[];
}

export const BLUES_SCALE_SPECS: Readonly<Record<string, BluesScaleSpec>> = {
  'c-blues': {
    keyId: 'c-blues',
    label: 'C Minor Blues',
    rootMidi: 60,
    pitchClasses: [0, 3, 5, 6, 7, 10],
    blueNotePitchClass: 6,
    spellings: ['C', 'Eb', 'F', 'Gb', 'G', 'Bb'],
  },
  'a-blues': {
    keyId: 'a-blues',
    label: 'A Minor Blues',
    rootMidi: 57,
    pitchClasses: [9, 0, 2, 3, 4, 7],
    blueNotePitchClass: 3,
    spellings: ['A', 'C', 'D', 'Eb', 'E', 'G'],
  },
  'g-blues': {
    keyId: 'g-blues',
    label: 'G Minor Blues',
    rootMidi: 55,
    pitchClasses: [7, 10, 0, 1, 2, 5],
    blueNotePitchClass: 1,
    spellings: ['G', 'Bb', 'C', 'Db', 'D', 'F'],
  },
};

export function countCommonToneRetention(
  prevMidis: readonly number[],
  nextMidis: readonly number[]
): number {
  const prevPcs = new Set(prevMidis.map((m) => ((m % 12) + 12) % 12));
  const nextPcs = new Set(nextMidis.map((m) => ((m % 12) + 12) % 12));
  let count = 0;
  for (const pc of prevPcs) {
    if (nextPcs.has(pc)) count++;
  }
  return count;
}
