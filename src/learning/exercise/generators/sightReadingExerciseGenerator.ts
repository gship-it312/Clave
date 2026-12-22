import { NoteEvent, Piece, PracticeMode } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import {
  ExerciseConstraints,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  RhythmSymbolKind,
  SightReadingAnswerPayload,
  SightReadingDimensionFocus,
  SightReadingNoteItem,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  KEY_SIGNATURE_CATALOG,
  StaffClef,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { buildStructuredRhythmEvents } from '../rhythmNotation';
import { createSeededRng, deriveSeed } from '../seededRandom';
import {
  CuratedUnrehearsedExcerpt,
  selectUnrehearsedSightReadingExcerpt,
} from '../../../data/unrehearsedSightReadingPool';

import {
  CURRICULUM_STAGE_LABELS,
  DIMENSION_LABELS,
  KEY_SCALE_STEPS,
  TWO_HAND_SR_DIMENSIONS,
  buildDiatonicScalePool,
  getDiatonicScalePitchClasses,
  getRhythmCellPool,
} from './sightReading/sightReadingConstants';
import {
  parseSightReadingStage,
  resolveStageAndFocus,
  usesExtendedCurriculumStage,
} from './sightReading/sightReadingStageRouting';
import {
  assignFingeringsAndCountShifts,
  generateContourNotes,
} from './sightReading/sightReadingPhraseBuilder';

export const SIGHT_READING_GENERATOR_ID = 'sight-reading-v1';
export const SIGHT_READING_GENERATOR_VERSION = 1;

export { getDiatonicScalePitchClasses, parseSightReadingStage };

export const sightReadingExerciseGenerator: ExerciseGeneratorDefinition = {
  generatorId: SIGHT_READING_GENERATOR_ID,
  generatorVersion: SIGHT_READING_GENERATOR_VERSION,
  supportedTypes: ['simple-sight-reading'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 72,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 68,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'right',
    hintAvailable: true,
  },

  validateConfig(config: ExerciseGeneratorConfig): ExerciseValidationResult {
    const errors: string[] = [];
    const c = config.constraints;
    const extended = usesExtendedCurriculumStage(config);
    const explicitStage = parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage);
    const twoHandAllowed =
      extended &&
      ((explicitStage ?? 0) >= 2 ||
        (c.sightReadingDimension && TWO_HAND_SR_DIMENSIONS.has(c.sightReadingDimension)) ||
        (explicitStage === undefined && config.difficulty >= 7));

    if (!twoHandAllowed) {
      if (c.clef === 'grand') {
        errors.push(
          'Elementary sight-reading v1 is strictly single-staff; grand staff belongs to two-hand coordination (WP 10.6).'
        );
      }
      if (c.hand === 'both') {
        errors.push(
          'Elementary sight-reading v1 trains single-hand reading ("right" on treble or "left" on bass).'
        );
      }
      if (c.clef === 'treble' && c.hand === 'left') {
        errors.push('Treble clef sight-reading requires hand="right".');
      }
      if (c.clef === 'bass' && c.hand === 'right') {
        errors.push('Bass clef sight-reading requires hand="left".');
      }
    }
    if (c.bars > 4) {
      errors.push('Elementary sight-reading excerpts should remain short (1 to 4 bars).');
    }
    if (c.timeSignature[1] !== 4 || c.timeSignature[0] < 2 || c.timeSignature[0] > 4) {
      errors.push('Elementary sight-reading v1 supports 2/4, 3/4, or 4/4 meters.');
    }
    if (
      c.scaleKeyId &&
      !KEY_SCALE_STEPS[c.scaleKeyId]
    ) {
      errors.push(
        `Unsupported sight-reading key "${c.scaleKeyId}". Supported keys: c-major, g-major, f-major, d-major, and a-minor.`
      );
    }
    if (
      c.allowAccidentals === false &&
      ((c.scaleKeyId && c.scaleKeyId !== 'c-major' && c.scaleKeyId !== 'a-minor') ||
        (c.sharpsOrFlats !== undefined && c.sharpsOrFlats !== 0))
    ) {
      errors.push(
        'Non-C-Major key signature contradicts constraints.allowAccidentals=false.'
      );
    }

    // Check that at least 4 diatonic notes exist inside requested MIDI range
    const keyId =
      c.scaleKeyId ??
      (c.sharpsOrFlats === 2
        ? 'd-major'
        : c.sharpsOrFlats === 1
          ? 'g-major'
          : c.sharpsOrFlats === -1
            ? 'f-major'
            : 'c-major');
    const pool = buildDiatonicScalePool({
      keyId,
      minMidi: c.minMidi,
      maxMidi: c.maxMidi,
    });
    if (pool.length < 4) {
      errors.push(
        `Range [${c.minMidi}, ${c.maxMidi}] contains fewer than 4 diatonic notes in ${keyId}.`
      );
    }

    return { valid: errors.length === 0, errors };
  },

  generate(config: ExerciseGeneratorConfig, createdAt = Date.now()): GeneratedExercise {
    // Extended Clave 17 Stages (alternating staves + two-hand reading Stages 3..6)
    if (usesExtendedCurriculumStage(config)) {
      const c = config.constraints;
      const requestedStage: 1 | 2 | 3 | 4 | 5 | 6 =
        parseSightReadingStage(c.pedagogicalStage ?? c.sightReadingStage) ??
        (c.sightReadingDimension === 'alternating-staves'
          ? 2
          : c.sightReadingDimension === 'two-hand-simple'
            ? 3
            : c.sightReadingDimension === 'two-hand-independent'
              ? 4
              : c.sightReadingDimension === 'unfamiliar-continuity'
                ? 5
                : c.sightReadingDimension === 'repertoire-transfer'
                  ? 6
                  : config.difficulty >= 9
                    ? 6
                    : config.difficulty >= 8
                      ? 5
                      : 4);

      if (
        requestedStage >= 2 &&
        (requestedStage >= 3 ||
          c.sightReadingDimension === 'alternating-staves' ||
          c.clef === 'grand' ||
          c.hand === 'both' ||
          c.pedagogicalStage !== undefined)
      ) {
        const rng = createSeededRng(deriveSeed(config.seed, `sr-ext-${requestedStage}`));
        const dimensionFocus: SightReadingDimensionFocus =
          c.sightReadingDimension ??
          (requestedStage === 2
            ? 'alternating-staves'
            : requestedStage === 3
              ? 'two-hand-simple'
              : requestedStage === 4
                ? 'two-hand-independent'
                : requestedStage === 5
                  ? 'unfamiliar-continuity'
                  : 'repertoire-transfer');

        const stage6Selection =
          requestedStage === 6
            ? selectUnrehearsedSightReadingExcerpt({
                seenStimulusIds: c.seenStimulusIds,
                exposureRecords: c.repertoireExposureRecords,
                rehearsedPieceIds: c.rehearsedPieceIds,
                customPieces: c.customRepertoirePieces,
                seed: config.seed,
                forceGeneratedFallback: c.forceGeneratedFallback,
              })
            : null;
        const repertoireExcerpt: CuratedUnrehearsedExcerpt | null = stage6Selection?.excerpt ?? null;

        const keyId =
          repertoireExcerpt?.keyId ??
          (c.scaleKeyId && KEY_SCALE_STEPS[c.scaleKeyId]
            ? c.scaleKeyId
            : requestedStage >= 5
              ? rng.pick(['g-major', 'f-major', 'd-major', 'a-minor'] as const)
              : 'c-major');
        const keyDef = KEY_SIGNATURE_CATALOG[keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];
        const timeSignature: [number, number] = repertoireExcerpt
          ? [...repertoireExcerpt.timeSignature] as [number, number]
          : c.timeSignature &&
              (c.timeSignature[0] === 2 || c.timeSignature[0] === 3 || c.timeSignature[0] === 4) &&
              c.timeSignature[1] === 4
            ? c.timeSignature
            : [4, 4];
        const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
        const bars = repertoireExcerpt
          ? repertoireExcerpt.bars
          : Math.max(2, Math.min(4, c.bars || 2));
        const totalBeats = bars * beatsPerMeasure;
        const tempoBpm = repertoireExcerpt
          ? repertoireExcerpt.tempoBpm
          : Math.max(58, Math.min(92, c.tempoBpm || (requestedStage >= 5 ? 74 : 68)));

        const noteItems: SightReadingNoteItem[] = [];
        const noteEvents: NoteEvent[] = [];
        const rhRhythmOnsets: number[] = [];
        const rhRhythmDurs: number[] = [];
        let noteIdx = 0;

        if (repertoireExcerpt) {
          for (const rawNote of repertoireExcerpt.notes) {
            const hand: 'right' | 'left' = rawNote.hand === 'left' ? 'left' : 'right';
            const clef: StaffClef = hand === 'left' ? 'bass' : 'treble';
            const pitch = buildPitchSpelling(rawNote.midi, keyDef.preferFlats);
            const staff = buildStaffPositionInfo(rawNote.midi, clef, keyDef.preferFlats);
            const finger = (rawNote.finger ?? (hand === 'right' ? 3 : 3)) as 1 | 2 | 3 | 4 | 5;
            const measureIndex = Math.max(0, Math.floor((rawNote.startBeat + 1e-6) / beatsPerMeasure));
            const beatInMeasure = Math.round((rawNote.startBeat - measureIndex * beatsPerMeasure) * 1000) / 1000;
            const sym: RhythmSymbolKind =
              rawNote.durationBeats >= 4
                ? 'whole'
                : rawNote.durationBeats >= 3
                  ? 'dotted-half'
                  : rawNote.durationBeats >= 2
                    ? 'half'
                    : rawNote.durationBeats >= 1.5
                      ? 'dotted-quarter'
                      : rawNote.durationBeats < 1
                        ? 'eighth'
                        : 'quarter';
            const ev = toNoteEvent(
              {
                pitch,
                staff,
                hand,
                finger,
                startBeat: rawNote.startBeat,
                durationBeats: rawNote.durationBeats,
                velocity: rawNote.velocity ?? 84,
              },
              `sr-n${noteIdx + 1}`
            );
            noteEvents.push(ev);
            noteItems.push({
              index: noteIdx++,
              midi: rawNote.midi,
              noteName: pitch.formattedName,
              letter: pitch.letter,
              accidental: pitch.accidentalSymbol,
              octave: pitch.octave,
              diatonicFromC4: staff.diatonicFromC4,
              clef,
              hand,
              staffStepFromBottomLine: staff.staffStepFromBottomLine,
              ledgerLines: staff.ledgerLines,
              finger,
              startBeat: rawNote.startBeat,
              durationBeats: rawNote.durationBeats,
              measureIndex,
              beatInMeasure,
              symbol: sym,
            });
            if (hand === 'right') {
              rhRhythmOnsets.push(rawNote.startBeat);
              rhRhythmDurs.push(rawNote.durationBeats);
            }
          }
          if (rhRhythmOnsets.length === 0) {
            for (const item of noteItems) {
              rhRhythmOnsets.push(item.startBeat);
              rhRhythmDurs.push(item.durationBeats);
            }
          }
        } else {
          const rhPool = buildDiatonicScalePool({ keyId, minMidi: 60, maxMidi: 72 });
          const lhPool = buildDiatonicScalePool({ keyId, minMidi: 48, maxMidi: 57 });

          for (let bar = 0; bar < bars; bar++) {
            const barStart = bar * beatsPerMeasure;
            if (dimensionFocus === 'alternating-staves') {
              const isTrebleBar = bar % 2 === 0;
              const pool = isTrebleBar ? rhPool : lhPool;
              const clef: StaffClef = isTrebleBar ? 'treble' : 'bass';
              const hand: 'right' | 'left' = isTrebleBar ? 'right' : 'left';
              const barMidis = generateContourNotes({
                pool,
                count: beatsPerMeasure,
                maxIntervalSemitones: 4,
                allowPositionShifts: false,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 17,
              });
              barMidis.forEach((m, bIdx) => {
                const startBeat = barStart + bIdx;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, clef, keyDef.preferFlats);
                const finger = (hand === 'right' ? Math.min(5, Math.max(1, (bIdx % 4) + 1)) : Math.min(5, Math.max(1, 5 - (bIdx % 4)))) as 1 | 2 | 3 | 4 | 5;
                const ev = toNoteEvent({ pitch, staff, hand, finger, startBeat, durationBeats: 1, velocity: 82 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef,
                  hand,
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger,
                  startBeat,
                  durationBeats: 1,
                  measureIndex: bar,
                  beatInMeasure: bIdx,
                  symbol: 'quarter',
                });
                rhRhythmOnsets.push(startBeat);
                rhRhythmDurs.push(1);
              });
            } else {
              // Simultaneous two-hand sight-reading (Stages 3..6 generated fallback)
              const lhBeats = requestedStage === 3 ? [0, 2] : [0];
              const lhDur = requestedStage === 3 ? Math.min(2, beatsPerMeasure) : beatsPerMeasure;
              const lhMidis = generateContourNotes({
                pool: lhPool,
                count: lhBeats.length,
                maxIntervalSemitones: 5,
                allowPositionShifts: false,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 31 + 3,
              });
              lhBeats.forEach((bOffset, idx) => {
                const m = lhMidis[idx];
                const startBeat = barStart + bOffset;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, 'bass', keyDef.preferFlats);
                const ev = toNoteEvent({ pitch, staff, hand: 'left', finger: idx === 0 ? 5 : 2, startBeat, durationBeats: lhDur, velocity: 78 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef: 'bass',
                  hand: 'left',
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger: idx === 0 ? 5 : 2,
                  startBeat,
                  durationBeats: lhDur,
                  measureIndex: bar,
                  beatInMeasure: bOffset,
                  symbol: lhDur >= 4 ? 'whole' : lhDur === 3 ? 'dotted-half' : 'half',
                });
              });

              const rhCell =
                requestedStage >= 4 && beatsPerMeasure === 4
                  ? rng.pick([[1, 0.5, 0.5, 2], [0.5, 0.5, 1, 1, 1], [1, 1, 0.5, 0.5, 1]])
                  : Array.from({ length: beatsPerMeasure }, () => 1);
              const rhMidis = generateContourNotes({
                pool: rhPool,
                count: rhCell.length,
                maxIntervalSemitones: requestedStage >= 5 ? 7 : 5,
                allowPositionShifts: requestedStage >= 5,
                tonicPitchClass: KEY_SCALE_STEPS[keyId][0],
                seed: config.seed + bar * 19,
              });

              let beatCursor = 0;
              rhCell.forEach((dur, idx) => {
                const m = rhMidis[idx];
                const startBeat = barStart + beatCursor;
                const pitch = buildPitchSpelling(m, keyDef.preferFlats);
                const staff = buildStaffPositionInfo(m, 'treble', keyDef.preferFlats);
                const sym = dur >= 2 ? 'half' : dur < 1 ? 'eighth' : 'quarter';
                const ev = toNoteEvent({ pitch, staff, hand: 'right', finger: ((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5, startBeat, durationBeats: dur, velocity: 86 }, `sr-n${noteIdx + 1}`);
                noteEvents.push(ev);
                noteItems.push({
                  index: noteIdx++,
                  midi: m,
                  noteName: pitch.formattedName,
                  letter: pitch.letter,
                  accidental: pitch.accidentalSymbol,
                  octave: pitch.octave,
                  diatonicFromC4: staff.diatonicFromC4,
                  clef: 'treble',
                  hand: 'right',
                  staffStepFromBottomLine: staff.staffStepFromBottomLine,
                  ledgerLines: staff.ledgerLines,
                  finger: ((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5,
                  startBeat,
                  durationBeats: dur,
                  measureIndex: bar,
                  beatInMeasure: beatCursor,
                  symbol: sym,
                });
                rhRhythmOnsets.push(startBeat);
                rhRhythmDurs.push(dur);
                beatCursor += dur;
              });
            }
          }
        }

        const rhythmEvents = buildStructuredRhythmEvents({
          timeSignature,
          onsetBeats: rhRhythmOnsets,
          durationsBeats: rhRhythmDurs,
          isRestAt: rhRhythmDurs.map(() => false),
        });

        const startNote = noteItems[0];
        const stageLabel = CURRICULUM_STAGE_LABELS[requestedStage];
        const recommendedMode: PracticeMode = requestedStage >= 4 ? 'flow' : 'wait';

        const isRepertoireTransfer = Boolean(requestedStage === 6 && repertoireExcerpt);
        const isStage6GeneratedFallback = Boolean(requestedStage === 6 && !repertoireExcerpt);
        const isUnfamiliarNotVerified = Boolean(
          isRepertoireTransfer &&
            stage6Selection?.unfamiliarityStatus === 'unfamiliarity-not-verified'
        );
        const isUnfamiliarTransfer =
          requestedStage === 5 ||
          isRepertoireTransfer ||
          isStage6GeneratedFallback ||
          dimensionFocus === 'unfamiliar-continuity';

        const stimulusSourceCategory = isRepertoireTransfer
          ? 'unfamiliar-repertoire'
          : 'unfamiliar-generated';
        const stimulusSource: 'generated' | 'repertoire' = isRepertoireTransfer ? 'repertoire' : 'generated';
        const transferKind: 'unfamiliar-pattern' | 'unrehearsed-repertoire' = isRepertoireTransfer
          ? 'unrehearsed-repertoire'
          : 'unfamiliar-pattern';

        const pieceId = computeExerciseId({
          generatorId: SIGHT_READING_GENERATOR_ID,
          generatorVersion: SIGHT_READING_GENERATOR_VERSION,
          exerciseType: 'simple-sight-reading',
          seed: config.seed,
        });
        const stimulusId = repertoireExcerpt ? repertoireExcerpt.stimulusId : `sr-gen-${pieceId}`;

        const unfamiliarContextReason = isUnfamiliarNotVerified
          ? `Unfamiliarity not verified — user-imported score (${repertoireExcerpt!.meta.sourceTitle}) has unknown prior exposure; not counted as verified repertoire transfer.`
          : isRepertoireTransfer
            ? `Unrehearsed repertoire excerpt (${repertoireExcerpt!.meta.sourceTitle}, bars ${repertoireExcerpt!.meta.excerptRangeBars.join('–')})`
            : isStage6GeneratedFallback
              ? 'Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire — curated/custom unseen repertoire pool exhausted or bypassed)'
              : requestedStage === 5
                ? 'Synthetic unfamiliar pattern for pulse continuity and slip recovery (not repertoire transfer)'
                : undefined;

        const assessmentConditions = {
          preparationPreviewSec: isRepertoireTransfer ? 15 : 10,
          tempoPolicy: 'fixed-metronome' as const,
          playbackAllowed: false,
          continueAfterErrors: requestedStage >= 5,
          hintsDisabled: isRepertoireTransfer,
          hiddenBeforeStart: isRepertoireTransfer,
        };

        const title = isRepertoireTransfer
          ? `Unrehearsed Repertoire: ${repertoireExcerpt!.meta.sourceTitle}`
          : isStage6GeneratedFallback
            ? `Generated Unfamiliar-Pattern Reading (${keyDef.label} · ${timeSignature.join('/')})`
            : `Sight-Reading ${stageLabel} (${keyDef.label} · ${timeSignature.join('/')})`;

        const instructions = isRepertoireTransfer
          ? `Unrehearsed repertoire first-attempt protocol (${repertoireExcerpt!.meta.composer}, bars ${repertoireExcerpt!.meta.excerptRangeBars.join('–')}): reveal the score only when ready to begin and read continuously without hints or prior preview.`
          : isStage6GeneratedFallback
            ? `Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire): no unseen repertoire excerpt remained, so read this freshly generated ${keyDef.label} passage in Flow Mode without stopping.`
            : requestedStage === 5
              ? `Continuity & recovery reading in ${keyDef.label}: maintain pulse across the barlines and recover immediately onto the next beat if a note slips.`
              : `${stageLabel}: scan ${keyDef.label} and ${timeSignature.join('/')} meter, then read straight through at a steady pulse.`;

        const piece: Piece = {
          id: `${pieceId}-piece`,
          title,
          composer: isRepertoireTransfer
            ? repertoireExcerpt!.meta.composer
            : requestedStage >= 5
              ? 'Generated Unfamiliar Sight-Reading Pattern'
              : 'Sight-Reading Studio',
          category: isRepertoireTransfer ? 'composition' : 'etude',
          difficulty: difficultyNumberToLabel(config.difficulty),
          keySignature: keyDef.label,
          sharpsOrFlats: keyDef.sharpsOrFlats,
          timeSignature,
          defaultTempo: tempoBpm,
          defaultHand: 'both',
          totalBeats,
          notes: noteEvents,
          description: instructions,
        };

        const continuityWindowMs = c.pauseThresholdMs ?? 1400;
        const answerPayload: SightReadingAnswerPayload = {
          kind: 'sight-reading',
          clef: 'grand',
          hand: 'both',
          keyId: keyDef.id,
          keyLabel: keyDef.label,
          sharpsOrFlats: keyDef.sharpsOrFlats,
          preferFlats: keyDef.preferFlats,
          timeSignature,
          beatsPerMeasure,
          totalBeats,
          bars,
          stage: requestedStage,
          curriculumStage: requestedStage,
          curriculumStageLabel: stageLabel,
          dimensionFocus,
          dimensionLabel: isStage6GeneratedFallback
            ? 'Generated Unfamiliar-Pattern Reading (Not Unrehearsed Repertoire)'
            : DIMENSION_LABELS[dimensionFocus],
          allowAccidentals: keyId !== 'c-major' || noteItems.some((n) => n.accidental !== ''),
          allowEighths: requestedStage >= 4 || noteItems.some((n) => n.durationBeats < 1 - 0.001),
          maxIntervalSemitones: requestedStage >= 5 ? 12 : 5,
          positionShiftCount: requestedStage >= 5 ? 1 : 0,
          minMidi: Math.min(...noteItems.map((n) => n.midi)),
          maxMidi: Math.max(...noteItems.map((n) => n.midi)),
          startingNoteName: startNote.noteName,
          startingFinger: startNote.finger,
          tempoBpm,
          notes: noteItems,
          rhythmEvents,
          expectedNotes: noteEvents,
          recommendedMode,
          isUnfamiliarTransfer,
          pauseThresholdMs: continuityWindowMs,
          continuityWindowMs,
          stimulusId,
          stimulusSource,
          stimulusSourceCategory,
          transferKind,
          ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
          noveltyCheckPassed: requestedStage === 6 ? Boolean(stage6Selection?.noveltyCheckPassed) : undefined,
          isFirstAttempt: requestedStage === 6 ? isRepertoireTransfer : undefined,
          hiddenBeforeStart: assessmentConditions.hiddenBeforeStart,
          hintsDisabled: assessmentConditions.hintsDisabled,
          ...(stage6Selection ? { exposureStatus: stage6Selection.exposureStatus } : {}),
          ...(stage6Selection ? { unfamiliarityStatus: stage6Selection.unfamiliarityStatus } : {}),
          ...(repertoireExcerpt ? { repertoireSourceMeta: repertoireExcerpt.meta } : {}),
          assessmentConditions,
        };

        return {
          id: pieceId,
          fingerprint: computeExerciseFingerprint({
            exerciseType: 'simple-sight-reading',
            answerPayload,
            piece,
          }),
          generatorId: SIGHT_READING_GENERATOR_ID,
          generatorVersion: SIGHT_READING_GENERATOR_VERSION,
          seed: config.seed,
          exerciseType: 'simple-sight-reading',
          targetSkillIds: config.targetSkillIds,
          supportingSkillIds: config.supportingSkillIds ?? [],
          difficulty: config.difficulty,
          difficultyLabel: difficultyNumberToLabel(config.difficulty),
          title,
          instructions,
          hintText: isRepertoireTransfer
            ? undefined
            : `Keep moving across barlines—if a note slips, skip forward to the next downbeat rather than stopping.`,
          piece,
          expectedNotes: noteEvents,
          answerPayload,
          evaluationProfile: isRepertoireTransfer
            ? 'sight-reading-repertoire-transfer-v1'
            : `sight-reading-stage-${requestedStage}`,
          practiceMode: recommendedMode,
          constraints: {
            ...config.constraints,
            clef: 'grand',
            hand: 'both',
            minMidi: Math.min(...noteItems.map((n) => n.midi)),
            maxMidi: Math.max(...noteItems.map((n) => n.midi)),
            allowAccidentals: answerPayload.allowAccidentals,
            hintAvailable: !assessmentConditions.hintsDisabled,
            sightReadingStage: requestedStage,
            pedagogicalStage: requestedStage,
            sightReadingDimension: dimensionFocus,
            bars,
            timeSignature,
          },
          pedagogicalStage: requestedStage,
          pedagogicalStageLabel: stageLabel,
          taskMode: isRepertoireTransfer
            ? 'unrehearsed-repertoire-transfer'
            : requestedStage === 5 || isStage6GeneratedFallback
              ? 'unfamiliar-continuity-reading'
              : dimensionFocus,
          assessedDimensions:
            requestedStage === 5
              ? ['pitch-accuracy', 'rhythm-accuracy', 'continuity', 'slip-recovery']
              : requestedStage === 6
                ? ['pitch-accuracy', 'rhythm-accuracy', 'continuity', ...(isRepertoireTransfer ? ['repertoire-transfer'] : [])]
                : ['pitch-accuracy', 'rhythm-accuracy'],
          stimulusId,
          stimulusSource,
          stimulusSourceCategory,
          ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
          ...(isUnfamiliarTransfer
            ? {
                transferEvidence: {
                  isTransferAttempt: true,
                  unfamiliarContext: true,
                  transferKind,
                  stimulusSourceCategory,
                  contextId: isRepertoireTransfer
                    ? `sr-repertoire-${stimulusId}`
                    : `sr-stage-${requestedStage}-${dimensionFocus}`,
                  contextLabel: unfamiliarContextReason ?? `${stageLabel} (${keyDef.label})`,
                  verified: false,
                  eligibleSkillIds: config.targetSkillIds.includes('sight-reading-elementary')
                    ? ['sight-reading-elementary']
                    : [...config.targetSkillIds],
                },
              }
            : {}),
          createdAt,
        };
      }
    }

    const resolved = resolveStageAndFocus(config);
    const keyDef = KEY_SIGNATURE_CATALOG[resolved.keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];
    const beatsPerMeasure = getBeatsPerMeasure(resolved.timeSignature);
    const totalBeats = resolved.bars * beatsPerMeasure;
    const rng = createSeededRng(deriveSeed(config.seed, 'sight-rhythm'));

    // Build deterministic rhythm sequence across all bars, guaranteeing >= 4 notes total
    const rawPool = getRhythmCellPool(resolved.timeSignature, resolved.allowEighths);
    const minNotesPerBar = Math.ceil(4 / resolved.bars);
    const cellPool = rawPool.filter((cell) => cell.length >= minNotesPerBar);
    const activeCells = cellPool.length > 0 ? cellPool : [[1, 1, 1, 1]];
    const durationsBeats: number[] = [];
    const onsetBeats: number[] = [];
    let cursor = 0;

    for (let bar = 0; bar < resolved.bars; bar++) {
      // Keep final bar slightly calmer (prefer ending on half or quarter cadence)
      const picked =
        bar === resolved.bars - 1 && !resolved.allowEighths
          ? activeCells[0]
          : activeCells[Math.floor(rng.next() * activeCells.length)];
      for (const dur of picked) {
        onsetBeats.push(Math.round(cursor * 1000) / 1000);
        durationsBeats.push(dur);
        cursor += dur;
      }
    }

    // Keep within compact elementary length (4..10 notes max)
    const isRestAt = durationsBeats.map(() => false);
    const rhythmEvents = buildStructuredRhythmEvents({
      timeSignature: resolved.timeSignature,
      onsetBeats,
      durationsBeats,
      isRestAt,
    });

    const pool = buildDiatonicScalePool({
      keyId: resolved.keyId,
      minMidi: resolved.minMidi,
      maxMidi: resolved.maxMidi,
    });

    const tonicPc = KEY_SCALE_STEPS[resolved.keyId][0];
    const requiredPc =
      resolved.keyId === 'g-major' || resolved.keyId === 'd-major'
        ? 6 // F#
        : resolved.keyId === 'f-major'
          ? 10 // Bb
          : undefined;

    const midis = generateContourNotes({
      pool,
      count: durationsBeats.length,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      allowPositionShifts: resolved.allowPositionShifts,
      requiredPitchClass: requiredPc,
      tonicPitchClass: tonicPc,
      seed: config.seed,
    });

    const { fingers, shiftCount } = assignFingeringsAndCountShifts({
      midis,
      clef: resolved.clef,
      preferFlats: keyDef.preferFlats,
      allowPositionShifts: resolved.allowPositionShifts,
    });

    const noteItems: SightReadingNoteItem[] = [];
    const noteEvents: NoteEvent[] = [];

    for (let i = 0; i < midis.length; i++) {
      const midi = midis[i];
      const pitch = buildPitchSpelling(midi, keyDef.preferFlats);
      const staff = buildStaffPositionInfo(midi, resolved.clef, keyDef.preferFlats);
      const rEvent = rhythmEvents[i];
      const finger = fingers[i];

      const structured: StructuredMusicalNote = {
        pitch,
        staff,
        hand: resolved.hand,
        finger,
        startBeat: onsetBeats[i],
        durationBeats: durationsBeats[i],
        velocity: 84,
      };
      const ev = toNoteEvent(structured, `sr-n${i + 1}`);
      noteEvents.push(ev);

      noteItems.push({
        index: i,
        midi,
        noteName: pitch.formattedName,
        letter: pitch.letter,
        accidental: pitch.accidentalSymbol,
        octave: pitch.octave,
        diatonicFromC4: staff.diatonicFromC4,
        clef: resolved.clef,
        hand: resolved.hand,
        staffStepFromBottomLine: staff.staffStepFromBottomLine,
        ledgerLines: staff.ledgerLines,
        finger,
        startBeat: onsetBeats[i],
        durationBeats: durationsBeats[i],
        measureIndex: rEvent.measureIndex,
        beatInMeasure: rEvent.beatInMeasure,
        symbol: rEvent.symbol,
      });
    }

    const actualMin = Math.min(...midis);
    const actualMax = Math.max(...midis);
    const clefLabel = resolved.clef === 'treble' ? 'Treble Clef' : 'Bass Clef';
    const handLabel = resolved.hand === 'right' ? 'Right Hand' : 'Left Hand';
    const meterLabel = resolved.timeSignature.join('/');
    const dimensionLabel = DIMENSION_LABELS[resolved.dimensionFocus];
    const startNote = noteItems[0];

    const keyReminder =
      resolved.keyId === 'd-major'
        ? 'Watch the F# and C# in the D Major key signature.'
        : resolved.keyId === 'g-major'
          ? 'Watch the F# in the G Major key signature.'
          : resolved.keyId === 'f-major'
            ? 'Watch the Bb in the F Major key signature.'
            : resolved.keyId === 'a-minor'
              ? 'Hear the A Minor tonal center (no sharps or flats in the key signature).'
              : 'All pitches stay inside C Major natural notes.';

    const title = `Sight-Reading (${clefLabel} · ${keyDef.label} · ${meterLabel})`;
    const instructions = `Scan the ${clefLabel.toLowerCase()}, ${keyDef.label} key signature, and ${meterLabel} meter first, then sight-read this ${resolved.bars}-bar ${handLabel.toLowerCase()} passage starting on ${startNote.noteName} (finger ${startNote.finger}). ${keyReminder}`;
    const hintText = `Keep your ${handLabel.toLowerCase()} anchored at ${startNote.noteName} (finger ${startNote.finger}) and read note steps/skips relative to it without looking down at your hands.`;

    const exerciseConstraints: ExerciseConstraints = {
      ...config.constraints,
      clef: resolved.clef,
      hand: resolved.hand,
      minMidi: actualMin,
      maxMidi: actualMax,
      allowAccidentals: resolved.allowAccidentals,
      allowEighths: resolved.allowEighths,
      allowPositionShifts: resolved.allowPositionShifts,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      scaleKeyId: keyDef.id,
      timeSignature: resolved.timeSignature,
      bars: resolved.bars,
      tempoBpm: resolved.tempoBpm,
      sightReadingDimension: resolved.dimensionFocus,
    };

    const pieceId = computeExerciseId({
      generatorId: SIGHT_READING_GENERATOR_ID,
      generatorVersion: SIGHT_READING_GENERATOR_VERSION,
      exerciseType: 'simple-sight-reading',
      seed: config.seed,
    });

    const piece: Piece = {
      id: `${pieceId}-piece`,
      title,
      composer: 'Sight-Reading Studio',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keyDef.label,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      timeSignature: resolved.timeSignature,
      defaultTempo: resolved.tempoBpm,
      defaultHand: resolved.hand,
      totalBeats,
      notes: noteEvents,
      description: instructions,
    };

    const curriculumStage = (resolved.stage === 1 ? 1 : 2) as 1 | 2;
    const answerPayload: SightReadingAnswerPayload = {
      kind: 'sight-reading',
      clef: resolved.clef,
      hand: resolved.hand,
      keyId: keyDef.id,
      keyLabel: keyDef.label,
      sharpsOrFlats: keyDef.sharpsOrFlats,
      preferFlats: keyDef.preferFlats,
      timeSignature: resolved.timeSignature,
      beatsPerMeasure,
      totalBeats,
      bars: resolved.bars,
      stage: resolved.stage,
      curriculumStage,
      curriculumStageLabel: CURRICULUM_STAGE_LABELS[curriculumStage],
      dimensionFocus: resolved.dimensionFocus,
      dimensionLabel,
      allowAccidentals: resolved.allowAccidentals,
      allowEighths: resolved.allowEighths,
      maxIntervalSemitones: resolved.maxIntervalSemitones,
      positionShiftCount: shiftCount,
      minMidi: actualMin,
      maxMidi: actualMax,
      startingNoteName: startNote.noteName,
      startingFinger: startNote.finger,
      tempoBpm: resolved.tempoBpm,
      notes: noteItems,
      rhythmEvents,
      expectedNotes: noteEvents,
      recommendedMode: resolved.recommendedMode,
      pauseThresholdMs: config.constraints.pauseThresholdMs ?? 1400,
    };

    return {
      id: pieceId,
      fingerprint: computeExerciseFingerprint({
        exerciseType: 'simple-sight-reading',
        answerPayload,
        piece,
      }),
      generatorId: SIGHT_READING_GENERATOR_ID,
      generatorVersion: SIGHT_READING_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: 'simple-sight-reading',
      targetSkillIds: config.targetSkillIds,
      supportingSkillIds: config.supportingSkillIds ?? [],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title,
      instructions,
      hintText,
      piece,
      expectedNotes: noteEvents,
      answerPayload,
      evaluationProfile: `sight-reading-stage-${resolved.stage}`,
      practiceMode: resolved.recommendedMode,
      constraints: {
        ...exerciseConstraints,
        pedagogicalStage: curriculumStage,
      },
      pedagogicalStage: curriculumStage,
      pedagogicalStageLabel: CURRICULUM_STAGE_LABELS[curriculumStage],
      createdAt,
    };
  },
};
