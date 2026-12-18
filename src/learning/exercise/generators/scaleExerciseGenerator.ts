import { NoteEvent, Piece } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  ScaleAnswerPayload,
  ScaleExerciseMode,
  ScaleNoteItem,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  FingerNumber,
  ScaleDirection,
  ScaleMode,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import {
  SCALE_PATTERN_DEFINITIONS,
  ScaleDefinitionEntry,
  lookupScalePattern,
  validateScalePatternDefinition,
} from '../scaleDefinitions';
import { createSeededRng } from '../seededRandom';

export const SCALE_EXERCISE_GENERATOR_ID = 'scale-exercise-v1';
export const SCALE_EXERCISE_GENERATOR_VERSION = 1;

const FINGER_NAMES: Readonly<Record<FingerNumber, string>> = {
  1: 'Finger 1 (Thumb)',
  2: 'Finger 2 (Index)',
  3: 'Finger 3 (Middle)',
  4: 'Finger 4 (Ring)',
  5: 'Finger 5 (Pinky)',
};

function getCandidatePatternsForConfig(
  config: ExerciseGeneratorConfig
): { patterns: ScaleDefinitionEntry[]; explicitMismatchError?: string } {
  const { hand, minMidi, maxMidi, scaleKeyId, scaleDirection, scaleOctaves } =
    config.constraints;

  if (hand === 'both') {
    return {
      patterns: [],
      explicitMismatchError:
        'Scale exercises train one hand at a time (right or left) so crossover fingerings remain unambiguous.',
    };
  }

  const targetsHarmonicMinor = config.targetSkillIds.includes('scale-harmonic-minor');
  const requiredMode: ScaleMode = targetsHarmonicMinor ? 'harmonic-minor' : 'major';

  // If caller requested explicit key, direction, or octaves, require exact verified pattern match (never fallback!)
  if (scaleKeyId || scaleDirection || scaleOctaves) {
    const keyId = scaleKeyId ?? (targetsHarmonicMinor ? 'a-minor' : 'c-major');
    const requestedHand: 'right' | 'left' = hand === 'left' ? 'left' : 'right';
    const direction: ScaleDirection = scaleDirection ?? 'ascending';
    const octaves = scaleOctaves ?? 1;

    const exact = lookupScalePattern({
      keyId,
      mode: requiredMode,
      hand: requestedHand,
      direction,
      octaves,
    });

    if (!exact) {
      return {
        patterns: [],
        explicitMismatchError: `No verified fingering definition exists for ${keyId} ${requiredMode} (${requestedHand} hand, ${direction}, ${octaves} octave).`,
      };
    }

    const outOfRange = exact.pitches.some((m) => m < minMidi || m > maxMidi);
    if (outOfRange) {
      return {
        patterns: [],
        explicitMismatchError: `Scale ${exact.keyLabel} (${exact.hand} hand) pitches [${Math.min(...exact.pitches)}..${Math.max(...exact.pitches)}] fall outside constraints [${minMidi}..${maxMidi}].`,
      };
    }

    return { patterns: [exact] };
  }

  // Otherwise filter staged pool by skill, difficulty, hand, and MIDI range
  const d = config.difficulty;
  let staged: ScaleDefinitionEntry[];

  if (targetsHarmonicMinor) {
    staged = SCALE_PATTERN_DEFINITIONS.filter((p) => {
      if (p.mode !== 'harmonic-minor') return false;
      if (d <= 4) return p.hand === 'right' && p.direction === 'ascending' && p.octaves === 1;
      if (d === 5) return p.direction !== 'ascending-descending' && p.octaves === 1;
      return p.octaves === 1;
    });
  } else {
    staged = SCALE_PATTERN_DEFINITIONS.filter((p) => {
      if (p.mode !== 'major') return false;
      if (d <= 2) {
        // Stage 1: C major, 1 octave, right hand, ascending
        return (
          p.keyId === 'c-major' &&
          p.hand === 'right' &&
          p.direction === 'ascending' &&
          p.octaves === 1
        );
      }
      if (d === 3) {
        // Stages 2-3: C major 1 octave, RH/LH, ascending & descending
        return (
          p.keyId === 'c-major' &&
          p.direction !== 'ascending-descending' &&
          p.octaves === 1
        );
      }
      if (d === 4) {
        // Stages 3-4: C major (all directions 1 oct) + beginner G/F major ascending 1 oct
        return (
          p.octaves === 1 &&
          (p.keyId === 'c-major' ||
            ((p.keyId === 'g-major' || p.keyId === 'f-major') && p.direction === 'ascending'))
        );
      }
      // Stages 4-5 (d >= 5): C (1-2 octaves), G, F, D major
      return (
        p.octaves === 1 ||
        (p.keyId === 'c-major' && p.octaves === 2 && p.direction !== 'ascending-descending')
      );
    });
  }

  const targetHand: 'right' | 'left' = hand === 'left' ? 'left' : 'right';
  const filteredByHand = staged.filter((p) => p.hand === targetHand);

  const inRange = filteredByHand.filter((p) =>
    p.pitches.every((m) => m >= minMidi && m <= maxMidi)
  );

  if (inRange.length === 0) {
    return {
      patterns: [],
      explicitMismatchError: `No verified scale patterns fit MIDI range [${minMidi}..${maxMidi}] for hand="${hand}" at difficulty=${d}.`,
    };
  }

  return { patterns: inRange };
}

