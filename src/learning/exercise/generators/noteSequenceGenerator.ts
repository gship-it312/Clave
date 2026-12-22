import { NoteEvent, Piece, PracticeHandFilter } from '../../../types/music';
import {
  getBeatsPerMeasure,
  isBlackKey,
  midiToNoteName,
} from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  SequencePerformanceAnswerPayload,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { createSeededRng } from '../seededRandom';

export const NOTE_SEQUENCE_GENERATOR_ID = 'note-sequence-v1';
export const NOTE_SEQUENCE_GENERATOR_VERSION = 1;

const C_MAJOR_PITCH_CLASSES = new Set([0, 2, 4, 5, 7, 9, 11]);
const G_MAJOR_PITCH_CLASSES = new Set([7, 9, 11, 0, 2, 4, 6]);
const F_MAJOR_PITCH_CLASSES = new Set([5, 7, 9, 10, 0, 2, 4]);
const A_HARMONIC_MINOR_PITCH_CLASSES = new Set([9, 11, 0, 2, 4, 5, 8]);

function resolveScalePitchPool(config: ExerciseGeneratorConfig): {
  pool: number[];
  sharpsOrFlats: number;
  keySignature: string;
} {
  const { minMidi, maxMidi, allowAccidentals, sharpsOrFlats, hand } = config.constraints;
  const targetsHarmonicMinor = config.targetSkillIds.includes('scale-harmonic-minor');
  const targetsAccidentals = config.targetSkillIds.includes('accidentals-sharps-flats');

  let allowedPcs: Set<number> = C_MAJOR_PITCH_CLASSES;
  let resolvedSharpsOrFlats = sharpsOrFlats ?? 0;
  let keySignature = 'C Major';

  if (targetsHarmonicMinor && allowAccidentals) {
    allowedPcs = A_HARMONIC_MINOR_PITCH_CLASSES;
    resolvedSharpsOrFlats = 0;
    keySignature = 'A Harmonic Minor';
  } else if (sharpsOrFlats === 1 || (targetsAccidentals && allowAccidentals && sharpsOrFlats === undefined)) {
    allowedPcs = G_MAJOR_PITCH_CLASSES;
    resolvedSharpsOrFlats = 1;
    keySignature = 'G Major';
  } else if (sharpsOrFlats !== undefined && sharpsOrFlats < 0 && allowAccidentals) {
    allowedPcs = F_MAJOR_PITCH_CLASSES;
    resolvedSharpsOrFlats = -1;
    keySignature = 'F Major';
  } else if (allowAccidentals && sharpsOrFlats === undefined) {
    // Allow full diatonic C major + standard beginner black keys if explicit accidental mode requested
    allowedPcs = new Set([0, 2, 4, 5, 6, 7, 9, 10, 11]);
    resolvedSharpsOrFlats = 0;
    keySignature = 'C Major';
  }

  // For two-hand parallel unison, restrict pitch pool to notes whose +12 octave also stays within [minMidi, maxMidi]
  const effectiveMax = hand === 'both' ? maxMidi - 12 : maxMidi;
  const pool: number[] = [];
  for (let m = minMidi; m <= effectiveMax; m++) {
    if (!allowAccidentals && isBlackKey(m)) continue;
    if (allowedPcs.has(((m % 12) + 12) % 12)) {
      pool.push(m);
    }
  }

  return { pool, sharpsOrFlats: resolvedSharpsOrFlats, keySignature };
}

function getDefaultMaxInterval(config: ExerciseGeneratorConfig): number {
  if (config.constraints.maxIntervalSemitones !== undefined) {
    return config.constraints.maxIntervalSemitones;
  }
  if (config.targetSkillIds.includes('triads-major-minor-root')) return 7;
  if (config.difficulty <= 2) return 4;
  if (config.difficulty <= 5) return 7;
  return 12;
}

function assignPlausibleFinger(
  midi: number,
  pool: readonly number[],
  hand: 'right' | 'left'
): number {
  const idx = pool.indexOf(midi);
  if (idx >= 0 && pool.length <= 5) {
    // Five-finger anchor: RH 1..5 ascending, LH 5..1 ascending
    return hand === 'right'
      ? Math.max(1, Math.min(5, idx + 1))
      : Math.max(1, Math.min(5, 5 - idx));
  }
  const offset = Math.max(0, idx) % 5;
  return hand === 'right' ? offset + 1 : 5 - offset;
}

