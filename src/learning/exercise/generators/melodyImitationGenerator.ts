import { NoteEvent, Piece } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  AuralEvidenceChannel,
  ExerciseGeneratorDefinition,
  ExpectedAuralResponseStructure,
  GeneratedExercise,
  MelodyImitationAnswerPayload,
  MelodyImitationMode,
  MelodyImitationNoteItem,
  StageAContourTask,
  StageCIntervalTonalTask,
  StageDChordBassTask,
  StageEDictationTask,
  StageGCreativeTask,
  difficultyNumberToLabel,
} from '../exerciseTypes';
import {
  KEY_SIGNATURE_CATALOG,
  StaffClef,
  StructuredMusicalNote,
  buildPitchSpelling,
  buildStaffPositionInfo,
  toNoteEvent,
} from '../musicalContracts';
import { createSeededRng } from '../seededRandom';
import { getDiatonicScalePitchClasses } from './sightReadingExerciseGenerator';
import {
  buildStageDTask,
  buildStageEHarmonicProgression,
  buildStageGCreativePayload,
} from './melodyImitation/auralStageBuilders';
import {
  AURAL_STAGE_LABELS,
  STAGE_LABELS,
  parseAuralStage,
  resolveAuralStage,
  resolveAuralTaskMode,
  resolveInternalStageForAural,
} from './melodyImitation/auralStageRouting';
import {
  DEFAULT_CONSTRAINTS,
  buildDiatonicPool,
  buildNotationChoices,
  buildRhythmDurationsForPhrase,
  describeMelodicContour,
  resolveKeyId,
  resolveStage,
  validateMelodyImitationConfig,
} from './melodyImitation/melodyImitationHelpers';

export const MELODY_IMITATION_GENERATOR_ID = 'melody-imitation-v1';
export const MELODY_IMITATION_GENERATOR_VERSION = 1;

export { parseAuralStage, describeMelodicContour, validateMelodyImitationConfig };