function resolveScaleModesForDifficulty(
  config: ExerciseGeneratorConfig
): ScaleExerciseMode[] {
  if (config.constraints.scaleExerciseMode) {
    return [config.constraints.scaleExerciseMode];
  }
  if (config.difficulty <= 2) {
    // Stage progression: sequence recognition, crossing awareness, fingering, then guided playing
    return ['next-note', 'identify-crossing', 'select-fingering', 'play-scale'];
  }
  return ['select-fingering', 'identify-crossing', 'next-note', 'play-scale'];
}

function buildStructuredNotes(pattern: ScaleDefinitionEntry): {
  items: ScaleNoteItem[];
  noteEvents: NoteEvent[];
  totalBeats: number;
  timeSignature: [number, number];
} {
  const isLong = pattern.pitches.length > 8;
  const durationUnit = isLong ? 0.5 : 1;
  const timeSignature: [number, number] = [4, 4];
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);

  const items: ScaleNoteItem[] = [];
  const noteEvents: NoteEvent[] = [];
  let beat = 0;

  for (let i = 0; i < pattern.pitches.length; i++) {
    const midi = pattern.pitches[i];
    const isLast = i === pattern.pitches.length - 1;
    // Pad the final note of a 15-note 8th sequence to 1.0 beat so 14*0.5 + 1 = 8.0 beats (exact 2 bars)
    const durationBeats = isLong && isLast ? 1 : durationUnit;
    const pitch = buildPitchSpelling(midi, pattern.preferFlats);
    const staff = buildStaffPositionInfo(midi, pattern.clef, pattern.preferFlats);
    const finger = pattern.fingers[i];
    const fingerTransition = pattern.transitions[i];
    const scaleDegree = pattern.scaleDegrees[i];

    const item: ScaleNoteItem = {
      index: i,
      midi,
      noteName: pitch.formattedName,
      letter: pitch.letter,
      accidental: pitch.accidentalSymbol,
      octave: pitch.octave,
      clef: pattern.clef,
      staffStepFromBottomLine: staff.staffStepFromBottomLine,
      ledgerLines: staff.ledgerLines,
      hand: pattern.hand,
      finger,
      fingerTransition,
      scaleDegree,
      startBeat: beat,
      durationBeats,
    };
    items.push(item);

    noteEvents.push(
      toNoteEvent(
        {
          pitch,
          staff,
          hand: pattern.hand,
          finger,
          fingerTransition,
          scaleDegree,
          startBeat: beat,
          durationBeats,
          velocity: 84,
        },
        `scale-n${i}`
      )
    );

    beat = Math.round((beat + durationBeats) * 1000) / 1000;
  }

  const totalBars = Math.max(1, Math.ceil(beat / beatsPerMeasure));
  const totalBeats = totalBars * beatsPerMeasure;

  return { items, noteEvents, totalBeats, timeSignature };
}

