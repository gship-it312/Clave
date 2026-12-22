import type {
  BassMotionKind,
  StageDChordBassTask,
  StageEHarmonicEvent,
  StageGCreativeTask,
  StageGHarmonizationOption,
} from '../../exerciseTypes';
import {
  HarmonyAccidental,
  TriadInversion,
  TriadQuality,
  buildSeventhChordWrittenPitches,
  buildTriadWrittenPitches,
  formatChordSymbol,
  formatInversionLabel,
  formatSeventhChordQualityLabel,
} from '../../harmonyTheory';
import {
  NoteLetter,
  StaffClef,
  buildPitchSpelling,
} from '../../musicalContracts';
import { getDiatonicScalePitchClasses } from '../sightReadingExerciseGenerator';
import { buildDiatonicPool } from './melodyImitationHelpers';

export interface DiatonicChordSpec {
  degree: string;
  letter: NoteLetter;
  accidental: HarmonyAccidental;
  rootLabel: string;
  quality: Exclude<TriadQuality, 'augmented'>;
}

export const DIATONIC_KEY_CHORDS: Readonly<Record<string, readonly DiatonicChordSpec[]>> = {
  'c-major': [
    { degree: 'I', letter: 'C', accidental: '', rootLabel: 'C', quality: 'major' },
    { degree: 'ii', letter: 'D', accidental: '', rootLabel: 'D', quality: 'minor' },
    { degree: 'iii', letter: 'E', accidental: '', rootLabel: 'E', quality: 'minor' },
    { degree: 'IV', letter: 'F', accidental: '', rootLabel: 'F', quality: 'major' },
    { degree: 'V', letter: 'G', accidental: '', rootLabel: 'G', quality: 'major' },
    { degree: 'vi', letter: 'A', accidental: '', rootLabel: 'A', quality: 'minor' },
    { degree: 'vii°', letter: 'B', accidental: '', rootLabel: 'B', quality: 'diminished' },
  ],
  'g-major': [
    { degree: 'I', letter: 'G', accidental: '', rootLabel: 'G', quality: 'major' },
    { degree: 'ii', letter: 'A', accidental: '', rootLabel: 'A', quality: 'minor' },
    { degree: 'iii', letter: 'B', accidental: '', rootLabel: 'B', quality: 'minor' },
    { degree: 'IV', letter: 'C', accidental: '', rootLabel: 'C', quality: 'major' },
    { degree: 'V', letter: 'D', accidental: '', rootLabel: 'D', quality: 'major' },
    { degree: 'vi', letter: 'E', accidental: '', rootLabel: 'E', quality: 'minor' },
    { degree: 'vii°', letter: 'F', accidental: '#', rootLabel: 'F#', quality: 'diminished' },
  ],
  'f-major': [
    { degree: 'I', letter: 'F', accidental: '', rootLabel: 'F', quality: 'major' },
    { degree: 'ii', letter: 'G', accidental: '', rootLabel: 'G', quality: 'minor' },
    { degree: 'iii', letter: 'A', accidental: '', rootLabel: 'A', quality: 'minor' },
    { degree: 'IV', letter: 'B', accidental: 'b', rootLabel: 'Bb', quality: 'major' },
    { degree: 'V', letter: 'C', accidental: '', rootLabel: 'C', quality: 'major' },
    { degree: 'vi', letter: 'D', accidental: '', rootLabel: 'D', quality: 'minor' },
    { degree: 'vii°', letter: 'E', accidental: '', rootLabel: 'E', quality: 'diminished' },
  ],
};

