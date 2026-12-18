import { NoteEvent, Piece } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  AuralEvidenceChannel,
  AuralStageId,
  AuralTaskMode,
  BassMotionKind,
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  ExpectedAuralResponseStructure,
  GeneratedExercise,
  MelodyImitationAnswerPayload,
  MelodyImitationChoiceOption,
  MelodyImitationMode,
  MelodyImitationNoteItem,
  StageAContourTask,
  StageCIntervalTonalTask,
  StageDChordBassTask,
  StageEDictationTask,
  StageEHarmonicEvent,
  StageGCreativeTask,
  StageGHarmonizationOption,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  KEY_SIGNATURE_CATALOG,
  NoteLetter,
  StaffClef,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import {
  HarmonyAccidental,
  TriadInversion,
  TriadQuality,
  buildSeventhChordWrittenPitches,
  buildTriadWrittenPitches,
  formatChordSymbol,
  formatInversionLabel,
  formatSeventhChordQualityLabel,
} from '../harmonyTheory';
import { createSeededRng } from '../seededRandom';
import { getDiatonicScalePitchClasses } from './sightReadingExerciseGenerator';

export const MELODY_IMITATION_GENERATOR_ID = 'melody-imitation-v1';
export const MELODY_IMITATION_GENERATOR_VERSION = 1;

const STAGE_LABELS: Readonly<Record<number, string>> = {
  1: 'Stage 1: 2–3 Note Core Recall',
  2: 'Stage 2: 5-Finger Pitch Set',
  3: 'Stage 3: Extended Phrase & Recall Pause',
  4: 'Stage 4: Rhythmic Contour Recall',
  5: 'Stage 5: Musical Phrase & Memory Delay',
};

const AURAL_STAGE_LABELS: Readonly<Record<AuralStageId, string>> = {
  A: 'Stage A: Pitch, Register & Melodic Contour',
  B: 'Stage B: Echo & Short-Term Memory',
  C: 'Stage C: Intervals & Tonal Center',
  D: 'Stage D: Chord Quality & Bass Movement',
  E: 'Stage E: Melodic & Harmonic Dictation',
  F: 'Stage F: Pick Out Unfamiliar Music',
  G: 'Stage G: Harmonize & Improvise by Ear',
};

export function parseAuralStage(val?: string | number): AuralStageId | undefined {
  if (val === undefined || val === null) return undefined;
  const s = String(val).trim().toUpperCase();
  if (s === 'A' || s === 'B' || s === 'C' || s === 'D' || s === 'E' || s === 'F' || s === 'G') {
    return s as AuralStageId;
  }
  return undefined;
}

function resolveAuralStage(
  difficulty: number,
  exerciseType: string,
  explicit?: AuralStageId
): AuralStageId {
  if (explicit) return explicit;
  if (difficulty <= 1) return exerciseType === 'sound-to-note' ? 'A' : 'B';
  if (difficulty === 2) return 'B';
  if (difficulty === 3) return exerciseType === 'sound-to-note' ? 'C' : 'B';
  if (difficulty === 4) return exerciseType === 'sound-to-note' ? 'D' : 'E';
  if (difficulty === 5) return exerciseType === 'sound-to-note' ? 'E' : 'F';
  if (difficulty === 6) return 'F';
  return 'G';
}

function resolveInternalStageForAural(auralStage: AuralStageId): number {
  switch (auralStage) {
    case 'A':
      return 1;
    case 'B':
      return 2;
    case 'C':
    case 'D':
      return 3;
    case 'E':
      return 4;
    case 'F':
    case 'G':
      return 5;
  }
}

function resolveAuralTaskMode(
  auralStage: AuralStageId,
  config: ExerciseGeneratorConfig
): AuralTaskMode {
  const requested = config.constraints.auralTaskMode;
  switch (auralStage) {
    case 'A':
      return 'pitch-register-contour';
    case 'B':
      return 'echo-memory';
    case 'C':
      return 'interval-tonal-center';
    case 'D':
      if (requested === 'chord-quality-recognition' || requested === 'bass-motion-recognition') {
        return requested;
      }
      return config.seed % 2 === 0 ? 'chord-quality-recognition' : 'bass-motion-recognition';
    case 'E':
      if (requested === 'melodic-dictation' || requested === 'harmonic-dictation') {
        return requested;
      }
      if (config.exerciseType === 'melody-imitation') {
        return 'melodic-dictation';
      }
      return config.seed % 2 === 0 ? 'melodic-dictation' : 'harmonic-dictation';
    case 'F':
      return 'unfamiliar-ear-pickup';
    case 'G':
      if (requested === 'harmonize-by-ear' || requested === 'improvise-by-ear') {
        return requested;
      }
      // Keep default melody-imitation Stage G backwards-compatible with improvisational continuation tests
      if (config.exerciseType === 'melody-imitation') {
        return 'improvise-by-ear';
      }
      return config.seed % 2 === 0 ? 'improvise-by-ear' : 'harmonize-by-ear';
  }
}

interface DiatonicChordSpec {
  degree: string;
  letter: NoteLetter;
  accidental: HarmonyAccidental;
  rootLabel: string;
  quality: Exclude<TriadQuality, 'augmented'>;
}

