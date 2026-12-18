const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Diatonic index within octave (C=0, D=1, E=2, F=3, G=4, A=5, B=6)
const DIATONIC_MAP_SHARP: Array<{ step: number; accidental: '#' | '' }> = [
  { step: 0, accidental: '' },
  { step: 0, accidental: '#' },
  { step: 1, accidental: '' },
  { step: 1, accidental: '#' },
  { step: 2, accidental: '' },
  { step: 3, accidental: '' },
  { step: 3, accidental: '#' },
  { step: 4, accidental: '' },
  { step: 4, accidental: '#' },
  { step: 5, accidental: '' },
  { step: 5, accidental: '#' },
  { step: 6, accidental: '' },
];

const DIATONIC_MAP_FLAT: Array<{ step: number; accidental: 'b' | '' }> = [
  { step: 0, accidental: '' },
  { step: 1, accidental: 'b' },
  { step: 1, accidental: '' },
  { step: 2, accidental: 'b' },
  { step: 2, accidental: '' },
  { step: 3, accidental: '' },
  { step: 4, accidental: 'b' },
  { step: 4, accidental: '' },
  { step: 5, accidental: 'b' },
  { step: 5, accidental: '' },
  { step: 6, accidental: 'b' },
  { step: 6, accidental: '' },
];

export function midiToNoteName(midi: number, preferFlats = false): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = clamped % 12;
  const name = preferFlats ? NOTE_NAMES_FLAT[pc] : NOTE_NAMES_SHARP[pc];
  return `${name}${octave}`;
}

export function noteNameToMidi(name: string): number | null {
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name.trim());
  if (!match) return null;
  const letter = match[1].toUpperCase();
  const acc = match[2];
  const octave = parseInt(match[3], 10);
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let pc = baseMap[letter];
  if (acc === '#') pc += 1;
  if (acc === 'b') pc -= 1;
  return (octave + 1) * 12 + pc;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

/**
 * Returns the diatonic staff position relative to C4 (Middle C = 0).
 * E4 (bottom line of Treble clef) = +2.
 * F4 = +3, G4 = +4, A4 = +5, B4 = +6, C5 = +7, D5 = +8, E5 = +9, F5 = +10.
 * A3 = -2, G3 = -3, F3 = -4, E3 = -5, D3 = -6, C3 = -7, B2 = -8, A2 = -9, G2 = -10.
 */
export function getStaffDiatonicInfo(midi: number, preferFlats = false): {
  diatonicFromC4: number;
  accidental: '#' | 'b' | '';
} {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  const entry = preferFlats ? DIATONIC_MAP_FLAT[pc] : DIATONIC_MAP_SHARP[pc];
  const diatonicFromC4 = (octave - 4) * 7 + entry.step;
  return { diatonicFromC4, accidental: entry.accidental };
}

export function describeIntervalError(playedMidi: number, expectedMidi: number, preferFlats = false): string {
  const diff = playedMidi - expectedMidi;
  const playedName = midiToNoteName(playedMidi, preferFlats);
  const expectedName = midiToNoteName(expectedMidi, preferFlats);
  if (diff === 0) return `Hit ${expectedName}`;
  const direction = diff > 0 ? `+${diff}` : `${diff}`;
  const unit = Math.abs(diff) === 1 ? 'semitone' : 'semitones';
  return `Played ${playedName} · Expected ${expectedName} (${direction} ${unit})`;
}

export function getBeatsPerMeasure(timeSignature: [number, number]): number {
  const [num, den] = timeSignature;
  // Quarter-note beats per measure (e.g. 4/4 -> 4, 3/4 -> 3, 3/8 -> 1.5, 6/8 -> 3)
  return num * (4 / den);
}

/**
 * Case-sensitive QWERTY piano mapping:
 * - Lowercase z-m = C3-B3, a-' = C4-F5
 * - Uppercase Z-M = C4-B4, A-" = C5-F6 (Shift raises +1 octave)
 */
export const QWERTY_TO_MIDI: Readonly<Record<string, number>> = {
  // C3 - B3 (lowercase bottom row)
  z: 48,
  x: 50,
  c: 52,
  v: 53,
  b: 55,
  n: 57,
  m: 59,
  // C4 - F5 (lowercase home + sharps top row)
  a: 60,
  w: 61,
  s: 62,
  e: 63,
  d: 64,
  f: 65,
  t: 66,
  g: 67,
  y: 68,
  h: 69,
  u: 70,
  j: 71,
  k: 72,
  o: 73,
  l: 74,
  p: 75,
  ';': 76,
  "'": 77,
  // C4 - B4 (uppercase bottom row)
  Z: 60,
  X: 62,
  C: 64,
  V: 65,
  B: 67,
  N: 69,
  M: 71,
  // C5 - F6 (uppercase home + sharps top row)
  A: 72,
  W: 73,
  S: 74,
  E: 75,
  D: 76,
  F: 77,
  T: 78,
  G: 79,
  Y: 80,
  H: 81,
  U: 82,
  J: 83,
  K: 84,
  O: 85,
  L: 86,
  P: 87,
  ':': 88,
  '"': 89,
};

export const CODE_TO_BASE_MIDI: Readonly<Record<string, number>> = {
  KeyZ: 48,
  KeyX: 50,
  KeyC: 52,
  KeyV: 53,
  KeyB: 55,
  KeyN: 57,
  KeyM: 59,
  KeyA: 60,
  KeyW: 61,
  KeyS: 62,
  KeyE: 63,
  KeyD: 64,
  KeyF: 65,
  KeyT: 66,
  KeyG: 67,
  KeyY: 68,
  KeyH: 69,
  KeyU: 70,
  KeyJ: 71,
  KeyK: 72,
  KeyO: 73,
  KeyL: 74,
  KeyP: 75,
  Semicolon: 76,
  Quote: 77,
};

export function midiFromKeyboardEvent(e: { code: string; shiftKey: boolean }): number | undefined {
  if (!Object.prototype.hasOwnProperty.call(CODE_TO_BASE_MIDI, e.code)) {
    return undefined;
  }
  const base = CODE_TO_BASE_MIDI[e.code];
  if (base === undefined) return undefined;
  return e.shiftKey ? base + 12 : base;
}

/**
 * Primary display key-cap hints per MIDI pitch (preferring lowercase keys where C3-F5 overlap,
 * and Shift-keys for F#5-F6).
 */
export const MIDI_TO_QWERTY_HINT: Readonly<Record<number, string>> = (() => {
  const hints: Record<number, string> = {};
  for (const [key, midi] of Object.entries(QWERTY_TO_MIDI)) {
    if (hints[midi] === undefined) {
      hints[midi] = key;
    }
  }
  return hints;
})();

export function matchesSearchFields(
  fields: readonly string[],
  rawQuery: string,
  caseSensitive: boolean
): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;
  if (caseSensitive) {
    return fields.some((f) => f.includes(trimmed));
  }
  const lower = trimmed.toLowerCase();
  return fields.some((f) => f.toLowerCase().includes(lower));
}