export function buildStageDTask(params: {
  subFamily: 'chord-quality' | 'bass-motion';
  keyId: string;
  keyLabel: string;
  preferFlats: boolean;
  allowAccidentals: boolean;
  allowInversions: boolean;
  difficulty: number;
  responseFormat: 'multiple-choice' | 'keyboard-construct';
  clef: StaffClef;
  rngPick: <T>(items: readonly T[]) => T;
  rngShuffle: <T>(items: readonly T[]) => T[];
}): {
  stageDTask: StageDChordBassTask;
  representativeMidis: number[];
} {
  const {
    subFamily,
    keyId,
    keyLabel,
    preferFlats,
    allowAccidentals,
    allowInversions,
    difficulty,
    responseFormat,
    clef,
    rngPick,
    rngShuffle,
  } = params;
  const diatonicChords = DIATONIC_KEY_CHORDS[keyId] ?? DIATONIC_KEY_CHORDS['c-major'];

  if (subFamily === 'chord-quality') {
    const useSeventh = difficulty >= 7 && allowAccidentals;
    if (useSeventh) {
      const seventhSpecs: Array<{
        chordSpec: DiatonicChordSpec;
        quality: 'maj7' | 'dom7' | 'm7';
      }> = [
        { chordSpec: diatonicChords[0], quality: 'maj7' },
        { chordSpec: diatonicChords[4], quality: 'dom7' },
        { chordSpec: diatonicChords[1], quality: 'm7' },
      ];
      const chosen = rngPick(seventhSpecs);
      const built = buildSeventhChordWrittenPitches({
        rootLetter: chosen.chordSpec.letter,
        rootAccidental: chosen.chordSpec.accidental,
        quality: chosen.quality,
        inversion: 0,
        rootOctave: clef === 'bass' ? 3 : 4,
        clef,
      })!;
      const chordMidis = built.notes.map((n) => n.midi);
      const chordNoteNames = built.notes.map((n) => n.noteName);
      const options = rngShuffle([
        { id: 'q-maj7', label: formatSeventhChordQualityLabel('maj7'), chordQuality: 'maj7' as const },
        { id: 'q-dom7', label: formatSeventhChordQualityLabel('dom7'), chordQuality: 'dom7' as const },
        { id: 'q-m7', label: formatSeventhChordQualityLabel('m7'), chordQuality: 'm7' as const },
        { id: 'q-major', label: 'Major Triad', chordQuality: 'major' as const },
      ]);
      const expectedOptionId = `q-${chosen.quality}`;
      return {
        stageDTask: {
          subFamily: 'chord-quality',
          responseFormat,
          rootLabel: chosen.chordSpec.rootLabel,
          chordQuality: chosen.quality,
          inversion: 0,
          inversionsTested: false,
          chordMidis,
          chordNoteNames,
          options,
          expectedOptionId,
        },
        representativeMidis: chordMidis,
      };
    }

    const chordPool = diatonicChords.filter((c) => c.quality === 'major' || c.quality === 'minor' || c.quality === 'diminished');
    const allowAug = allowAccidentals && difficulty >= 5;
    const pickedTriad = rngPick(chordPool);
    const chosenQuality: TriadQuality =
      allowAug && difficulty >= 6 && pickedTriad.degree === 'I' && rngPick([true, false])
        ? 'augmented'
        : pickedTriad.quality;
    const inversion: TriadInversion = allowInversions ? rngPick([0, 1, 2] as const) : 0;
    const built = buildTriadWrittenPitches({
      rootLetter: pickedTriad.letter,
      rootAccidental: pickedTriad.accidental,
      quality: chosenQuality,
      inversion,
      rootOctave: clef === 'bass' ? 3 : 4,
      clef,
    })!;
    const chordMidis = built.notes.map((n) => n.midi);
    const chordNoteNames = built.notes.map((n) => n.noteName);
    const rawOptions: StageDChordBassTask['options'] = [
      {
        id: 'q-major',
        label: allowInversions ? `Major (${formatInversionLabel(inversion)})` : 'Major Triad',
        detail: 'Bright 4 + 3 semitone triad',
        chordQuality: 'major',
        ...(allowInversions ? { inversion } : {}),
      },
      {
        id: 'q-minor',
        label: allowInversions ? `Minor (${formatInversionLabel(inversion)})` : 'Minor Triad',
        detail: 'Darker 3 + 4 semitone triad',
        chordQuality: 'minor',
        ...(allowInversions ? { inversion } : {}),
      },
      {
        id: 'q-diminished',
        label: 'Diminished Triad',
        detail: 'Tense 3 + 3 semitone tritone triad',
        chordQuality: 'diminished',
      },
      ...(allowAug
        ? [
            {
              id: 'q-augmented',
              label: 'Augmented Triad',
              detail: 'Symmetric 4 + 4 semitone triad',
              chordQuality: 'augmented' as const,
            },
          ]
        : []),
    ];
    return {
      stageDTask: {
        subFamily: 'chord-quality',
        responseFormat,
        rootLabel: pickedTriad.rootLabel,
        chordQuality: chosenQuality,
        inversion,
        inversionsTested: allowInversions,
        chordMidis,
        chordNoteNames,
        options: rngShuffle(rawOptions),
        expectedOptionId: `q-${chosenQuality}`,
      },
      representativeMidis: chordMidis,
    };
  }

  // Sub-family 2: Bass-motion recognition
  const scalePool = buildDiatonicPool(keyId, 48, 60);
  const tonicIdx = 0;
  const stepUpIdx = Math.min(scalePool.length - 1, 1);
  const thirdIdx = Math.min(scalePool.length - 1, 2);
  const fourthIdx = Math.min(scalePool.length - 1, 3);
  const fifthIdx = Math.min(scalePool.length - 1, 4);

  const bassTemplates: Array<{
    kind: BassMotionKind;
    label: string;
    detail: string;
    midis: number[];
    direction: 'same' | 'ascending' | 'descending';
    relation: string;
  }> = [
    {
      kind: 'same-root',
      label: 'Same Root Pedal',
      detail: 'Bass repeats the same root tone',
      midis: [scalePool[tonicIdx], scalePool[tonicIdx], scalePool[tonicIdx]],
      direction: 'same',
      relation: `Repeated pedal on ${buildPitchSpelling(scalePool[tonicIdx], preferFlats).formattedName}`,
    },
    {
      kind: 'step-up',
      label: 'Stepwise Ascending Bass',
      detail: 'Bass moves up by diatonic step',
      midis: [scalePool[tonicIdx], scalePool[stepUpIdx], scalePool[thirdIdx]],
      direction: 'ascending',
      relation: `Stepwise rise in ${keyLabel}`,
    },
    {
      kind: 'step-down',
      label: 'Stepwise Descending Bass',
      detail: 'Bass walks down by step',
      midis: [scalePool[thirdIdx], scalePool[stepUpIdx], scalePool[tonicIdx]],
      direction: 'descending',
      relation: `Stepwise descent to tonic in ${keyLabel}`,
    },
    {
      kind: 'skip-up',
      label: 'Ascending Skip (4th / 5th)',
      detail: 'Bass leaps upward to a harmonic root',
      midis: [scalePool[tonicIdx], scalePool[fifthIdx]],
      direction: 'ascending',
      relation: `I → V ascending bass leap in ${keyLabel}`,
    },
    {
      kind: 'functional-cadence',
      label: 'Functional IV – V – I Bass Cadence',
      detail: 'Step up from IV to V then resolve to tonic I',
      midis: [scalePool[fourthIdx], scalePool[fifthIdx], scalePool[tonicIdx]],
      direction: 'descending',
      relation: `IV → V → I bass cadence in ${keyLabel}`,
    },
  ];

  const chosenBass = rngPick(bassTemplates);
  const bassIntervalSemitones = chosenBass.midis[chosenBass.midis.length - 1] - chosenBass.midis[0];
  const bassOptions = rngShuffle(
    bassTemplates.slice(0, 4).some((t) => t.kind === chosenBass.kind)
      ? bassTemplates.slice(0, 4)
      : [chosenBass, ...bassTemplates.slice(0, 3)]
  ).map((t) => ({
    id: `bass-${t.kind}`,
    label: t.label,
    detail: t.detail,
    bassMotionKind: t.kind,
  }));

  return {
    stageDTask: {
      subFamily: 'bass-motion',
      responseFormat,
      inversionsTested: false,
      bassFromMidi: chosenBass.midis[0],
      bassToMidi: chosenBass.midis[chosenBass.midis.length - 1],
      bassSequenceMidis: chosenBass.midis,
      bassMotionKind: chosenBass.kind,
      bassIntervalSemitones,
      bassDirection: chosenBass.direction,
      progressionRelationLabel: chosenBass.relation,
      options: bassOptions,
      expectedOptionId: `bass-${chosenBass.kind}`,
    },
    representativeMidis: chosenBass.midis,
  };
}

