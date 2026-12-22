import { midiToPitchSpelling, pitchSpellingToMidi } from './pitchSpelling';
import type { DiatonicStep, NoteLabelConvention, PitchSpelling } from './types';

export type SupportedNotationLocale = 'en' | 'de' | 'fr' | 'es' | 'it' | 'pt';

export interface FormatPitchOptions {
  /** Key tonic pitch class (0 = C .. 11 = B) used by movable Do, degree, Nashville, and Roman modes. */
  keyTonicPitchClass?: number;
  /** Optional mode hint for Roman numeral capitalization. */
  keyMode?: 'major' | 'minor';
  /** Whether to append scientific octave number (default true for letter/german/fixed-do). */
  includeOctave?: boolean;
  /** Optional locale override when using 'letter' convention (e.g., 'fr'/'es'/'it' use Do/Re/Mi names). */
  locale?: SupportedNotationLocale;
}

const STEP_TO_SEMITONE: Readonly<Record<DiatonicStep, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const FIXED_DO_STEPS: Readonly<Record<DiatonicStep, string>> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

const MOVABLE_DO_MAJOR_BY_SEMITONE: readonly string[] = [
  'Do',
  'Di',
  'Re',
  'Me',
  'Mi',
  'Fa',
  'Fi',
  'Sol',
  'Le',
  'La',
  'Te',
  'Ti',
];

const NASHVILLE_BY_SEMITONE: readonly string[] = [
  '1',
  'b2',
  '2',
  'b3',
  '3',
  '4',
  '#4',
  '5',
  'b6',
  '6',
  'b7',
  '7',
];

const ROMAN_MAJOR_BY_SEMITONE: readonly string[] = [
  'I',
  'bII',
  'ii',
  'bIII',
  'iii',
  'IV',
  '#IV',
  'V',
  'bVI',
  'vi',
  'bVII',
  'vii°',
];

const ROMAN_MINOR_BY_SEMITONE: readonly string[] = [
  'i',
  'bII',
  'ii°',
  'III',
  '#III',
  'iv',
  '#IV',
  'v',
  'VI',
  '#VI',
  'VII',
  'vii°',
];

export const NOTE_LABEL_CONVENTION_OPTIONS: ReadonlyArray<{
  id: NoteLabelConvention;
  label: string;
  description: string;
}> = [
  { id: 'letter', label: 'Letter (C D E)', description: 'Standard English scientific pitch names' },
  { id: 'german', label: 'German (C D H)', description: 'German B (Bb) / H (B) and -is/-es accidentals' },
  { id: 'solfege-fixed', label: 'Fixed Do', description: 'Do is always C (Do, Re, Mi, Fa, Sol, La, Si)' },
  { id: 'solfege-movable', label: 'Movable Do', description: 'Do follows the active key signature tonic' },
  { id: 'degree', label: 'Scale Degree', description: 'Numeric degree relative to the active tonic' },
  { id: 'nashville', label: 'Nashville', description: 'Nashville Number System degree symbols' },
  { id: 'roman', label: 'Roman Numerals', description: 'Diatonic harmonic numeral relative to key' },
];

function accidentalAscii(alter: PitchSpelling['alter']): string {
  if (alter === 2) return '##';
  if (alter === 1) return '#';
  if (alter === -1) return 'b';
  if (alter === -2) return 'bb';
  return '';
}

function formatGermanStep(spelling: PitchSpelling): string {
  const { step, alter } = spelling;
  if (step === 'B') {
    if (alter === 0) return 'H';
    if (alter === -1) return 'B';
    if (alter === -2) return 'Bes';
    if (alter === 1) return 'His';
    return 'Hisis';
  }
  if (step === 'E') {
    if (alter === -1) return 'Es';
    if (alter === -2) return 'Eses';
    if (alter === 1) return 'Eis';
    if (alter === 2) return 'Eisis';
    return 'E';
  }
  if (step === 'A') {
    if (alter === -1) return 'As';
    if (alter === -2) return 'Ases';
    if (alter === 1) return 'Ais';
    if (alter === 2) return 'Aisis';
    return 'A';
  }
  if (alter === 0) return step;
  if (alter === 1) return `${step}is`;
  if (alter === 2) return `${step}isis`;
  if (alter === -1) return `${step}es`;
  return `${step}eses`;
}