export const melodyImitationGenerator: ExerciseGeneratorDefinition = {
  generatorId: MELODY_IMITATION_GENERATOR_ID,
  generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
  supportedTypes: ['melody-imitation', 'sound-to-note'],
  defaultConstraints: DEFAULT_CONSTRAINTS,
  validateConfig: validateMelodyImitationConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const validation = validateMelodyImitationConfig(config);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const rng = createSeededRng(config.seed);
    const explicitPedagogicalAural = parseAuralStage(config.constraints.pedagogicalStage);
    const explicitAuralConstraint = parseAuralStage(config.constraints.auralStage);
    const auralStage = resolveAuralStage(
      config.difficulty,
      config.exerciseType,
      explicitPedagogicalAural ?? explicitAuralConstraint
    );
    const stage =
      explicitPedagogicalAural !== undefined
        ? resolveInternalStageForAural(explicitPedagogicalAural)
        : resolveStage(config.difficulty);
    const keyId = resolveKeyId(config, stage, rng.pick);
    const keyMeta = KEY_SIGNATURE_CATALOG[keyId] ?? KEY_SIGNATURE_CATALOG['c-major'];

    const hand: 'right' | 'left' = config.constraints.hand === 'left' ? 'left' : 'right';
    const clef: StaffClef =
      config.constraints.clef === 'bass' || hand === 'left' ? 'bass' : 'treble';

    const fullPool = buildDiatonicPool(
      keyId,
      config.constraints.minMidi,
      config.constraints.maxMidi
    );

    // Restrict pitch pool strictly per stage
    const stagePool =
      stage === 1
        ? fullPool.slice(0, Math.min(3, fullPool.length)) // 3-note tight subset (e.g. C4-D4-E4)
        : stage <= 3
          ? fullPool.slice(0, Math.min(5, fullPool.length)) // 5-finger set (e.g. C4-G4)
          : fullPool.slice(0, Math.min(6, fullPool.length));

    const noteCount =
      stage === 1
        ? rng.pick([2, 3])
        : stage === 2
          ? rng.pick([3, 4])
          : stage === 3
            ? rng.pick([4, 5])
            : stage === 4
              ? rng.pick([4, 5])
              : rng.pick([5, 6]);

    const hasRhythmVariation = stage >= 4;
    const memoryDelayMs =
      stage <= 2 ? 0 : stage === 3 ? 400 : stage === 4 ? 700 : 1100;

    const maxScaleSteps = stage <= 1 ? 1 : 2; // Stepwise at Stage 1, up to 3rds in Stages 2..5
    const timeSignature: [number, number] = [...config.constraints.timeSignature] as [number, number];
    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);

    const durations = buildRhythmDurationsForPhrase({
      noteCount,
      hasRhythmVariation,
      beatsPerMeasure,
      rngPick: rng.pick,
    });

    // Generate deterministic melodic sequence with >= 2 distinct pitches so order errors are testable
    const startIdx =
      stage === 1
        ? 0
        : rng.pick([0, Math.min(stagePool.length - 1, 2)]);
    let curIdx = startIdx;
    const midis: number[] = [stagePool[curIdx]];

    for (let i = 1; i < noteCount; i++) {
      const candidates: number[] = [];
      for (let idx = 0; idx < stagePool.length; idx++) {
        if (Math.abs(idx - curIdx) <= maxScaleSteps) {
          if (midis.length === 1 && idx === curIdx) continue; // Ensure >= 2 distinct pitches
          candidates.push(idx);
        }
      }
      const nonRepeat = candidates.filter((idx) => idx !== curIdx);
      const nextIdx =
        nonRepeat.length > 0 && rng.chance(0.8)
          ? rng.pick(nonRepeat)
          : candidates.length > 0
            ? rng.pick(candidates)
            : curIdx;
      curIdx = nextIdx;
      midis.push(stagePool[curIdx]);
    }

    // Safety guarantee: ensure phrase has at least 2 distinct pitches
    if (new Set(midis).size < 2 && stagePool.length >= 2) {
      const altIdx = startIdx === 0 ? 1 : 0;
      midis[midis.length - 1] = stagePool[altIdx];
    }

    const tempoBpm = config.constraints.tempoBpm;
    const msPerBeat = 60000 / tempoBpm;

    const notes: MelodyImitationNoteItem[] = [];
    const expectedNotes: NoteEvent[] = [];
    let cursorBeat = 0;

    for (let i = 0; i < midis.length; i++) {
      const midi = midis[i];
      const dur = durations[i];
      const spelling = buildPitchSpelling(midi, keyMeta.preferFlats);
      const staff = buildStaffPositionInfo(midi, clef, keyMeta.preferFlats);
      const poolIdx = Math.max(0, stagePool.indexOf(midi));
      const finger = (
        hand === 'right'
          ? Math.max(1, Math.min(5, poolIdx + 1))
          : Math.max(1, Math.min(5, 5 - poolIdx))
      ) as 1 | 2 | 3 | 4 | 5;

      const quantizedBeat = Math.round(cursorBeat * 1000) / 1000;
      const onsetMs = Math.round(quantizedBeat * msPerBeat);
      const durationMs = Math.round(dur * msPerBeat);

      notes.push({
        index: i,
        midi,
        noteName: spelling.formattedName,
        letter: spelling.letter,
        accidental: spelling.accidentalSymbol,
        octave: spelling.octave,
        clef,
        hand,
        finger,
        startBeat: quantizedBeat,
        durationBeats: dur,
        onsetMs,
        durationMs,
      });

      const structured: StructuredMusicalNote = {
        pitch: spelling,
        staff,
        hand,
        finger,
        startBeat: quantizedBeat,
        durationBeats: dur,
        velocity: 84,
      };
      expectedNotes.push(toNoteEvent(structured, `mm-n${i + 1}`));
      cursorBeat += dur;
    }

    const taskMode = resolveAuralTaskMode(auralStage, config);
    const hasExplicitDictationMode =
      auralStage === 'E' &&
      (taskMode === 'melodic-dictation' || taskMode === 'harmonic-dictation');

    // Construct stage-specific Clave 19 musical payloads while keeping payload.notes valid & diatonic
    let effectiveMidis = [...midis];
    let effectiveDurations = [...durations];
    let stageATask: StageAContourTask | undefined;
    let stageCTask: StageCIntervalTonalTask | undefined;
    let stageDTask: StageDChordBassTask | undefined;
    let stageEDictation: StageEDictationTask | undefined;
    let stageGCreative: StageGCreativeTask | undefined;

    if (auralStage === 'A') {
      const firstM = effectiveMidis[0];
      const secondM = effectiveMidis[effectiveMidis.length - 1];
      const diff = secondM - firstM;
      stageATask = {
        focus: config.seed % 2 === 0 ? 'register-comparison' : 'contour-direction',
        firstPitchMidi: firstM,
        secondPitchMidi: secondM,
        contourShape:
          diff > 2 ? 'higher' : diff < -2 ? 'lower' : diff > 0 ? 'step-up' : diff < 0 ? 'step-down' : 'arch',
        registerLabel: clef === 'bass' ? 'Lower Bass Register' : 'Middle Treble Register',
      };
    } else if (auralStage === 'C') {
      const tonicMidi = fullPool[0] ?? effectiveMidis[0];
      const thirdMidi = fullPool[Math.min(2, fullPool.length - 1)] ?? tonicMidi + 4;
      const fifthMidi = fullPool[Math.min(4, fullPool.length - 1)] ?? tonicMidi + 7;
      const targetEnd = effectiveMidis[effectiveMidis.length - 1];
      const semitones = Math.abs(targetEnd - tonicMidi);
      const intervalNames: Record<number, string> = {
        0: 'Unison',
        1: 'Minor 2nd',
        2: 'Major 2nd',
        3: 'Minor 3rd',
        4: 'Major 3rd',
        5: 'Perfect 4th',
        7: 'Perfect 5th',
      };
      stageCTask = {
        intervalId: `int-${semitones}`,
        intervalLabel: intervalNames[semitones] ?? `${semitones} semitones`,
        semitones,
        direction: targetEnd >= tonicMidi ? 'ascending' : 'descending',
        tonalCenterNoteName: buildPitchSpelling(tonicMidi, keyMeta.preferFlats).formattedName,
        tonalCenterPitchClass: ((tonicMidi % 12) + 12) % 12,
        contextMidis: [tonicMidi, thirdMidi, fifthMidi, tonicMidi],
        targetMidis: [tonicMidi, targetEnd],
      };
    } else if (auralStage === 'D') {
      const responseFormat =
        config.constraints.auralResponseFormat === 'keyboard-construct' || config.constraints.auralResponseFormat === 'multiple-choice'
          ? config.constraints.auralResponseFormat
          : config.difficulty >= 5
            ? 'keyboard-construct'
            : 'multiple-choice';
      const builtD = buildStageDTask({
        subFamily: taskMode === 'bass-motion-recognition' ? 'bass-motion' : 'chord-quality',
        keyId,
        keyLabel: keyMeta.label,
        preferFlats: keyMeta.preferFlats,
        allowAccidentals: Boolean(config.constraints.allowAccidentals),
        allowInversions: Boolean(config.constraints.allowInversions),
        difficulty: config.difficulty,
        responseFormat,
        clef,
        rngPick: rng.pick,
        rngShuffle: rng.shuffle,
      });
      stageDTask = builtD.stageDTask;
      // Only overwrite representative notes if all pitches remain diatonic when !allowAccidentals
      const diatonicCheck = getDiatonicScalePitchClasses(keyId);
      if (builtD.representativeMidis.every((m) => diatonicCheck.has(((m % 12) + 12) % 12))) {
        effectiveMidis = [...builtD.representativeMidis];
        effectiveDurations = Array.from({ length: effectiveMidis.length }, () => 1);
      }
    } else if (auralStage === 'E') {
      const remediationFocus = config.constraints.dictationFocus ?? 'full';
      const allowedDurationsBeats = [0.5, 1, 1.5, 2];
      if (taskMode === 'harmonic-dictation') {
        const harm = buildStageEHarmonicProgression({
          keyId,
          preferFlats: keyMeta.preferFlats,
          beatsPerMeasure,
          rngPick: rng.pick,
        });
        stageEDictation = {
          subFamily: 'harmonic-dictation',
          remediationFocus,
          revealBeforeSubmit: false,
          allowedDurationsBeats,
          harmonicEvents: harm.harmonicEvents,
          harmonicRequestedDimensions: ['bass', 'root', 'quality', 'romanNumeral'],
          candidateRoots: harm.candidateRoots,
          candidateQualities: harm.candidateQualities,
          candidateRomanNumerals: harm.candidateRomanNumerals,
        };
      } else {
        stageEDictation = {
          subFamily: 'melodic-dictation',
          remediationFocus,
          revealBeforeSubmit: false,
          allowedDurationsBeats,
          melodicEvents: effectiveMidis.map((m, idx) => ({
            index: idx,
            midi: m,
            noteName: buildPitchSpelling(m, keyMeta.preferFlats).formattedName,
            durationBeats: effectiveDurations[idx] ?? 1,
          })),
        };
      }
    } else if (auralStage === 'G') {
      const builtG = buildStageGCreativePayload({
        subFamily: taskMode === 'harmonize-by-ear' ? 'harmonize-by-ear' : 'improvise-by-ear',
        keyId,
        keyLabel: keyMeta.label,
        preferFlats: keyMeta.preferFlats,
        beatsPerMeasure,
        rngPick: rng.pick,
      });
      stageGCreative = builtG.stageGCreative;
    }

    const rebuildNotes = (targetMidis: number[], targetDurs: number[]) => {
      const builtNotes: MelodyImitationNoteItem[] = [];
      const builtExpected: NoteEvent[] = [];
      let cursor = 0;
      for (let i = 0; i < targetMidis.length; i++) {
        const midi = targetMidis[i];
        const dur = targetDurs[i] ?? 1;
        const spelling = buildPitchSpelling(midi, keyMeta.preferFlats);
        const staff = buildStaffPositionInfo(midi, clef, keyMeta.preferFlats);
        const poolIdx = Math.max(0, stagePool.indexOf(midi));
        const finger = (
          hand === 'right'
            ? Math.max(1, Math.min(5, poolIdx + 1))
            : Math.max(1, Math.min(5, 5 - poolIdx))
        ) as 1 | 2 | 3 | 4 | 5;
        const quantizedBeat = Math.round(cursor * 1000) / 1000;
        builtNotes.push({
          index: i,
          midi,
          noteName: spelling.formattedName,
          letter: spelling.letter,
          accidental: spelling.accidentalSymbol,
          octave: spelling.octave,
          clef,
          hand,
          finger,
          startBeat: quantizedBeat,
          durationBeats: dur,
          onsetMs: Math.round(quantizedBeat * msPerBeat),
          durationMs: Math.round(dur * msPerBeat),
        });
        builtExpected.push(
          toNoteEvent(
            { pitch: spelling, staff, hand, finger, startBeat: quantizedBeat, durationBeats: dur, velocity: 84 },
            `mm-n${i + 1}`
          )
        );
        cursor += dur;
      }
      return { builtNotes, builtExpected, endCursor: cursor };
    };

    const rebuilt = rebuildNotes(effectiveMidis, effectiveDurations);
    notes.length = 0;
    notes.push(...rebuilt.builtNotes);
    expectedNotes.length = 0;
    expectedNotes.push(...rebuilt.builtExpected);
    const actualTotalBeats = Math.max(
      beatsPerMeasure,
      Math.ceil((rebuilt.endCursor - 0.001) / beatsPerMeasure) * beatsPerMeasure
    );

    const effectiveMinMidi = Math.min(
      config.constraints.minMidi,
      ...effectiveMidis,
      ...(stageDTask?.chordMidis ?? []),
      ...(stageDTask?.bassSequenceMidis ?? [])
    );
    const effectiveMaxMidi = Math.max(
      config.constraints.maxMidi,
      ...effectiveMidis,
      ...(stageDTask?.chordMidis ?? []),
      ...(stageDTask?.bassSequenceMidis ?? [])
    );

    const mode: MelodyImitationMode =
      config.exerciseType === 'sound-to-note' ? 'identify-notation' : 'reproduce';

    const id = computeExerciseId({
      generatorId: MELODY_IMITATION_GENERATOR_ID,
      generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const auralStageLabel = AURAL_STAGE_LABELS[auralStage];
    const evidenceChannel: AuralEvidenceChannel =
      config.constraints.evidenceChannel ??
      (auralStage === 'G' &&
      (config.constraints.auralTaskMode === 'harmonize-by-ear' ||
        config.constraints.auralTaskMode === 'improvise-by-ear')
        ? 'creation'
        : mode === 'identify-notation'
          ? auralStage === 'E'
            ? 'transcription'
            : 'recognition'
          : 'reproduction');

    const expectedResponseStructure: ExpectedAuralResponseStructure =
      taskMode === 'melodic-dictation'
        ? 'dictation-events'
        : taskMode === 'harmonic-dictation'
          ? 'harmonic-events'
          : taskMode === 'harmonize-by-ear'
            ? 'harmonization-progression'
            : taskMode === 'improvise-by-ear'
              ? 'improvisation-sequence'
              : mode === 'identify-notation'
                ? 'choice-id'
                : 'midi-sequence';

    const assessedDimensions: string[] =
      taskMode === 'pitch-register-contour'
        ? ['pitch-register', 'contour-direction']
        : taskMode === 'echo-memory'
          ? ['pitch-sequence', 'note-order', ...(hasRhythmVariation ? ['rhythm'] : [])]
          : taskMode === 'interval-tonal-center'
            ? ['interval-class', 'interval-direction', 'tonal-center']
            : taskMode === 'chord-quality-recognition'
              ? ['chord-quality', ...(stageDTask?.inversionsTested ? ['chord-inversion'] : [])]
              : taskMode === 'bass-motion-recognition'
                ? ['bass-movement', 'bass-direction']
                : taskMode === 'melodic-dictation'
                  ? stageEDictation?.remediationFocus === 'pitch-only'
                    ? ['dictation-pitch']
                    : stageEDictation?.remediationFocus === 'rhythm-only'
                      ? ['dictation-rhythm']
                      : ['dictation-pitch', 'dictation-rhythm']
                  : taskMode === 'harmonic-dictation'
                    ? ['harmonic-bass', 'harmonic-root', 'harmonic-quality', 'harmonic-roman']
                    : taskMode === 'unfamiliar-ear-pickup'
                      ? ['unfamiliar-pitch', 'note-order', 'rhythm']
                      : taskMode === 'harmonize-by-ear'
                        ? ['harmonic-fit', 'cadence-resolution']
                        : ['scale-membership', 'chord-tone-landing', 'tonal-resolution'];

    const acceptEnharmonicPitchClass =
      config.constraints.acceptEnharmonicPitchClass ?? (evidenceChannel !== 'transcription');
    const isTransferTask = auralStage === 'F' || auralStage === 'G';
    const stimulusId = `aural-${auralStage}-${taskMode}-${keyId}-${config.seed}`;
    const stimulusSourceCategory = isTransferTask ? 'unfamiliar-generated' : undefined;
    const unfamiliarContextReason =
      auralStage === 'F'
        ? 'Unfamiliar by-ear phrase presented without notation preview'
        : auralStage === 'G'
          ? taskMode === 'harmonize-by-ear'
            ? 'Creative by-ear harmonization in constrained tonal context'
            : 'Creative by-ear improvisation over harmonic backing context'
          : undefined;

    const stageLabel = STAGE_LABELS[stage] ?? STAGE_LABELS[5];
    const piece: Piece = {
      id,
      title:
        taskMode === 'chord-quality-recognition'
          ? `Aural Chord Quality (${keyMeta.label} · Stage D)`
          : taskMode === 'bass-motion-recognition'
            ? `Aural Bass Motion (${keyMeta.label} · Stage D)`
            : taskMode === 'melodic-dictation'
              ? `Melodic Dictation (${keyMeta.label} · Stage E)`
              : taskMode === 'harmonic-dictation'
                ? `Harmonic Dictation (${keyMeta.label} · Stage E)`
                : taskMode === 'harmonize-by-ear'
                  ? `Harmonize by Ear (${keyMeta.label} · Stage G)`
                  : taskMode === 'improvise-by-ear' && auralStage === 'G'
                    ? `Improvise by Ear (${keyMeta.label} · Stage G)`
                    : mode === 'identify-notation'
                      ? `Ear-to-Notation Phrase (${keyMeta.label} · ${auralStage})`
                      : `Melody Imitation Phrase (${keyMeta.label} · ${auralStage})`,
      composer: isTransferTask
        ? 'Unfamiliar Aural Transfer'
        : 'Clave Auditory Memory Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: keyMeta.label,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      timeSignature,
      defaultTempo: tempoBpm,
      defaultHand: hand,
      totalBeats: actualTotalBeats,
      notes: expectedNotes,
      description: `${effectiveMidis.length}-event ${keyMeta.label} task (${auralStageLabel} · ${taskMode}).`,
    };

    const choiceBundle =
      mode === 'identify-notation'
        ? buildNotationChoices({
            targetMidis: effectiveMidis,
            stagePool: effectiveMidis.some((m) => !stagePool.includes(m)) ? fullPool : stagePool,
            preferFlats: keyMeta.preferFlats,
            rngShuffle: rng.shuffle,
          })
        : undefined;

    const answerPayload: MelodyImitationAnswerPayload = {
      kind: 'melody-imitation',
      mode,
      stage,
      stageLabel,
      auralStage,
      auralStageLabel,
      taskMode,
      targetSkillIds: [...config.targetSkillIds],
      assessedDimensions,
      expectedResponseStructure,
      evidenceChannel,
      acceptEnharmonicPitchClass,
      isTransferTask,
      stimulusId,
      stimulusSource: 'generated',
      ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
      ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
      revealBeforeSubmit: hasExplicitDictationMode ? false : undefined,
      clef,
      hand,
      keyId,
      keyLabel: keyMeta.label,
      sharpsOrFlats: keyMeta.sharpsOrFlats,
      preferFlats: keyMeta.preferFlats,
      tempoBpm,
      timeSignature,
      hasRhythmVariation,
      memoryDelayMs,
      anchorMidi: notes[0].midi,
      anchorNoteName: notes[0].noteName,
      notes,
      expectedMidis: [...effectiveMidis],
      expectedDurationsBeats: [...effectiveDurations],
      expectedNotes,
      ...(choiceBundle
        ? {
            choices: choiceBundle.choices,
            expectedChoiceId: choiceBundle.expectedChoiceId,
          }
        : {}),
      ...(stageATask ? { stageATask } : {}),
      ...(stageCTask ? { stageCTask } : {}),
      ...(stageDTask ? { stageDTask } : {}),
      ...(stageEDictation ? { stageEDictation } : {}),
      ...(stageGCreative ? { stageGCreative } : {}),
    };

    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    const contourHint = describeMelodicContour(effectiveMidis, keyMeta.preferFlats);
    const hintText =
      config.constraints.hintAvailable && !hasExplicitDictationMode
        ? `${contourHint} (${effectiveMidis.length} events in ${keyMeta.label}).`
        : undefined;

    const instructions =
      taskMode === 'chord-quality-recognition'
        ? `Listen to the harmonic chord sonority in ${keyMeta.label} and identify its chord quality${stageDTask?.inversionsTested ? ' and inversion' : ''}.`
        : taskMode === 'bass-motion-recognition'
          ? `Listen to the bass sequence in ${keyMeta.label} and identify the root/bass movement (${stageDTask?.responseFormat === 'keyboard-construct' ? 'play the bass pattern or choose the motion' : 'select the bass motion type'}).`
          : taskMode === 'melodic-dictation'
            ? `Listen to the hidden ${effectiveMidis.length}-note phrase in ${keyMeta.label} and transcribe both pitches and beat durations before submitting.`
            : taskMode === 'harmonic-dictation'
              ? `Listen to the ${stageEDictation?.harmonicEvents?.length ?? 4}-chord progression in ${keyMeta.label} and construct the bass notes, roots, qualities, or Roman numerals.`
              : taskMode === 'harmonize-by-ear'
                ? `Listen to the melody in ${keyMeta.label} and choose or play a fitting chord progression (multiple valid harmonizations are accepted).`
                : taskMode === 'improvise-by-ear' && auralStage === 'G'
                  ? `Listen to the backing chords in ${keyMeta.label}, then improvise a 4+ note phrase using ${keyMeta.label} tones and resolve onto tonic or dominant.`
                  : auralStage === 'C' && stageCTask
                    ? `Listen to the tonal center cue (${stageCTask.tonalCenterNoteName}) followed by the interval, then identify both interval and direction.`
                    : mode === 'identify-notation'
                      ? `Listen to the ${effectiveMidis.length}-note phrase starting on ${notes[0].noteName} (${auralStageLabel}), then select the matching note sequence.`
                      : `Listen to the ${effectiveMidis.length}-note phrase starting on ${notes[0].noteName}${
                          memoryDelayMs > 0 ? ', hold it briefly in memory,' : ''
                        } and play it back in order on the keyboard.`;

    return {
      id,
      fingerprint,
      generatorId: MELODY_IMITATION_GENERATOR_ID,
      generatorVersion: MELODY_IMITATION_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: piece.title,
      instructions,
      hintText,
      piece,
      expectedNotes,
      answerPayload,
      evaluationProfile:
        taskMode === 'harmonic-dictation'
          ? 'harmonic-dictation-v1'
          : taskMode === 'melodic-dictation'
            ? 'melodic-dictation-v1'
            : taskMode === 'harmonize-by-ear'
              ? 'aural-harmonize-v1'
              : taskMode === 'improvise-by-ear' && auralStage === 'G'
                ? 'aural-improvise-v1'
                : taskMode === 'chord-quality-recognition' || taskMode === 'bass-motion-recognition'
                  ? 'aural-chord-bass-v1'
                  : mode === 'identify-notation'
                    ? 'melody-ear-choice-v1'
                    : 'melody-imitation-v1',
      practiceMode: 'wait',
      constraints: {
        ...config.constraints,
        minMidi: effectiveMinMidi,
        maxMidi: effectiveMaxMidi,
        auralStage,
        auralTaskMode: taskMode,
        pedagogicalStage: auralStage,
      },
      pedagogicalStage: auralStage,
      pedagogicalStageLabel: auralStageLabel,
      taskMode,
      assessedDimensions,
      stimulusId,
      stimulusSource: 'generated',
      ...(stimulusSourceCategory ? { stimulusSourceCategory } : {}),
      ...(unfamiliarContextReason ? { unfamiliarContextReason } : {}),
      ...(isTransferTask
        ? {
            transferEvidence: {
              isTransferAttempt: true,
              unfamiliarContext: true,
              transferKind: auralStage === 'G' ? 'creative-ear' : 'unfamiliar-pattern',
              stimulusSourceCategory: 'unfamiliar-generated',
              contextId: `aural-stage-${auralStage}-${taskMode}-${keyId}`,
              contextLabel: `${auralStageLabel} (${keyMeta.label})`,
              verified: false,
              eligibleSkillIds: config.targetSkillIds.includes('melody-imitation-memory')
                ? ['melody-imitation-memory']
                : [...config.targetSkillIds],
            },
          }
        : {}),
      createdAt,
    };
  },
};
