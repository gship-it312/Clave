import { NoteEvent, Piece } from '../../../types/music';
import { midiToNoteName } from '../../../utils/musicTheory';
import { computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  SeventhChordHarmonyAnswerPayload,
  SeventhChordHarmonyStep,
  SeventhChordTaskFocus,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  HarmonyAccidental,
  SeventhChordInversion,
  SeventhChordQuality,
  buildSeventhChordWrittenPitches,
  formatSeventhChordQualityLabel,
  formatSeventhChordSymbol,
} from '../harmonyTheory';
import { KEY_SIGNATURE_CATALOG, NoteLetter } from '../musicalContracts';
import { createSeededRng } from '../seededRandom';

export const SEVENTH_CHORD_GENERATOR_ID = 'seventh-chord-harmony-v1';

interface SeventhRootTemplate {
  letter: NoteLetter;
  accidental: HarmonyAccidental;
  label: string;
  pc: number;
  preferFlats: boolean;
}

const SEVENTH_ROOTS: readonly SeventhRootTemplate[] = [
  { letter: 'C', accidental: '', label: 'C', pc: 0, preferFlats: false },
  { letter: 'F', accidental: '', label: 'F', pc: 5, preferFlats: true },
  { letter: 'G', accidental: '', label: 'G', pc: 7, preferFlats: false },
  { letter: 'D', accidental: '', label: 'D', pc: 2, preferFlats: false },
  { letter: 'A', accidental: '', label: 'A', pc: 9, preferFlats: false },
  { letter: 'B', accidental: 'b', label: 'Bb', pc: 10, preferFlats: true },
];

interface IiViTemplate {
  keyId: 'c-major' | 'f-major' | 'g-major';
  chords: readonly [
    { rootLabel: string; rootPc: number; quality: 'm7'; symbol: string; bassMidi: number; guideMidis: [number, number]; roles: ['third', 'seventh'] | ['seventh', 'third'] },
    { rootLabel: string; rootPc: number; quality: 'dom7'; symbol: string; bassMidi: number; guideMidis: [number, number]; roles: ['third', 'seventh'] | ['seventh', 'third'] },
    { rootLabel: string; rootPc: number; quality: 'maj7'; symbol: string; bassMidi: number; guideMidis: [number, number]; roles: ['third', 'seventh'] | ['seventh', 'third'] },
  ];
}

const II_V_I_TEMPLATES: readonly IiViTemplate[] = [
  {
    keyId: 'c-major',
    chords: [
      { rootLabel: 'D', rootPc: 2, quality: 'm7', symbol: 'Dm7', bassMidi: 50, guideMidis: [65, 72], roles: ['third', 'seventh'] },
      { rootLabel: 'G', rootPc: 7, quality: 'dom7', symbol: 'G7', bassMidi: 43, guideMidis: [65, 71], roles: ['seventh', 'third'] },
      { rootLabel: 'C', rootPc: 0, quality: 'maj7', symbol: 'Cmaj7', bassMidi: 48, guideMidis: [64, 71], roles: ['third', 'seventh'] },
    ],
  },
  {
    keyId: 'f-major',
    chords: [
      { rootLabel: 'G', rootPc: 7, quality: 'm7', symbol: 'Gm7', bassMidi: 43, guideMidis: [65, 70], roles: ['seventh', 'third'] },
      { rootLabel: 'C', rootPc: 0, quality: 'dom7', symbol: 'C7', bassMidi: 48, guideMidis: [64, 70], roles: ['third', 'seventh'] },
      { rootLabel: 'F', rootPc: 5, quality: 'maj7', symbol: 'Fmaj7', bassMidi: 41, guideMidis: [64, 69], roles: ['seventh', 'third'] },
    ],
  },
  {
    keyId: 'g-major',
    chords: [
      { rootLabel: 'A', rootPc: 9, quality: 'm7', symbol: 'Am7', bassMidi: 45, guideMidis: [60, 67], roles: ['third', 'seventh'] },
      { rootLabel: 'D', rootPc: 2, quality: 'dom7', symbol: 'D7', bassMidi: 50, guideMidis: [60, 66], roles: ['seventh', 'third'] },
      { rootLabel: 'G', rootPc: 7, quality: 'maj7', symbol: 'Gmaj7', bassMidi: 43, guideMidis: [59, 66], roles: ['third', 'seventh'] },
    ],
  },
];