function buildNextNoteChoices(
  pattern: ScaleDefinitionEntry,
  targetIdx: number,
  rngShuffle: <T>(arr: readonly T[]) => T[]
): Array<{ id: string; label: string }> {
  const targetMidi = pattern.pitches[targetIdx];
  const targetName = pattern.spellings[targetIdx];
  const candidates = new Map<string, string>();
  candidates.set(targetName, targetName);

  // Plausible pedagogical distractors: +/- 1 semitone (accidental error), +/- 2 semitones, wrong degree in scale
  const distractorMidis = [
    targetMidi - 1,
    targetMidi + 1,
    targetMidi - 2,
    targetMidi + 2,
    targetIdx + 1 < pattern.pitches.length ? pattern.pitches[targetIdx + 1] : targetMidi + 3,
    targetIdx >= 2 ? pattern.pitches[targetIdx - 2] : targetMidi - 3,
  ];

  for (const dm of distractorMidis) {
    if (candidates.size >= 4) break;
    if (dm < 21 || dm > 108 || dm === targetMidi) continue;
    const spelling = buildPitchSpelling(dm, pattern.preferFlats).formattedName;
    if (!candidates.has(spelling)) {
      candidates.set(spelling, spelling);
    }
  }

  return rngShuffle(
    Array.from(candidates.keys()).map((name) => ({
      id: `note-${name}`,
      label: name,
    }))
  );
}

function buildCrossingChoices(
  pattern: ScaleDefinitionEntry,
  crossingIdx: number,
  rngShuffle: <T>(arr: readonly T[]) => T[]
): Array<{ id: string; label: string }> {
  const choices = new Map<string, { id: string; label: string }>();
  const correctLabel = `${pattern.spellings[crossingIdx - 1]} → ${pattern.spellings[crossingIdx]}`;
  choices.set(`step-${crossingIdx}`, { id: `step-${crossingIdx}`, label: correctLabel });

  const candidateIndices: number[] = [];
  for (let i = 1; i < pattern.pitches.length; i++) {
    if (!pattern.crossingIndices.includes(i)) {
      candidateIndices.push(i);
    }
  }

  for (const idx of rngShuffle(candidateIndices)) {
    if (choices.size >= 4) break;
    const label = `${pattern.spellings[idx - 1]} → ${pattern.spellings[idx]}`;
    if (!Array.from(choices.values()).some((c) => c.label === label)) {
      choices.set(`step-${idx}`, { id: `step-${idx}`, label });
    }
  }

  return rngShuffle(Array.from(choices.values()));
}

export function validateScaleExerciseConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { patterns, explicitMismatchError } = getCandidatePatternsForConfig(config);

  if (patterns.length === 0) {
    errors.push(
      explicitMismatchError ?? 'No valid scale pattern matches the provided constraints.'
    );
    return { valid: false, errors };
  }

  for (const p of patterns) {
    const check = validateScalePatternDefinition(p);
    if (!check.valid) {
      errors.push(...check.errors);
    }
  }

  return { valid: errors.length === 0, errors };
}

