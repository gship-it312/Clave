import { Piece } from '../../../types/music';
import {
  getStaffDiatonicInfo,
  isBlackKey,
  midiToNoteName,
} from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  NoteRecognitionAnswerPayload,
  NoteRecognitionVariant,
  difficultyNumberToLabel,
  handFilterToNoteHand,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const NOTE_RECOGNITION_GENERATOR_ID = 'note-recognition-v1';
export const NOTE_RECOGNITION_GENERATOR_VERSION = 1;

const NATURAL_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const SHARP_LABELS = ['C#', 'D#', 'F#', 'G#', 'A#'] as const;
const FLAT_LABELS = ['Db', 'Eb', 'Gb', 'Ab', 'Bb'] as const;

function resolveClef(config: ExerciseGeneratorConfig, rngNext: () => number): 'treble' | 'bass' {
  const { clef } = config.constraints;
  if (clef === 'treble') return 'treble';
  if (clef === 'bass') return 'bass';

  const targetsBass = config.targetSkillIds.includes('bass-clef-lines-spaces');
  const targetsTreble = config.targetSkillIds.includes('treble-clef-lines-spaces');
  if (targetsBass && !targetsTreble) return 'bass';
  if (targetsTreble && !targetsBass) return 'treble';

  return rngNext() < 0.5 ? 'treble' : 'bass';
}

function getAllowedMidiCandidates(
  clef: 'treble' | 'bass',
  minMidi: number,
  maxMidi: number,
  allowAccidentals: boolean,
  allowLedgerLines: boolean
): number[] {
  const staffMin = clef === 'treble' ? 64 : 43; // E4 / G2
  const staffMax = clef === 'treble' ? 77 : 57; // F5 / A3
  const effectiveMin = allowLedgerLines ? minMidi : Math.max(minMidi, staffMin);
  const effectiveMax = allowLedgerLines ? maxMidi : Math.min(maxMidi, staffMax);

  const candidates: number[] = [];
  for (let midi = effectiveMin; midi <= effectiveMax; midi++) {
    if (!allowAccidentals && isBlackKey(midi)) continue;
    candidates.push(midi);
  }
  return candidates;
}

function chooseVariant(
  config: ExerciseGeneratorConfig,
  roll: number
): NoteRecognitionVariant {
  if (config.difficulty <= 1) {
    return roll < 0.65 ? 'staff-to-name' : 'staff-to-key';
  }
  if (roll < 0.5) return 'staff-to-name';
  if (roll < 0.8) return 'staff-to-key';
  return 'key-to-name';
}

function buildHintText(
  promptMidi: number,
  clef: 'treble' | 'bass',
  preferFlats: boolean
): string {
  const { diatonicFromC4, accidental } = getStaffDiatonicInfo(promptMidi, preferFlats);
  const accText = accidental === '#' ? ' with a sharp (♯)' : accidental === 'b' ? ' with a flat (♭)' : '';
  if (clef === 'treble') {
    if (diatonicFromC4 === 0) {
      return `Middle C sits on one ledger line just below the treble staff${accText}.`;
    }
    if (diatonicFromC4 < 2 || diatonicFromC4 > 10) {
      return `Count stepwise up or down from the treble staff lines (E–G–B–D–F)${accText}.`;
    }
    const isLine = diatonicFromC4 % 2 === 0;
    return isLine
      ? `Treble staff lines from bottom to top spell E–G–B–D–F${accText}.`
      : `Treble staff spaces from bottom to top spell F–A–C–E${accText}.`;
  }

  if (diatonicFromC4 === 0) {
    return `Middle C sits on one ledger line just above the bass staff${accText}.`;
  }
  if (diatonicFromC4 < -10 || diatonicFromC4 > -2) {
    return `Count stepwise from the bass staff lines (G–B–D–F–A)${accText}.`;
  }
  const isLine = Math.abs(diatonicFromC4) % 2 === 0;
  return isLine
    ? `Bass staff lines from bottom to top spell G–B–D–F–A${accText}.`
    : `Bass staff spaces from bottom to top spell A–C–E–G${accText}.`;
}