export const seventhChordGenerator: ExerciseGeneratorDefinition = {
  generatorId: SEVENTH_CHORD_GENERATOR_ID,
  generatorVersion: 1,
  supportedTypes: ['chord-identification', 'hand-coordination'],
  defaultConstraints: {
    clef: 'grand',
    minMidi: 36,
    maxMidi: 84,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 68,
    timeSignature: [4, 4],
    bars: 3,
    hand: 'both',
    hintAvailable: true,
    choiceCount: 4,
  },
  validateConfig: (config) => {
    const errors: string[] = [];
    if (config.difficulty < 4) {
      // Allow testing at difficulty >= 1 too, just ensure range allows 4-note voicings
    }
    return { valid: errors.length === 0, errors };
  },
  generate: (config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const exerciseId = computeExerciseId({
      generatorId: SEVENTH_CHORD_GENERATOR_ID,
      generatorVersion: 1,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    if (config.exerciseType === 'hand-coordination') {
      const tpl = rng.pick(II_V_I_TEMPLATES);
      const keySpec = KEY_SIGNATURE_CATALOG[tpl.keyId];
      const bars = 3;
      const beatsPerMeasure = 4;
      const totalBeats = bars * beatsPerMeasure;
      const notes: NoteEvent[] = [];
      const chords: SeventhChordHarmonyStep[] = [];

      tpl.chords.forEach((c, idx) => {
        const startBeat = idx * beatsPerMeasure;
        const bassMidi = c.bassMidi;
        const allMidis = [bassMidi, ...c.guideMidis];
        chords.push({
          measureIndex: idx,
          chordSymbol: c.symbol,
          rootLabel: c.rootLabel,
          rootPc: c.rootPc,
          quality: c.quality,
          inversion: 0,
          isShellVoicing: true,
          bassMidi,
          guideMidis: [...c.guideMidis],
          allMidis,
          noteNames: allMidis.map((m) => midiToNoteName(m, keySpec.preferFlats)),
          roles: ['root', c.roles[0], c.roles[1]],
          startBeat,
          durationBeats: beatsPerMeasure,
        });

        const includeLeft = config.constraints.hand === 'both' || config.constraints.hand === 'left';
        const includeRight = config.constraints.hand === 'both' || config.constraints.hand === 'right';

        if (includeLeft) {
          notes.push({
            id: `${exerciseId}-b${idx}-bass`,
            midi: bassMidi,
            startBeat,
            durationBeats: beatsPerMeasure,
            hand: 'left',
            finger: 5,
          });
        }
        if (includeRight) {
          c.guideMidis.forEach((m, gIdx) => {
            notes.push({
              id: `${exerciseId}-b${idx}-g${gIdx}`,
              midi: m,
              startBeat,
              durationBeats: beatsPerMeasure,
              hand: 'right',
              finger: gIdx === 0 ? 1 : 4,
            });
          });
        }
      });

      const piece: Piece = {
        id: `${exerciseId}-piece`,
        title: `ii–V–I Shell Voicings in ${keySpec.label}`,
        composer: 'Adaptive Jazz Harmony Generator',
        category: 'etude',
        difficulty: difficultyNumberToLabel(config.difficulty),
        keySignature: keySpec.label,
        sharpsOrFlats: keySpec.sharpsOrFlats,
        timeSignature: [4, 4],
        defaultTempo: config.constraints.tempoBpm,
        defaultHand: config.constraints.hand,
        totalBeats,
        notes,
        description: `Play bass roots with smooth 3rd & 7th guide-tone shell voicings across ${tpl.chords.map((c) => c.symbol).join(' → ')}.`,
      };

      const payload: SeventhChordHarmonyAnswerPayload = {
        kind: 'seventh-chord-harmony',
        mode: 'perform-ii-v-i',
        taskFocus: 'performance',
        clef: 'grand',
        hand: config.constraints.hand,
        keyId: tpl.keyId,
        keyLabel: keySpec.label,
        sharpsOrFlats: keySpec.sharpsOrFlats,
        preferFlats: keySpec.preferFlats,
        tempoBpm: config.constraints.tempoBpm,
        timeSignature: [4, 4],
        bars,
        totalBeats,
        chords,
        expectedMidis: chords.flatMap((c) => c.allMidis),
        expectedNotes: notes,
        recommendedMode: 'wait',
      };

      return {
        id: exerciseId,
        fingerprint: `sev:perform-ii-v-i:${tpl.keyId}:${chords.map((c) => c.chordSymbol).join('-')}`,
        generatorId: SEVENTH_CHORD_GENERATOR_ID,
        generatorVersion: 1,
        seed: config.seed,
        exerciseType: config.exerciseType,
        targetSkillIds: config.targetSkillIds,
        supportingSkillIds: config.supportingSkillIds ?? [],
        difficulty: config.difficulty,
        difficultyLabel: difficultyNumberToLabel(config.difficulty),
        title: `ii–V–I Guide-Tone Voicing (${keySpec.label})`,
        instructions: `Play the left-hand bass roots with right-hand 3rd & 7th shell guide tones across ${tpl.chords.map((c) => c.symbol).join(' → ')}. Notice the 7th resolving smoothly down by step into the next 3rd.`,
        hintText: 'Keep one guide tone anchored as a common tone while the 7th resolves down a half-step or whole-step into the next chord’s 3rd.',
        piece,
        expectedNotes: notes,
        answerPayload: payload,
        evaluationProfile: 'seventh-chord-ii-v-i',
        practiceMode: 'wait',
        constraints: {
          ...config.constraints,
          clef: 'grand',
          bars,
          timeSignature: [4, 4],
        },
        createdAt,
      };
    }

    // Recognition / Analysis / Construction modes for 'chord-identification'
    const modeRoll = Math.abs(config.seed) % 3;
    const mode: SeventhChordHarmonyAnswerPayload['mode'] =
      modeRoll === 0 ? 'identify-seventh' : modeRoll === 1 ? 'build-seventh' : 'build-shell';
    const taskFocus: SeventhChordTaskFocus =
      mode === 'identify-seventh' ? 'recognition' : mode === 'build-shell' ? 'analysis' : 'construction';

    const root = rng.pick(SEVENTH_ROOTS);
    const qualities: SeventhChordQuality[] =
      mode === 'build-shell'
        ? ['maj7', 'dom7', 'm7']
        : config.difficulty >= 7
          ? ['maj7', 'dom7', 'm7', 'm7b5']
          : ['maj7', 'dom7', 'm7'];
    const quality = rng.pick(qualities);
    const inversion: SeventhChordInversion =
      mode === 'build-shell'
        ? 0
        : config.difficulty >= 6
          ? rng.pick([0, 1, 2, 3])
          : 0;

    const rootOctave =
      mode !== 'build-shell' && root.pc >= 8 && inversion >= 1 ? 3 : 4;

    const built = buildSeventhChordWrittenPitches({
      rootLetter: root.letter,
      rootAccidental: root.accidental,
      quality,
      inversion,
      rootOctave,
      clef: 'treble',
    })!;

    const bassLabel = `${built.notes[0].letter}${built.notes[0].accidental}`;
    const symbol = formatSeventhChordSymbol(root.label, quality, inversion, bassLabel);
    const hand: 'right' | 'left' | 'both' =
      mode === 'build-shell' ? 'both' : config.constraints.hand === 'left' ? 'left' : 'right';

    const shellMidis = [
      built.notes[0].midi - 12, // bass root
      built.notes[1].midi, // 3rd
      built.notes[3].midi, // 7th
    ];
    const activeMidis = mode === 'build-shell' ? shellMidis : built.notes.map((n) => n.midi);

    const stepNotes: NoteEvent[] = activeMidis.map((m, idx) => ({
      id: `${exerciseId}-n${idx}`,
      midi: m,
      startBeat: 0,
      durationBeats: 4,
      hand: mode === 'build-shell' ? (idx === 0 ? 'left' : 'right') : hand === 'left' ? 'left' : 'right',
      finger: idx === 0 ? (mode === 'build-shell' ? 5 : 1) : idx === 1 ? 2 : idx === 2 ? 3 : 5,
    }));

    const step: SeventhChordHarmonyStep = {
      measureIndex: 0,
      chordSymbol: symbol,
      rootLabel: root.label,
      rootPc: root.pc,
      quality,
      inversion,
      isShellVoicing: mode === 'build-shell',
      bassMidi: mode === 'build-shell' ? shellMidis[0] : undefined,
      guideMidis: [built.notes[1].midi, built.notes[3].midi],
      allMidis: activeMidis,
      noteNames: activeMidis.map((m) => midiToNoteName(m, root.preferFlats)),
      roles: mode === 'build-shell' ? ['root', 'third', 'seventh'] : [...built.roles],
      startBeat: 0,
      durationBeats: 4,
    };

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `${symbol} (${formatSeventhChordQualityLabel(quality)})`,
      composer: 'Adaptive Jazz Harmony Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: hand,
      totalBeats: 4,
      notes: stepNotes,
      description: `Seventh chord ${taskFocus}: ${symbol}.`,
    };

    const allQualityIds: SeventhChordQuality[] = ['maj7', 'dom7', 'm7', 'm7b5'];
    const choices =
      mode === 'identify-seventh'
        ? rng.shuffle(
            allQualityIds.map((q) => ({
              id: q,
              label: formatSeventhChordSymbol(root.label, q, 0),
              detail: formatSeventhChordQualityLabel(q),
            }))
          )
        : undefined;

    const payload: SeventhChordHarmonyAnswerPayload = {
      kind: 'seventh-chord-harmony',
      mode,
      taskFocus,
      clef: mode === 'build-shell' ? 'grand' : 'treble',
      hand,
      keyId: 'c-major',
      keyLabel: 'C Major',
      sharpsOrFlats: 0,
      preferFlats: root.preferFlats,
      tempoBpm: config.constraints.tempoBpm,
      timeSignature: [4, 4],
      bars: 1,
      totalBeats: 4,
      chords: [step],
      expectedMidis: activeMidis,
      expectedNotes: stepNotes,
      recommendedMode: 'wait',
      choices,
      expectedChoiceId: mode === 'identify-seventh' ? quality : undefined,
    };

    return {
      id: exerciseId,
      fingerprint: `sev:${mode}:${root.label}:${quality}:inv${inversion}`,
      generatorId: SEVENTH_CHORD_GENERATOR_ID,
      generatorVersion: 1,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title:
        mode === 'identify-seventh'
          ? `Identify Seventh Chord (${root.label})`
          : mode === 'build-shell'
            ? `Build ${symbol} Shell Voicing (Root + 3rd + 7th)`
            : `Build ${symbol} (${formatSeventhChordQualityLabel(quality)})`,
      instructions:
        mode === 'identify-seventh'
          ? `Inspect the four-note seventh chord written on the staff and identify its seventh quality.`
          : mode === 'build-shell'
            ? `Play the 3-note shell voicing for ${symbol}: bass root ${root.label} plus the 3rd and 7th guide tones.`
            : `Play all four chord tones of ${symbol} (${formatSeventhChordQualityLabel(quality)}) on the keyboard or MIDI controller.`,
      hintText:
        quality === 'maj7'
          ? 'Major 7th = major triad + major 7th (11 semitones above root).'
          : quality === 'dom7'
            ? 'Dominant 7th = major triad + minor 7th (10 semitones above root).'
            : quality === 'm7'
              ? 'Minor 7th = minor triad + minor 7th (10 semitones above root).'
              : 'Half-diminished (m7b5) = diminished triad + minor 7th.',
      piece,
      expectedNotes: stepNotes,
      answerPayload: payload,
      evaluationProfile: `seventh-chord-${mode}`,
      practiceMode: 'wait',
      constraints: {
        ...config.constraints,
        hand,
        clef: payload.clef,
        bars: 1,
        timeSignature: [4, 4],
      },
      createdAt,
    };
  },
};
