import type { InstrumentProfileRef } from './types';

export type InstrumentInputMode = 'midi-keyboard' | 'touch-keyboard' | 'mic-pitch' | 'manual';
export type InstrumentNotationMode = 'grand-staff' | 'treble-staff' | 'bass-staff' | 'alto-staff' | 'tab' | 'lead-sheet';

export interface InstrumentProfile extends InstrumentProfileRef {
  /** Open-string sounding MIDI pitches from lowest to highest string (fretted instruments only). */
  tuningMidi?: readonly number[];
  stringCount?: number;
  keyCount?: number;
  maxFret?: number;
  inputMode: InstrumentInputMode;
  notationModes: readonly InstrumentNotationMode[];
  supportsTab: boolean;
}

export interface TabPosition {
  /** 1-indexed string number (1 = highest pitch string, standard tab convention). */
  stringNumber: number;
  /** 0-indexed fret number (0 = open string). */
  fret: number;
  openMidi: number;
}

export const INSTRUMENT_PROFILES: readonly InstrumentProfile[] = [
  {
    profileId: 'piano-grand-88',
    name: 'Grand Piano (88-key)',
    family: 'keyboard',
    transpositionSemitones: 0,
    midiRange: [21, 108],
    keyCount: 88,
    defaultClefs: ['treble', 'bass'],
    inputMode: 'midi-keyboard',
    notationModes: ['grand-staff', 'treble-staff', 'bass-staff', 'lead-sheet'],
    supportsTab: false,
  },
  {
    profileId: 'keyboard-61',
    name: 'Keyboard (61-key)',
    family: 'keyboard',
    transpositionSemitones: 0,
    midiRange: [36, 96],
    keyCount: 61,
    defaultClefs: ['treble', 'bass'],
    inputMode: 'midi-keyboard',
    notationModes: ['grand-staff', 'treble-staff', 'bass-staff', 'lead-sheet'],
    supportsTab: false,
  },
  {
    profileId: 'guitar-standard-6',
    name: 'Guitar (Standard E)',
    family: 'fretted',
    transpositionSemitones: -12,
    midiRange: [40, 88],
    tuningMidi: [40, 45, 50, 55, 59, 64],
    stringCount: 6,
    maxFret: 24,
    defaultClefs: ['treble'],
    inputMode: 'manual',
    notationModes: ['tab', 'treble-staff', 'lead-sheet'],
    supportsTab: true,
  },
  {
    profileId: 'bass-standard-4',
    name: 'Electric Bass (4-string)',
    family: 'fretted',
    transpositionSemitones: -12,
    midiRange: [28, 67],
    tuningMidi: [28, 33, 38, 43],
    stringCount: 4,
    maxFret: 24,
    defaultClefs: ['bass'],
    inputMode: 'manual',
    notationModes: ['tab', 'bass-staff'],
    supportsTab: true,
  },
  {
    profileId: 'ukulele-standard-4',
    name: 'Ukulele (Standard GCEA)',
    family: 'fretted',
    transpositionSemitones: 0,
    midiRange: [60, 84],
    tuningMidi: [67, 60, 64, 69],
    stringCount: 4,
    maxFret: 15,
    defaultClefs: ['treble'],
    inputMode: 'manual',
    notationModes: ['tab', 'treble-staff', 'lead-sheet'],
    supportsTab: true,
  },
  {
    profileId: 'violin',
    name: 'Violin',
    family: 'strings',
    transpositionSemitones: 0,
    midiRange: [55, 100],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff'],
    supportsTab: false,
  },
  {
    profileId: 'cello',
    name: 'Cello',
    family: 'strings',
    transpositionSemitones: 0,
    midiRange: [36, 79],
    defaultClefs: ['bass', 'tenor'],
    inputMode: 'mic-pitch',
    notationModes: ['bass-staff'],
    supportsTab: false,
  },
  {
    profileId: 'flute',
    name: 'Flute (C)',
    family: 'woodwind',
    transpositionSemitones: 0,
    midiRange: [60, 96],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff'],
    supportsTab: false,
  },
  {
    profileId: 'clarinet-bb',
    name: 'Clarinet (Bb)',
    family: 'woodwind',
    transpositionSemitones: -2,
    midiRange: [50, 94],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff'],
    supportsTab: false,
  },
  {
    profileId: 'trumpet-bb',
    name: 'Trumpet (Bb)',
    family: 'brass',
    transpositionSemitones: -2,
    midiRange: [52, 84],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff'],
    supportsTab: false,
  },
  {
    profileId: 'alto-sax-eb',
    name: 'Alto Saxophone (Eb)',
    family: 'woodwind',
    transpositionSemitones: -9,
    midiRange: [49, 81],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff'],
    supportsTab: false,
  },
  {
    profileId: 'voice-soprano',
    name: 'Voice (Soprano)',
    family: 'voice',
    transpositionSemitones: 0,
    midiRange: [60, 81],
    defaultClefs: ['treble'],
    inputMode: 'mic-pitch',
    notationModes: ['treble-staff', 'lead-sheet'],
    supportsTab: false,
  },
  {
    profileId: 'voice-baritone',
    name: 'Voice (Baritone / Bass)',
    family: 'voice',
    transpositionSemitones: 0,
    midiRange: [40, 64],
    defaultClefs: ['bass'],
    inputMode: 'mic-pitch',
    notationModes: ['bass-staff', 'lead-sheet'],
    supportsTab: false,
  },
];

const PROFILE_BY_ID = new Map<string, InstrumentProfile>(
  INSTRUMENT_PROFILES.map((p) => [p.profileId, p])
);

export function getInstrumentProfile(profileId: string): InstrumentProfile {
  return PROFILE_BY_ID.get(profileId) ?? INSTRUMENT_PROFILES[0];
}

export function writtenToSoundingMidi(writtenMidi: number, profile: InstrumentProfileRef): number {
  return Math.round(writtenMidi) + profile.transpositionSemitones;
}

export function soundingToWrittenMidi(soundingMidi: number, profile: InstrumentProfileRef): number {
  return Math.round(soundingMidi) - profile.transpositionSemitones;
}

export function isMidiInInstrumentRange(soundingMidi: number, profile: InstrumentProfileRef): boolean {
  const rounded = Math.round(soundingMidi);
  return rounded >= profile.midiRange[0] && rounded <= profile.midiRange[1];
}

/**
 * Computes playable string/fret tab positions for a sounding MIDI pitch on
 * fretted instrument profiles only. Returns an empty array for non-tab instruments.
 */
export function getPlayableTabPositions(
  soundingMidi: number,
  profile: InstrumentProfile
): TabPosition[] {
  if (!profile.supportsTab || !profile.tuningMidi || profile.tuningMidi.length === 0) {
    return [];
  }
  const rounded = Math.round(soundingMidi);
  const maxFret = profile.maxFret ?? 20;
  const count = profile.tuningMidi.length;
  const positions: TabPosition[] = [];

  for (let i = 0; i < count; i++) {
    const openMidi = profile.tuningMidi[i];
    const fret = rounded - openMidi;
    if (fret >= 0 && fret <= maxFret) {
      positions.push({
        stringNumber: count - i, // 1 = highest string
        fret,
        openMidi,
      });
    }
  }

  return positions.sort((a, b) => a.fret - b.fret || a.stringNumber - b.stringNumber);
}
