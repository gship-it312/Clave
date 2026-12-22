import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { ExerciseAnswerPayload, GeneratedExercise } from '../exerciseTypes';
import { analyzeWrittenInterval, analyzeWrittenTriad } from '../harmonyTheory';
import { NoteLetter } from '../musicalContracts';
import { RHYTHM_SYMBOL_METADATA, validateStructuredRhythmEvents } from '../rhythmNotation';
import { lookupScalePattern, validateScalePatternDefinition } from '../scaleDefinitions';

export type FoundationPayload = Extract<
  ExerciseAnswerPayload,
  {
    kind:
      | 'note-recognition'
      | 'keyboard-finding'
      | 'sequence-performance'
      | 'rhythm'
      | 'scale'
      | 'interval'
      | 'chord';
  }
>;

export function validateFoundationPayload(
  exercise: GeneratedExercise,
  payload: FoundationPayload,
  minMidi: number,
  maxMidi: number,
  errors: string[]
): void {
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
  }
}
