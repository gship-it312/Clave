import { HandPart, NoteEvent } from '../../types/music';
import { getStaffDiatonicInfo, midiToNoteName } from '../../utils/musicTheory';
import type { ClefKind, RhythmSymbolKind } from './exerciseTypes';

export type NoteLetter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

export type AccidentalKind =
  | 'natural'
  | 'sharp'
  | 'flat'
  | 'double-sharp'
  | 'double-flat';

export type AccidentalSymbol = '' | '#' | 'b' | '##' | 'bb';

export type StaffClef = Exclude<ClefKind, 'grand'>;

export type FingerNumber = 1 | 2 | 3 | 4 | 5;

export type FingerTransitionKind =
  | 'anchor'
  | 'step'
  | 'thumb-under'
  | 'finger-over'
  | 'stretch';

export type ScaleMode =
  | 'major'
  | 'natural-minor'
  | 'harmonic-minor'
  | 'melodic-minor'
  | 'blues';

export type ScaleDirection =
  | 'ascending'
  | 'descending'
  | 'ascending-descending';

export type RhythmDivision =
  | 'whole'
  | 'dotted-half'
  | 'half'
  | 'dotted-quarter'
  | 'quarter'
  | 'dotted-eighth'
  | 'eighth'
  | 'sixteenth';

export interface PitchSpelling {
  midi: number;
  pitchClass: number; // 0..11
  octave: number; // scientific pitch octave (C4 = 4)
  letter: NoteLetter;
  accidental: AccidentalKind;
  accidentalSymbol: AccidentalSymbol;
  formattedName: string; // e.g. "C4", "F#4", "Bb3"
}

export interface StaffPositionInfo {
  clef: StaffClef;
  diatonicFromC4: number;
  /** Diatonic steps above bottom line of the given clef (Treble E4=0, Bass G2=0) */
  staffStepFromBottomLine: number;
  /** Number of ledger lines required (0 if inside staff spaces/lines) */
  ledgerLines: number;
  accidentalSymbol: AccidentalSymbol;
}

export interface StructuredMusicalNote {
  pitch: PitchSpelling;
  staff?: StaffPositionInfo;
  hand: HandPart;
  finger?: FingerNumber;
  fingerTransition?: FingerTransitionKind;
  scaleDegree?: number; // 1..7
  startBeat: number;
  durationBeats: number;
  velocity?: number;
}

export interface StructuredRhythmEvent {
  onsetBeat: number;
  durationBeats: number;
  measureIndex: number;
  beatInMeasure: number;
  isRest: boolean;
  symbol: RhythmSymbolKind;
  division: RhythmDivision;
  dotted: boolean;
  tiedFromPrevious: boolean;
  tiedToNext: boolean;
  beamGroupId?: string;
}

export interface KeySignatureDefinition {
  id: string;
  label: string;
  tonicLetter: NoteLetter;
  tonicAccidental: AccidentalKind;
  mode: 'major' | 'minor';
  sharpsOrFlats: number; // -7..+7
  preferFlats: boolean;
  alteredLetters: readonly NoteLetter[];
}

export interface ScaleFingeringPattern {
  keyId: string;
  mode: ScaleMode;
  hand: HandPart;
  direction: ScaleDirection;
  octaves: number;
  startMidi: number;
  pitches: readonly number[];
  spellings: readonly string[];
  fingers: readonly FingerNumber[];
  crossingIndices: readonly number[];
}

const VALID_LETTERS = new Set<NoteLetter>(['C', 'D', 'E', 'F', 'G', 'A', 'B']);

export function accidentalSymbolToKind(symbol: AccidentalSymbol): AccidentalKind {
  switch (symbol) {
    case '#':
      return 'sharp';
    case 'b':
      return 'flat';
    case '##':
      return 'double-sharp';
    case 'bb':
      return 'double-flat';
    default:
      return 'natural';
  }
}