/**
 * Parses the tonic pitch class (0=C..11=B) and mode from a key signature label
 * such as `'Bb Major'`, `'F# Minor'`, or `'E Minor'`.
 */
export function parseKeyTonic(keySignatureLabel: string): {
  pitchClass: number;
  mode: 'major' | 'minor';
} {
  const cleaned = keySignatureLabel.trim();
  const match = /^([A-Ga-g])([#b]?)(?:\s*(major|minor|maj|min|m))?/i.exec(cleaned);
  if (!match) return { pitchClass: 0, mode: 'major' };
  const step = match[1].toUpperCase() as DiatonicStep;
  const acc = match[2];
  let pc = STEP_TO_SEMITONE[step] ?? 0;
  if (acc === '#') pc += 1;
  if (acc === 'b') pc -= 1;
  pc = ((pc % 12) + 12) % 12;
  const modeToken = (match[3] ?? '').toLowerCase();
  const mode: 'major' | 'minor' = modeToken === 'minor' || modeToken === 'min' || modeToken === 'm' ? 'minor' : 'major';
  return { pitchClass: pc, mode };
}

/**
 * Formats a semantic `PitchSpelling` into the requested display convention
 * without altering the underlying pitch or MIDI value.
 */
export function formatPitchForConvention(
  spelling: PitchSpelling,
  convention: NoteLabelConvention = 'letter',
  options?: FormatPitchOptions
): string {
  const includeOctave =
    options?.includeOctave ??
    (convention === 'letter' || convention === 'german' || convention === 'solfege-fixed');
  const octaveSuffix = includeOctave ? String(spelling.octave) : '';

  if (convention === 'german') {
    return `${formatGermanStep(spelling)}${octaveSuffix}`;
  }

  if (convention === 'solfege-fixed') {
    return `${FIXED_DO_STEPS[spelling.step]}${accidentalAscii(spelling.alter)}${octaveSuffix}`;
  }

  if (convention === 'letter') {
    if (options?.locale === 'de') {
      return `${formatGermanStep(spelling)}${octaveSuffix}`;
    }
    if (
      options?.locale === 'fr' ||
      options?.locale === 'es' ||
      options?.locale === 'it' ||
      options?.locale === 'pt'
    ) {
      return `${FIXED_DO_STEPS[spelling.step]}${accidentalAscii(spelling.alter)}${octaveSuffix}`;
    }
    return `${spelling.step}${accidentalAscii(spelling.alter)}${octaveSuffix}`;
  }

  const tonicPc = ((options?.keyTonicPitchClass ?? 0) % 12 + 12) % 12;
  const soundingMidi = pitchSpellingToMidi(spelling);
  const rel = ((soundingMidi % 12) - tonicPc + 12) % 12;

  if (convention === 'solfege-movable') {
    return `${MOVABLE_DO_MAJOR_BY_SEMITONE[rel]}${octaveSuffix}`;
  }
  if (convention === 'degree' || convention === 'nashville') {
    return `${NASHVILLE_BY_SEMITONE[rel]}${octaveSuffix}`;
  }
  // roman
  const table = options?.keyMode === 'minor' ? ROMAN_MINOR_BY_SEMITONE : ROMAN_MAJOR_BY_SEMITONE;
  return `${table[rel]}${octaveSuffix}`;
}

/**
 * Convenience wrapper formatting a sounding MIDI number directly according to
 * the chosen notation convention while respecting key/accidental spelling hints.
 */
export function formatMidiForConvention(
  midi: number,
  convention: NoteLabelConvention = 'letter',
  options?: FormatPitchOptions & { keyFifths?: number; preferFlats?: boolean }
): string {
  const spelling = midiToPitchSpelling(midi, {
    keyFifths: options?.keyFifths,
    preferFlats: options?.preferFlats,
  });
  return formatPitchForConvention(spelling, convention, options);
}