export const scaleExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: SCALE_EXERCISE_GENERATOR_ID,
  generatorVersion: SCALE_EXERCISE_GENERATOR_VERSION,
  supportedTypes: ['scale-practice'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 36,
    maxMidi: 84,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'right',
    hintAvailable: true,
  },
  validateConfig: validateScaleExerciseConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const { patterns, explicitMismatchError } = getCandidatePatternsForConfig(config);
    if (patterns.length === 0) {
      throw new Error(explicitMismatchError ?? 'No verified scale pattern matches constraints.');
    }

    const pattern = rng.pick(patterns);
    const patternCheck = validateScalePatternDefinition(pattern);
    if (!patternCheck.valid) {
      throw new Error(`Invalid scale pattern ${pattern.id}: ${patternCheck.errors.join(' ')}`);
    }

    const availableModes = resolveScaleModesForDifficulty(config);
    const mode = rng.pick(availableModes);

    const id = computeExerciseId({
      generatorId: SCALE_EXERCISE_GENERATOR_ID,
      generatorVersion: SCALE_EXERCISE_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const { items, noteEvents, totalBeats, timeSignature } = buildStructuredNotes(pattern);
    const dirLabel =
      pattern.direction === 'ascending'
        ? 'Ascending'
        : pattern.direction === 'descending'
          ? 'Descending'
          : 'Ascending & Descending';
    const handLabel = pattern.hand === 'right' ? 'Right Hand' : 'Left Hand';
    const octaveLabel = pattern.octaves === 1 ? '1-Octave' : `${pattern.octaves}-Octave`;

    let targetNoteIndex: number | undefined;
    let expectedMidi: number | undefined;
    let expectedFinger: FingerNumber | undefined;
    let choices: Array<{ id: string; label: string; detail?: string }> | undefined;
    let expectedChoiceId: string | undefined;
    let title: string;
    let instructions: string;
    let hintText: string | undefined;
    let pieceNotes = noteEvents.map((n) => ({ ...n, id: `${id}-${n.id}` }));
    let pieceTotalBeats = totalBeats;

    if (mode === 'next-note') {
      const crossingIdx = pattern.crossingIndices[0] ?? Math.floor(pattern.pitches.length / 2);
      const minPrompt = 2;
      const maxPrompt = Math.min(pattern.pitches.length - 1, 7);
      const candidateIdxs = [
        crossingIdx,
        Math.min(maxPrompt, crossingIdx + 1),
        maxPrompt,
        ...(pattern.mode === 'harmonic-minor' ? [6] : []),
      ].filter((idx) => idx >= minPrompt && idx <= maxPrompt);

      targetNoteIndex = rng.pick(candidateIdxs.length > 0 ? candidateIdxs : [minPrompt]);
      expectedMidi = pattern.pitches[targetNoteIndex];
      const expectedName = pattern.spellings[targetNoteIndex];
      choices = buildNextNoteChoices(pattern, targetNoteIndex, rng.shuffle);
      expectedChoiceId = `note-${expectedName}`;

      // Show only the prefix notes on the staff before the missing target
      const prefixNotes = pieceNotes.slice(0, targetNoteIndex);
      const lastPrefixEnd = prefixNotes[prefixNotes.length - 1]
        ? prefixNotes[prefixNotes.length - 1].startBeat + prefixNotes[prefixNotes.length - 1].durationBeats
        : 4;
      pieceNotes = prefixNotes;
      pieceTotalBeats = Math.max(4, Math.ceil(lastPrefixEnd / 4) * 4);

      title = `Next Scale Note: ${pattern.keyLabel} (${dirLabel})`;
      instructions = `Follow the ${pattern.keyLabel} scale (${handLabel}, ${dirLabel.toLowerCase()}) and identify the next note after ${pattern.spellings[targetNoteIndex - 1]}.`;
      if (config.constraints.hintAvailable) {
        hintText =
          pattern.mode === 'harmonic-minor'
            ? `Count stepwise letters in A Harmonic Minor, remembering the raised 7th degree (G#).`
            : `Remember the key signature of ${pattern.keyLabel}: ${pattern.pedagogicalTip}`;
      }
    } else if (mode === 'select-fingering') {
      const crossingIdx = pattern.crossingIndices[0] ?? 3;
      const candidateIdxs = [
        crossingIdx,
        Math.max(0, crossingIdx - 1),
        Math.min(pattern.pitches.length - 1, crossingIdx + 1),
        pattern.pitches.length - 1,
      ];
      targetNoteIndex = rng.pick(candidateIdxs);
      expectedFinger = pattern.fingers[targetNoteIndex];
      choices = ([1, 2, 3, 4, 5] as const).map((f) => ({
        id: `finger-${f}`,
        label: FINGER_NAMES[f],
      }));
      expectedChoiceId = `finger-${expectedFinger}`;

      title = `Scale Fingering: ${pattern.keyLabel} (${handLabel})`;
      instructions = `Which ${handLabel.toLowerCase()} finger plays ${pattern.spellings[targetNoteIndex]} (degree ${pattern.scaleDegrees[targetNoteIndex]}) in ${pattern.keyLabel} ${dirLabel.toLowerCase()}?`;
      if (config.constraints.hintAvailable) {
        hintText = `Grouping pattern: ${pattern.groupingLabel}. ${pattern.pedagogicalTip}`;
      }
    } else if (mode === 'identify-crossing') {
      const crossingIdx = pattern.crossingIndices[0] ?? 3;
      targetNoteIndex = crossingIdx;
      choices = buildCrossingChoices(pattern, crossingIdx, rng.shuffle);
      expectedChoiceId = `step-${crossingIdx}`;

      const transitionWord =
        pattern.transitions[crossingIdx] === 'thumb-under'
          ? 'thumb-under (finger 1 passes under)'
          : 'finger-over (finger crosses over thumb)';

      title = `Find the Scale Crossing: ${pattern.keyLabel} (${handLabel})`;
      instructions = `Where does the ${transitionWord} occur in the ${handLabel.toLowerCase()} ${pattern.keyLabel} ${dirLabel.toLowerCase()} scale?`;
      if (config.constraints.hintAvailable) {
        hintText = `${pattern.pedagogicalTip}`;
      }
    } else {
      // play-scale performance mode via PracticeWorkspace
      title = `Play Scale: ${pattern.keyLabel} ${octaveLabel} (${handLabel}, ${dirLabel})`;
      instructions = `Play the ${handLabel.toLowerCase()} ${pattern.keyLabel} ${octaveLabel.toLowerCase()} scale ${dirLabel.toLowerCase()} following the marked fingerings.`;
      if (config.constraints.hintAvailable) {
        hintText = `Fingering: ${pattern.groupingLabel}. ${pattern.pedagogicalTip}`;
      }
    }

    const piece: Piece = {
      id,
      title,
      composer: 'Clave Scale Studio',
      category: 'scale',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: pattern.keyLabel,
      sharpsOrFlats: pattern.sharpsOrFlats,
      timeSignature,
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: pattern.hand,
      totalBeats: pieceTotalBeats,
      notes: pieceNotes,
      description: `${pattern.keyLabel} ${octaveLabel} ${handLabel} ${dirLabel} (${pattern.groupingLabel}).`,
    };

    const practiceMode = config.practiceMode ?? (config.difficulty <= 4 ? 'wait' : 'flow');

    const answerPayload: ScaleAnswerPayload = {
      kind: 'scale',
      mode,
      keyId: pattern.keyId,
      keyLabel: pattern.keyLabel,
      scaleMode: pattern.mode,
      hand: pattern.hand,
      direction: pattern.direction,
      octaves: pattern.octaves,
      clef: pattern.clef,
      sharpsOrFlats: pattern.sharpsOrFlats,
      preferFlats: pattern.preferFlats,
      notes: items,
      crossingIndices: [...pattern.crossingIndices],
      ...(targetNoteIndex !== undefined ? { targetNoteIndex } : {}),
      ...(expectedMidi !== undefined ? { expectedMidi } : {}),
      ...(expectedFinger !== undefined ? { expectedFinger } : {}),
      ...(choices ? { choices } : {}),
      ...(expectedChoiceId ? { expectedChoiceId } : {}),
      expectedNotes: noteEvents.map((n) => ({ ...n, id: `${id}-${n.id}` })),
      recommendedMode: practiceMode,
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id,
      fingerprint,
      generatorId: SCALE_EXERCISE_GENERATOR_ID,
      generatorVersion: SCALE_EXERCISE_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      ...(mode === 'play-scale' ? { expectedNotes: answerPayload.expectedNotes } : {}),
      answerPayload,
      evaluationProfile:
        mode === 'play-scale'
          ? practiceMode === 'wait'
            ? 'scale-play-wait-v1'
            : 'scale-play-flow-v1'
          : `scale-${mode}-v1`,
      practiceMode,
      constraints: { ...config.constraints, hand: pattern.hand, clef: pattern.clef },
      createdAt,
    };
  },
};
