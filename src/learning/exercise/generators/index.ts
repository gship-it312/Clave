import { Piece } from '../../../types/music';
import { getSkillDefinition } from '../../skillCatalog';
import { getSkillCapability } from '../../skillCapabilityMatrix';
import { ExerciseType } from '../../skillTypes';
import {
  ExerciseGeneratorRegistry,
  defaultExerciseRegistry,
} from '../exerciseRegistry';
import { AuralTaskMode, ExerciseGeneratorConfig } from '../exerciseTypes';
import { arpeggioPatternGenerator } from './arpeggioPatternGenerator';
import { bluesGrooveGenerator } from './bluesGrooveGenerator';
import { chordExerciseGenerator } from './chordExerciseGenerator';
import { chordProgressionGenerator } from './chordProgressionGenerator';
import { grandStaffReadingGenerator } from './grandStaffReadingGenerator';
import { intervalExerciseGenerator } from './intervalExerciseGenerator';
import { keyboardFindingGenerator } from './keyboardFindingGenerator';
import { noteRecognitionGenerator } from './noteRecognitionGenerator';
import { noteSequenceGenerator } from './noteSequenceGenerator';
import { polyphonicCounterpointGenerator } from './polyphonicCounterpointGenerator';
import { rhythmGenerator } from './rhythmGenerator';
import { scaleExerciseGenerator } from './scaleExerciseGenerator';
import { seventhChordGenerator } from './seventhChordGenerator';
import {
  parseSightReadingStage,
  sightReadingExerciseGenerator,
} from './sightReadingExerciseGenerator';
import { twoHandCoordinationGenerator } from './twoHandCoordinationGenerator';
import {
  melodyImitationGenerator,
  parseAuralStage,
} from './melodyImitationGenerator';
import {
  CREATIVE_TASK_GENERATOR_ID,
  creativeTaskGenerator,
  parseCreativeStage,
} from './creativeTaskGenerator';

export function registerCoreGenerators(
  registry: ExerciseGeneratorRegistry = defaultExerciseRegistry
): ExerciseGeneratorRegistry {
  registry.register(noteRecognitionGenerator);
  registry.register(grandStaffReadingGenerator);
  registry.register(keyboardFindingGenerator);
  registry.register(noteSequenceGenerator);
  registry.register(rhythmGenerator);
  registry.register(scaleExerciseGenerator);
  registry.register(intervalExerciseGenerator);
  registry.register(chordExerciseGenerator);
  registry.register(chordProgressionGenerator);
  registry.register(arpeggioPatternGenerator);
  registry.register(seventhChordGenerator);
  registry.register(bluesGrooveGenerator);
  registry.register(polyphonicCounterpointGenerator);
  registry.register(sightReadingExerciseGenerator);
  registry.register(twoHandCoordinationGenerator);
  registry.register(melodyImitationGenerator);
  registry.register(creativeTaskGenerator);
  return registry;
}

// Automatically register core generators on the shared default registry
registerCoreGenerators(defaultExerciseRegistry);

