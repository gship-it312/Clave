import { NoteEvent, Piece } from '../../../types/music';
import {
  ChordToneRole,
  TRIAD_ROOT_SPECS,
  TriadInversion,
  TriadQuality,
  TriadRootSpec,
  WrittenPitch,
  analyzeWrittenTriad,
  buildTriadWrittenPitches,
  formatChordSymbol,
  formatInversionLabel,
  formatTriadQualityLabel,
  getTriadFingering,
} from '../harmonyTheory';
import { StaffClef } from '../musicalContracts';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseRegistry';
import {
  ChordAnswerPayload,
  ChordExerciseMode,
  ChordNoteItem,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const CHORD_EXERCISE_GENERATOR_ID = 'chord-exercise-v1';
export const CHORD_EXERCISE_GENERATOR_VERSION = 1;

interface TriadCandidate {
  spec: TriadRootSpec;
  quality: TriadQuality;
  inversion: TriadInversion;
  clef: StaffClef;
  hand: 'right' | 'left';
  notes: readonly [WrittenPitch, WrittenPitch, WrittenPitch];
  roles: readonly [ChordToneRole, ChordToneRole, ChordToneRole];
  chordSymbol: string;
  chordDisplayName: string;
  inversionLabel: string;
  preferFlats: boolean;
}

function getAllowedQualities(config: ExerciseGeneratorConfig): TriadQuality[] {
  if (config.constraints.chordQualities && config.constraints.chordQualities.length > 0) {
    return [...config.constraints.chordQualities];
  }
  return ['major', 'minor'];
}

function getAllowedInversions(config: ExerciseGeneratorConfig): TriadInversion[] {
  const isInversionSkill = config.targetSkillIds.includes('triad-inversions-voice-leading');
  if (config.constraints.allowInversions === false) return [0];
  if (config.constraints.allowInversions === true || isInversionSkill) {
    return [0, 1, 2];
  }
  return [0];
}

function buildValidTriadCandidates(config: ExerciseGeneratorConfig): TriadCandidate[] {
  const { minMidi, maxMidi, allowAccidentals, clef: reqClef, hand: reqHand } = config.constraints;
  const hand: 'right' | 'left' =
    reqHand === 'left' || reqClef === 'bass' ? 'left' : 'right';
  const clef: StaffClef = hand === 'left' ? 'bass' : 'treble';

  const qualities = getAllowedQualities(config);
  const inversions = getAllowedInversions(config);
  const maxTier = config.difficulty >= 3 && allowAccidentals ? 2 : 1;
  const octaves = clef === 'treble' ? [3, 4] : [2, 3];

  const candidates: TriadCandidate[] = [];

  for (const spec of TRIAD_ROOT_SPECS) {
    if (spec.beginnerTier > maxTier) continue;
    if (!allowAccidentals && spec.accidental !== '') continue;

    for (const quality of qualities) {
      for (const inversion of inversions) {
        for (const rootOctave of octaves) {
          const built = buildTriadWrittenPitches({
            rootLetter: spec.letter,
            rootAccidental: spec.accidental,
            quality,
            inversion,
            rootOctave,
            clef,
          });
          if (!built) continue;

          const allInRange = built.notes.every((n) => n.midi >= minMidi && n.midi <= maxMidi);
          if (!allInRange) continue;

          if (!allowAccidentals && built.notes.some((n) => n.accidental !== '')) {
            continue;
          }

          if (!config.constraints.allowLedgerLines && built.notes.some((n) => n.ledgerLines > 0)) {
            continue;
          }

          const verified = analyzeWrittenTriad(built.notes);
          if (!verified.valid || verified.quality !== quality || verified.inversion !== inversion) {
            continue;
          }

          candidates.push({
            spec,
            quality,
            inversion,
            clef,
            hand,
            notes: built.notes,
            roles: built.roles,
            chordSymbol: verified.chordSymbol!,
            chordDisplayName: verified.chordDisplayName!,
            inversionLabel: verified.inversionLabel!,
            preferFlats: spec.preferFlats || built.notes.some((n) => n.accidental === 'b'),
          });
        }
      }
    }
  }

  return candidates;
}

function selectChordMode(
  config: ExerciseGeneratorConfig,
  hasInversions: boolean,
  rngPick: <T>(items: readonly T[]) => T
): ChordExerciseMode {
  if (config.constraints.chordMode) return config.constraints.chordMode;
  const isInversionSkill = config.targetSkillIds.includes('triad-inversions-voice-leading');
  if (isInversionSkill && hasInversions) {
    return rngPick(['identify-inversion', 'identify-inversion', 'identify-quality', 'build-triad']);
  }
  return rngPick(['identify-quality', 'identify-quality', 'build-triad']);
}

export const chordExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: CHORD_EXERCISE_GENERATOR_ID,
  generatorVersion: CHORD_EXERCISE_GENERATOR_VERSION,
  supportedTypes: ['chord-identification'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 55,
    maxMidi: 79,
    allowAccidentals: true,
    allowLedgerLines: true,
    tempoBpm: 70,
    timeSignature: [4, 4],
    bars: 1,
    hand: 'right',
    hintAvailable: true,
    choiceCount: 4,
  },

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    if (
      config.constraints.chordMode === 'identify-inversion' &&
      config.constraints.allowInversions === false
    ) {
      errors.push('identify-inversion chordMode cannot be combined with allowInversions=false.');
    }
    const candidates = buildValidTriadCandidates(config);
    if (candidates.length === 0) {
      errors.push(
        `No valid triads match constraints [minMidi=${config.constraints.minMidi}, maxMidi=${config.constraints.maxMidi}, allowAccidentals=${config.constraints.allowAccidentals}].`
      );
    }
    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    const rng = createSeededRng(config.seed);
    const candidates = buildValidTriadCandidates(config);
    if (candidates.length === 0) {
      throw new Error('chordExerciseGenerator cannot generate a triad matching constraints.');
    }

    const allowedInversions = getAllowedInversions(config);
    const hasInversions = allowedInversions.some((inv) => inv > 0);
    const mode = selectChordMode(config, hasInversions, (items) => rng.pick(items));

    const isInversionSkill = config.targetSkillIds.includes('triad-inversions-voice-leading');
    const filteredPool =
      mode === 'identify-inversion' && isInversionSkill
        ? candidates.filter((c) => c.inversion > 0 || rng.chance(0.3))
        : candidates;
    const pool = filteredPool.length > 0 ? filteredPool : candidates;
    const chosen = rng.pick(pool);

    const fingering = getTriadFingering(chosen.hand, chosen.inversion);
    const chordNotes: ChordNoteItem[] = chosen.notes.map((n, idx) => ({
      index: idx,
      midi: n.midi,
      noteName: n.noteName,
      letter: n.letter,
      accidental: n.accidental,
      octave: n.octave,
      diatonicFromC4: n.diatonicFromC4,
      staffStepFromBottomLine: n.staffStepFromBottomLine,
      ledgerLines: n.ledgerLines,
      chordToneRole: chosen.roles[idx],
      finger: fingering[idx],
    }));

    const exerciseId = computeExerciseId({
      generatorId: CHORD_EXERCISE_GENERATOR_ID,
      generatorVersion: CHORD_EXERCISE_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const promptNoteEvents: NoteEvent[] =
      mode === 'build-triad'
        ? [
            {
              id: `${exerciseId}-bass`,
              midi: chordNotes[0].midi,
              startBeat: 0,
              durationBeats: 4,
              hand: chosen.hand,
              finger: chordNotes[0].finger,
              preferFlats:
                chordNotes[0].accidental === 'b'
                  ? true
                  : chordNotes[0].accidental === '#'
                    ? false
                    : chosen.preferFlats,
            },
          ]
        : chordNotes.map((cn) => ({
            id: `${exerciseId}-c${cn.index}`,
            midi: cn.midi,
            startBeat: 0,
            durationBeats: 4,
            hand: chosen.hand,
            finger: cn.finger,
            preferFlats:
              cn.accidental === 'b'
                ? true
                : cn.accidental === '#'
                  ? false
                  : chosen.preferFlats,
          }));

    const piece: Piece = {
      id: `${exerciseId}-piece`,
      title: `${chosen.spec.label} ${formatTriadQualityLabel(chosen.quality)} Triad (${chosen.inversionLabel})`,
      composer: 'Clave Harmony Studio',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: chosen.preferFlats ? 'F Major' : 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: config.constraints.tempoBpm,
      defaultHand: chosen.hand,
      totalBeats: 4,
      notes: promptNoteEvents,
      description: `Written triad recognition and construction: ${chosen.chordDisplayName}.`,
    };

    let choices: ChordAnswerPayload['choices'];
    let expectedChoiceId: string | undefined;

    if (mode === 'identify-quality') {
      const targetCount = Math.max(2, Math.min(6, config.constraints.choiceCount ?? 4));
      const expectedId = `${chosen.spec.label}:${chosen.quality}:${chosen.inversion}`;
      const expectedLabel =
        chosen.inversion === 0
          ? `${chosen.spec.label} ${formatTriadQualityLabel(chosen.quality)}`
          : `${chosen.spec.label} ${formatTriadQualityLabel(chosen.quality)} · ${chosen.inversionLabel}`;

      const distractorMap = new Map<string, { id: string; label: string; detail?: string }>();

      // Always prioritize contrasting quality on the exact same root first (e.g. C Major vs C Minor)
      for (const altQ of getAllowedQualities(config)) {
        if (altQ === chosen.quality) continue;
        const altId = `${chosen.spec.label}:${altQ}:${chosen.inversion}`;
        const altLabel =
          chosen.inversion === 0
            ? `${chosen.spec.label} ${formatTriadQualityLabel(altQ)}`
            : `${chosen.spec.label} ${formatTriadQualityLabel(altQ)} · ${chosen.inversionLabel}`;
        const bassTone = chosen.notes[0];
        distractorMap.set(altId, {
          id: altId,
          label: altLabel,
          detail: formatChordSymbol(chosen.spec.label, altQ, chosen.inversion, `${bassTone.letter}${bassTone.accidental}`),
        });
      }

      // Add other valid triads from pool
      for (const alt of rng.shuffle(candidates)) {
        if (distractorMap.size >= targetCount + 2) break;
        const altId = `${alt.spec.label}:${alt.quality}:${alt.inversion}`;
        if (altId === expectedId || distractorMap.has(altId)) continue;
        const altLabel =
          alt.inversion === 0
            ? `${alt.spec.label} ${formatTriadQualityLabel(alt.quality)}`
            : `${alt.spec.label} ${formatTriadQualityLabel(alt.quality)} · ${alt.inversionLabel}`;
        distractorMap.set(altId, {
          id: altId,
          label: altLabel,
          detail: alt.chordSymbol,
        });
      }

      const distractors = Array.from(distractorMap.values()).slice(0, targetCount - 1);
      choices = rng.shuffle([
        { id: expectedId, label: expectedLabel, detail: chosen.chordSymbol },
        ...distractors,
      ]);
      expectedChoiceId = expectedId;
    } else if (mode === 'identify-inversion') {
      expectedChoiceId = `inv-${chosen.inversion}`;
      choices = ([0, 1, 2] as const).map((inv) => ({
        id: `inv-${inv}`,
        label: formatInversionLabel(inv),
        detail:
          inv === 0
            ? 'Root in bass (3rd + 3rd)'
            : inv === 1
              ? '3rd in bass (3rd + 4th)'
              : '5th in bass (4th + 3rd)',
      }));
    }

    const revealNotesOnPrompt = mode !== 'build-triad' || config.difficulty <= 2;
    const expectedMidis = chordNotes.map((n) => n.midi);
    const qualityWord = formatTriadQualityLabel(chosen.quality);

    const title =
      mode === 'build-triad'
        ? `Build ${chosen.spec.label} ${qualityWord}`
        : mode === 'identify-inversion'
          ? 'Identify the Triad Inversion'
          : 'Identify the Triad Chord';

    const instructions =
      mode === 'build-triad'
        ? revealNotesOnPrompt
          ? `Play the 3 notes of ${chosen.spec.label} ${qualityWord} (${chosen.inversionLabel}: ${chordNotes.map((n) => n.noteName).join('–')}) on the keyboard or MIDI.`
          : `Build ${chosen.spec.label} ${qualityWord} in ${chosen.inversionLabel} above ${chordNotes[0].noteName} on the keyboard or MIDI.`
        : mode === 'identify-inversion'
          ? `Examine the bass note and interval spacing of this ${chosen.spec.label} ${qualityWord} triad and choose its inversion.`
          : `Examine the written triad on the ${chosen.clef} staff and identify its root and chord quality.`;

    const hintText =
      chosen.inversion === 0
        ? `In root position, stack a ${chosen.quality === 'major' ? 'Major 3rd (4 semitones) then Minor 3rd (3 semitones)' : 'Minor 3rd (3 semitones) then Major 3rd (4 semitones)'} above ${chosen.spec.label}.`
        : chosen.inversion === 1
          ? `1st Inversion places the 3rd (${chordNotes[0].letter}${chordNotes[0].accidental}) on the bottom, leaving a 4th between the upper two notes.`
          : `2nd Inversion places the 5th (${chordNotes[0].letter}${chordNotes[0].accidental}) on the bottom, creating a 4th between the bottom two notes.`;

    const answerPayload: ChordAnswerPayload = {
      kind: 'chord',
      mode,
      clef: chosen.clef,
      hand: chosen.hand,
      rootLabel: chosen.spec.label,
      quality: chosen.quality,
      inversion: chosen.inversion,
      inversionLabel: chosen.inversionLabel,
      chordSymbol: chosen.chordSymbol,
      chordDisplayName: chosen.chordDisplayName,
      preferFlats: chosen.preferFlats,
      notes: chordNotes,
      expectedMidis,
      revealNotesOnPrompt,
      ...(choices ? { choices, expectedChoiceId } : {}),
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id: exerciseId,
      fingerprint,
      generatorId: CHORD_EXERCISE_GENERATOR_ID,
      generatorVersion: CHORD_EXERCISE_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      answerPayload,
      evaluationProfile: `chord-${mode}`,
      practiceMode: 'wait',
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