function buildChoices(params: {
  promptMidi: number;
  candidates: number[];
  choiceCount: number;
  acceptAnyOctave: boolean;
  preferFlats: boolean;
  allowAccidentals: boolean;
  rngShuffle: <T>(items: readonly T[]) => T[];
}): string[] {
  const {
    promptMidi,
    candidates,
    choiceCount,
    acceptAnyOctave,
    preferFlats,
    allowAccidentals,
    rngShuffle,
  } = params;

  const expectedNoteName = midiToNoteName(promptMidi, preferFlats);
  const expectedLetter = expectedNoteName.replace(/-?\d+$/, '');
  const expectedTarget = acceptAnyOctave ? expectedLetter : expectedNoteName;

  const distractors = new Set<string>([expectedTarget]);

  // Nearby candidate notes sorted by pitch proximity give musically realistic distractors
  const sortedNeighbors = [...candidates].sort(
    (a, b) => Math.abs(a - promptMidi) - Math.abs(b - promptMidi)
  );
  for (const neighbor of sortedNeighbors) {
    if (distractors.size >= choiceCount) break;
    const full = midiToNoteName(neighbor, preferFlats);
    const label = acceptAnyOctave ? full.replace(/-?\d+$/, '') : full;
    distractors.add(label);
  }

  // Fallback pool if narrow MIDI range has fewer distinct candidates than choiceCount
  if (distractors.size < choiceCount) {
    const octave = Math.floor(promptMidi / 12) - 1;
    const fallbackLabels: string[] = [...NATURAL_LETTERS];
    if (allowAccidentals) {
      fallbackLabels.push(...(preferFlats ? FLAT_LABELS : SHARP_LABELS));
    }
    for (const lbl of rngShuffle(fallbackLabels)) {
      if (distractors.size >= choiceCount) break;
      distractors.add(acceptAnyOctave ? lbl : `${lbl}${octave}`);
    }
  }

  return rngShuffle(Array.from(distractors).slice(0, choiceCount));
}