export function createDefaultGeneratorConfig(params: {
  skillId: string;
  exerciseType?: ExerciseType;
  seed: number;
  difficulty?: number;
  pedagogicalStage?: string | number;
  auralTaskMode?: AuralTaskMode;
  seenStimulusIds?: readonly string[];
  repertoireExposureRecords?: ReadonlyArray<{
    stimulusId: string;
    excerptFingerprint?: string;
    status: 'new' | 'seen' | 'rehearsed' | 'unknown';
  }>;
  rehearsedPieceIds?: readonly string[];
  customRepertoirePieces?: readonly Piece[];
  recentFingerprints?: readonly string[];
  registry?: ExerciseGeneratorRegistry;
}): ExerciseGeneratorConfig | null {
  const skill = getSkillDefinition(params.skillId);
  if (!skill) return null;

  const capability = getSkillCapability(params.skillId);
  if (
    !capability ||
    capability.capabilityState !== 'enabled' ||
    !capability.evaluatorSupported ||
    capability.generatorIds.length === 0
  ) {
    return null;
  }

  const enabledTypes = capability.enabledExerciseTypes.filter((t) =>
    skill.supportedExerciseTypes.includes(t)
  );
  if (enabledTypes.length === 0) return null;

  if (params.exerciseType && !enabledTypes.includes(params.exerciseType)) {
    return null;
  }

  const registry = params.registry ?? defaultExerciseRegistry;
  const requestedCreativeStage = parseCreativeStage(params.pedagogicalStage);
  const creativeGen =
    requestedCreativeStage && capability.generatorIds.includes(CREATIVE_TASK_GENERATOR_ID)
      ? registry.getById(CREATIVE_TASK_GENERATOR_ID)
      : undefined;

  const candidateTypes = params.exerciseType ? [params.exerciseType] : enabledTypes;
  const generators = candidateTypes.flatMap((t) => registry.getForType(t));
  const generator =
    creativeGen ??
    generators.find(
      (g) =>
        g.generatorId !== CREATIVE_TASK_GENERATOR_ID &&
        capability.generatorIds.includes(g.generatorId)
    ) ??
    generators.find((g) => capability.generatorIds.includes(g.generatorId));
  if (!generator) return null;

  const exerciseType =
    params.exerciseType && generator.supportedTypes.includes(params.exerciseType)
      ? params.exerciseType
      : enabledTypes.find((t) => generator.supportedTypes.includes(t));
  if (!exerciseType) return null;

  const difficulty = Math.max(
    skill.difficultyRange[0],
    Math.min(skill.difficultyRange[1], params.difficulty ?? skill.difficultyRange[0])
  );

  // Tune constraints specifically per skill for beginner musical safety
  const base = {
    ...generator.defaultConstraints,
    recentFingerprints: params.recentFingerprints,
    ...(params.seenStimulusIds ? { seenStimulusIds: params.seenStimulusIds } : {}),
    ...(params.repertoireExposureRecords
      ? { repertoireExposureRecords: params.repertoireExposureRecords }
      : {}),
    ...(params.rehearsedPieceIds ? { rehearsedPieceIds: params.rehearsedPieceIds } : {}),
    ...(params.customRepertoirePieces
      ? { customRepertoirePieces: params.customRepertoirePieces }
      : {}),
  };
  if (params.skillId === 'bass-clef-lines-spaces') {
    base.clef = 'bass';
    base.minMidi = 40;
    base.maxMidi = 60;
    base.hand = 'left';
    base.allowLedgerLines = difficulty >= 2;
  } else if (params.skillId === 'treble-clef-lines-spaces') {
    base.clef = 'treble';
    base.minMidi = 60;
    base.maxMidi = 79;
    base.hand = 'right';
    base.allowLedgerLines = difficulty >= 2;
  } else if (params.skillId === 'grand-staff-middle-c-bridge') {
    base.clef = 'grand';
    base.minMidi = difficulty <= 2 ? 55 : 43;
    base.maxMidi = difficulty <= 2 ? 67 : 79;
    base.hand = 'both';
    base.allowLedgerLines = true;
    base.requireBothStaves = true;
    base.bars = difficulty >= 5 ? 2 : 1;
  } else if (params.skillId === 'accidentals-sharps-flats') {
    base.allowAccidentals = true;
    base.minMidi = 60;
    base.maxMidi = 74;
  } else if (params.skillId === 'lh-five-finger-c3') {
    base.clef = 'bass';
    base.minMidi = 48;
    base.maxMidi = 55;
    base.hand = 'left';
  } else if (params.skillId === 'two-hand-parallel-unison') {
    base.clef = 'grand';
    base.minMidi = 48;
    base.maxMidi = 67;
    base.hand = 'both';
  } else if (params.skillId === 'scale-major-crossover') {
    if (exerciseType === 'scale-practice') {
      base.minMidi = 36;
      base.maxMidi = 84;
      base.hand = difficulty >= 3 && params.seed % 2 === 1 ? 'left' : 'right';
      base.clef = base.hand === 'left' ? 'bass' : 'treble';
    } else {
      base.minMidi = 60;
      base.maxMidi = 72;
      base.hand = 'right';
    }
  } else if (params.skillId === 'scale-harmonic-minor') {
    if (exerciseType === 'scale-practice') {
      base.minMidi = 45;
      base.maxMidi = 81;
      base.allowAccidentals = true;
      base.hand = difficulty >= 5 && params.seed % 2 === 1 ? 'left' : 'right';
      base.clef = base.hand === 'left' ? 'bass' : 'treble';
    } else {
      base.minMidi = 57;
      base.maxMidi = 69;
      base.allowAccidentals = true;
      base.hand = 'right';
    }
  } else if (params.skillId === 'rhythm-triple-meter-3-4') {
    base.timeSignature = [3, 4];
    base.bars = 2;
  } else if (params.skillId === 'rhythm-syncopation-dotted') {
    base.timeSignature = [4, 4];
    base.bars = 2;
  } else if (params.skillId === 'intervals-basic-recognition') {
    const useBass = difficulty >= 3 && params.seed % 2 === 1;
    base.clef = useBass ? 'bass' : 'treble';
    base.hand = useBass ? 'left' : 'right';
    base.minMidi = useBass ? 40 : 60;
    base.maxMidi = useBass ? 60 : 81;
    base.allowAccidentals = difficulty >= 2;
    base.allowLedgerLines = difficulty >= 2;
  } else if (params.skillId === 'triads-major-minor-root') {
    base.clef = 'treble';
    base.hand = 'right';
    base.minMidi = 57;
    base.maxMidi = 79;
    base.allowAccidentals = difficulty >= 3;
    base.allowInversions = false;
    base.chordQualities = ['major', 'minor'];
  } else if (params.skillId === 'triad-inversions-voice-leading') {
    base.clef = 'treble';
    base.hand = 'right';
    base.minMidi = 57;
    base.maxMidi = 81;
    base.allowAccidentals = difficulty >= 4;
    base.allowInversions = true;
    base.chordQualities = ['major', 'minor'];
  } else if (params.skillId === 'sight-reading-elementary') {
    const requestedSrStage = parseSightReadingStage(params.pedagogicalStage);
    if (requestedSrStage !== undefined) {
      base.pedagogicalStage = requestedSrStage;
      base.sightReadingStage = requestedSrStage;
      if (requestedSrStage === 1) {
        base.clef = 'treble';
        base.hand = 'right';
        base.minMidi = 60;
        base.maxMidi = 72;
        base.allowAccidentals = false;
        base.allowEighths = false;
        base.allowPositionShifts = false;
        base.sightReadingDimension = 'five-finger-stepwise';
        base.bars = difficulty <= 1 ? 1 : 2;
        base.tempoBpm = 68;
      } else {
        base.clef = 'grand';
        base.hand = 'both';
        base.minMidi = 48;
        base.maxMidi = 72;
        base.bars = 2;
        base.allowAccidentals = requestedSrStage >= 5;
        base.allowEighths = requestedSrStage >= 4;
        base.allowPositionShifts = requestedSrStage >= 5;
        base.tempoBpm = requestedSrStage >= 5 ? 74 : requestedSrStage >= 3 ? 70 : 68;
        base.sightReadingDimension =
          requestedSrStage === 2
            ? 'alternating-staves'
            : requestedSrStage === 3
              ? 'two-hand-simple'
              : requestedSrStage === 4
                ? 'two-hand-independent'
                : requestedSrStage === 5
                  ? 'unfamiliar-continuity'
                  : 'repertoire-transfer';
      }
    } else {
      const useBass =
        (difficulty === 3 && params.seed % 2 === 0) ||
        (difficulty >= 4 && params.seed % 3 === 1);
      base.clef = useBass ? 'bass' : 'treble';
      base.hand = useBass ? 'left' : 'right';
      base.minMidi = useBass ? 43 : 60;
      base.maxMidi = useBass ? 60 : 76;
      base.allowAccidentals = difficulty >= 5;
      base.allowEighths = difficulty === 4 && params.seed % 2 === 1;
      base.allowPositionShifts = difficulty === 4 && params.seed % 2 === 0;
      base.bars = difficulty <= 1 ? 1 : 2;
      base.tempoBpm = difficulty <= 2 ? 68 : difficulty <= 4 ? 72 : 76;
    }
  } else if (params.skillId === 'two-hand-melody-accompaniment') {
    base.clef = 'grand';
    base.hand = 'both';
    base.bars = 2;
    base.allowAccidentals = difficulty >= 6;
    base.minMidi = difficulty >= 6 ? 43 : 48;
    base.maxMidi = difficulty >= 6 ? 74 : 72;
    base.timeSignature = difficulty >= 6 && params.seed % 3 === 1 ? [3, 4] : [4, 4];
    base.tempoBpm = difficulty <= 4 ? 66 : difficulty <= 5 ? 70 : 74;
  } else if (params.skillId === 'melody-imitation-memory') {
    const requestedAuralStage = parseAuralStage(params.pedagogicalStage);
    const useBass = difficulty >= 3 && params.seed % 4 === 1;
    base.clef = useBass ? 'bass' : 'treble';
    base.hand = useBass ? 'left' : 'right';
    base.minMidi = useBass ? 48 : 60;
    base.maxMidi = useBass ? 57 : 72;
    base.bars = 2;
    if (requestedAuralStage !== undefined) {
      base.pedagogicalStage = requestedAuralStage;
      base.auralStage = requestedAuralStage;
      if (params.auralTaskMode) {
        base.auralTaskMode = params.auralTaskMode;
      }
      base.allowAccidentals =
        requestedAuralStage === 'E' || requestedAuralStage === 'F' || requestedAuralStage === 'G';
      base.tempoBpm =
        requestedAuralStage === 'A' || requestedAuralStage === 'B' ? 72 : 78;
      if (requestedAuralStage === 'E' && exerciseType === 'sound-to-note') {
        base.evidenceChannel = 'transcription';
      }
    } else {
      if (params.auralTaskMode) {
        base.auralTaskMode = params.auralTaskMode;
      }
      base.allowAccidentals = difficulty >= 5;
      base.tempoBpm = difficulty <= 2 ? 72 : 78;
    }
  } else if (params.skillId === 'chord-progressions-diatonic') {
    base.clef = 'grand';
    base.hand = 'both';
    base.bars = 4;
    base.tempoBpm = difficulty <= 4 ? 66 : 72;
  } else if (params.skillId === 'arpeggio-alberti-patterns') {
    base.clef = exerciseType === 'hand-coordination' ? 'grand' : 'treble';
    base.hand = exerciseType === 'hand-coordination' ? 'both' : difficulty >= 6 ? 'left' : 'right';
    base.bars = 2;
    base.tempoBpm = difficulty <= 4 ? 68 : 76;
  } else if (params.skillId === 'harmony-seventh-chords-jazz') {
    base.clef = 'grand';
    base.hand = 'both';
    base.bars = exerciseType === 'hand-coordination' ? 3 : 1;
    base.tempoBpm = 68;
  } else if (params.skillId === 'harmony-blues-scale-groove') {
    base.clef = exerciseType === 'hand-coordination' ? 'grand' : 'treble';
    base.hand = exerciseType === 'hand-coordination' ? 'both' : 'right';
    base.bars = 2;
    base.tempoBpm = 76;
    base.swingRatioWindow = [1.45, 2.35];
  } else if (params.skillId === 'two-hand-polyphonic-counterpoint') {
    base.clef = 'grand';
    base.hand = 'both';
    base.bars = 2;
    base.tempoBpm = difficulty <= 7 ? 68 : 74;
  }

  if (requestedCreativeStage && generator.generatorId === CREATIVE_TASK_GENERATOR_ID) {
    base.creativeStage = requestedCreativeStage;
    base.pedagogicalStage = requestedCreativeStage;
  }

  return {
    generatorId: generator.generatorId,
    exerciseType,
    targetSkillIds: [params.skillId],
    difficulty,
    seed: params.seed,
    constraints: base,
  };
}

