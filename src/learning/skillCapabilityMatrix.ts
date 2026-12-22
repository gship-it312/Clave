import {
  ExerciseGeneratorRegistry,
  defaultExerciseRegistry,
} from './exercise/exerciseRegistry';
import { SKILL_CATALOG, getSkillDefinition } from './skillCatalog';
import { ExerciseType, SkillDefinition } from './skillTypes';

/**
 * Implementation & validation capability state (distinct from learner mastery SkillStatus).
 * See Phase 10 Design Document Section 5:
 * - planned: skill is defined, no suitable genuine generator is active yet
 * - implemented: generator exists but is not yet fully validated/enabled
 * - validated: generator & evaluator pass tests, awaiting learner enablement
 * - enabled: validated and approved for learner-facing adaptive recommendations
 */
export type SkillCapabilityState = 'planned' | 'implemented' | 'validated' | 'enabled';

export interface SkillCapabilityEntry {
  skillId: string;
  capabilityState: SkillCapabilityState;
  generatorIds: readonly string[];
  enabledExerciseTypes: readonly ExerciseType[];
  plannedExerciseTypes: readonly ExerciseType[];
  evaluatorSupported: boolean;
  targetWorkPackage: string;
  auditNotes: string;
}

export const SKILL_CAPABILITY_MATRIX: Readonly<Record<string, SkillCapabilityEntry>> = {
  'keyboard-black-key-groups': {
    skillId: 'keyboard-black-key-groups',
    capabilityState: 'enabled',
    generatorIds: ['keyboard-finding-v1'],
    enabledExerciseTypes: ['keyboard-note-finding'],
    plannedExerciseTypes: ['sound-to-note'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Keyboard-finding generator and evaluator genuinely test locating pitches via 2/3 black-key landmarks; sound-to-note ear mode remains planned.',
  },
  'keyboard-octave-navigation': {
    skillId: 'keyboard-octave-navigation',
    capabilityState: 'enabled',
    generatorIds: ['keyboard-finding-v1'],
    enabledExerciseTypes: ['keyboard-note-finding'],
    plannedExerciseTypes: ['note-to-sound'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Keyboard-finding generator tests exact-octave targets and all-occurrence octave finding cleanly; note-to-sound remains planned.',
  },
  'rh-five-finger-c4': {
    skillId: 'rh-five-finger-c4',
    capabilityState: 'enabled',
    generatorIds: ['note-sequence-v1'],
    enabledExerciseTypes: ['note-sequence-performance'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Constrained to C4–G4 (5-note pool) where right-hand 1–5 finger mapping is exact without crossover.',
  },
  'lh-five-finger-c3': {
    skillId: 'lh-five-finger-c3',
    capabilityState: 'enabled',
    generatorIds: ['note-sequence-v1'],
    enabledExerciseTypes: ['note-sequence-performance'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Constrained to C3–G3 (5-note pool) where left-hand 5–1 finger mapping is exact without crossover.',
  },
  'treble-clef-lines-spaces': {
    skillId: 'treble-clef-lines-spaces',
    capabilityState: 'enabled',
    generatorIds: ['note-recognition-v1'],
    enabledExerciseTypes: ['staff-note-identification'],
    plannedExerciseTypes: ['simple-sight-reading'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Single-clef treble recognition (staff-to-name, staff-to-key, key-to-name) is supported; simple-sight-reading waits for WP 10.5.',
  },
  'bass-clef-lines-spaces': {
    skillId: 'bass-clef-lines-spaces',
    capabilityState: 'enabled',
    generatorIds: ['note-recognition-v1'],
    enabledExerciseTypes: ['staff-note-identification'],
    plannedExerciseTypes: ['simple-sight-reading'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Single-clef bass recognition is supported; simple-sight-reading waits for WP 10.5.',
  },
  'grand-staff-middle-c-bridge': {
    skillId: 'grand-staff-middle-c-bridge',
    capabilityState: 'enabled',
    generatorIds: ['grand-staff-v1'],
    enabledExerciseTypes: ['staff-note-identification'],
    plannedExerciseTypes: ['hand-coordination', 'simple-sight-reading'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.3',
    auditNotes:
      'Enabled via grand-staff-v1: trains genuine both-staves reading across treble and bass clefs, Middle C ledger-line symmetry, cross-staff sequences, and two-hand reading.',
  },
  'rhythm-basic-durations': {
    skillId: 'rhythm-basic-durations',
    capabilityState: 'enabled',
    generatorIds: ['rhythm-v1'],
    enabledExerciseTypes: ['rhythm-clap-or-tap', 'rhythm-performance'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline / WP 10.4',
    auditNotes:
      'Bar-validated 4/4 and 2/4 pulse/rest cells with timing evaluation; WP 10.4 upgrades presentation from duration cards to conventional notation.',
  },
  'two-hand-parallel-unison': {
    skillId: 'two-hand-parallel-unison',
    capabilityState: 'enabled',
    generatorIds: ['note-sequence-v1'],
    enabledExerciseTypes: ['note-sequence-performance'],
    plannedExerciseTypes: ['hand-coordination'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Synchronized octave unison within 5-finger range is evaluated by Practice Engine; independent hand coordination waits for WP 10.6.',
  },
  'accidentals-sharps-flats': {
    skillId: 'accidentals-sharps-flats',
    capabilityState: 'enabled',
    generatorIds: ['note-recognition-v1', 'keyboard-finding-v1'],
    enabledExerciseTypes: ['staff-note-identification', 'keyboard-note-finding'],
    plannedExerciseTypes: ['note-sequence-performance'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline',
    auditNotes:
      'Accidental naming and keyboard location are genuinely trained and evaluated; sequence performance with accidentals held until WP 10.5.',
  },
  'intervals-basic-recognition': {
    skillId: 'intervals-basic-recognition',
    capabilityState: 'enabled',
    generatorIds: ['interval-exercise-v1'],
    enabledExerciseTypes: ['interval-identification'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.2',
    auditNotes:
      'Enabled via interval-exercise-v1: generates staged melodic/harmonic intervals (P1/P8 through compound 9ths/10ths) verified from written pitches and diatonic steps.',
  },
  'triads-major-minor-root': {
    skillId: 'triads-major-minor-root',
    capabilityState: 'enabled',
    generatorIds: ['chord-exercise-v1'],
    enabledExerciseTypes: ['chord-identification'],
    plannedExerciseTypes: ['note-sequence-performance'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.2',
    auditNotes:
      'Enabled via chord-exercise-v1: generates verified root-position major and minor triads for quality identification and keyboard/MIDI chord building.',
  },
  'triad-inversions-voice-leading': {
    skillId: 'triad-inversions-voice-leading',
    capabilityState: 'enabled',
    generatorIds: ['chord-exercise-v1'],
    enabledExerciseTypes: ['chord-identification'],
    plannedExerciseTypes: ['note-sequence-performance'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.2',
    auditNotes:
      'Enabled via chord-exercise-v1: generates verified root, 1st, and 2nd triad inversions with bass/voicing identification and construction.',
  },
  'chord-progressions-diatonic': {
    skillId: 'chord-progressions-diatonic',
    capabilityState: 'enabled',
    generatorIds: ['chord-progression-v1', 'creative-task-v1'],
    enabledExerciseTypes: ['hand-coordination', 'chord-identification'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP-C',
    auditNotes:
      'Enabled via chord-progression-v1: generates 4-bar diatonic progressions (I-IV-V-I, I-V-vi-IV, etc.) with LH bass roots, RH voice leading, common-tone retention, and Roman numeral identification.',
  },
  'arpeggio-alberti-patterns': {
    skillId: 'arpeggio-alberti-patterns',
    capabilityState: 'enabled',
    generatorIds: ['arpeggio-pattern-v1'],
    enabledExerciseTypes: ['hand-coordination', 'note-sequence-performance'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP-D',
    auditNotes:
      'Enabled via arpeggio-pattern-v1: generates staged blocked-to-broken, 3-note, 4-note octave, and Alberti bass (low-high-middle-high) accompaniment patterns with timing evenness evaluation and explicit ergonomic boundary disclosure.',
  },
  'scale-major-crossover': {
    skillId: 'scale-major-crossover',
    capabilityState: 'enabled',
    generatorIds: ['scale-exercise-v1'],
    enabledExerciseTypes: ['scale-practice'],
    plannedExerciseTypes: ['note-sequence-performance'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.1',
    auditNotes:
      'Enabled via scale-exercise-v1: generates ordered C/G/F/D major scales with explicit hand-, key-, and direction-verified fingerings and crossing events.',
  },
  'two-hand-melody-accompaniment': {
    skillId: 'two-hand-melody-accompaniment',
    capabilityState: 'enabled',
    generatorIds: ['two-hand-coordination-v1'],
    enabledExerciseTypes: ['hand-coordination'],
    plannedExerciseTypes: ['simple-sight-reading'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.6',
    auditNotes:
      'Enabled via two-hand-coordination-v1: generates staged alternating, simultaneous, repeated-bass, sustained-bass, and broken-bass coordination on separated treble/bass staves with hand-specific error evaluation.',
  },
  'rhythm-triple-meter-3-4': {
    skillId: 'rhythm-triple-meter-3-4',
    capabilityState: 'enabled',
    generatorIds: ['rhythm-v1'],
    enabledExerciseTypes: ['rhythm-performance'],
    plannedExerciseTypes: ['hand-coordination'],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline / WP 10.4',
    auditNotes:
      '3/4 waltz pulse cells are bar-sum validated and timing-evaluated by rhythm-v1; 3/4 hand coordination waits for WP 10.6.',
  },
  'rhythm-syncopation-dotted': {
    skillId: 'rhythm-syncopation-dotted',
    capabilityState: 'enabled',
    generatorIds: ['rhythm-v1'],
    enabledExerciseTypes: ['rhythm-clap-or-tap', 'rhythm-performance'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'baseline / WP 10.4',
    auditNotes:
      'Dotted-quarter and syncopated 4/4/6/8/3/8 cells with barline ties are validated and evaluated; WP 10.4 upgrades notation rendering.',
  },
  'pedaling-syncopated-legato': {
    skillId: 'pedaling-syncopated-legato',
    capabilityState: 'planned',
    generatorIds: [],
    enabledExerciseTypes: [],
    plannedExerciseTypes: ['hand-coordination'],
    evaluatorSupported: false,
    targetWorkPackage: 'WP 10.8',
    auditNotes: 'Gated per WP 10.8: damper pedaling requires sustain-timing evaluation and dedicated exercises.',
  },
  'scale-harmonic-minor': {
    skillId: 'scale-harmonic-minor',
    capabilityState: 'enabled',
    generatorIds: ['scale-exercise-v1'],
    enabledExerciseTypes: ['scale-practice'],
    plannedExerciseTypes: ['note-sequence-performance'],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.1',
    auditNotes:
      'Enabled via scale-exercise-v1: generates ordered A harmonic minor scales with raised G# leading tone and verified LH/RH fingering.',
  },
  'harmony-seventh-chords-jazz': {
    skillId: 'harmony-seventh-chords-jazz',
    capabilityState: 'enabled',
    generatorIds: ['seventh-chord-harmony-v1'],
    enabledExerciseTypes: ['chord-identification', 'hand-coordination'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP-E',
    auditNotes:
      'Enabled via seventh-chord-harmony-v1: generates maj7/dom7/m7/m7b5 chords with inversions, 3rd+7th shell voicings, and smooth ii-V-I guide-tone resolution across distinct recognition, analysis, construction, and performance channels.',
  },
  'harmony-blues-scale-groove': {
    skillId: 'harmony-blues-scale-groove',
    capabilityState: 'enabled',
    generatorIds: ['blues-groove-v1'],
    enabledExerciseTypes: ['scale-practice', 'hand-coordination'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP-F',
    auditNotes:
      'Enabled via blues-groove-v1: evaluates minor blues scales (c/a/g-blues), blue-note usage, target resolution, configurable shuffle swing ratio window, LH 5th/6th ostinato steadiness, and creative phrasing.',
  },
  'two-hand-polyphonic-counterpoint': {
    skillId: 'two-hand-polyphonic-counterpoint',
    capabilityState: 'enabled',
    generatorIds: ['polyphonic-counterpoint-v1'],
    enabledExerciseTypes: ['hand-coordination'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP-G',
    auditNotes:
      'Enabled via polyphonic-counterpoint-v1: tracks independent PolyphonicVoiceStream lines, staggered entrance timing, voice separation without crossing/overlap, and contrary/oblique/imitative counterpoint.',
  },
  'sight-reading-elementary': {
    skillId: 'sight-reading-elementary',
    capabilityState: 'enabled',
    generatorIds: ['sight-reading-v1'],
    enabledExerciseTypes: ['simple-sight-reading'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.5',
    auditNotes:
      'Enabled via sight-reading-v1: generates single-staff, single-hand progressive sight-reading excerpts with key, meter, rhythm, range, and sequence error evaluation.',
  },
  'melody-imitation-memory': {
    skillId: 'melody-imitation-memory',
    capabilityState: 'enabled',
    generatorIds: ['melody-imitation-v1', 'creative-task-v1'],
    enabledExerciseTypes: ['melody-imitation', 'sound-to-note'],
    plannedExerciseTypes: [],
    evaluatorSupported: true,
    targetWorkPackage: 'WP 10.7',
    auditNotes:
      'Enabled via melody-imitation-v1: generates deterministic 5-stage melodic phrases using pianoSynth playback, optional memory recall pause, ear-to-keyboard reproduction, and ear-to-notation discrimination distinguishing pitch vs order errors.',
  },
};

export interface DeferredSkillRequirements {
  skillId: string;
  musicalConcept: string;
  requiredPrerequisites: readonly string[];
  dedicatedExerciseFormat: string;
  requiredGeneratorId: string;
  requiredEvaluatorRule: string;
  requiredMasteryPolicy: string;
  deferredReason: string;
}

export const DEFERRED_SKILL_REQUIREMENTS: Readonly<Record<string, DeferredSkillRequirements>> = {
  'pedaling-syncopated-legato': {
    skillId: 'pedaling-syncopated-legato',
    musicalConcept: 'Syncopated damper-pedal release and depression timed cleanly after chord changes.',
    requiredPrerequisites: ['two-hand-melody-accompaniment', 'accidentals-sharps-flats'],
    dedicatedExerciseFormat: 'Two-hand chord-change score with explicit sustain-pedal (MIDI CC64) release/catch windows.',
    requiredGeneratorId: 'pedaling-legato-v1',
    requiredEvaluatorRule: 'Measure MIDI CC64 sustain release-before-clear and catch-after-attack timing relative to harmonic shifts.',
    requiredMasteryPolicy: 'Consistent (>= 80% clean pedal transitions across >= 2 sessions without harmonic blur).',
    deferredReason: 'Gated in Clave 17 behind the adaptive capability matrix; MIDI keyboard + CC64 sustain pedal hardware verified on physical hardware, while continuous half-pedal depth, acoustic resonance, and foot technique remain unmeasured.',
  },
};

export function getSkillCapability(skillId: string): SkillCapabilityEntry | undefined {
  return SKILL_CAPABILITY_MATRIX[skillId];
}

export function getDeferredSkillRequirements(
  skillId: string
): DeferredSkillRequirements | undefined {
  return DEFERRED_SKILL_REQUIREMENTS[skillId];
}

export function getEnabledExerciseTypesForSkill(
  skillId: string,
  registry: ExerciseGeneratorRegistry = defaultExerciseRegistry
): ExerciseType[] {
  const cap = SKILL_CAPABILITY_MATRIX[skillId];
  const def = getSkillDefinition(skillId);
  if (!cap || !def) return [];
  if (cap.capabilityState !== 'enabled' || !cap.evaluatorSupported) return [];

  return cap.enabledExerciseTypes.filter(
    (type) =>
      def.supportedExerciseTypes.includes(type) &&
      registry.getForType(type).some((gen) => cap.generatorIds.includes(gen.generatorId))
  );
}

export function isSkillEnabledForLearning(
  skillId: string,
  registry: ExerciseGeneratorRegistry = defaultExerciseRegistry
): boolean {
  return getEnabledExerciseTypesForSkill(skillId, registry).length > 0;
}

export function getEnabledSkills(
  catalog: ReadonlyArray<SkillDefinition> = SKILL_CATALOG,
  registry: ExerciseGeneratorRegistry = defaultExerciseRegistry
): SkillDefinition[] {
  return catalog.filter((s) => isSkillEnabledForLearning(s.id, registry));
}

export function getPlannedSkills(
  catalog: ReadonlyArray<SkillDefinition> = SKILL_CATALOG
): SkillDefinition[] {
  return catalog.filter((s) => SKILL_CAPABILITY_MATRIX[s.id]?.capabilityState === 'planned');
}

export interface SkillCapabilityValidationOptions {
  registry?: ExerciseGeneratorRegistry;
  matrix?: Readonly<Record<string, SkillCapabilityEntry>>;
  deferredRequirements?: Readonly<Record<string, DeferredSkillRequirements>>;
}

export function validateSkillCapabilityMatrix(
  catalog: ReadonlyArray<SkillDefinition> = SKILL_CATALOG,
  options?: SkillCapabilityValidationOptions
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const matrix = options?.matrix ?? SKILL_CAPABILITY_MATRIX;
  const deferredRequirements = options?.deferredRequirements ?? DEFERRED_SKILL_REQUIREMENTS;
  const registry =
    options?.registry ??
    (defaultExerciseRegistry.listGenerators().length > 0 ? defaultExerciseRegistry : undefined);

  const catalogIds = new Set(catalog.map((s) => s.id));
  const referencedGeneratorIds = new Set<string>();
  const referencedGeneratorTypePairs = new Set<string>();

  for (const skill of catalog) {
    const cap = matrix[skill.id];
    if (!cap) {
      errors.push(`Skill "${skill.id}" is missing from SKILL_CAPABILITY_MATRIX.`);
      continue;
    }
    if (cap.skillId !== skill.id) {
      errors.push(`Capability entry key "${skill.id}" mismatches skillId "${cap.skillId}".`);
    }

    const enabledSet = new Set(cap.enabledExerciseTypes);
    const plannedSet = new Set(cap.plannedExerciseTypes);
    for (const type of [...cap.enabledExerciseTypes, ...cap.plannedExerciseTypes]) {
      if (!skill.supportedExerciseTypes.includes(type)) {
        errors.push(
          `Skill "${skill.id}" capability lists "${type}" which is absent from SkillDefinition.supportedExerciseTypes.`
        );
      }
    }
    for (const type of enabledSet) {
      if (plannedSet.has(type)) {
        errors.push(
          `Skill "${skill.id}" lists "${type}" in both enabledExerciseTypes and plannedExerciseTypes.`
        );
      }
    }
    for (const declaredType of skill.supportedExerciseTypes) {
      if (!enabledSet.has(declaredType) && !plannedSet.has(declaredType)) {
        errors.push(
          `Skill "${skill.id}" declares "${declaredType}" in SkillDefinition.supportedExerciseTypes without classifying it in enabledExerciseTypes or plannedExerciseTypes.`
        );
      }
    }

    if (cap.capabilityState === 'enabled') {
      if (cap.generatorIds.length === 0) {
        errors.push(`Enabled skill "${skill.id}" must declare at least one generatorId.`);
      }
      if (cap.enabledExerciseTypes.length === 0) {
        errors.push(`Enabled skill "${skill.id}" must declare at least one enabledExerciseType.`);
      }
      if (!cap.evaluatorSupported) {
        errors.push(`Enabled skill "${skill.id}" must have evaluatorSupported=true.`);
      }

      if (registry) {
        const resolvedGens = [];
        for (const gid of cap.generatorIds) {
          const gen = registry.getById(gid);
          if (!gen) {
            errors.push(
              `Enabled skill "${skill.id}" references unregistered generator "${gid}".`
            );
          } else {
            resolvedGens.push(gen);
            referencedGeneratorIds.add(gid);
          }
        }
        for (const exType of cap.enabledExerciseTypes) {
          const supportingGens = resolvedGens.filter((g) => g.supportedTypes.includes(exType));
          if (supportingGens.length === 0) {
            errors.push(
              `Enabled skill "${skill.id}" claims enabledExerciseType "${exType}" which is unsupported by its declared generators [${cap.generatorIds.join(', ')}].`
            );
          } else {
            for (const sg of supportingGens) {
              referencedGeneratorTypePairs.add(`${sg.generatorId}::${exType}`);
            }
          }
        }
      }
    } else {
      if (cap.enabledExerciseTypes.length > 0) {
        errors.push(
          `Non-enabled skill "${skill.id}" (${cap.capabilityState}) must not advertise enabledExerciseTypes.`
        );
      }
      if (cap.capabilityState === 'planned') {
        if (cap.generatorIds.length > 0) {
          errors.push(`Planned skill "${skill.id}" must not declare active generatorIds.`);
        }
        if (cap.evaluatorSupported) {
          errors.push(`Planned skill "${skill.id}" must have evaluatorSupported=false.`);
        }
        if (skill.prerequisites.length === 0) {
          errors.push(`Planned advanced skill "${skill.id}" must define explicit prerequisites.`);
        }
        const req = deferredRequirements[skill.id];
        if (!req) {
          errors.push(
            `Planned skill "${skill.id}" must declare an entry in DEFERRED_SKILL_REQUIREMENTS.`
          );
        } else {
          if (
            req.requiredPrerequisites.length !== skill.prerequisites.length ||
            !req.requiredPrerequisites.every((p, idx) => p === skill.prerequisites[idx])
          ) {
            errors.push(
              `Deferred release contract for "${skill.id}" prerequisites does not match SkillDefinition.`
            );
          }
          if (
            !req.musicalConcept.trim() ||
            !req.dedicatedExerciseFormat.trim() ||
            !req.requiredGeneratorId.trim() ||
            !req.requiredEvaluatorRule.trim() ||
            !req.requiredMasteryPolicy.trim()
          ) {
            errors.push(`Deferred release contract for "${skill.id}" has incomplete requirements.`);
          }
        }
      }
    }
  }

  for (const key of Object.keys(matrix)) {
    if (!catalogIds.has(key)) {
      errors.push(`Capability matrix references unknown skillId "${key}".`);
    }
  }

  for (const key of Object.keys(deferredRequirements)) {
    if (!catalogIds.has(key)) {
      errors.push(`DEFERRED_SKILL_REQUIREMENTS references unknown skillId "${key}".`);
    } else if (matrix[key]?.capabilityState !== 'planned') {
      errors.push(
        `DEFERRED_SKILL_REQUIREMENTS should only track planned skills (found "${key}").`
      );
    }
  }

  // Reverse verification: every registered generator & supportedType must be accounted for in the matrix
  if (registry) {
    for (const gen of registry.listGenerators()) {
      if (!referencedGeneratorIds.has(gen.generatorId)) {
        errors.push(
          `Registered generator "${gen.generatorId}" is not accounted for by any enabled skill in SKILL_CAPABILITY_MATRIX.`
        );
        continue;
      }
      for (const supportedType of gen.supportedTypes) {
        if (!referencedGeneratorTypePairs.has(`${gen.generatorId}::${supportedType}`)) {
          errors.push(
            `Registered generator "${gen.generatorId}" declares supportedType "${supportedType}" without any enabled skill mapping it in SKILL_CAPABILITY_MATRIX.`
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