export function validateNoteRecognitionConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { clef, minMidi, maxMidi, allowAccidentals, allowLedgerLines, requireBothStaves } =
    config.constraints;

  if (config.targetSkillIds.includes('grand-staff-middle-c-bridge') || requireBothStaves) {
    errors.push(
      'note-recognition-v1 only generates single-staff prompts and cannot satisfy grand-staff-middle-c-bridge or requireBothStaves; use grand-staff-v1 instead.'
    );
    return { valid: false, errors };
  }

  if (clef === 'grand') {
    const treble = getAllowedMidiCandidates('treble', minMidi, maxMidi, allowAccidentals, allowLedgerLines);
    const bass = getAllowedMidiCandidates('bass', minMidi, maxMidi, allowAccidentals, allowLedgerLines);
    if (treble.length === 0 && bass.length === 0) {
      errors.push(
        `No valid note-recognition pitches exist in MIDI range [${minMidi}, ${maxMidi}] with allowLedgerLines=${allowLedgerLines}.`
      );
    }
  } else {
    const targetClef: 'treble' | 'bass' =
      clef === 'bass'
        ? 'bass'
        : clef === 'treble'
          ? 'treble'
          : config.targetSkillIds.includes('bass-clef-lines-spaces') &&
              !config.targetSkillIds.includes('treble-clef-lines-spaces')
            ? 'bass'
            : 'treble';
    const candidates = getAllowedMidiCandidates(
      targetClef,
      minMidi,
      maxMidi,
      allowAccidentals,
      allowLedgerLines
    );
    if (candidates.length === 0) {
      errors.push(
        `No valid ${targetClef}-clef pitches exist in MIDI range [${minMidi}, ${maxMidi}] with allowLedgerLines=${allowLedgerLines} and allowAccidentals=${allowAccidentals}.`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export const noteRecognitionGenerator: ExerciseGeneratorDefinition = {
  generatorId: NOTE_RECOGNITION_GENERATOR_ID,
  generatorVersion: NOTE_RECOGNITION_GENERATOR_VERSION,
  supportedTypes: ['staff-note-identification'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 77,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 1,
    hand: 'right',
    hintAvailable: true,
    choiceCount: 4,
  },
  validateConfig: validateNoteRecognitionConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    let clef = resolveClef(config, rng.next);

    let candidates = getAllowedMidiCandidates(
      clef,
      config.constraints.minMidi,
      config.constraints.maxMidi,
      config.constraints.allowAccidentals,
      config.constraints.allowLedgerLines
    );
    if (candidates.length === 0 && config.constraints.clef === 'grand') {
      clef = clef === 'treble' ? 'bass' : 'treble';
      candidates = getAllowedMidiCandidates(
        clef,
        config.constraints.minMidi,
        config.constraints.maxMidi,
        config.constraints.allowAccidentals,
        config.constraints.allowLedgerLines
      );
    }
    if (candidates.length === 0) {
      throw new Error('No valid note-recognition pitches matched the supplied constraints.');
    }

    // Prioritize black keys ~60% of the time when specifically drilling accidentals
    const blackCandidates = candidates.filter((m) => isBlackKey(m));
    const prioritizeAccidentals =
      config.targetSkillIds.includes('accidentals-sharps-flats') &&
      blackCandidates.length > 0 &&
      rng.chance(0.65);

    const promptMidi = prioritizeAccidentals ? rng.pick(blackCandidates) : rng.pick(candidates);

    const explicitSharpsOrFlats = config.constraints.sharpsOrFlats;
    const preferFlats =
      explicitSharpsOrFlats !== undefined
        ? explicitSharpsOrFlats < 0
        : isBlackKey(promptMidi)
          ? rng.chance(0.5)
          : false;

    const variant = chooseVariant(config, rng.next());
    const acceptAnyOctave = variant === 'key-to-name' && config.difficulty <= 2;
    const expectedNoteName = midiToNoteName(promptMidi, preferFlats);
    const expectedLetter = expectedNoteName.replace(/-?\d+$/, '');
    const choiceCount = Math.max(2, Math.min(8, config.constraints.choiceCount ?? 4));

    const choices = buildChoices({
      promptMidi,
      candidates,
      choiceCount,
      acceptAnyOctave,
      preferFlats,
      allowAccidentals: config.constraints.allowAccidentals,
      rngShuffle: rng.shuffle,
    });

    const answerPayload: NoteRecognitionAnswerPayload = {
      kind: 'note-recognition',
      variant,
      promptMidi,
      clef,
      expectedNoteName,
      expectedLetter,
      acceptAnyOctave,
      preferFlats,
      choices,
    };

    const id = computeExerciseId({
      generatorId: NOTE_RECOGNITION_GENERATOR_ID,
      generatorVersion: NOTE_RECOGNITION_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const sharpsOrFlats =
      explicitSharpsOrFlats !== undefined ? explicitSharpsOrFlats : preferFlats ? -1 : 0;
    const keySignature =
      sharpsOrFlats < 0 ? 'F Major' : sharpsOrFlats > 0 ? 'G Major' : 'C Major';

    const noteHand = handFilterToNoteHand(config.constraints.hand, promptMidi);
    const noteId = `${id}-n0`;
    const piece: Piece = {
      id,
      title:
        variant === 'key-to-name'
          ? 'Identify the Highlighted Key'
          : `${clef === 'treble' ? 'Treble' : 'Bass'} Note Identification`,
      composer: 'Clave Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature,
      sharpsOrFlats,
      timeSignature: [4, 4],
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: config.constraints.hand,
      totalBeats: 4,
      notes: [
        {
          id: noteId,
          midi: promptMidi,
          startBeat: 0,
          durationBeats: 4,
          hand: noteHand,
          velocity: 84,
        },
      ],
      description: `Generated ${clef}-clef note recognition prompt.`,
    };

    const instructions =
      variant === 'staff-to-key'
        ? `Read the note on the ${clef} staff and press the matching piano key.`
        : variant === 'key-to-name'
          ? acceptAnyOctave
            ? 'Identify the note letter of the highlighted piano key.'
            : 'Identify the exact note name and octave of the highlighted piano key.'
          : `Identify the note shown on the ${clef} staff.`;

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id,
      fingerprint,
      generatorId: NOTE_RECOGNITION_GENERATOR_ID,
      generatorVersion: NOTE_RECOGNITION_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: piece.title,
      instructions,
      hintText: config.constraints.hintAvailable
        ? buildHintText(promptMidi, clef, preferFlats)
        : undefined,
      piece,
      expectedNotes: piece.notes,
      answerPayload,
      evaluationProfile:
        variant === 'staff-to-key' ? 'note-recognition-key-v1' : 'note-recognition-choice-v1',
      practiceMode: 'wait',
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
