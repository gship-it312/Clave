import { buildPracticeSteps } from '../../engine/practiceEngine';
import { NoteEvent, Piece } from '../../types/music';
import { getBeatsPerMeasure } from '../../utils/musicTheory';
import { getSkillDefinition, isKnownSkillId } from '../skillCatalog';
import {
  ExerciseGeneratorConfig,
  ExerciseValidationResult,
  GeneratedExercise,
  SightReadingNoteItem,
} from './exerciseTypes';
import {
  BLUES_SCALE_SPECS,
  analyzeWrittenInterval,
  analyzeWrittenTriad,
  countCommonToneRetention,
  verifyIiViGuideToneResolution,
} from './harmonyTheory';
import { KEY_SIGNATURE_CATALOG, NoteLetter, buildStaffPositionInfo } from './musicalContracts';
import {
  lookupScalePattern,
  validateScalePatternDefinition,
} from './scaleDefinitions';
import { countGrandStaffClefCrossings } from './generators/grandStaffReadingGenerator';
import { getDiatonicScalePitchClasses } from './generators/sightReadingExerciseGenerator';
import {
  RHYTHM_SYMBOL_METADATA,
  validateStructuredRhythmEvents,
} from './rhythmNotation';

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

  if (payload.kind === 'note-recognition') {
    if (!Number.isInteger(payload.promptMidi) || payload.promptMidi < minMidi || payload.promptMidi > maxMidi) {
      errors.push('note-recognition promptMidi is outside allowed range.');
    }
    if (!payload.expectedNoteName.trim() || !payload.expectedLetter.trim()) {
      errors.push('note-recognition answer name/letter cannot be empty.');
    }
    if (!Array.isArray(payload.choices) || payload.choices.length < 2) {
      errors.push('note-recognition must provide at least 2 choices.');
    } else {
      const expectedTarget = payload.acceptAnyOctave ? payload.expectedLetter : payload.expectedNoteName;
      if (!payload.choices.includes(expectedTarget)) {
        errors.push(`note-recognition choices must include expected answer "${expectedTarget}".`);
      }
    }
  } else if (payload.kind === 'keyboard-finding') {
    if (!payload.targetNoteName.trim()) {
      errors.push('keyboard-finding targetNoteName is required.');
    }
    if (payload.expectedMidis.length === 0) {
      errors.push('keyboard-finding expectedMidis must not be empty.');
    }
    for (const m of payload.expectedMidis) {
      if (!Number.isInteger(m) || m < minMidi || m > maxMidi) {
        errors.push(`keyboard-finding expectedMidi ${m} is outside range [${minMidi}, ${maxMidi}].`);
      }
    }
  } else if (payload.kind === 'sequence-performance') {
    if (!exercise.piece) {
      errors.push('sequence-performance exercise must include a valid Piece.');
    }
    if (payload.expectedNotes.length === 0) {
      errors.push('sequence-performance expectedNotes must not be empty.');
    }
  } else if (payload.kind === 'rhythm') {
    const expectedBeatsPerMeasure = getBeatsPerMeasure(payload.timeSignature);
    if (Math.abs(payload.beatsPerMeasure - expectedBeatsPerMeasure) > 0.001) {
      errors.push('rhythm beatsPerMeasure disagrees with timeSignature.');
    }
    if (
      payload.onsetBeats.length === 0 ||
      payload.onsetBeats.length !== payload.durationsBeats.length ||
      payload.onsetBeats.length !== payload.isRestAt.length
    ) {
      errors.push('rhythm onsetBeats, durationsBeats, and isRestAt arrays must have equal non-zero length.');
    } else {
      const sumDuration = payload.durationsBeats.reduce((acc, d) => acc + d, 0);
      if (Math.abs(sumDuration - payload.totalBeats) > 0.01) {
        errors.push(`rhythm durations sum (${sumDuration}) does not equal totalBeats (${payload.totalBeats}).`);
      }

      let cursor = 0;
      for (let i = 0; i < payload.onsetBeats.length; i++) {
        const onset = payload.onsetBeats[i];
        const dur = payload.durationsBeats[i];
        if (!Number.isFinite(dur) || dur <= 0) {
          errors.push(`rhythm durationsBeats[${i}] must be positive.`);
        }
        if (Math.abs(onset - cursor) > 0.01) {
          errors.push(`rhythm onsetBeats[${i}] (${onset}) does not match cumulative beat (${cursor}).`);
        }
        // Check that individual rhythmic symbols do not cross barlines untied
        const startBar = Math.floor((onset + 1e-6) / expectedBeatsPerMeasure);
        const endBar = Math.floor((onset + dur - 1e-6) / expectedBeatsPerMeasure);
        if (endBar > startBar) {
          errors.push(`rhythm element[${i}] (${onset} + ${dur}) crosses a barline without being split/tied.`);
        }
        cursor = Math.round((cursor + dur) * 1000) / 1000;
      }

      if (payload.tiedFromPrevious && payload.tiedFromPrevious.length !== payload.onsetBeats.length) {
        errors.push('rhythm tiedFromPrevious length must match onsetBeats length.');
      }
      if (payload.symbols && payload.symbols.length !== payload.onsetBeats.length) {
        errors.push('rhythm symbols length must match onsetBeats length.');
      }
      if (payload.events) {
        if (payload.events.length !== payload.onsetBeats.length) {
          errors.push('rhythm events length must match onsetBeats length.');
        } else {
          for (let i = 0; i < payload.events.length; i++) {
            const ev = payload.events[i];
            if (
              Math.abs(ev.onsetBeat - payload.onsetBeats[i]) > 0.01 ||
              Math.abs(ev.durationBeats - payload.durationsBeats[i]) > 0.01 ||
              ev.isRest !== payload.isRestAt[i]
            ) {
              errors.push(`rhythm events[${i}] disagrees with onsetBeats/durationsBeats/isRestAt.`);
              break;
            }
          }
        }
        errors.push(
          ...validateStructuredRhythmEvents(
            payload.events,
            payload.timeSignature,
            payload.totalBeats
          )
        );
      }

      if (payload.highlightedEventIndex !== undefined) {
        if (
          !Number.isInteger(payload.highlightedEventIndex) ||
          payload.highlightedEventIndex < 0 ||
          payload.highlightedEventIndex >= payload.onsetBeats.length
        ) {
          errors.push('rhythm highlightedEventIndex is out of bounds.');
        }
      }
      if (payload.missingEventIndex !== undefined) {
        if (
          !Number.isInteger(payload.missingEventIndex) ||
          payload.missingEventIndex < 0 ||
          payload.missingEventIndex >= payload.onsetBeats.length
        ) {
          errors.push('rhythm missingEventIndex is out of bounds.');
        }
      }

      if (payload.isRestAt.every(Boolean)) {
        errors.push('rhythm exercise must contain at least one sounding beat.');
      }
      if (payload.mode === 'identify') {
        if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
          errors.push('rhythm identify mode requires expectedChoiceId and at least 2 choices.');
        } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
          errors.push('rhythm identify choices must contain expectedChoiceId.');
        } else if (payload.identifyVariant === 'complete-measure' && payload.missingEventIndex !== undefined) {
          const targetDuration = payload.durationsBeats[payload.missingEventIndex];
          const matchingDurationChoices = payload.choices.filter((c) => {
            if (!c.symbol) return false;
            return Math.abs(RHYTHM_SYMBOL_METADATA[c.symbol].beats - targetDuration) <= 0.01;
          });
          if (matchingDurationChoices.length !== 1) {
            errors.push(
              'rhythm complete-measure choices must have exactly one choice matching the missing measure duration.'
            );
          }
        }
      }
    }
  } else if (payload.kind === 'scale') {
    if (!exercise.piece) {
      errors.push('scale exercise must include a valid Piece.');
    }
    const pattern = lookupScalePattern({
      keyId: payload.keyId,
      mode: payload.scaleMode,
      hand: payload.hand,
      direction: payload.direction,
      octaves: payload.octaves,
    });
    if (!pattern) {
      errors.push(
        `scale references unverified or missing pattern (${payload.keyId} ${payload.scaleMode} ${payload.hand} ${payload.direction} oct=${payload.octaves}).`
      );
    } else {
      const patternCheck = validateScalePatternDefinition(pattern);
      if (!patternCheck.valid) {
        errors.push(...patternCheck.errors);
      }
      if (payload.notes.length !== pattern.pitches.length) {
        errors.push(
          `scale payload notes length (${payload.notes.length}) does not match pattern length (${pattern.pitches.length}).`
        );
      } else {
        for (let i = 0; i < payload.notes.length; i++) {
          const item = payload.notes[i];
          if (item.midi !== pattern.pitches[i]) {
            errors.push(`scale note[${i}] midi ${item.midi} mismatches pattern pitch ${pattern.pitches[i]}.`);
          }
          if (item.finger !== pattern.fingers[i]) {
            errors.push(
              `scale note[${i}] finger ${item.finger} mismatches verified fingering ${pattern.fingers[i]}.`
            );
          }
          if (item.noteName !== pattern.spellings[i]) {
            errors.push(
              `scale note[${i}] spelling ${item.noteName} mismatches expected ${pattern.spellings[i]}.`
            );
          }
        }
      }
    }

    if (payload.mode !== 'play-scale') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push(`scale ${payload.mode} mode requires expectedChoiceId and at least 2 choices.`);
      } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
        errors.push(`scale ${payload.mode} choices must contain expectedChoiceId.`);
      }
    }
    if (
      (payload.mode === 'next-note' || payload.mode === 'select-fingering') &&
      (payload.targetNoteIndex === undefined ||
        payload.targetNoteIndex < 0 ||
        payload.targetNoteIndex >= payload.notes.length)
    ) {
      errors.push(`scale ${payload.mode} requires a valid targetNoteIndex.`);
    }
  } else if (payload.kind === 'interval') {
    if (!exercise.piece) {
      errors.push('interval exercise must include a valid Piece.');
    }
    const { anchorNote, targetNote } = payload;
    if (
      anchorNote.midi < minMidi ||
      anchorNote.midi > maxMidi ||
      targetNote.midi < minMidi ||
      targetNote.midi > maxMidi
    ) {
      errors.push(`interval endpoints [${anchorNote.midi}, ${targetNote.midi}] must stay within [${minMidi}, ${maxMidi}].`);
    }
    if (payload.expectedMidi !== targetNote.midi) {
      errors.push(`interval expectedMidi (${payload.expectedMidi}) disagrees with targetNote.midi (${targetNote.midi}).`);
    }
    const analyzed = analyzeWrittenInterval(anchorNote, targetNote);
    if (!analyzed) {
      errors.push(`interval written spelling (${anchorNote.noteName} -> ${targetNote.noteName}) is not a valid diatonic interval.`);
    } else {
      if (analyzed.interval.id !== payload.intervalId) {
        errors.push(`intervalId "${payload.intervalId}" disagrees with analyzed interval "${analyzed.interval.id}".`);
      }
      if (analyzed.semitones !== payload.semitones || analyzed.genericSize !== payload.genericSize) {
        errors.push(`interval size (${payload.genericSize}, ${payload.semitones}st) disagrees with pitch analysis.`);
      }
      if (analyzed.direction !== payload.direction) {
        errors.push(`interval direction "${payload.direction}" disagrees with pitches (${analyzed.direction}).`);
      }
    }
    if (
      exercise.constraints.allowedIntervals &&
      exercise.constraints.allowedIntervals.length > 0 &&
      !exercise.constraints.allowedIntervals.includes(payload.semitones)
    ) {
      errors.push(`interval semitones (${payload.semitones}) is outside constraints.allowedIntervals.`);
    }
    if (payload.mode !== 'build-on-keyboard') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push(`interval ${payload.mode} requires expectedChoiceId and at least 2 choices.`);
      } else {
        const matchCount = payload.choices.filter((c) => c.id === payload.expectedChoiceId).length;
        if (matchCount !== 1) {
          errors.push(`interval choices must contain expectedChoiceId "${payload.expectedChoiceId}" exactly once.`);
        }
      }
    }
  } else if (payload.kind === 'chord') {
    if (!exercise.piece) {
      errors.push('chord exercise must include a valid Piece.');
    }
    if (payload.notes.length !== 3 || payload.expectedMidis.length !== 3) {
      errors.push('chord triad payload must contain exactly 3 notes and 3 expectedMidis.');
    } else {
      for (let i = 0; i < payload.notes.length; i++) {
        const cn = payload.notes[i];
        if (cn.midi < minMidi || cn.midi > maxMidi) {
          errors.push(`chord note[${i}] midi ${cn.midi} outside range [${minMidi}, ${maxMidi}].`);
        }
        if (cn.midi !== payload.expectedMidis[i]) {
          errors.push(`chord expectedMidis[${i}] disagrees with note.midi.`);
        }
      }
      const analyzed = analyzeWrittenTriad(
        payload.notes.map((n) => ({
          midi: n.midi,
          letter: n.letter as NoteLetter,
          accidental: n.accidental,
          octave: n.octave,
          diatonicFromC4: n.diatonicFromC4,
        }))
      );
      if (!analyzed.valid) {
        errors.push(...analyzed.errors);
      } else {
        if (analyzed.quality !== payload.quality) {
          errors.push(`chord quality "${payload.quality}" disagrees with pitch analysis "${analyzed.quality}".`);
        }
        if (analyzed.inversion !== payload.inversion) {
          errors.push(`chord inversion ${payload.inversion} disagrees with pitch analysis ${analyzed.inversion}.`);
        }
        if (analyzed.rootLabel !== payload.rootLabel) {
          errors.push(`chord rootLabel "${payload.rootLabel}" disagrees with analyzed root "${analyzed.rootLabel}".`);
        }
        if (analyzed.chordSymbol !== payload.chordSymbol) {
          errors.push(`chordSymbol "${payload.chordSymbol}" disagrees with analyzed symbol "${analyzed.chordSymbol}".`);
        }
      }
      if (
        exercise.constraints.chordQualities &&
        exercise.constraints.chordQualities.length > 0 &&
        !exercise.constraints.chordQualities.includes(payload.quality)
      ) {
        errors.push(`chord quality "${payload.quality}" is outside constraints.chordQualities.`);
      }
      if (exercise.constraints.allowInversions === false && payload.inversion !== 0) {
        errors.push(`chord inversion ${payload.inversion} violates allowInversions=false.`);
      }
    }
    if (payload.mode !== 'build-triad') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push(`chord ${payload.mode} requires expectedChoiceId and at least 2 choices.`);
      } else {
        const matchCount = payload.choices.filter((c) => c.id === payload.expectedChoiceId).length;
        if (matchCount !== 1) {
          errors.push(`chord choices must contain expectedChoiceId "${payload.expectedChoiceId}" exactly once.`);
        }
      }
    }
  } else if (payload.kind === 'grand-staff') {
    if (!exercise.piece) {
      errors.push('grand-staff exercise must include a valid Piece.');
    }
    if (payload.notes.length === 0) {
      errors.push('grand-staff payload.notes must not be empty.');
    } else {
      for (let i = 0; i < payload.notes.length; i++) {
        const gn = payload.notes[i];
        if (gn.midi < minMidi || gn.midi > maxMidi) {
          errors.push(`grand-staff note[${i}] midi ${gn.midi} outside range [${minMidi}, ${maxMidi}].`);
        }
        const expectedHand = gn.clef === 'treble' ? 'right' : 'left';
        if (gn.hand !== expectedHand) {
          errors.push(
            `grand-staff note[${i}] clef "${gn.clef}" disagrees with hand "${gn.hand}" (expected "${expectedHand}").`
          );
        }
        const staffInfo = buildStaffPositionInfo(gn.midi, gn.clef, payload.preferFlats);
        if (
          gn.diatonicFromC4 !== staffInfo.diatonicFromC4 ||
          gn.staffStepFromBottomLine !== staffInfo.staffStepFromBottomLine ||
          gn.ledgerLines !== staffInfo.ledgerLines
        ) {
          errors.push(
            `grand-staff note[${i}] staff geometry (${gn.diatonicFromC4}, step ${gn.staffStepFromBottomLine}, ledgers ${gn.ledgerLines}) disagrees with buildStaffPositionInfo.`
          );
        }
        if (gn.isMiddleC !== (gn.midi === 60)) {
          errors.push(`grand-staff note[${i}] isMiddleC flag disagrees with midi ${gn.midi}.`);
        }
        if (gn.isLedgerLineNote !== (staffInfo.ledgerLines > 0)) {
          errors.push(`grand-staff note[${i}] isLedgerLineNote disagrees with ledgerLines ${staffInfo.ledgerLines}.`);
        }
      }

      const actualStaves = new Set<'treble' | 'bass'>(payload.notes.map((n) => n.clef));
      if (!payload.isPreparatorySingleStaff) {
        if (!actualStaves.has('treble') || !actualStaves.has('bass')) {
          errors.push(
            'Non-preparatory grand-staff exercise must genuinely include notes on BOTH treble and bass staves.'
          );
        }
        if (!payload.stavesIncluded.includes('treble') || !payload.stavesIncluded.includes('bass')) {
          errors.push(
            'Non-preparatory grand-staff stavesIncluded must declare both "treble" and "bass".'
          );
        }
      } else if (actualStaves.size !== 1 || payload.stavesIncluded.length !== 1) {
        errors.push('Preparatory single-staff exercise must declare and contain exactly one staff.');
      }

      const expectedCrossings = countGrandStaffClefCrossings(payload.notes);
      if (payload.crossingsCount !== expectedCrossings) {
        errors.push(
          `grand-staff crossingsCount (${payload.crossingsCount}) disagrees with actual clef crossings (${expectedCrossings}).`
        );
      }
    }

    if (
      payload.mode !== 'cross-staff-sequence' &&
      payload.mode !== 'two-hand-reading'
    ) {
      if (
        payload.targetNoteIndex === undefined ||
        payload.targetNoteIndex < 0 ||
        payload.targetNoteIndex >= payload.notes.length
      ) {
        errors.push(`grand-staff ${payload.mode} requires a valid targetNoteIndex.`);
      } else {
        const target = payload.notes[payload.targetNoteIndex];
        if (payload.expectedMidi !== target.midi || payload.expectedClef !== target.clef) {
          errors.push('grand-staff expectedMidi/expectedClef disagrees with target note.');
        }
      }

      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push(`grand-staff ${payload.mode} requires expectedChoiceId and at least 2 choices.`);
      } else {
        const matchCount = payload.choices.filter((c) => c.id === payload.expectedChoiceId).length;
        if (matchCount !== 1) {
          errors.push(
            `grand-staff choices must contain expectedChoiceId "${payload.expectedChoiceId}" exactly once.`
          );
        }
      }
    }
  } else if (payload.kind === 'sight-reading') {
    if (!exercise.piece) {
      errors.push('sight-reading exercise must include a valid Piece.');
    } else {
      if (exercise.piece.sharpsOrFlats !== payload.sharpsOrFlats) {
        errors.push('sight-reading piece.sharpsOrFlats disagrees with payload.sharpsOrFlats.');
      }
      if (exercise.piece.defaultHand !== payload.hand) {
        errors.push('sight-reading piece.defaultHand disagrees with payload.hand.');
      }
      if (
        exercise.piece.timeSignature[0] !== payload.timeSignature[0] ||
        exercise.piece.timeSignature[1] !== payload.timeSignature[1]
      ) {
        errors.push('sight-reading piece.timeSignature disagrees with payload.timeSignature.');
      }
    }

    if (payload.clef === 'grand') {
      if (payload.hand !== 'both') {
        errors.push('sight-reading clef "grand" requires hand "both".');
      }
    } else {
      const expectedHand = payload.clef === 'treble' ? 'right' : 'left';
      if (payload.hand !== expectedHand) {
        errors.push(`sight-reading clef "${payload.clef}" requires hand "${expectedHand}".`);
      }
    }

    const keyDef = KEY_SIGNATURE_CATALOG[payload.keyId];
    if (!keyDef) {
      errors.push(`sight-reading references unknown keyId "${payload.keyId}".`);
    } else {
      if (keyDef.sharpsOrFlats !== payload.sharpsOrFlats || keyDef.preferFlats !== payload.preferFlats) {
        errors.push(`sight-reading key signature (${payload.sharpsOrFlats}, flats=${payload.preferFlats}) disagrees with ${keyDef.label}.`);
      }
      if (!payload.allowAccidentals && payload.sharpsOrFlats !== 0) {
        errors.push('sight-reading has non-zero key signature while allowAccidentals=false.');
      }
    }

    const expectedBeatsPerMeasure = getBeatsPerMeasure(payload.timeSignature);
    if (Math.abs(payload.beatsPerMeasure - expectedBeatsPerMeasure) > 0.001) {
      errors.push('sight-reading beatsPerMeasure disagrees with timeSignature.');
    }
    if (Math.abs(payload.totalBeats - payload.bars * expectedBeatsPerMeasure) > 0.001) {
      errors.push('sight-reading totalBeats disagrees with bars * beatsPerMeasure.');
    }

    if (payload.notes.length < 4) {
      errors.push('sight-reading excerpt must contain at least 4 notes (not isolated single-note identification).');
    }

    if (payload.rhythmEvents.length === 0) {
      errors.push('sight-reading rhythmEvents must not be empty.');
    } else if (payload.hand !== 'both') {
      errors.push(
        ...validateStructuredRhythmEvents(
          payload.rhythmEvents,
          payload.timeSignature,
          payload.totalBeats
        )
      );
    }

    const soundingEvents = payload.rhythmEvents.filter((ev) => !ev.isRest);
    if (payload.hand !== 'both' && soundingEvents.length !== payload.notes.length) {
      errors.push(
        `sight-reading sounding rhythmEvents (${soundingEvents.length}) disagrees with payload.notes (${payload.notes.length}).`
      );
    }

    const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
    for (let i = 0; i < payload.notes.length; i++) {
      const sn: SightReadingNoteItem = payload.notes[i];
      if (payload.hand !== 'both') {
        if (sn.midi < minMidi || sn.midi > maxMidi || sn.midi < payload.minMidi || sn.midi > payload.maxMidi) {
          errors.push(`sight-reading note[${i}] midi ${sn.midi} is outside allowed pitch range.`);
        }
        if (sn.clef !== payload.clef || sn.hand !== payload.hand) {
          errors.push(`sight-reading note[${i}] clef/hand must match single-staff ${payload.clef}/${payload.hand}.`);
        }
      } else {
        if (sn.midi < payload.minMidi || sn.midi > payload.maxMidi) {
          errors.push(`sight-reading note[${i}] midi ${sn.midi} is outside allowed pitch range.`);
        }
      }
      const pc = ((sn.midi % 12) + 12) % 12;
      const isUserSuppliedStage6 =
        payload.curriculumStage === 6 && payload.repertoireSourceMeta?.rightsStatus === 'user-supplied';
      if (!isUserSuppliedStage6 && !diatonicPcs.has(pc)) {
        errors.push(`sight-reading note[${i}] (${sn.noteName}) is outside key ${payload.keyLabel}.`);
      }
      if (!isUserSuppliedStage6 && !payload.allowAccidentals && sn.accidental !== '') {
        errors.push(`sight-reading note[${i}] (${sn.noteName}) introduces unallowed accidental.`);
      }
      if (!payload.allowEighths && sn.durationBeats < 1 - 0.001) {
        errors.push(`sight-reading note[${i}] duration (${sn.durationBeats}) uses unallowed subdivision.`);
      }
      const staffInfo = buildStaffPositionInfo(sn.midi, sn.clef, payload.preferFlats);
      if (
        sn.diatonicFromC4 !== staffInfo.diatonicFromC4 ||
        sn.staffStepFromBottomLine !== staffInfo.staffStepFromBottomLine
      ) {
        errors.push(`sight-reading note[${i}] staff geometry disagrees with buildStaffPositionInfo.`);
      }
      if (i > 0 && payload.hand !== 'both') {
        const leap = Math.abs(sn.midi - payload.notes[i - 1].midi);
        if (leap > payload.maxIntervalSemitones) {
          errors.push(
            `sight-reading leap (${leap} semitones) between notes ${i - 1} and ${i} exceeds maxIntervalSemitones (${payload.maxIntervalSemitones}).`
          );
        }
      }
      if (payload.hand !== 'both' && soundingEvents[i]) {
        if (
          Math.abs(sn.startBeat - soundingEvents[i].onsetBeat) > 0.01 ||
          Math.abs(sn.durationBeats - soundingEvents[i].durationBeats) > 0.01
        ) {
          errors.push(`sight-reading note[${i}] timing disagrees with rhythmEvents[${i}].`);
        }
      }
    }

    if (payload.expectedNotes.length !== payload.notes.length) {
      errors.push('sight-reading expectedNotes length must match payload.notes length.');
    }
    if (payload.curriculumStage === 6 && payload.stimulusSourceCategory === 'unfamiliar-repertoire') {
      if (!payload.repertoireSourceMeta || !payload.stimulusId) {
        errors.push('Stage 6 unrehearsed repertoire exercise must record repertoireSourceMeta and stimulusId.');
      }
      if (!payload.hiddenBeforeStart || !payload.hintsDisabled) {
        errors.push('Stage 6 unrehearsed repertoire protocol requires hiddenBeforeStart=true and hintsDisabled=true.');
      }
    }
  } else if (payload.kind === 'two-hand') {
    if (!exercise.piece) {
      errors.push('two-hand exercise must include a valid Piece.');
    } else {
      if (exercise.piece.sharpsOrFlats !== payload.sharpsOrFlats) {
        errors.push('two-hand piece.sharpsOrFlats disagrees with payload.sharpsOrFlats.');
      }
      if (exercise.piece.defaultHand !== 'both') {
        errors.push('two-hand piece.defaultHand must be "both".');
      }
      if (
        exercise.piece.timeSignature[0] !== payload.timeSignature[0] ||
        exercise.piece.timeSignature[1] !== payload.timeSignature[1]
      ) {
        errors.push('two-hand piece.timeSignature disagrees with payload.timeSignature.');
      }
    }

    const keyDef = KEY_SIGNATURE_CATALOG[payload.keyId];
    if (!keyDef) {
      errors.push(`two-hand references unknown keyId "${payload.keyId}".`);
    } else {
      if (keyDef.sharpsOrFlats !== payload.sharpsOrFlats || keyDef.preferFlats !== payload.preferFlats) {
        errors.push(
          `two-hand key signature (${payload.sharpsOrFlats}, flats=${payload.preferFlats}) disagrees with ${keyDef.label}.`
        );
      }
      if (!exercise.constraints.allowAccidentals && payload.sharpsOrFlats !== 0) {
        errors.push('two-hand has non-zero key signature while allowAccidentals=false.');
      }
    }

    const expectedBeatsPerMeasure = getBeatsPerMeasure(payload.timeSignature);
    if (Math.abs(payload.beatsPerMeasure - expectedBeatsPerMeasure) > 0.001) {
      errors.push('two-hand beatsPerMeasure disagrees with timeSignature.');
    }
    if (Math.abs(payload.totalBeats - payload.bars * expectedBeatsPerMeasure) > 0.001) {
      errors.push('two-hand totalBeats disagrees with bars * beatsPerMeasure.');
    }

    if (payload.rightHandNotes.length === 0 || payload.leftHandNotes.length === 0) {
      errors.push(
        'two-hand exercise must contain non-empty rightHandNotes and leftHandNotes parts.'
      );
    } else {
      const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
      const tonicTriadClasses: Readonly<Record<string, ReadonlySet<string>>> = {
        'c-major': new Set(['C', 'E', 'G']),
        'g-major': new Set(['G', 'B', 'D']),
        'f-major': new Set(['F', 'A', 'C']),
      };
      const expectedTriadClasses = tonicTriadClasses[payload.keyId];

      const validatePart = (
        partNotes: typeof payload.rightHandNotes,
        expectedHand: 'right' | 'left',
        expectedClef: 'treble' | 'bass'
      ) => {
        const sorted = [...partNotes].sort((a, b) => a.startBeat - b.startBeat);
        const measureDurations = new Array<number>(payload.bars).fill(0);

        for (let i = 0; i < sorted.length; i++) {
          const item = sorted[i];
          if (item.hand !== expectedHand || item.clef !== expectedClef) {
            errors.push(
              `two-hand ${expectedHand} note "${item.id}" must declare hand="${expectedHand}" and clef="${expectedClef}".`
            );
          }
          if (item.midi < minMidi || item.midi > maxMidi) {
            errors.push(
              `two-hand ${expectedHand} note "${item.id}" midi ${item.midi} is outside [${minMidi}, ${maxMidi}].`
            );
          }
          if (expectedHand === 'right' && item.midi < 60) {
            errors.push(
              `two-hand right-hand note "${item.id}" (${item.noteName}) drops below Middle C into left-hand territory.`
            );
          }
          if (expectedHand === 'left' && item.midi >= 60) {
            errors.push(
              `two-hand left-hand note "${item.id}" (${item.noteName}) crosses into right-hand treble territory.`
            );
          }
          const pc = ((item.midi % 12) + 12) % 12;
          if (!diatonicPcs.has(pc)) {
            errors.push(
              `two-hand note "${item.id}" (${item.noteName}) is outside key ${payload.keyLabel}.`
            );
          }
          if (
            expectedHand === 'left' &&
            item.role === 'accompaniment' &&
            payload.stage >= 3 &&
            expectedTriadClasses &&
            !expectedTriadClasses.has(`${item.letter}${item.accidental}`)
          ) {
            errors.push(
              `two-hand left-hand accompaniment note "${item.id}" (${item.noteName}) is not a tonic triad chord tone of ${payload.keyLabel}.`
            );
          }
          if (!exercise.constraints.allowAccidentals && item.accidental !== '') {
            errors.push(
              `two-hand note "${item.id}" (${item.noteName}) introduces unallowed accidental.`
            );
          }

          if (item.startBeat < -0.001 || item.startBeat + item.durationBeats > payload.totalBeats + 0.001) {
            errors.push(
              `two-hand ${expectedHand} note "${item.id}" exceeds [0, ${payload.totalBeats}].`
            );
          }

          const startBar = Math.floor((item.startBeat + 1e-6) / expectedBeatsPerMeasure);
          const endBar = Math.floor(
            (item.startBeat + item.durationBeats - 1e-6) / expectedBeatsPerMeasure
          );
          if (endBar > startBar) {
            errors.push(
              `two-hand ${expectedHand} note "${item.id}" (${item.startBeat}+${item.durationBeats}) crosses a barline untied.`
            );
          }
          if (startBar >= 0 && startBar < payload.bars) {
            measureDurations[startBar] += item.durationBeats;
          }

          if (i > 0) {
            const prev = sorted[i - 1];
            if (prev.startBeat + prev.durationBeats > item.startBeat + 0.001) {
              errors.push(
                `two-hand ${expectedHand} notes "${prev.id}" and "${item.id}" overlap within the same hand.`
              );
            }
          }

          const staffInfo = buildStaffPositionInfo(item.midi, item.clef, payload.preferFlats);
          if (item.diatonicFromC4 !== staffInfo.diatonicFromC4) {
            errors.push(
              `two-hand note "${item.id}" diatonicFromC4 (${item.diatonicFromC4}) disagrees with buildStaffPositionInfo.`
            );
          }
        }

        if (payload.pattern !== 'alternating-hands') {
          for (let b = 0; b < payload.bars; b++) {
            if (Math.abs(measureDurations[b] - expectedBeatsPerMeasure) > 0.01) {
              errors.push(
                `two-hand ${expectedHand} measure ${b + 1} sums to ${measureDurations[b]} beats (expected ${expectedBeatsPerMeasure}).`
              );
            }
          }
        }
      };

      validatePart(payload.rightHandNotes, 'right', 'treble');
      validatePart(payload.leftHandNotes, 'left', 'bass');

      // Check non-colliding pitch separation across hands
      const minRight = Math.min(...payload.rightHandNotes.map((n) => n.midi));
      const maxLeft = Math.max(...payload.leftHandNotes.map((n) => n.midi));
      if (minRight <= maxLeft) {
        errors.push(
          `two-hand hand collision: lowest right-hand pitch (${minRight}) must stay strictly above highest left-hand pitch (${maxLeft}).`
        );
      }

      // Verify simultaneous beats alignment
      const rhBeats = new Set(
        payload.rightHandNotes.map((n) => Math.round(n.startBeat * 1000) / 1000)
      );
      const lhBeats = new Set(
        payload.leftHandNotes.map((n) => Math.round(n.startBeat * 1000) / 1000)
      );
      const actualSimBeats = Array.from(rhBeats)
        .filter((b) => lhBeats.has(b))
        .sort((a, b) => a - b);

      if (payload.pattern === 'alternating-hands') {
        if (actualSimBeats.length !== 0 || payload.simultaneousBeats.length !== 0) {
          errors.push('two-hand stage 1 alternating-hands must have 0 simultaneous beats.');
        }
      } else if (actualSimBeats.length === 0) {
        errors.push(
          `two-hand pattern "${payload.pattern}" requires at least one simultaneous beat across both hands.`
        );
      }

      if (
        actualSimBeats.length !== payload.simultaneousBeats.length ||
        actualSimBeats.some((b, idx) => Math.abs(b - payload.simultaneousBeats[idx]) > 0.001)
      ) {
        errors.push('two-hand simultaneousBeats disagrees with actual aligned note startBeats.');
      }

      const simSet = new Set(actualSimBeats);
      for (const n of [...payload.rightHandNotes, ...payload.leftHandNotes]) {
        const quantized = Math.round(n.startBeat * 1000) / 1000;
        if (n.simultaneousWithOtherHand !== simSet.has(quantized)) {
          errors.push(`two-hand note "${n.id}" simultaneousWithOtherHand flag is out of sync.`);
        }
      }
    }

    if (payload.notes.length !== payload.rightHandNotes.length + payload.leftHandNotes.length) {
      errors.push('two-hand payload.notes length must equal rightHandNotes + leftHandNotes.');
    }
    if (payload.expectedNotes.length !== payload.notes.length) {
      errors.push('two-hand expectedNotes length must match payload.notes length.');
    }
  } else if (payload.kind === 'melody-imitation') {
    if (!exercise.piece) {
      errors.push('melody-imitation exercise must include a valid Piece.');
    }
    if (payload.notes.length < 2) {
      errors.push('melody-imitation phrase must contain at least 2 notes.');
    }
    if (payload.expectedMidis.length !== payload.notes.length) {
      errors.push('melody-imitation expectedMidis length must match payload.notes length.');
    }
    if (payload.expectedDurationsBeats.length !== payload.notes.length) {
      errors.push('melody-imitation expectedDurationsBeats length must match payload.notes length.');
    }
    if (payload.expectedNotes.length !== payload.notes.length) {
      errors.push('melody-imitation expectedNotes length must match payload.notes length.');
    }

    const keyDef = KEY_SIGNATURE_CATALOG[payload.keyId];
    if (!keyDef) {
      errors.push(`melody-imitation references unknown keyId "${payload.keyId}".`);
    } else if (!exercise.constraints.allowAccidentals && payload.sharpsOrFlats !== 0) {
      errors.push('melody-imitation has non-zero key signature while allowAccidentals=false.');
    }

    const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
    const beatsPerMeasure = getBeatsPerMeasure(payload.timeSignature);
    const msPerBeat = 60000 / Math.max(1, payload.tempoBpm);

    for (let i = 0; i < payload.notes.length; i++) {
      const item = payload.notes[i];
      if (item.midi < minMidi || item.midi > maxMidi) {
        errors.push(`melody-imitation note[${i}] midi ${item.midi} outside [${minMidi}, ${maxMidi}].`);
      }
      if (item.midi !== payload.expectedMidis[i]) {
        errors.push(`melody-imitation note[${i}] midi disagrees with expectedMidis[${i}].`);
      }
      if (Math.abs(item.durationBeats - payload.expectedDurationsBeats[i]) > 0.001) {
        errors.push(`melody-imitation note[${i}] duration disagrees with expectedDurationsBeats[${i}].`);
      }
      const pc = ((item.midi % 12) + 12) % 12;
      if (!diatonicPcs.has(pc)) {
        errors.push(`melody-imitation note[${i}] (${item.noteName}) is outside key ${payload.keyLabel}.`);
      }
      if (!exercise.constraints.allowAccidentals && item.accidental !== '') {
        errors.push(`melody-imitation note[${i}] (${item.noteName}) introduces unallowed accidental.`);
      }
      const expectedOnsetMs = Math.round(item.startBeat * msPerBeat);
      if (Math.abs(item.onsetMs - expectedOnsetMs) > 5) {
        errors.push(`melody-imitation note[${i}] onsetMs disagrees with startBeat and tempoBpm.`);
      }
      const startBar = Math.floor((item.startBeat + 1e-6) / beatsPerMeasure);
      const endBar = Math.floor((item.startBeat + item.durationBeats - 1e-6) / beatsPerMeasure);
      if (endBar > startBar) {
        errors.push(`melody-imitation note[${i}] crosses a barline untied.`);
      }
    }

    if (payload.anchorMidi !== payload.notes[0]?.midi) {
      errors.push('melody-imitation anchorMidi disagrees with first note.');
    }
    if (payload.memoryDelayMs < 0) {
      errors.push('melody-imitation memoryDelayMs cannot be negative.');
    }
    if (payload.stage <= 3) {
      const distinctDurs = new Set(payload.expectedDurationsBeats);
      if (distinctDurs.size > 1) {
        errors.push(`melody-imitation stage ${payload.stage} should not introduce mixed rhythms yet.`);
      }
    }

    if (payload.mode === 'identify-notation') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push('melody-imitation identify-notation requires expectedChoiceId and >= 2 choices.');
      } else {
        const matchCount = payload.choices.filter((c) => c.id === payload.expectedChoiceId).length;
        if (matchCount !== 1) {
          errors.push('melody-imitation choices must contain expectedChoiceId exactly once.');
        }
        const uniqueSeqs = new Set(payload.choices.map((c) => c.midis.join(',')));
        if (uniqueSeqs.size !== payload.choices.length) {
          errors.push('melody-imitation choices must have distinct MIDI sequences.');
        }
      }
    }

    if (payload.stageDTask) {
      if (payload.stageDTask.options.length < 2) {
        errors.push('Stage D task must provide >= 2 options.');
      }
      if (!payload.stageDTask.options.some((o) => o.id === payload.stageDTask?.expectedOptionId)) {
        errors.push('Stage D expectedOptionId must exist in options.');
      }
      if (
        payload.stageDTask.subFamily === 'chord-quality' &&
        !payload.stageDTask.inversionsTested &&
        (payload.stageDTask.inversion ?? 0) !== 0
      ) {
        errors.push('Stage D chord-quality must stay in root position unless inversionsTested is enabled.');
      }
    }

    if (payload.stageEDictation) {
      if (payload.stageEDictation.revealBeforeSubmit !== false || payload.revealBeforeSubmit !== false) {
        errors.push('Stage E dictation must enforce revealBeforeSubmit=false.');
      }
      if (
        payload.stageEDictation.subFamily === 'melodic-dictation' &&
        (!payload.stageEDictation.melodicEvents || payload.stageEDictation.melodicEvents.length < 2)
      ) {
        errors.push('Stage E melodic-dictation must contain >= 2 melodicEvents.');
      }
      if (
        payload.stageEDictation.subFamily === 'harmonic-dictation' &&
        (!payload.stageEDictation.harmonicEvents || payload.stageEDictation.harmonicEvents.length < 2)
      ) {
        errors.push('Stage E harmonic-dictation must contain >= 2 harmonicEvents.');
      }
    }

    if (payload.stageGCreative) {
      if (payload.stageGCreative.subFamily === 'harmonize-by-ear') {
        const validIds = payload.stageGCreative.validHarmonizationProgressionIds ?? [];
        if (validIds.length < 2) {
          errors.push('Stage G harmonize-by-ear must support multiple valid harmonization progressions (>= 2).');
        }
      } else if (payload.stageGCreative.improvisationConstraints) {
        if (payload.stageGCreative.improvisationConstraints.minNotes < 2) {
          errors.push('Stage G improvisation rubric requires minNotes >= 2.');
        }
        if (payload.stageGCreative.allowedScalePitchClasses.length < 5) {
          errors.push('Stage G improvisation must provide an explicit scale vocabulary.');
        }
      }
    }
  } else if (payload.kind === 'pedaling') {
    if (!exercise.piece) {
      errors.push('pedaling exercise must include a valid Piece.');
    }
    if (payload.bars < 2 || payload.sustainWindows.length !== payload.bars) {
      errors.push('pedaling exercise requires >= 2 bars and one sustainWindow per bar.');
    }
    if (!payload.requiresPhysicalHardwareVerification) {
      errors.push('pedaling payload must explicitly set requiresPhysicalHardwareVerification=true.');
    }
    for (let i = 0; i < payload.sustainWindows.length; i++) {
      const w = payload.sustainWindows[i];
      if (w.measureIndex !== i) {
        errors.push(`pedaling sustainWindows[${i}].measureIndex must equal ${i}.`);
      }
      if (w.releaseWindowEndBeat < w.releaseWindowStartBeat) {
        errors.push(`pedaling sustainWindows[${i}] has invalid release window.`);
      }
      if (w.catchWindowEndBeat < w.catchWindowStartBeat) {
        errors.push(`pedaling sustainWindows[${i}] has invalid catch window.`);
      }
      if (w.attackBeat < 0 || w.attackBeat >= payload.totalBeats) {
        errors.push(`pedaling sustainWindows[${i}] attackBeat is out of bounds.`);
      }
    }
    if (payload.expectedNotes.length === 0) {
      errors.push('pedaling expectedNotes must not be empty.');
    }
  } else if (payload.kind === 'chord-progression') {
    if (!exercise.piece) {
      errors.push('chord-progression exercise must include a valid Piece.');
    }
    if (payload.steps.length < 2) {
      errors.push('chord-progression requires at least 2 harmonic steps.');
    }
    const keyDef = KEY_SIGNATURE_CATALOG[payload.keyId];
    if (!keyDef) {
      errors.push(`chord-progression references unknown keyId "${payload.keyId}".`);
    }
    const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
    const noteLabelToPc = (label: string): number | null => {
      const m = /^([A-G])(#|b|##|bb)?$/.exec(label.trim());
      if (!m) return null;
      const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : m[2] === '##' ? 2 : m[2] === 'bb' ? -2 : 0;
      return (((base[m[1]] + acc) % 12) + 12) % 12;
    };

    for (let i = 0; i < payload.steps.length; i++) {
      const st = payload.steps[i];
      if (st.rhMidis.length < 3 || st.chordPitchClasses.length < 3) {
        errors.push(`chord-progression step[${i}] must have >= 3 RH chord tones.`);
      }
      if (st.bassMidi < minMidi || st.bassMidi > maxMidi) {
        errors.push(`chord-progression step[${i}] bassMidi is out of range.`);
      }
      const rootPc = noteLabelToPc(st.rootLabel);
      if (rootPc === null) {
        errors.push(`chord-progression step[${i}] has invalid rootLabel "${st.rootLabel}".`);
      } else {
        const expectedOffsets =
          st.quality === 'major' ? [0, 4, 7] : st.quality === 'minor' ? [0, 3, 7] : [0, 3, 6];
        const expectedTriadPcs = expectedOffsets.map((o) => (rootPc + o) % 12);
        const sortedRh = [...st.rhMidis].sort((a, b) => a - b);
        if (sortedRh.some((m, idx) => idx > 0 && sortedRh[idx - 1] === m)) {
          errors.push(`chord-progression step[${i}] rhMidis contains duplicate pitches.`);
        }
        const rhPcs = sortedRh.map((m) => ((m % 12) + 12) % 12);
        if (!expectedTriadPcs.every((pc) => rhPcs.includes(pc)) || !rhPcs.every((pc) => expectedTriadPcs.includes(pc))) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) RH pitches [${rhPcs.join(',')}] do not spell ${st.rootLabel} ${st.quality}.`
          );
        }
        const expectedLowestRhPc = expectedTriadPcs[st.inversion] ?? expectedTriadPcs[0];
        if (rhPcs[0] !== expectedLowestRhPc) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) inversion ${st.inversion} disagrees with lowest RH tone pc=${rhPcs[0]}.`
          );
        }
        const slashParts = st.chordSymbol.split('/');
        const expectedBassPc =
          slashParts.length === 2 ? (noteLabelToPc(slashParts[1]) ?? rootPc) : rootPc;
        const actualBassPc = ((st.bassMidi % 12) + 12) % 12;
        if (actualBassPc !== expectedBassPc) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) bassMidi pc=${actualBassPc} disagrees with symbol bass pc=${expectedBassPc}.`
          );
        }
        if (keyDef && (!diatonicPcs.has(actualBassPc) || rhPcs.some((pc) => !diatonicPcs.has(pc)))) {
          errors.push(
            `chord-progression step[${i}] (${st.chordSymbol}) uses non-diatonic pitch in ${payload.keyLabel}.`
          );
        }
      }
      if (i > 0) {
        const expectedCommon = countCommonToneRetention(payload.steps[i - 1].rhMidis, st.rhMidis);
        if (st.commonTonesFromPrev !== expectedCommon) {
          errors.push(
            `chord-progression step[${i}] commonTonesFromPrev (${st.commonTonesFromPrev}) disagrees with ${expectedCommon}.`
          );
        }
      }
    }
    if (payload.mode === 'identify-progression') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push('chord-progression identify mode requires choices and expectedChoiceId.');
      } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
        errors.push('chord-progression choices must include expectedChoiceId.');
      }
    }
  } else if (payload.kind === 'arpeggio-pattern') {
    if (!exercise.piece) {
      errors.push('arpeggio-pattern exercise must include a valid Piece.');
    }
    if (payload.sequenceItems.length < 4 || payload.expectedNotes.length !== payload.sequenceItems.length) {
      errors.push('arpeggio-pattern must have >= 4 notes matching expectedNotes length.');
    }
    if (!payload.ergonomicDisclosure.trim()) {
      errors.push('arpeggio-pattern must include an honest ergonomicDisclosure.');
    }
    const chordTonePcsBySymbol: Record<string, readonly number[]> = {
      C: [0, 4, 7],
      F: [5, 9, 0],
      G: [7, 11, 2],
      Bb: [10, 2, 5],
    };
    for (const item of payload.sequenceItems) {
      const allowedPcs = chordTonePcsBySymbol[item.chordSymbol];
      if (allowedPcs) {
        const pc = ((item.midi % 12) + 12) % 12;
        if (!allowedPcs.includes(pc)) {
          errors.push(
            `arpeggio-pattern note "${item.id}" (${item.noteName}) is not a chord tone of ${item.chordSymbol}.`
          );
        }
      }
    }
    for (let bar = 0; bar < payload.bars; bar++) {
      const barAlbertiNotes = payload.sequenceItems
        .filter((n) => n.measureIndex === bar && n.patternRole !== 'blocked' && n.patternRole !== 'melody')
        .sort((a, b) => a.startBeat - b.startBeat);
      if (
        (payload.patternType === 'alberti-bass' || payload.patternType === 'alberti-with-melody') &&
        barAlbertiNotes.length === 4
      ) {
        const [low, high1, mid, high2] = barAlbertiNotes;
        if (!(low.midi < mid.midi && mid.midi < high1.midi && high1.midi === high2.midi)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} Alberti pattern must follow low < middle < high with repeated top tone.`
          );
        }
      } else if (payload.patternType === 'three-note-broken' && barAlbertiNotes.length === 4) {
        const [low, mid1, high, mid2] = barAlbertiNotes;
        if (!(low.midi < mid1.midi && mid1.midi < high.midi && mid1.midi === mid2.midi)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} three-note-broken pattern must follow low < middle < high -> middle.`
          );
        }
      } else if (payload.patternType === 'four-note-octave' && barAlbertiNotes.length === 4) {
        const [p0, p1, p2, p3] = barAlbertiNotes;
        if (!(p0.midi < p1.midi && p1.midi < p2.midi && p2.midi < p3.midi && p3.midi - p0.midi === 12)) {
          errors.push(
            `arpeggio-pattern bar ${bar + 1} four-note-octave must ascend to an exact octave.`
          );
        }
      }
    }
    if (payload.patternType === 'alberti-with-melody') {
      const rightNotes = payload.sequenceItems.filter((n) => n.hand === 'right');
      const leftNotes = payload.sequenceItems.filter((n) => n.hand === 'left');
      if (rightNotes.length === 0 || leftNotes.length === 0) {
        errors.push('alberti-with-melody must include both left-hand Alberti notes and right-hand melody notes.');
      } else {
        const minRh = Math.min(...rightNotes.map((n) => n.midi));
        const maxLh = Math.max(...leftNotes.map((n) => n.midi));
        if (minRh <= maxLh) {
          errors.push('alberti-with-melody right-hand melody overlaps left-hand Alberti register.');
        }
      }
    }
  } else if (payload.kind === 'seventh-chord-harmony') {
    if (!exercise.piece) {
      errors.push('seventh-chord-harmony exercise must include a valid Piece.');
    }
    if (payload.chords.length === 0) {
      errors.push('seventh-chord-harmony must include at least one chord step.');
    }
    const seventhOffsets: Record<string, readonly [number, number, number, number]> = {
      maj7: [0, 4, 7, 11],
      dom7: [0, 4, 7, 10],
      m7: [0, 3, 7, 10],
      m7b5: [0, 3, 6, 10],
    };
    for (let i = 0; i < payload.chords.length; i++) {
      const ch = payload.chords[i];
      const offsets = seventhOffsets[ch.quality];
      if (!offsets) {
        errors.push(`seventh-chord step[${i}] has invalid quality "${ch.quality}".`);
        continue;
      }
      if (ch.isShellVoicing && ch.quality === 'm7b5') {
        errors.push('seventh-chord 3-note shell voicing cannot represent m7b5 unambiguously without the b5.');
      }
      const allowedOffsets = ch.isShellVoicing ? [offsets[0], offsets[1], offsets[3]] : [...offsets];
      const expectedPcs = allowedOffsets.map((o) => (ch.rootPc + o) % 12);
      const actualPcs = ch.allMidis.map((m) => ((m % 12) + 12) % 12);
      if (!expectedPcs.every((pc) => actualPcs.includes(pc)) || !actualPcs.every((pc) => expectedPcs.includes(pc))) {
        errors.push(
          `seventh-chord step[${i}] (${ch.chordSymbol}) pitches [${actualPcs.join(',')}] disagree with ${ch.quality}.`
        );
      }
      const expectedGuidePcs = [(ch.rootPc + offsets[1]) % 12, (ch.rootPc + offsets[3]) % 12];
      const actualGuidePcs = ch.guideMidis.map((m) => ((m % 12) + 12) % 12);
      if (!expectedGuidePcs.every((pc) => actualGuidePcs.includes(pc))) {
        errors.push(`seventh-chord step[${i}] (${ch.chordSymbol}) guideMidis do not contain exact 3rd & 7th.`);
      }
      if (!ch.isShellVoicing) {
        const sortedMidis = [...ch.allMidis].sort((a, b) => a - b);
        const bassPc = ((sortedMidis[0] % 12) + 12) % 12;
        const expectedInvBassPc = (ch.rootPc + offsets[ch.inversion]) % 12;
        if (sortedMidis.length !== 4 || bassPc !== expectedInvBassPc) {
          errors.push(
            `seventh-chord step[${i}] (${ch.chordSymbol}) inversion ${ch.inversion} disagrees with lowest pitch.`
          );
        }
      }
    }
    if (payload.mode === 'perform-ii-v-i') {
      if (payload.chords.length !== 3) {
        errors.push('seventh-chord-harmony perform-ii-v-i requires 3 chords (ii-V-I).');
      } else {
        const [ii, v, iChord] = payload.chords;
        if (ii.quality !== 'm7' || v.quality !== 'dom7' || iChord.quality !== 'maj7') {
          errors.push('seventh-chord perform-ii-v-i must sequence m7 -> dom7 -> maj7.');
        }
        if (((v.rootPc - ii.rootPc + 12) % 12) !== 5 || ((iChord.rootPc - v.rootPc + 12) % 12) !== 5) {
          errors.push('seventh-chord perform-ii-v-i roots must move cleanly around the cycle of fourths (ii -> V -> I).');
        }
        const res = verifyIiViGuideToneResolution({
          iiGuideMidis: [ii.guideMidis[0], ii.guideMidis[1]],
          vGuideMidis: [v.guideMidis[0], v.guideMidis[1]],
          iGuideMidis: [iChord.guideMidis[0], iChord.guideMidis[1]],
        });
        if (!res.valid) {
          errors.push(res.reason ?? 'ii-V-I guide tones failed voice-leading check.');
        }
      }
    }
    if (payload.mode === 'identify-seventh') {
      if (!payload.expectedChoiceId || !payload.choices || payload.choices.length < 2) {
        errors.push('seventh-chord identify mode requires choices and expectedChoiceId.');
      } else if (!payload.choices.some((c) => c.id === payload.expectedChoiceId)) {
        errors.push('seventh-chord choices must include expectedChoiceId.');
      }
    }
  } else if (payload.kind === 'blues-groove') {
    if (!exercise.piece) {
      errors.push('blues-groove exercise must include a valid Piece.');
    }
    const spec = BLUES_SCALE_SPECS[payload.bluesKeyId];
    if (!spec) {
      errors.push(`blues-groove references unknown bluesKeyId "${payload.bluesKeyId}".`);
    } else {
      const scalePcSet = new Set(spec.pitchClasses);
      const melodyNotes = payload.rightHandNotes.length > 0 ? payload.rightHandNotes : payload.leftHandNotes;
      const usesBlueNote = melodyNotes.some(
        (n) => ((n.midi % 12) + 12) % 12 === spec.blueNotePitchClass
      );
      if (melodyNotes.length > 0 && !usesBlueNote) {
        errors.push(`blues-groove sequence must explicitly use the ${spec.label} blue note.`);
      }
      for (const n of payload.rightHandNotes) {
        const pc = ((n.midi % 12) + 12) % 12;
        if (!scalePcSet.has(pc)) {
          errors.push(`blues-groove RH note midi=${n.midi} is outside ${spec.label}.`);
        }
      }
      const lastMelody = melodyNotes[melodyNotes.length - 1];
      if (lastMelody) {
        const lastPc = ((lastMelody.midi % 12) + 12) % 12;
        if (!payload.targetResolutionPitchClasses.includes(lastPc)) {
          errors.push('blues-groove melody must resolve on a valid target resolution tone.');
        }
      }
    }
    if (
      payload.swingRatioWindow.length !== 2 ||
      payload.swingRatioWindow[0] <= 1 ||
      payload.swingRatioWindow[1] < payload.swingRatioWindow[0]
    ) {
      errors.push('blues-groove swingRatioWindow must satisfy 1 < min <= max.');
    } else {
      const rhDurs = payload.rightHandNotes.map((n) => n.durationBeats);
      let hasSwingPair = false;
      for (let i = 0; i < rhDurs.length - 1; i++) {
        if (rhDurs[i] < 1 && rhDurs[i + 1] < rhDurs[i]) {
          const ratio = rhDurs[i] / Math.max(0.01, rhDurs[i + 1]);
          if (ratio >= payload.swingRatioWindow[0] && ratio <= payload.swingRatioWindow[1]) {
            hasSwingPair = true;
            break;
          }
        }
      }
      if (payload.rightHandNotes.length > 0 && !hasSwingPair) {
        errors.push('blues-groove rightHandNotes must include swung long-short subdivisions inside swingRatioWindow.');
      }
    }
    if (payload.mode === 'shuffle-groove') {
      if (payload.leftHandNotes.length === 0) {
        errors.push('blues-groove shuffle-groove requires left-hand shuffle ostinato notes.');
      } else if (payload.rightHandNotes.length > 0) {
        const minRh = Math.min(...payload.rightHandNotes.map((n) => n.midi));
        const maxLh = Math.max(...payload.leftHandNotes.map((n) => n.midi));
        if (minRh <= maxLh) {
          errors.push('blues-groove shuffle-groove right-hand phrase collides with left-hand ostinato register.');
        }
      }
    }
  } else if (payload.kind === 'polyphonic-counterpoint') {
    if (!exercise.piece) {
      errors.push('polyphonic-counterpoint exercise must include a valid Piece.');
    }
    if (payload.voices.length !== 2) {
      errors.push('polyphonic-counterpoint must define exactly 2 independent voice streams.');
    } else {
      const [upper, lower] = payload.voices;
      const diatonicPcs = getDiatonicScalePitchClasses(payload.keyId);
      if (upper.notes.length === 0 || lower.notes.length === 0) {
        errors.push('polyphonic-counterpoint both voices must be non-empty.');
      } else {
        const minUpper = Math.min(...upper.notes.map((n) => n.midi));
        const maxLower = Math.max(...lower.notes.map((n) => n.midi));
        if (minUpper <= maxLower) {
          errors.push('polyphonic-counterpoint voices cross or overlap in register.');
        }
        for (const stream of [upper, lower]) {
          const sorted = [...stream.notes].sort((a, b) => a.startBeat - b.startBeat);
          for (let i = 0; i < sorted.length; i++) {
            const pc = ((sorted[i].midi % 12) + 12) % 12;
            if (!diatonicPcs.has(pc)) {
              errors.push(`polyphonic-counterpoint ${stream.voiceId} note midi=${sorted[i].midi} is outside ${payload.keyLabel}.`);
            }
            if (i > 0 && sorted[i - 1].startBeat + sorted[i - 1].durationBeats > sorted[i].startBeat + 0.001) {
              errors.push(`polyphonic-counterpoint ${stream.voiceId} notes overlap within the same voice.`);
            }
          }
        }
        const upperOnsets = new Set(upper.notes.map((n) => n.startBeat));
        const lowerOnsets = new Set(lower.notes.map((n) => n.startBeat));
        let symDiff = 0;
        for (const b of upperOnsets) if (!lowerOnsets.has(b)) symDiff++;
        for (const b of lowerOnsets) if (!upperOnsets.has(b)) symDiff++;
        if (symDiff !== payload.independentOnsetCount) {
          errors.push(
            `polyphonic-counterpoint independentOnsetCount (${payload.independentOnsetCount}) disagrees with actual ${symDiff}.`
          );
        }
        if (symDiff < 2) {
          errors.push('polyphonic-counterpoint requires rhythmic independence across voices.');
        }
      }
    }
  } else if (payload.kind === 'creative-task') {
    const validStages = new Set(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7']);
    if (!validStages.has(payload.creativeStage)) {
      errors.push(`creative-task invalid creativeStage "${String(payload.creativeStage)}".`);
    }
    if (!Array.isArray(payload.allowedPitchClasses) || payload.allowedPitchClasses.length === 0) {
      errors.push('creative-task requires non-empty allowedPitchClasses.');
    }
    if (
      !Number.isInteger(payload.constraints.minNotes) ||
      payload.constraints.minNotes < 1 ||
      payload.constraints.maxNotes < payload.constraints.minNotes
    ) {
      errors.push('creative-task constraints require 1 <= minNotes <= maxNotes.');
    }
    if (payload.constraints.minMidi >= payload.constraints.maxMidi) {
      errors.push('creative-task constraints require minMidi < maxMidi.');
    }
    if (!Array.isArray(payload.targetSkillIds) || payload.targetSkillIds.length === 0) {
      errors.push('creative-task requires at least one targetSkillId.');
    }
    if (!payload.evaluatorVersion || !payload.evaluatorVersion.trim()) {
      errors.push('creative-task requires a non-empty evaluatorVersion.');
    }
    if (!Array.isArray(payload.reflectionPrompts) || payload.reflectionPrompts.length === 0) {
      errors.push('creative-task requires at least one reflectionPrompt.');
    }
    if (payload.meter.beatsPerMeasure <= 0 || payload.meter.bars <= 0) {
      errors.push('creative-task meter requires positive beatsPerMeasure and bars.');
    }
    if (
      payload.creativeStage === 'C2' &&
      (!payload.constraints.motifSourceMidis || payload.constraints.motifSourceMidis.length < 2)
    ) {
      errors.push('creative-task stage C2 requires motifSourceMidis with at least 2 pitches.');
    }
    if (payload.creativeStage === 'C3' && !payload.constraints.chordClustersExpected) {
      errors.push('creative-task stage C3 requires chordClustersExpected=true.');
    }
    if (
      payload.creativeStage === 'C6' &&
      (payload.requiredForm !== 'A-B-A' ||
        !payload.constraints.requiredFormSections?.includes('A') ||
        !payload.constraints.requiredFormSections?.includes('B'))
    ) {
      errors.push('creative-task stage C6 requires A-B-A requiredForm and A/B sections.');
    }
  }

  return { valid: errors.length === 0, errors };
}