const DIATONIC_KEY_CHORDS: Readonly<Record<string, readonly DiatonicChordSpec[]>> = {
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

function buildStageDTask(params: {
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

function buildStageEHarmonicProgression(params: {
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

function buildStageGCreativePayload(params: {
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

const DEFAULT_CONSTRAINTS: ExerciseConstraints = {
  clef: 'treble',
  minMidi: 60, // C4
  maxMidi: 72, // C5
  allowAccidentals: false,
  allowLedgerLines: true,
  tempoBpm: 76,
  timeSignature: [4, 4],
  bars: 2,
  hand: 'right',
  hintAvailable: true,
};

function resolveStage(difficulty: number): number {
  if (difficulty <= 1) return 1;
  if (difficulty === 2) return 2;
  if (difficulty === 3) return 3;
  if (difficulty === 4) return 4;
  return 5;
}

function resolveKeyId(
  config: ExerciseGeneratorConfig,
  stage: number,
  rngPick: <T>(items: readonly T[]) => T
): string {
  const { allowAccidentals, sharpsOrFlats, scaleKeyId } = config.constraints;
  if (!allowAccidentals) return 'c-major';
  if (scaleKeyId && KEY_SIGNATURE_CATALOG[scaleKeyId]) return scaleKeyId;
  if (sharpsOrFlats === 1) return 'g-major';
  if (sharpsOrFlats === -1) return 'f-major';
  if (stage >= 5) return rngPick(['c-major', 'g-major', 'f-major']);
  return 'c-major';
}

function buildDiatonicPool(keyId: string, minMidi: number, maxMidi: number): number[] {
  const pcs = getDiatonicScalePitchClasses(keyId);
  const pool: number[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (pcs.has(pc)) {
      pool.push(m);
    }
  }
  return pool;
}

export function describeMelodicContour(
  midis: readonly number[],
  preferFlats: boolean
): string {
  if (midis.length === 0) return '';
  if (midis.length === 1) return `single note ${buildPitchSpelling(midis[0], preferFlats).formattedName}`;

  const segments: string[] = [];
  for (let i = 1; i < midis.length; i++) {
    const diff = midis[i] - midis[i - 1];
    if (diff === 0) segments.push('repeat');
    else if (diff > 0 && diff <= 2) segments.push('step up');
    else if (diff > 2) segments.push('skip up');
    else if (diff < 0 && diff >= -2) segments.push('step down');
    else segments.push('skip down');
  }

  // Collapse immediate identical consecutive motions for crisp readability
  const compact: string[] = [];
  for (const seg of segments) {
    if (compact[compact.length - 1] !== seg) {
      compact.push(seg);
    }
  }

  const startName = buildPitchSpelling(midis[0], preferFlats).formattedName;
  return `Starts on ${startName}: ${compact.slice(0, 3).join(' → ')}`;
}

function buildRhythmDurationsForPhrase(params: {
  noteCount: number;
  hasRhythmVariation: boolean;
  beatsPerMeasure: number;
  rngPick: <T>(items: readonly T[]) => T;
}): number[] {
  const { noteCount, hasRhythmVariation, beatsPerMeasure, rngPick } = params;
  if (!hasRhythmVariation) {
    return Array.from({ length: noteCount }, () => 1);
  }

  // Build simple rhythmic patterns (quarters, paired eighths, final half) that respect bar boundaries
  const candidatePatterns: Record<number, number[][]> = {
    4: [
      [1, 1, 0.5, 1.5],
      [1, 0.5, 0.5, 2],
      [2, 1, 0.5, 0.5],
      [1, 1, 1, 2],
    ],
    5: [
      [1, 0.5, 0.5, 1, 1],
      [0.5, 0.5, 1, 1, 2],
      [1, 1, 0.5, 0.5, 1],
    ],
    6: [
      [1, 0.5, 0.5, 1, 1, 2],
      [0.5, 0.5, 1, 1, 1, 2],
      [1, 1, 0.5, 0.5, 1, 1],
    ],
  };

  const options = candidatePatterns[noteCount];
  if (!options) {
    return Array.from({ length: noteCount }, (_, idx) => (idx === noteCount - 1 ? 2 : 1));
  }

  // Filter out any duration that would cross a barline cleanly
  const safe = options.filter((pattern) => {
    let beat = 0;
    for (const d of pattern) {
      const startBar = Math.floor((beat + 1e-6) / beatsPerMeasure);
      const endBar = Math.floor((beat + d - 1e-6) / beatsPerMeasure);
      if (endBar > startBar) return false;
      beat = Math.round((beat + d) * 1000) / 1000;
    }
    return true;
  });

  if (safe.length > 0) return [...rngPick(safe)];
  return Array.from({ length: noteCount }, () => 1);
}

function buildNotationChoices(params: {
  targetMidis: readonly number[];
  stagePool: readonly number[];
  preferFlats: boolean;
  rngShuffle: <T>(items: readonly T[]) => T[];
}): { choices: MelodyImitationChoiceOption[]; expectedChoiceId: string } {
  const { targetMidis, stagePool, preferFlats, rngShuffle } = params;
  const serialize = (arr: readonly number[]) => arr.join(',');
  const usedKeys = new Set<string>([serialize(targetMidis)]);

  const formatLabel = (arr: readonly number[]) =>
    arr.map((m) => buildPitchSpelling(m, preferFlats).formattedName).join(' – ');

  const rawOptions: MelodyImitationChoiceOption[] = [
    {
      id: 'phrase-target',
      label: formatLabel(targetMidis),
      contourSummary: describeMelodicContour(targetMidis, preferFlats),
      midis: [...targetMidis],
      distractorKind: 'correct',
    },
  ];

  // 1. Order-swap distractor (exact same pitches, reordered)
  for (let i = 0; i < targetMidis.length - 1; i++) {
    if (targetMidis[i] !== targetMidis[i + 1]) {
      const swapped = [...targetMidis];
      const tmp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = tmp;
      const key = serialize(swapped);
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        rawOptions.push({
          id: 'phrase-order',
          label: formatLabel(swapped),
          contourSummary: describeMelodicContour(swapped, preferFlats),
          midis: swapped,
          distractorKind: 'wrong-order',
        });
        break;
      }
    }
  }

  // 2. Inverted-contour distractor (keeps starting pitch, flips subsequent steps)
  if (targetMidis.length >= 2) {
    const inverted = [targetMidis[0]];
    for (let i = 1; i < targetMidis.length; i++) {
      const prevTargetIdx = stagePool.indexOf(targetMidis[i - 1]);
      const curTargetIdx = stagePool.indexOf(targetMidis[i]);
      const curInvIdx = stagePool.indexOf(inverted[i - 1]);
      if (prevTargetIdx >= 0 && curTargetIdx >= 0 && curInvIdx >= 0) {
        const stepDelta = curTargetIdx - prevTargetIdx;
        const nextIdx = Math.max(0, Math.min(stagePool.length - 1, curInvIdx - stepDelta));
        inverted.push(stagePool[nextIdx]);
      } else {
        inverted.push(targetMidis[i]);
      }
    }
    const key = serialize(inverted);
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      rawOptions.push({
        id: 'phrase-contour',
        label: formatLabel(inverted),
        contourSummary: describeMelodicContour(inverted, preferFlats),
        midis: inverted,
        distractorKind: 'wrong-contour',
      });
    }
  }

  // 3. Single-pitch altered distractor(s) until 4 unique options exist
  let fallbackCounter = 0;
  for (let pos = targetMidis.length - 1; pos >= 1 && rawOptions.length < 4; pos--) {
    const curIdx = stagePool.indexOf(targetMidis[pos]);
    for (const delta of [1, -1, 2, -2]) {
      if (rawOptions.length >= 4) break;
      const nextIdx = curIdx + delta;
      if (nextIdx >= 0 && nextIdx < stagePool.length) {
        const altered = [...targetMidis];
        altered[pos] = stagePool[nextIdx];
        const key = serialize(altered);
        if (!usedKeys.has(key)) {
          usedKeys.add(key);
          fallbackCounter++;
          rawOptions.push({
            id: `phrase-pitch-${fallbackCounter}`,
            label: formatLabel(altered),
            contourSummary: describeMelodicContour(altered, preferFlats),
            midis: altered,
            distractorKind: 'wrong-pitch',
          });
        }
      }
    }
  }

  // Extra safety fallback if pool was minimal
  for (let i = 0; i < stagePool.length && rawOptions.length < 4; i++) {
    const alt = [...targetMidis];
    alt[alt.length - 1] = stagePool[i];
    const key = serialize(alt);
    if (!usedKeys.has(key)) {
      usedKeys.add(key);
      fallbackCounter++;
      rawOptions.push({
        id: `phrase-alt-${fallbackCounter}`,
        label: formatLabel(alt),
        contourSummary: describeMelodicContour(alt, preferFlats),
        midis: alt,
        distractorKind: 'wrong-pitch',
      });
    }
  }

  return {
    choices: rngShuffle(rawOptions),
    expectedChoiceId: 'phrase-target',
  };
}

export function validateMelodyImitationConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { hand, minMidi, maxMidi, clef, tempoBpm } = config.constraints;

  if (hand === 'both') {
    errors.push('Melody imitation generator expects a single-hand ("right" or "left") phrase.');
  }
  if (clef === 'grand') {
    errors.push('Melody imitation generator requires a single-staff clef ("treble" or "bass").');
  }
  if (!Number.isFinite(tempoBpm) || tempoBpm < 40 || tempoBpm > 180) {
    errors.push(`Melody imitation tempoBpm (${tempoBpm}) must be between 40 and 180.`);
  }

  const keyId =
    config.constraints.allowAccidentals && config.constraints.sharpsOrFlats === 1
      ? 'g-major'
      : config.constraints.allowAccidentals && config.constraints.sharpsOrFlats === -1
        ? 'f-major'
        : 'c-major';
  const pool = buildDiatonicPool(keyId, minMidi, maxMidi);
  if (pool.length < 3) {
    errors.push(
      `Melody imitation requires at least 3 diatonic scale pitches inside [${minMidi}, ${maxMidi}] (found ${pool.length}).`
    );
  }

  return { valid: errors.length === 0, errors };
}

export const melodyImitationGenerator: ExerciseGeneratorDefinition = {
  generatorId: MELODY_IMITATION_GENERATOR_ID,
  generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
  supportedTypes: ['melody-imitation', 'sound-to-note'],
  defaultConstraints: DEFAULT_CONSTRAINTS,
  validateConfig: validateMelodyImitationConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const validation = validateMelodyImitationConfig(config);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const rng = createSeededRng(config.seed);
    const explicitPedagogicalAural = parseAuralStage(config.constraints.pedagogicalStage);
    const explicitAuralConstraint = parseAuralStage(config.constraints.auralStage);
    const auralStage = resolveAuralStage(
      config.difficulty,
      config.exerciseType,
      explicitPedagogicalAural ?? explicitAuralConstraint
    );
    const stage =
      explicitPedagogicalAural !== undefined
        ? resolveInternalStageForAural(explicitPedagogicalAural)
        : resolveStage(config.difficulty);
    const keyId = resolveKeyId(config, stage, rng.pick);
    const keyMeta = KEY_SIGNATURE_CATALOG[keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];

    const hand: 'right' | 'left' = config.constraints.hand === 'left' ? 'left' : 'right';
    const clef: StaffClef =
      config.constraints.clef === 'bass' || hand === 'left' ? 'bass' : 'treble';

    const fullPool = buildDiatonicPool(
      keyId,
      config.constraints.minMidi,
      config.constraints.maxMidi
    );

    // Restrict pitch pool strictly per stage
    const stagePool =
      stage === 1
        ? fullPool.slice(0, Math.min(3, fullPool.length)) // 3-note tight subset (e.g. C4-D4-E4)
        : stage <= 3
          ? fullPool.slice(0, Math.min(5, fullPool.length)) // 5-finger set (e.g. C4-G4)
          : fullPool.slice(0, Math.min(6, fullPool.length));

    const noteCount =
      stage === 1
        ? rng.pick([2, 3])
        : stage === 2
          ? rng.pick([3, 4])
          : stage === 3
            ? rng.pick([4, 5])
            : stage === 4
              ? rng.pick([4, 5])
              : rng.pick([5, 6]);

    const hasRhythmVariation = stage >= 4;
    const memoryDelayMs =
      stage <= 2 ? 0 : stage === 3 ? 400 : stage === 4 ? 700 : 1100;

    const maxScaleSteps = stage <= 1 ? 1 : 2; // Stepwise at Stage 1, up to 3rds in Stages 2..5
    const timeSignature: [number, number] = [...config.constraints.timeSignature] as [number, number];
    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);

    const durations = buildRhythmDurationsForPhrase({
      noteCount,
      hasRhythmVariation,
      beatsPerMeasure,
      rngPick: rng.pick,
    });

    // Generate deterministic melodic sequence with >= 2 distinct pitches so order errors are testable
    const startIdx =
      stage === 1
        ? 0
        : rng.pick([0, Math.min(stagePool.length - 1, 2)]);
    let curIdx = startIdx;
    const midis: number[] = [stagePool[curIdx]];

    for (let i = 1; i < noteCount; i++) {
      const candidates: number[] = [];
      for (let idx = 0; idx < stagePool.length; idx++) {
        if (Math.abs(idx - curIdx) <= maxScaleSteps) {
          if (midis.length === 1 && idx === curIdx) continue; // Ensure >= 2 distinct pitches
          candidates.push(idx);
        }
      }
      const nonRepeat = candidates.filter((idx) => idx !== curIdx);
      const nextIdx =
        nonRepeat.length > 0 && rng.chance(0.8)
          ? rng.pick(nonRepeat)
          : candidates.length > 0
            ? rng.pick(candidates)
            : curIdx;
      curIdx = nextIdx;
      midis.push(stagePool[curIdx]);
    }

    // Safety guarantee: ensure phrase has at least 2 distinct pitches
    if (new Set(midis).size < 2 && stagePool.length >= 2) {
      const altIdx = startIdx === 0 ? 1 : 0;
      midis[midis.length - 1] = stagePool[altIdx];
    }

    const tempoBpm = config.constraints.tempoBpm;
    const msPerBeat = 60000 / tempoBpm;

    const notes: MelodyImitationNoteItem[] = [];
    const expectedNotes: NoteEvent[] = [];
    let cursorBeat = 0;

    for (let i = 0; i < midis.length; i++) {
      const midi = midis[i];
      const dur = durations[i];
      const spelling = buildPitchSpelling(midi, keyMeta.preferFlats);
      const staff = buildStaffPositionInfo(midi, clef, keyMeta.preferFlats);
      const poolIdx = Math.max(0, stagePool.indexOf(midi));
      const finger = (
        hand === 'right'
          ? Math.max(1, Math.min(5, poolIdx + 1))
          : Math.max(1, Math.min(5, 5 - poolIdx))
      ) as 1 | 2 | 3 | 4 | 5;

      const quantizedBeat = Math.round(cursorBeat * 1000) / 1000;
      const onsetMs = Math.round(quantizedBeat * msPerBeat);
      const durationMs = Math.round(dur * msPerBeat);

      notes.push({
        index: i,
        midi,
        noteName: spelling.formattedName,
        letter: spelling.letter,
        accidental: spelling.accidentalSymbol,
        octave: spelling.octave,
        clef,
        hand,
        finger,
        startBeat: quantizedBeat,
        durationBeats: dur,
        onsetMs,
        durationMs,
      });

      const structured: StructuredMusicalNote = {
        pitch: spelling,
        staff,
        hand,
        finger,
        startBeat: quantizedBeat,
        durationBeats: dur,
        velocity: 84,
      };
      expectedNotes.push(toNoteEvent(structured, `mm-n${i + 1}`));
      cursorBeat += dur;
    }

    const taskMode = resolveAuralTaskMode(auralStage, config);
    const hasExplicitDictationMode =
      auralStage === 'E' &&
      (taskMode === 'melodic-dictation' || taskMode === 'harmonic-dictation');

    // Construct stage-specific Clave 19 musical payloads while keeping payload.notes valid & diatonic
    let effectiveMidis = [...midis];
    let effectiveDurations = [...durations];
    let stageATask: StageAContourTask | undefined;
    let stageCTask: StageCIntervalTonalTask | undefined;
    let stageDTask: StageDChordBassTask | undefined;
    let stageEDictation: StageEDictationTask | undefined;
    let stageGCreative: StageGCreativeTask | undefined;

    if (auralStage === 'A') {
      const firstM = effectiveMidis[0];
      const secondM = effectiveMidis[effectiveMidis.length - 1];
      const diff = secondM - firstM;
      stageATask = {
        focus: config.seed % 2 === 0 ? 'register-comparison' : 'contour-direction',
        firstPitchMidi: firstM,
        secondPitchMidi: secondM,
        contourShape:
          diff > 2 ? 'higher' : diff < -2 ? 'lower' : diff > 0 ? 'step-up' : diff < 0 ? 'step-down' : 'arch',
        registerLabel: clef === 'bass' ? 'Lower Bass Register' : 'Middle Treble Register',
      };
    } else if (auralStage === 'C') {
      const tonicMidi = fullPool[0] ?? effectiveMidis[0];
      const thirdMidi = fullPool[Math.min(2, fullPool.length - 1)] ?? tonicMidi + 4;
      const fifthMidi = fullPool[Math.min(4, fullPool.length - 1)] ?? tonicMidi + 7;
      const targetEnd = effectiveMidis[effectiveMidis.length - 1];
      const semitones = Math.abs(targetEnd - tonicMidi);
      const intervalNames: Record<number, string> = {
        0: 'Unison',
        1: 'Minor 2nd',
        2: 'Major 2nd',
        3: 'Minor 3rd',
        4: 'Major 3rd',
        5: 'Perfect 4th',
        7: 'Perfect 5th',
      };
      stageCTask = {
        intervalId: `int-${semitones}`,
        intervalLabel: intervalNames[semitones] ?? `${semitones} semitones`,
        semitones,
        direction: targetEnd >= tonicMidi ? 'ascending' : 'descending',
        tonalCenterNoteName: buildPitchSpelling(tonicMidi, keyMeta.preferFlats).formattedName,
        tonalCenterPitchClass: ((tonicMidi % 12) + 12) % 12,
        contextMidis: [tonicMidi, thirdMidi, fifthMidi, tonicMidi],
        targetMidis: [tonicMidi, targetEnd],
      };
    } else if (auralStage === 'D') {
      const responseFormat =
        config.constraints.auralResponseFormat === 'keyboard-construct' || config.constraints.auralResponseFormat === 'multiple-choice'
          ? config.constraints.auralResponseFormat
          : config.difficulty >= 5
            ? 'keyboard-construct'
            : 'multiple-choice';
      const builtD = buildStageDTask({
        subFamily: taskMode === 'bass-motion-recognition' ? 'bass-motion' : 'chord-quality',
        keyId,
        keyLabel: keyMeta.label,
        preferFlats: keyMeta.preferFlats,
        allowAccidentals: Boolean(config.constraints.allowAccidentals),
        allowInversions: Boolean(config.constraints.allowInversions),
        difficulty: config.difficulty,
        responseFormat,
        clef,
        rngPick: rng.pick,
        rngShuffle: rng.shuffle,
      });
      stageDTask = builtD.stageDTask;
      // Only overwrite representative notes if all pitches remain diatonic when !allowAccidentals
      const diatonicCheck = getDiatonicScalePitchClasses(keyId);
      if (builtD.representativeMidis.every((m) => diatonicCheck.has(((m % 12) + 12) % 12))) {
        effectiveMidis = [...builtD.representativeMidis];
        effectiveDurations = Array.from({ length: effectiveMidis.length }, () => 1);
      }
    } else if (auralStage === 'E') {
      const remediationFocus = config.constraints.dictationFocus ?? 'full';
      const allowedDurationsBeats = [0.5, 1, 1.5, 2];
      if (taskMode === 'harmonic-dictation') {
        const harm = buildStageEHarmonicProgression({
          keyId,
          preferFlats: keyMeta.preferFlats,
          beatsPerMeasure,
          rngPick: rng.pick,
        });
        stageEDictation = {
          subFamily: 'harmonic-dictation',
          remediationFocus,
          revealBeforeSubmit: false,
          allowedDurationsBeats,
          harmonicEvents: harm.harmonicEvents,
          harmonicRequestedDimensions: ['bass', 'root', 'quality', 'romanNumeral'],
          candidateRoots: harm.candidateRoots,
          candidateQualities: harm.candidateQualities,
          candidateRomanNumerals: harm.candidateRomanNumerals,
        };
      } else {
        stageEDictation = {
          subFamily: 'melodic-dictation',
          remediationFocus,
          revealBeforeSubmit: false,
          allowedDurationsBeats,
          melodicEvents: effectiveMidis.map((m, idx) => ({
            index: idx,
            midi: m,
            noteName: buildPitchSpelling(m, keyMeta.preferFlats).formattedName,
            durationBeats: effectiveDurations[idx] ?? 1,
          })),
        };
      }
    } else if (auralStage === 'G') {
      const builtG = buildStageGCreativePayload({
        subFamily: taskMode === 'harmonize-by-ear' ? 'harmonize-by-ear' : 'improvise-by-ear',
        keyId,
        keyLabel: keyMeta.label,
        preferFlats: keyMeta.preferFlats,
        beatsPerMeasure,
        rngPick: rng.pick,
      });
      stageGCreative = builtG.stageGCreative;
    }

    const rebuildNotes = (targetMidis: number[], targetDurs: number[]) => {
      const builtNotes: MelodyImitationNoteItem[] = [];
      const builtExpected: NoteEvent[] = [];
      let cursor = 0;
      for (let i = 0; i < targetMidis.length; i++) {
        const midi = targetMidis[i];
        const dur = targetDurs[i] ?? 1;
        const spelling = buildPitchSpelling(midi, keyMeta.preferFlats);
        const staff = buildStaffPositionInfo(midi, clef, keyMeta.preferFlats);
        const poolIdx = Math.max(0, stagePool.indexOf(midi));
        const finger = (
          hand === 'right'
            ? Math.max(1, Math.min(5, poolIdx + 1))
            : Math.max(1, Math.min(5, 5 - poolIdx))
        ) as 1 | 2 | 3 | 4 | 5;
        const quantizedBeat = Math.round(cursor * 1000) / 1000;
        builtNotes.push({
          index: i,
          midi,
          noteName: spelling.formattedName,
          letter: spelling.letter,
          accidental: spelling.accidentalSymbol,
          octave: spelling.octave,
          clef,
          hand,
          finger,
          startBeat: quantizedBeat,
          durationBeats: dur,
          onsetMs: Math.round(quantizedBeat * msPerBeat),
          durationMs: Math.round(dur * msPerBeat),
        });
        builtExpected.push(
          toNoteEvent(
            { pitch: spelling, staff, hand, finger, startBeat: quantizedBeat, durationBeats: dur, velocity: 84 },
            `mm-n${i + 1}`
          )
        );
        cursor += dur;
      }
      return { builtNotes, builtExpected, endCursor: cursor };
    };

    const rebuilt = rebuildNotes(effectiveMidis, effectiveDurations);
    notes.length = 0;
    notes.push(...rebuilt.builtNotes);
    expectedNotes.length = 0;
    expectedNotes.push(...rebuilt.builtExpected);
    const actualTotalBeats = Math.max(
      beatsPerMeasure,
      Math.ceil((rebuilt.endCursor - 0.001) / beatsPerMeasure) * beatsPerMeasure
    );

    const effectiveMinMidi = Math.min(
      config.constraints.minMidi,
      ...effectiveMidis,
      ...(stageDTask?.chordMidis ?? []),
      ...(stageDTask?.bassSequenceMidis ?? [])
    );
    const effectiveMaxMidi = Math.max(
      config.constraints.maxMidi,
      ...effectiveMidis,
      ...(stageDTask?.chordMidis ?? []),
      ...(stageDTask?.bassSequenceMidis ?? [])
    );

    const mode: MelodyImitationMode =
      config.exerciseType === 'sound-to-note' ? 'identify-notation' : 'reproduce';

    const id = computeExerciseId({
      generatorId: MELODY_IMITATION_GENERATOR_ID,
      generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const auralStageLabel = AURAL_STAGE_LABELS[auralStage];
    const evidenceChannel: AuralEvidenceChannel =
      config.constraints.evidenceChannel ??
      (auralStage === 'G' &&
      (config.constraints.auralTaskMode === 'harmonize-by-ear' ||
        config.constraints.auralTaskMode === 'improvise-by-ear')
        ? 'creation'
        : mode === 'identify-notation'
          ? auralStage === 'E'
            ? 'transcription'
            : 'recognition'
          : 'reproduction');

    const expectedResponseStructure: ExpectedAuralResponseStructure =
      taskMode === 'melodic-dictation'
        ? 'dictation-events'
        : taskMode === 'harmonic-dictation'
          ? 'harmonic-events'
          : taskMode === 'harmonize-by-ear'
            ? 'harmonization-progression'
            : taskMode === 'improvise-by-ear'
              ? 'improvisation-sequence'
              : mode === 'identify-notation'
                ? 'choice-id'
                : 'midi-sequence';

    const assessedDimensions: string[] =
      taskMode === 'pitch-register-contour'
        ? ['pitch-register', 'contour-direction']
        : taskMode === 'echo-memory'
          ? ['pitch-sequence', 'note-order', ...(hasRhythmVariation ? ['rhythm'] : [])]
          : taskMode === 'interval-tonal-center'
            ? ['interval-class', 'interval-direction', 'tonal-center']
            : taskMode === 'chord-quality-recognition'
              ? ['chord-quality', ...(stageDTask?.inversionsTested ? ['chord-inversion'] : [])]
              : taskMode === 'bass-motion-recognition'
                ? ['bass-movement', 'bass-direction']
                : taskMode === 'melodic-dictation'
                  ? stageEDictation?.remediationFocus === 'pitch-only'
                    ? ['dictation-pitch']
                    : stageEDictation?.remediationFocus === 'rhythm-only'
                      ? ['dictation-rhythm']
                      : ['dictation-pitch', 'dictation-rhythm']
                  : taskMode === 'harmonic-dictation'
                    ? ['harmonic-bass', 'harmonic-root', 'harmonic-quality', 'harmonic-roman']
                    : taskMode === 'unfamiliar-ear-pickup'
                      ? ['unfamiliar-pitch', 'note-order', 'rhythm']
                      : taskMode === 'harmonize-by-ear'
                        ? ['harmonic-fit', 'cadence-resolution']
                        : ['scale-membership', 'chord-tone-landing', 'tonal-resolution'];

    const acceptEnharmonicPitchClass =
      config.constraints.acceptEnharmonicPitchClass ?? (evidenceChannel !== 'transcription');
    const isTransferTask = auralStage === 'F' || auralStage === 'G';
    const stimulusId = `aural-${auralStage}-${taskMode}-${keyId}-${config.seed}`;
    const stimulusSourceCategory = isTransferTask ? 'unfamiliar-generated' : undefined;
    const unfamiliarContextReason =
      auralStage === 'F'
        ? 'Unfamiliar by-ear phrase presented without notation preview'
        : auralStage === 'G'
          ? taskMode === 'harmonize-by-ear'
            ? 'Creative by-ear harmonization in constrained tonal context'
            : 'Creative by-ear improvisation over harmonic backing context'
          : undefined;

    const stageLabel = STAGE_LABELS[stage] ?? STAGE_LABELS[5];
    const piece: Piece = {
      id,
      title:
        taskMode === 'chord-quality-recognition'
          ? `Aural Chord Quality (${keyMeta.label} · Stage D)`
          : taskMode === 'bass-motion-recognition'
            ? `Aural Bass Motion (${keyMeta.label} · Stage D)`
            : taskMode === 'melodic-dictation'
              ? `Melodic Dictation (${keyMeta.label} · Stage E)`
              : taskMode === 'harmonic-dictation'
                ? `Harmonic Dictation (${keyMeta.label} · Stage E)`
                : taskMode === 'harmonize-by-ear'
                  ? `Harmonize by Ear (${keyMeta.label} · Stage G)`
                  : taskMode === 'improvise-by-ear' && auralStage === 'G'
                    ? `Improvise by Ear (${keyMeta.label} · Stage G)`
                    : mode === 'identify-notation'
                      ? `Ear-to-Notation Phrase (${keyMeta.label} · ${auralStage})`
                      : `Melody Imitation Phrase (${keyMeta.label} · ${auralStage})`,
      composer: isTransferTask
        ? 'Unfamiliar Aural Transfer'
        : 'Clave Auditory Memory Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keyMeta.label,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      timeSignature,
      defaultTempo: tempoBpm,
      defaultHand: hand,
      totalBeats: actualTotalBeats,
      notes: expectedNotes,
      description: `${effectiveMidis.length}-event ${keyMeta.label} task (${auralStageLabel} · ${taskMode}).`,
    };

    const choiceBundle =
      mode === 'identify-notation'
        ? buildNotationChoices({
            targetMidis: effectiveMidis,
            stagePool: effectiveMidis.some((m) => !stagePool.includes(m)) ? fullPool : stagePool,
            preferFlats: keyMeta.preferFlats,
            rngShuffle: rng.shuffle,
          })
        : undefined;

    const answerPayload: MelodyImitationAnswerPayload = {
      kind: 'melody-imitation',
      mode,
      stage,
      stageLabel,
      auralStage,
      auralStageLabel,
      taskMode,
      targetSkillIds: [...config.targetSkillIds],
      assessedDimensions,
      expectedResponseStructure,
      evidenceChannel,
      acceptEnharmonicPitchClass,
      isTransferTask,
      stimulusId,
      stimulusSource: 'generated',
      ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
      ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
      revealBeforeSubmit: hasExplicitDictationMode ? false : undefined,
      clef,
      hand,
      keyId,
      keyLabel: keyMeta.label,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      preferFlats: keyMeta.preferFlats,
      tempoBpm,
      timeSignature,
      hasRhythmVariation,
      memoryDelayMs,
      anchorMidi: notes[0].midi,
      anchorNoteName: notes[0].noteName,
      notes,
      expectedMidis: [...effectiveMidis],
      expectedDurationsBeats: [...effectiveDurations],
      expectedNotes,
      ...(choiceBundle
        ? {
            choices: choiceBundle.choices,
            expectedChoiceId: choiceBundle.expectedChoiceId,
          }
        : {}),
      ...(stageATask ? { stageATask } : {}),
      ...(stageCTask ? { stageCTask } : {}),
      ...(stageDTask ? { stageDTask } : {}),
      ...(stageEDictation ? { stageEDictation } : {}),
      ...(stageGCreative ? { stageGCreative } : {}),
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    const contourHint = describeMelodicContour(effectiveMidis, keyMeta.preferFlats);
    const hintText =
      config.constraints.hintAvailable && !hasExplicitDictationMode
        ? `${contourHint} (${effectiveMidis.length} events in ${keyMeta.label}).`
        : undefined;

    const instructions =
      taskMode === 'chord-quality-recognition'
        ? `Listen to the harmonic chord sonority in ${keyMeta.label} and identify its chord quality${stageDTask?.inversionsTested ? ' and inversion' : ''}.`
        : taskMode === 'bass-motion-recognition'
          ? `Listen to the bass sequence in ${keyMeta.label} and identify the root/bass movement (${stageDTask?.responseFormat === 'keyboard-construct' ? 'play the bass pattern or choose the motion' : 'select the bass motion type'}).`
          : taskMode === 'melodic-dictation'
            ? `Listen to the hidden ${effectiveMidis.length}-note phrase in ${keyMeta.label} and transcribe both pitches and beat durations before submitting.`
            : taskMode === 'harmonic-dictation'
              ? `Listen to the ${stageEDictation?.harmonicEvents?.length ?? 4}-chord progression in ${keyMeta.label} and construct the bass notes, roots, qualities, or Roman numerals.`
              : taskMode === 'harmonize-by-ear'
                ? `Listen to the melody in ${keyMeta.label} and choose or play a fitting chord progression (multiple valid harmonizations are accepted).`
                : taskMode === 'improvise-by-ear' && auralStage === 'G'
                  ? `Listen to the backing chords in ${keyMeta.label}, then improvise a 4+ note phrase using ${keyMeta.label} tones and resolve onto tonic or dominant.`
                  : auralStage === 'C' && stageCTask
                    ? `Listen to the tonal center cue (${stageCTask.tonalCenterNoteName}) followed by the interval, then identify both interval and direction.`
                    : mode === 'identify-notation'
                      ? `Listen to the ${effectiveMidis.length}-note phrase starting on ${notes[0].noteName} (${auralStageLabel}), then select the matching note sequence.`
                      : `Listen to the ${effectiveMidis.length}-note phrase starting on ${notes[0].noteName}${
                          memoryDelayMs > 0 ? ', hold it briefly in memory,' : ''
                        } and play it back in order on the keyboard.`;

    return {
      id,
      fingerprint,
      generatorId: MELODY_IMITATION_GENERATOR_ID,
      generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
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
      evaluationProfile:
        taskMode === 'harmonic-dictation'
          ? 'harmonic-dictation-v1'
          : taskMode === 'melodic-dictation'
            ? 'melodic-dictation-v1'
            : taskMode === 'harmonize-by-ear'
              ? 'aural-harmonize-v1'
              : taskMode === 'improvise-by-ear' && auralStage === 'G'
                ? 'aural-improvise-v1'
                : taskMode === 'chord-quality-recognition' || taskMode === 'bass-motion-recognition'
                  ? 'aural-chord-bass-v1'
                  : mode === 'identify-notation'
                    ? 'melody-ear-choice-v1'
                    : 'melody-imitation-v1',
      practiceMode: 'wait',
      constraints: {
        ...config.constraints,
        minMidi: effectiveMinMidi,
        maxMidi: effectiveMaxMidi,
        auralStage,
        auralTaskMode: taskMode,
        pedagogicalStage: auralStage,
      },
      pedagogicalStage: auralStage,
      pedagogicalStageLabel: auralStageLabel,
      taskMode,
      assessedDimensions,
      stimulusId,
      stimulusSource: 'generated',
      ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
      ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
      ...(isTransferTask
        ? {
            transferEvidence: {
              isTransferAttempt: true,
              unfamiliarContext: true,
              transferKind: auralStage === 'G' ? 'creative-ear' : 'unfamiliar-pattern',
              stimulusSourceCategory: 'unfamiliar-generated',
              contextId: `aural-stage-${auralStage}-${taskMode}-${keyId}`,
              contextLabel: `${auralStageLabel} (${keyMeta.label})`,
              verified: false,
              eligibleSkillIds: config.targetSkillIds.includes('melody-imitation-memory')
                ? ['melody-imitation-memory']
                : [...config.targetSkillIds],
            },
          }
        : {}),
      createdAt,
    };
  },
};