export function buildStageEHarmonicProgression(params: {
  keyId: string;
  preferFlats: boolean;
  beatsPerMeasure: number;
  rngPick: <T>(items: readonly T[]) => T;
}): {
  harmonicEvents: StageEHarmonicEvent[];
  candidateRoots: string[];
  candidateQualities: Array<'major' | 'minor' | 'diminished'>;
  candidateRomanNumerals: string[];
} {
  const { keyId, preferFlats, beatsPerMeasure, rngPick } = params;
  const chords = DIATONIC_KEY_CHORDS[keyId] ?? DIATONIC_KEY_CHORDS['c-major'];
  const byDeg = new Map(chords.map((c) => [c.degree, c]));

  const formulas: Array<readonly string[]> = [
    ['I', 'IV', 'V', 'I'],
    ['I', 'ii', 'V', 'I'],
    ['I', 'vi', 'IV', 'V'],
  ];
  const formula = rngPick(formulas);
  const harmonicEvents: StageEHarmonicEvent[] = [];

  formula.forEach((deg, idx) => {
    const spec = byDeg.get(deg) ?? chords[0];
    const built = buildTriadWrittenPitches({
      rootLetter: spec.letter,
      rootAccidental: spec.accidental,
      quality: spec.quality,
      inversion: 0,
      rootOctave: 3,
      clef: 'bass',
    })!;
    const chordMidis = built.notes.map((n) => n.midi);
    const bassMidi = chordMidis[0];
    harmonicEvents.push({
      eventIndex: idx,
      startBeat: idx * beatsPerMeasure,
      durationBeats: beatsPerMeasure,
      bassMidi,
      bassNoteName: buildPitchSpelling(bassMidi, preferFlats).formattedName,
      rootLabel: spec.rootLabel,
      quality: spec.quality,
      romanNumeral: spec.degree,
      chordMidis,
    });
  });

  return {
    harmonicEvents,
    candidateRoots: chords.slice(0, 6).map((c) => c.rootLabel),
    candidateQualities: ['major', 'minor', 'diminished'],
    candidateRomanNumerals: ['I', 'ii', 'iii', 'IV', 'V', 'vi'],
  };
}

