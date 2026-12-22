import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import {
  ExerciseAnswerPayload,
  GeneratedExercise,
  SightReadingNoteItem,
} from '../exerciseTypes';
import { countGrandStaffClefCrossings } from '../generators/grandStaffReadingGenerator';
import { getDiatonicScalePitchClasses } from '../generators/sightReadingExerciseGenerator';
import { KEY_SIGNATURE_CATALOG, buildStaffPositionInfo } from '../musicalContracts';
import { validateStructuredRhythmEvents } from '../rhythmNotation';

export type ReadingPayload = Extract<
  ExerciseAnswerPayload,
  {
    kind:
      | 'grand-staff'
      | 'sight-reading'
      | 'two-hand'
      | 'melody-imitation'
      | 'pedaling';
  }
>;

export function validateReadingPayload(
  exercise: GeneratedExercise,
  payload: ReadingPayload,
  minMidi: number,
  maxMidi: number,
  errors: string[]
): void {
  if (payload.kind === 'grand-staff') {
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
    if (!payload.cc64HardwareTested || payload.measuresHalfPedalAndFootTechnique !== false) {
      errors.push('pedaling payload must explicitly set cc64HardwareTested=true and measuresHalfPedalAndFootTechnique=false.');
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
  }
}
