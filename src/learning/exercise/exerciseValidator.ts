import { buildPracticeSteps } from '../../engine/practiceEngine';
import { NoteEvent, Piece } from '../../types/music';
import { getBeatsPerMeasure } from '../../utils/musicTheory';
import { getSkillDefinition, isKnownSkillId } from '../skillCatalog';
import {
  ExerciseGeneratorConfig,
  ExerciseValidationResult,
  GeneratedExercise,
} from './exerciseTypes';
import { validateFoundationPayload } from './validators/foundationValidators';
import { validateHarmonyAndCreativePayload } from './validators/harmonyAndCreativeValidators';
import { validateReadingPayload } from './validators/readingValidators';

const VALID_TIME_DENOMINATORS = new Set([1, 2, 4, 8, 16]);
const MIN_PIANO_MIDI = 21; // A0
const MAX_PIANO_MIDI = 108; // C8

export function validateGeneratorConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];

  if (!config || typeof config !== 'object') {
    return { valid: false, errors: ['Exercise configuration must be an object.'] };
  }
  if (!config.generatorId || !config.generatorId.trim()) {
    errors.push('generatorId must be a non-empty string.');
  }
  if (!Number.isFinite(config.seed)) {
    errors.push('seed must be a finite number.');
  }
  if (!Number.isFinite(config.difficulty) || config.difficulty < 1 || config.difficulty > 10) {
    errors.push('difficulty must be between 1 and 10.');
  }
  if (!Array.isArray(config.targetSkillIds) || config.targetSkillIds.length === 0) {
    errors.push('targetSkillIds must contain at least one skill ID.');
  } else {
    for (const sid of config.targetSkillIds) {
      const def = getSkillDefinition(sid);
      if (!def) {
        errors.push(`Unknown target skill ID "${sid}".`);
      } else if (!def.supportedExerciseTypes.includes(config.exerciseType)) {
        errors.push(
          `Skill "${sid}" does not support exerciseType "${config.exerciseType}".`
        );
      }
    }
  }

  for (const sid of config.supportingSkillIds ?? []) {
    if (!isKnownSkillId(sid)) {
      errors.push(`Unknown supporting skill ID "${sid}".`);
    }
  }

  const c = config.constraints;
  if (!c || typeof c !== 'object') {
    errors.push('constraints object is required.');
    return { valid: false, errors };
  }

  if (
    !Number.isInteger(c.minMidi) ||
    !Number.isInteger(c.maxMidi) ||
    c.minMidi < MIN_PIANO_MIDI ||
    c.maxMidi > MAX_PIANO_MIDI ||
    c.minMidi > c.maxMidi
  ) {
    errors.push(
      `MIDI pitch range [${c.minMidi}, ${c.maxMidi}] must be integers within ${MIN_PIANO_MIDI}..${MAX_PIANO_MIDI} with minMidi <= maxMidi.`
    );
  }

  if (!Number.isFinite(c.tempoBpm) || c.tempoBpm < 30 || c.tempoBpm > 240) {
    errors.push(`tempoBpm (${c.tempoBpm}) must be between 30 and 240.`);
  }

  if (
    !Array.isArray(c.timeSignature) ||
    c.timeSignature.length !== 2 ||
    !Number.isInteger(c.timeSignature[0]) ||
    c.timeSignature[0] < 1 ||
    c.timeSignature[0] > 16 ||
    !VALID_TIME_DENOMINATORS.has(c.timeSignature[1])
  ) {
    errors.push('timeSignature must be a valid [numerator, denominator] pair.');
  }

  if (!Number.isInteger(c.bars) || c.bars < 1 || c.bars > 16) {
    errors.push(`bars (${c.bars}) must be an integer between 1 and 16.`);
  }

  if (
    c.maxIntervalSemitones !== undefined &&
    (!Number.isFinite(c.maxIntervalSemitones) || c.maxIntervalSemitones < 0 || c.maxIntervalSemitones > 36)
  ) {
    errors.push('maxIntervalSemitones must be between 0 and 36.');
  }

  if (
    c.choiceCount !== undefined &&
    (!Number.isInteger(c.choiceCount) || c.choiceCount < 2 || c.choiceCount > 12)
  ) {
    errors.push('choiceCount must be an integer between 2 and 12.');
  }

  if (
    c.sharpsOrFlats !== undefined &&
    (!Number.isInteger(c.sharpsOrFlats) || c.sharpsOrFlats < -7 || c.sharpsOrFlats > 7)
  ) {
    errors.push('sharpsOrFlats must be an integer between -7 and +7.');
  }

  return { valid: errors.length === 0, errors };
}