export function buildStageGCreativePayload(params: {
  subFamily: 'harmonize-by-ear' | 'improvise-by-ear';
  keyId: string;
  keyLabel: string;
  preferFlats: boolean;
  beatsPerMeasure: number;
  rngPick: <T>(items: readonly T[]) => T;
}): {
  stageGCreative: StageGCreativeTask;
  promptMelodyMidis: number[];
} {
  const { subFamily, keyId, keyLabel, preferFlats, beatsPerMeasure, rngPick } = params;
  const chords = DIATONIC_KEY_CHORDS[keyId] ?? DIATONIC_KEY_CHORDS['c-major'];
  const byDeg = new Map(chords.map((c) => [c.degree, c]));
  const scalePcs = Array.from(getDiatonicScalePitchClasses(keyId));
  const tonicPc = scalePcs[0] ?? 0;

  const makeChordBar = (degree: string, measureIndex: number) => {
    const spec = byDeg.get(degree) ?? chords[0];
    const built = buildTriadWrittenPitches({
      rootLetter: spec.letter,
      rootAccidental: spec.accidental,
      quality: spec.quality,
      inversion: 0,
      rootOctave: 3,
      clef: 'bass',
    })!;
    const chordMidis = built.notes.map((n) => n.midi);
    return {
      measureIndex,
      romanNumeral: spec.degree,
      chordSymbol: formatChordSymbol(spec.rootLabel, spec.quality, 0, spec.rootLabel),
      bassMidi: chordMidis[0],
      chordMidis,
      chordPitchClasses: chordMidis.map((m) => ((m % 12) + 12) % 12),
      startBeat: measureIndex * beatsPerMeasure,
      durationBeats: beatsPerMeasure,
    };
  };

  // Build a 4-bar prompt melody whose bar notes fit BOTH I-IV-V-I and I-ii-V-I (e.g. tonic -> 4th -> 5th -> tonic)
  const tonicPool = buildDiatonicPool(keyId, 60, 74);
  const tonicMidi = tonicPool.find((m) => ((m % 12) + 12) % 12 === tonicPc) ?? tonicPool[0];
  const scaleFromTonic = tonicPool.filter((m) => m >= tonicMidi);
  const deg1 = scaleFromTonic[0] ?? tonicMidi;
  const deg3 = scaleFromTonic[2] ?? deg1 + 4;
  const deg4 = scaleFromTonic[3] ?? deg1 + 5;
  const deg5 = scaleFromTonic[4] ?? deg1 + 7;
  const deg2 = scaleFromTonic[1] ?? deg1 + 2;

  const promptMelodyMidis = [deg1, deg3, deg4, deg2, deg5, deg3, deg2, deg1];
  const promptMelodyBeats = promptMelodyMidis.map((_, i) => i * 2);

  const backingProgression = rngPick([
    ['I', 'IV', 'V', 'I'],
    ['I', 'ii', 'V', 'I'],
  ] as const);
  const backingChords = backingProgression.map((deg, idx) => makeChordBar(deg, idx));

  const buildHarmOption = (
    id: string,
    romanNumerals: [string, string, string, string],
    isValid: boolean,
    rationale: string
  ): StageGHarmonizationOption => {
    const bars = romanNumerals.map((deg, idx) => makeChordBar(deg, idx));
    return {
      id,
      label: romanNumerals.join(' – '),
      romanNumerals,
      chordSymbols: bars.map((b) => b.chordSymbol),
      chordPitchClassSets: bars.map((b) => b.chordPitchClasses),
      isValid,
      rationale,
    };
  };

  const harmonizationOptions: StageGHarmonizationOption[] = [
    buildHarmOption(
      'harm-authentic-plagal',
      ['I', 'IV', 'V', 'I'],
      true,
      `Primary I–IV–V–I progression supports the melody's 4th scale degree and dominant-to-tonic cadence in ${keyLabel}.`
    ),
    buildHarmOption(
      'harm-predominant-ii',
      ['I', 'ii', 'V', 'I'],
      true,
      `Valid I–ii–V–I alternative: bar 2 shares F/A (degrees 4 & 6) with ii while strengthening the V–I cadence.`
    ),
    buildHarmOption(
      'harm-clash-vii',
      ['IV', 'V', 'iii', 'ii'],
      false,
      `Clashes with tonic framing in bars 1 and 4 and leaves the final bar unresolved.`
    ),
    buildHarmOption(
      'harm-clash-inverted',
      ['V', 'I', 'ii', 'IV'],
      false,
      `Places dominant harmony over the tonic opening and fails to resolve onto I at bar 4.`
    ),
  ];

  const validHarmonizationProgressionIds = harmonizationOptions
    .filter((o) => o.isValid)
    .map((o) => o.id);

  return {
    stageGCreative: {
      subFamily,
      keyId,
      keyLabel,
      tonicPitchClass: tonicPc,
      allowedScalePitchClasses: scalePcs,
      promptMelodyMidis,
      promptMelodyBeats,
      backingChords,
      ...(subFamily === 'harmonize-by-ear'
        ? { harmonizationOptions, validHarmonizationProgressionIds }
        : {
            improvisationConstraints: {
              minNotes: 4,
              maxNotes: 16,
              minDistinctPitchClasses: 3,
              minScaleMembershipRatio: 0.85,
              minChordToneRatio: 0.45,
              requiredEndPitchClasses: [tonicPc, (tonicPc + 7) % 12],
              maxConsecutiveLeapSemitones: 12,
              optionalStylisticSuggestions: [
                `Outline ${backingChords.map((b) => b.chordSymbol).join(' – ')} chord tones on bar downbeats`,
                `Balance stepwise motion with one expressive chord leap before resolving to ${buildPitchSpelling(tonicMidi, preferFlats).formattedName}`,
              ],
            },
          }),
    },
    promptMelodyMidis,
  };
}