function buildBarRhythmDurations(
  beatsPerMeasure: number,
  isFinalBar: boolean,
  allowHalfNotes: boolean,
  isCompoundEighthMeter: boolean,
  rngPick: <T>(items: readonly T[]) => T
): number[] {
  const unit = isCompoundEighthMeter ? 0.5 : 1;
  const durations: number[] = [];
  let remaining = beatsPerMeasure;

  while (remaining > 0.001) {
    if (isFinalBar && remaining <= 2 && remaining >= 1 && allowHalfNotes && remaining === 2) {
      durations.push(2);
      remaining -= 2;
      continue;
    }
    if (allowHalfNotes && remaining >= 2 && !isCompoundEighthMeter && remaining > 2) {
      const choice = rngPick([1, 1, 2]);
      durations.push(choice);
      remaining -= choice;
      continue;
    }
    const step = Math.min(unit, remaining);
    durations.push(step);
    remaining = Math.round((remaining - step) * 1000) / 1000;
  }

  return durations;
}

export function validateNoteSequenceConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const { minMidi, maxMidi, hand, timeSignature, bars } = config.constraints;

  if (hand === 'both' && maxMidi - minMidi < 12) {
    errors.push(
      `Two-hand parallel sequence requires at least a 12-semitone MIDI span (got [${minMidi}, ${maxMidi}]).`
    );
  }

  const { pool } = resolveScalePitchPool(config);
  if (pool.length < 2) {
    errors.push(
      `At least 2 valid scale pitches are required in [${minMidi}, ${maxMidi}] to build a sequence.`
    );
  } else {
    const maxInterval = getDefaultMaxInterval(config);
    const hasStepPair = pool.some((p, i) => i > 0 && p - pool[i - 1] <= maxInterval);
    if (!hasStepPair) {
      errors.push(
        `No consecutive notes in the pitch pool fit within maxIntervalSemitones=${maxInterval}.`
      );
    }
  }

  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  if (beatsPerMeasure * bars <= 0) {
    errors.push('Total exercise duration must be positive.');
  }

  return { valid: errors.length === 0, errors };
}