function validateNoteEvents(
  notes: readonly NoteEvent[],
  minMidi: number,
  maxMidi: number,
  totalBeats: number,
  handFilter: 'both' | 'right' | 'left',
  label: string
): string[] {
  const errors: string[] = [];
  if (notes.length === 0) {
    errors.push(`${label} must contain at least one note.`);
    return errors;
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (!n.id || !n.id.trim()) {
      errors.push(`${label}[${i}] is missing an id.`);
    } else if (seenIds.has(n.id)) {
      errors.push(`${label} contains duplicate note id "${n.id}".`);
    } else {
      seenIds.add(n.id);
    }

    if (!Number.isInteger(n.midi) || n.midi < minMidi || n.midi > maxMidi) {
      errors.push(`${label}[${i}] midi (${n.midi}) is outside range [${minMidi}, ${maxMidi}].`);
    }
    if (!Number.isFinite(n.startBeat) || n.startBeat < 0) {
      errors.push(`${label}[${i}] has negative or non-finite startBeat (${n.startBeat}).`);
    }
    if (!Number.isFinite(n.durationBeats) || n.durationBeats <= 0) {
      errors.push(`${label}[${i}] must have positive durationBeats.`);
    }
    if (n.startBeat + n.durationBeats > totalBeats + 0.001) {
      errors.push(
        `${label}[${i}] overflows totalBeats (${n.startBeat + n.durationBeats} > ${totalBeats}).`
      );
    }
    if (n.hand !== 'right' && n.hand !== 'left') {
      errors.push(`${label}[${i}] has unsupported hand "${String(n.hand)}".`);
    } else if (handFilter !== 'both' && n.hand !== handFilter) {
      errors.push(
        `${label}[${i}] hand "${n.hand}" contradicts requested handFilter "${handFilter}".`
      );
    }
    if (n.finger !== undefined && (!Number.isInteger(n.finger) || n.finger < 1 || n.finger > 5)) {
      errors.push(`${label}[${i}] finger (${n.finger}) must be 1..5.`);
    }
  }

  return errors;
}

function validatePieceStructure(
  piece: Piece,
  minMidi: number,
  maxMidi: number,
  handFilter: 'both' | 'right' | 'left'
): string[] {
  const errors: string[] = [];
  if (!piece.id.trim() || !piece.title.trim()) {
    errors.push('piece must have non-empty id and title.');
  }
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  if (!Number.isFinite(beatsPerMeasure) || beatsPerMeasure <= 0) {
    errors.push('piece timeSignature produces invalid beatsPerMeasure.');
  }
  if (!Number.isFinite(piece.totalBeats) || piece.totalBeats <= 0) {
    errors.push('piece totalBeats must be > 0.');
  }

  errors.push(...validateNoteEvents(piece.notes, minMidi, maxMidi, piece.totalBeats, handFilter, 'piece.notes'));

  const steps = buildPracticeSteps(piece, handFilter, null);
  if (steps.length === 0) {
    errors.push('piece produces 0 steps through buildPracticeSteps().');
  }

  return errors;
}

export function validateGeneratedExercise(
  exercise: GeneratedExercise
): ExerciseValidationResult {
  const errors: string[] = [];

  if (!exercise.id || !exercise.id.trim()) errors.push('exercise.id is required.');
  if (!exercise.fingerprint || !exercise.fingerprint.trim()) {
    errors.push('exercise.fingerprint is required.');
  }
  if (!exercise.generatorId || !exercise.generatorId.trim()) {
    errors.push('exercise.generatorId is required.');
  }
  if (!Number.isInteger(exercise.generatorVersion) || exercise.generatorVersion < 1) {
    errors.push('exercise.generatorVersion must be >= 1.');
  }
  if (!exercise.title.trim() || !exercise.instructions.trim()) {
    errors.push('exercise title and instructions must be non-empty.');
  }
  if (exercise.targetSkillIds.length === 0) {
    errors.push('exercise must target at least one skill.');
  }
  for (const sid of [...exercise.targetSkillIds, ...exercise.supportingSkillIds]) {
    if (!isKnownSkillId(sid)) {
      errors.push(`exercise references unknown skill "${sid}".`);
    }
  }

  const { minMidi, maxMidi, hand } = exercise.constraints;

  if (exercise.piece) {
    errors.push(...validatePieceStructure(exercise.piece, minMidi, maxMidi, hand));
  }

  if (exercise.expectedNotes) {
    const totalBeats = exercise.piece?.totalBeats ??
      Math.max(1, ...exercise.expectedNotes.map((n) => n.startBeat + n.durationBeats));
    errors.push(
      ...validateNoteEvents(exercise.expectedNotes, minMidi, maxMidi, totalBeats, hand, 'expectedNotes')
    );
  }

  const payload = exercise.answerPayload;
  if (!payload) {
    errors.push('exercise.answerPayload is required.');
    return { valid: false, errors };
  }

  switch (payload.kind) {
    case 'note-recognition':
    case 'keyboard-finding':
    case 'sequence-performance':
    case 'rhythm':
    case 'scale':
    case 'interval':
    case 'chord':
      validateFoundationPayload(exercise, payload, minMidi, maxMidi, errors);
      break;
    case 'grand-staff':
    case 'sight-reading':
    case 'two-hand':
    case 'melody-imitation':
    case 'pedaling':
      validateReadingPayload(exercise, payload, minMidi, maxMidi, errors);
      break;
    case 'chord-progression':
    case 'arpeggio-pattern':
    case 'seventh-chord-harmony':
    case 'blues-groove':
    case 'polyphonic-counterpoint':
    case 'creative-task':
      validateHarmonyAndCreativePayload(exercise, payload, minMidi, maxMidi, errors);
      break;
  }

  return { valid: errors.length === 0, errors };
}
