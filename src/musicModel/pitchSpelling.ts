import type { DiatonicStep, PitchSpelling } from './types';

const STEP_TO_SEMITONE: Readonly<Record<DiatonicStep, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const SHARP_SPELLINGS: ReadonlyArray<{ step: DiatonicStep; alter: 0 | 1 }> = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

const FLAT_SPELLINGS: ReadonlyArray<{ step: DiatonicStep; alter: -1 | 0 }> = [
  { step: 'C', alter: 0 },
  { step: 'D', alter: -1 },
  { step: 'D', alter: 0 },
  { step: 'E', alter: -1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'G', alter: -1 },
  { step: 'G', alter: 0 },
  { step: 'A', alter: -1 },
  { step: 'A', alter: 0 },
  { step: 'B', alter: -1 },
  { step: 'B', alter: 0 },
];

/**
 * Computes the canonical sounding MIDI pitch from a semantic `PitchSpelling`.
 * Optional `transpositionSemitones` converts written spelling to sounding pitch.
 */
export function pitchSpellingToMidi(
  spelling: PitchSpelling,
  transpositionSemitones = 0
): number {
  const base = (spelling.octave + 1) * 12 + STEP_TO_SEMITONE[spelling.step] + spelling.alter;
  return base + transpositionSemitones;
}

/**
 * Derives a semantic `PitchSpelling` from a sounding MIDI number using explicit
 * `preferFlats` override when provided, otherwise falling back to key-signature fifths.
 */
export function midiToPitchSpelling(
  midi: number,
  options?: { keyFifths?: number; preferFlats?: boolean }
): PitchSpelling {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = ((clamped % 12) + 12) % 12;
  const useFlats =
    options?.preferFlats !== undefined
      ? options.preferFlats
      : (options?.keyFifths ?? 0) < 0;
  const entry = useFlats ? FLAT_SPELLINGS[pc] : SHARP_SPELLINGS[pc];
  return {
    step: entry.step,
    alter: entry.alter,
    octave,
  };
}

/**
 * Formats a `PitchSpelling` in standard scientific pitch notation (e.g., `C#4`, `Db4`, `Fbb3`).
 */
export function formatPitchSpelling(spelling: PitchSpelling): string {
  const accidental =
    spelling.alter === 2
      ? '##'
      : spelling.alter === 1
        ? '#'
        : spelling.alter === -1
          ? 'b'
          : spelling.alter === -2
            ? 'bb'
            : '';
  return `${spelling.step}${accidental}${spelling.octave}`;
}

/**
 * Checks whether two spellings refer to the exact same sounding MIDI pitch.
 */
export function areEnharmonicallyEquivalent(a: PitchSpelling, b: PitchSpelling): boolean {
  return pitchSpellingToMidi(a) === pitchSpellingToMidi(b);
}

/**
 * Infers whether a key signature label denotes major, minor, modal, or atonal context.
 */
export function inferKeyMode(
  keySignatureLabel: string
): 'major' | 'minor' | 'modal' | 'atonal' {
  const normalized = keySignatureLabel.trim().toLowerCase();
  if (!normalized) return 'major';
  if (normalized.includes('atonal') || normalized.includes('chromatic')) return 'atonal';
  if (
    normalized.includes('dorian') ||
    normalized.includes('phrygian') ||
    normalized.includes('lydian') ||
    normalized.includes('mixolydian') ||
    normalized.includes('locrian') ||
    normalized.includes('mode')
  ) {
    return 'modal';
  }
  if (normalized.includes('minor') || /(?:^|\s)[a-g][#b]?m$/.test(normalized)) {
    return 'minor';
  }
  return 'major';
}