export {
  KEYBOARD_FINDING_GENERATOR_ID,
  keyboardFindingGenerator,
} from './keyboardFindingGenerator';
export {
  NOTE_RECOGNITION_GENERATOR_ID,
  noteRecognitionGenerator,
} from './noteRecognitionGenerator';
export {
  NOTE_SEQUENCE_GENERATOR_ID,
  noteSequenceGenerator,
} from './noteSequenceGenerator';
export {
  RHYTHM_GENERATOR_ID,
  durationToRhythmSymbol,
  rhythmGenerator,
} from './rhythmGenerator';
export {
  SCALE_EXERCISE_GENERATOR_ID,
  scaleExerciseGenerator,
} from './scaleExerciseGenerator';
export {
  INTERVAL_EXERCISE_GENERATOR_ID,
  intervalExerciseGenerator,
} from './intervalExerciseGenerator';
export {
  CHORD_EXERCISE_GENERATOR_ID,
  chordExerciseGenerator,
} from './chordExerciseGenerator';
export {
  GRAND_STAFF_GENERATOR_ID,
  grandStaffReadingGenerator,
} from './grandStaffReadingGenerator';
export {
  SIGHT_READING_GENERATOR_ID,
  sightReadingExerciseGenerator,
} from './sightReadingExerciseGenerator';
export {
  TWO_HAND_COORDINATION_GENERATOR_ID,
  twoHandCoordinationGenerator,
} from './twoHandCoordinationGenerator';
export {
  MELODY_IMITATION_GENERATOR_ID,
  melodyImitationGenerator,
} from './melodyImitationGenerator';
export {
  PEDALING_GENERATOR_ID,
  pedalingExerciseGenerator,
} from './pedalingExerciseGenerator';
export {
  CHORD_PROGRESSION_GENERATOR_ID,
  chordProgressionGenerator,
} from './chordProgressionGenerator';
export {
  ARPEGGIO_PATTERN_GENERATOR_ID,
  arpeggioPatternGenerator,
} from './arpeggioPatternGenerator';
export {
  SEVENTH_CHORD_GENERATOR_ID,
  seventhChordGenerator,
} from './seventhChordGenerator';
export {
  BLUES_GROOVE_GENERATOR_ID,
  bluesGrooveGenerator,
} from './bluesGrooveGenerator';
export {
  POLYPHONIC_COUNTERPOINT_GENERATOR_ID,
  polyphonicCounterpointGenerator,
} from './polyphonicCounterpointGenerator';
export {
  CREATIVE_STAGE_CATALOG,
  CREATIVE_TASK_GENERATOR_ID,
  creativeTaskGenerator,
  parseCreativeStage,
} from './creativeTaskGenerator';