export const noteSequenceGenerator: ExerciseGeneratorDefinition = {
  generatorId: NOTE_SEQUENCE_GENERATOR_ID,
  generatorVersion: NOTE_SEQUENCE_GENERATOR_VERSION,
  supportedTypes: ['note-sequence-performance'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 67,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'right',
    maxIntervalSemitones: 5,
    hintAvailable: true,
  },
  validateConfig: validateNoteSequenceConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const { pool, sharpsOrFlats, keySignature } = resolveScalePitchPool(config);
    if (pool.length < 2) {
      throw new Error('Insufficient pitches to construct a note sequence.');
    }

    const { timeSignature, bars, hand, tempoBpm } = config.constraints;
    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
    const totalBeats = Math.round(beatsPerMeasure * bars * 1000) / 1000;
    const maxInterval = getDefaultMaxInterval(config);
    const allowHalfNotes = config.difficulty >= 2 && beatsPerMeasure >= 2;
    const isCompoundEighth = timeSignature[1] === 8;

    const id = computeExerciseId({
      generatorId: NOTE_SEQUENCE_GENERATOR_ID,
      generatorVersion: NOTE_SEQUENCE_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    // Build beat grid across all bars
    const beatDurations: number[] = [];
    for (let bar = 0; bar < bars; bar++) {
      const barDurations = buildBarRhythmDurations(
        beatsPerMeasure,
        bar === bars - 1,
        allowHalfNotes,
        isCompoundEighth,
        rng.pick
      );
      beatDurations.push(...barDurations);
    }

    // Build musical pitch contour within pool & maxInterval
    const rootMidi = rng.pick([pool[0], pool[Math.min(pool.length - 1, 2)]]);
    const melodyMidis: number[] = [];
    let currentMidi = rootMidi;
    let consecutiveRepeats = 0;

    for (let i = 0; i < beatDurations.length; i++) {
      if (i === 0) {
        melodyMidis.push(currentMidi);
        continue;
      }
      if (i === beatDurations.length - 1) {
        // Resolve smoothly toward root when within maxInterval, otherwise closest neighbor to root
        if (Math.abs(rootMidi - currentMidi) <= maxInterval) {
          melodyMidis.push(rootMidi);
        } else {
          const closer = pool
            .filter((p) => Math.abs(p - currentMidi) <= maxInterval)
            .sort((a, b) => Math.abs(a - rootMidi) - Math.abs(b - rootMidi));
          melodyMidis.push(closer[0] ?? currentMidi);
        }
        continue;
      }

      const reachable = pool.filter((p) => Math.abs(p - currentMidi) <= maxInterval);
      const nonRepeat = reachable.filter((p) => p !== currentMidi);
      const stepwisePreferred = nonRepeat.filter((p) => Math.abs(p - currentMidi) <= 2);

      let nextMidi: number;
      if (consecutiveRepeats >= 1 && nonRepeat.length > 0) {
        nextMidi =
          stepwisePreferred.length > 0 && rng.chance(0.75)
            ? rng.pick(stepwisePreferred)
            : rng.pick(nonRepeat);
      } else if (stepwisePreferred.length > 0 && rng.chance(config.difficulty <= 3 ? 0.72 : 0.55)) {
        nextMidi = rng.pick(stepwisePreferred);
      } else if (reachable.length > 0) {
        nextMidi = rng.pick(reachable);
      } else {
        nextMidi = currentMidi;
      }

      consecutiveRepeats = nextMidi === currentMidi ? consecutiveRepeats + 1 : 0;
      currentMidi = nextMidi;
      melodyMidis.push(nextMidi);
    }

    const notes: NoteEvent[] = [];
    let cursorBeat = 0;
    let noteCounter = 0;

    for (let i = 0; i < beatDurations.length; i++) {
      const durationBeats = beatDurations[i];
      const baseMidi = melodyMidis[i];
      const quantizedBeat = Math.round(cursorBeat * 1000) / 1000;

      if (hand === 'both') {
        const lhMidi = baseMidi;
        const rhMidi = baseMidi + 12;
        notes.push({
          id: `${id}-n${noteCounter++}`,
          midi: lhMidi,
          startBeat: quantizedBeat,
          durationBeats,
          hand: 'left',
          finger: assignPlausibleFinger(lhMidi, pool, 'left'),
          velocity: 80,
        });
        notes.push({
          id: `${id}-n${noteCounter++}`,
          midi: rhMidi,
          startBeat: quantizedBeat,
          durationBeats,
          hand: 'right',
          finger: assignPlausibleFinger(lhMidi, pool, 'right'),
          velocity: 86,
        });
      } else {
        const noteHand = hand === 'left' ? 'left' : 'right';
        notes.push({
          id: `${id}-n${noteCounter++}`,
          midi: baseMidi,
          startBeat: quantizedBeat,
          durationBeats,
          hand: noteHand,
          finger: assignPlausibleFinger(baseMidi, pool, noteHand),
          velocity: 84,
        });
      }

      cursorBeat += durationBeats;
    }

    const practiceMode = config.practiceMode ?? (config.difficulty <= 4 ? 'wait' : 'flow');
    const handLabel =
      hand === 'both' ? 'Two-Hand Parallel' : hand === 'left' ? 'Left-Hand' : 'Right-Hand';
    const startNoteName = midiToNoteName(melodyMidis[0], sharpsOrFlats < 0);

    const piece: Piece = {
      id,
      title: `${handLabel} Pattern in ${keySignature}`,
      composer: 'Clave Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature,
      sharpsOrFlats,
      timeSignature: [...timeSignature] as [number, number],
      defaultTempo: tempoBpm,
      defaultHand: hand as PracticeHandFilter,
      totalBeats,
      notes,
      description: `Deterministic ${bars}-bar ${handLabel.toLowerCase()} note-sequence drill starting on ${startNoteName}.`,
    };

    const answerPayload: SequencePerformanceAnswerPayload = {
      kind: 'sequence-performance',
      expectedNotes: notes,
      recommendedMode: practiceMode,
      handFilter: hand,
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    const hintText = config.constraints.hintAvailable
      ? hand === 'both'
        ? `Start on ${startNoteName} in the left hand and ${midiToNoteName(melodyMidis[0] + 12, sharpsOrFlats < 0)} in the right hand, striking both hands together on each beat.`
        : `Place finger ${notes[0]?.finger ?? 1} on ${startNoteName} and follow the stepwise contour without rushing.`
      : undefined;

    return {
      id,
      fingerprint,
      generatorId: NOTE_SEQUENCE_GENERATOR_ID,
      generatorVersion: NOTE_SEQUENCE_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: piece.title,
      instructions:
        practiceMode === 'wait'
          ? `Play the ${bars}-bar ${handLabel.toLowerCase()} pattern in Wait Mode.`
          : `Play the ${bars}-bar ${handLabel.toLowerCase()} pattern steadily at ${tempoBpm} BPM.`,
      hintText,
      piece,
      expectedNotes: notes,
      answerPayload,
      evaluationProfile:
        practiceMode === 'wait' ? 'sequence-wait-v1' : 'sequence-flow-v1',
      practiceMode,
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