export function buildPitchSpelling(midi: number, preferFlats = false): PitchSpelling {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const formattedName = midiToNoteName(clamped, preferFlats);
  const match = /^([A-G])([#b]?)(-?\d+)$/.exec(formattedName);
  const letter: NoteLetter =
    match && VALID_LETTERS.has(match[1] as NoteLetter) ? (match[1] as NoteLetter) : 'C';
  const accidentalSymbol: AccidentalSymbol =
    match && (match[2] === '#' || match[2] === 'b') ? match[2] : '';
  const octave = match ? parseInt(match[3], 10) : Math.floor(clamped / 12) - 1;

  return {
    midi: clamped,
    pitchClass: ((clamped % 12) + 12) % 12,
    octave,
    letter,
    accidental: accidentalSymbolToKind(accidentalSymbol),
    accidentalSymbol,
    formattedName,
  };
}

export function buildStaffPositionInfo(
  midi: number,
  clef: StaffClef,
  preferFlats = false
): StaffPositionInfo {
  const { diatonicFromC4, accidental } = getStaffDiatonicInfo(midi, preferFlats);
  // Bottom line in treble clef is E4 (diatonicFromC4 = +2); bottom line in bass clef is G2 (diatonicFromC4 = -10)
  const bottomLineOffset = clef === 'treble' ? 2 : -10;
  const staffStepFromBottomLine = diatonicFromC4 - bottomLineOffset;

  let ledgerLines = 0;
  if (staffStepFromBottomLine < 0) {
    ledgerLines = Math.floor(Math.abs(staffStepFromBottomLine) / 2);
  } else if (staffStepFromBottomLine > 8) {
    ledgerLines = Math.floor((staffStepFromBottomLine - 8) / 2);
  }

  return {
    clef,
    diatonicFromC4,
    staffStepFromBottomLine,
    ledgerLines,
    accidentalSymbol: accidental,
  };
}

export function toNoteEvent(note: StructuredMusicalNote, id: string): NoteEvent {
  return {
    id,
    midi: note.pitch.midi,
    startBeat: note.startBeat,
    durationBeats: note.durationBeats,
    hand: note.hand,
    ...(note.finger !== undefined ? { finger: note.finger } : {}),
    ...(note.velocity !== undefined ? { velocity: note.velocity } : {}),
    ...(note.pitch.accidentalSymbol === 'b'
      ? { preferFlats: true }
      : note.pitch.accidentalSymbol === '#'
        ? { preferFlats: false }
        : {}),
  };
}

export function durationToRhythmDivision(durationBeats: number): RhythmDivision {
  if (durationBeats >= 3.5) return 'whole';
  if (durationBeats >= 2.75) return 'dotted-half';
  if (durationBeats >= 1.75) return 'half';
  if (durationBeats >= 1.25) return 'dotted-quarter';
  if (durationBeats >= 0.875) return 'quarter';
  if (durationBeats >= 0.625) return 'dotted-eighth';
  if (durationBeats >= 0.375) return 'eighth';
  return 'sixteenth';
}

export const KEY_SIGNATURE_CATALOG: Readonly<Record<string, KeySignatureDefinition>> = {
  'c-major': {
    id: 'c-major',
    label: 'C Major',
    tonicLetter: 'C',
    tonicAccidental: 'natural',
    mode: 'major',
    sharpsOrFlats: 0,
    preferFlats: false,
    alteredLetters: [],
  },
  'g-major': {
    id: 'g-major',
    label: 'G Major',
    tonicLetter: 'G',
    tonicAccidental: 'natural',
    mode: 'major',
    sharpsOrFlats: 1,
    preferFlats: false,
    alteredLetters: ['F'],
  },
  'f-major': {
    id: 'f-major',
    label: 'F Major',
    tonicLetter: 'F',
    tonicAccidental: 'natural',
    mode: 'major',
    sharpsOrFlats: -1,
    preferFlats: true,
    alteredLetters: ['B'],
  },
  'd-major': {
    id: 'd-major',
    label: 'D Major',
    tonicLetter: 'D',
    tonicAccidental: 'natural',
    mode: 'major',
    sharpsOrFlats: 2,
    preferFlats: false,
    alteredLetters: ['F', 'C'],
  },
  'a-minor': {
    id: 'a-minor',
    label: 'A Minor',
    tonicLetter: 'A',
    tonicAccidental: 'natural',
    mode: 'minor',
    sharpsOrFlats: 0,
    preferFlats: false,
    alteredLetters: [],
  },
};
