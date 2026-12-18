import {
  CURRICULUM_MANIFEST,
  CURRICULUM_PATHWAYS,
} from '../data/curriculumManifest';
import { LESSON_PEDAGOGICAL_EXTENSIONS } from '../data/lessonExtensions';
import { LESSON_CURRICULUM_METADATA, LESSON_METADATA_BY_ID } from '../data/lessonMetadata';
import { LESSONS_CURRICULUM, Lesson, getNormalizedLesson } from '../data/lessons';
import { BUILTIN_REPERTOIRE } from '../data/repertoire';
import type { Piece } from '../types/music';
import { CURRICULUM_EDGES, validateCurriculumGraph } from './curriculumGraph';
import type {
  CurriculumEdge,
  CurriculumLessonSlot,
  CurriculumPathwayDefinition,
  LessonActivityType,
  LessonPedagogicalMetadata,
} from './curriculumTypes';
import {
  ExerciseGeneratorRegistry,
  defaultExerciseRegistry,
} from './exercise/exerciseRegistry';
import {
  SkillCapabilityEntry,
  SkillCapabilityState,
  getEnabledExerciseTypesForSkill,
  isSkillEnabledForLearning,
  validateSkillCapabilityMatrix,
  SKILL_CAPABILITY_MATRIX,
} from './skillCapabilityMatrix';
import {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  getLessonSkillMapping,
  getSkillDefinition,
  validateSkillCatalog,
} from './skillCatalog';
import type {
  ExerciseType,
  LessonSkillMapping,
  SkillDefinition,
} from './skillTypes';

export interface CurriculumConsistencyValidationInput {
  manifest?: ReadonlyArray<CurriculumLessonSlot>;
  lessons?: ReadonlyArray<Lesson>;
  lessonExtensions?: Readonly<Record<string, LessonPedagogicalMetadata>>;
  metadata?: typeof LESSON_CURRICULUM_METADATA;
  skillCatalog?: ReadonlyArray<SkillDefinition>;
  skillMappings?: ReadonlyArray<LessonSkillMapping>;
  capabilityMatrix?: Readonly<Record<string, SkillCapabilityEntry>>;
  pathways?: ReadonlyArray<CurriculumPathwayDefinition>;
  edges?: ReadonlyArray<CurriculumEdge>;
  repertoire?: ReadonlyArray<Piece>;
  registry?: ExerciseGeneratorRegistry;
}

export interface CurriculumConsistencyResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    manifestCount: number;
    lessonCount: number;
    skillCount: number;
    enabledSkillCount: number;
    plannedSkillCount: number;
    pathwayCount: number;
    repertoireCount: number;
  };
}

export interface CurriculumCoverageRow {
  slotCode: string;
  lessonId: string;
  levelId: number;
  title: string;
  activities: LessonActivityType[];
  primarySkillIds: string[];
  supportingSkillIds: string[];
  compatibleExerciseTypes: ExerciseType[];
  activeGenerators: string[];
  evaluatorSupported: boolean;
  capabilityStates: Record<string, SkillCapabilityState>;
  evidenceChannels: string[];
}

export function validateCurriculumConsistency(
  input?: CurriculumConsistencyValidationInput
): CurriculumConsistencyResult {
  const manifest = input?.manifest ?? CURRICULUM_MANIFEST;
  const lessons = input?.lessons ?? LESSONS_CURRICULUM;
  const extensions = input?.lessonExtensions ?? LESSON_PEDAGOGICAL_EXTENSIONS;
  const metadataList = input?.metadata ?? LESSON_CURRICULUM_METADATA;
  const skills = input?.skillCatalog ?? SKILL_CATALOG;
  const mappings = input?.skillMappings ?? LESSON_SKILL_MAPPINGS;
  const matrix = input?.capabilityMatrix ?? SKILL_CAPABILITY_MATRIX;
  const pathways = input?.pathways ?? CURRICULUM_PATHWAYS;
  const edges = input?.edges ?? CURRICULUM_EDGES;
  const repertoire = input?.repertoire ?? BUILTIN_REPERTOIRE;
  const registry = input?.registry ?? defaultExerciseRegistry;

  const errors: string[] = [];
  const warnings: string[] = [];

  const skillById = new Map(skills.map((s) => [s.id, s]));
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const mappingById = new Map(mappings.map((m) => [m.lessonId, m]));
  const metaById = input?.metadata
    ? new Map(metadataList.map((m) => [m.id, m]))
    : LESSON_METADATA_BY_ID;
  const repertoireIds = new Set(repertoire.map((p) => p.id));

  if (manifest.length !== 61) {
    errors.push(`CURRICULUM_MANIFEST must define exactly 61 lessons (got ${manifest.length}).`);
  }
  if (lessons.length !== manifest.length) {
    errors.push(
      `LESSONS_CURRICULUM length (${lessons.length}) disagrees with CURRICULUM_MANIFEST (${manifest.length}).`
    );
  }
  if (metadataList.length !== manifest.length) {
    errors.push(
      `LESSON_CURRICULUM_METADATA length (${metadataList.length}) disagrees with CURRICULUM_MANIFEST (${manifest.length}).`
    );
  }

  const seenManifestIds = new Set<string>();
  const seenSlotCodes = new Set<string>();

  manifest.forEach((slot, idx) => {
    if (seenManifestIds.has(slot.lessonId)) {
      errors.push(`Duplicate lessonId "${slot.lessonId}" in CURRICULUM_MANIFEST.`);
    }
    seenManifestIds.add(slot.lessonId);

    if (seenSlotCodes.has(slot.slotCode)) {
      errors.push(`Duplicate slotCode "${slot.slotCode}" in CURRICULUM_MANIFEST.`);
    }
    seenSlotCodes.add(slot.slotCode);

    const lesson = lessonById.get(slot.lessonId);
    const meta = metaById.get(slot.lessonId);
    if (!lesson) {
      errors.push(`Manifest slot ${slot.slotCode} ("${slot.lessonId}") missing from LESSONS_CURRICULUM.`);
      return;
    }

    if (lessons[idx]?.id !== slot.lessonId) {
      errors.push(
        `Lesson order mismatch at index ${idx}: expected "${slot.lessonId}", got "${lessons[idx]?.id}".`
      );
    }

    const norm = getNormalizedLesson(lesson);
    if (norm.title !== slot.title) {
      errors.push(
        `Title mismatch on "${slot.lessonId}": manifest="${slot.title}" vs lesson="${norm.title}".`
      );
    }
    if (norm.levelId !== slot.levelId) {
      errors.push(
        `Level mismatch on "${slot.lessonId}": manifest=${slot.levelId} vs lesson=${norm.levelId}.`
      );
    }
    if (norm.primaryDomain !== slot.primaryDomain) {
      errors.push(
        `Primary domain mismatch on "${slot.lessonId}": manifest="${slot.primaryDomain}" vs lesson="${norm.primaryDomain}".`
      );
    }
    const manifestDomains = [...slot.domains].sort().join(',');
    const lessonDomains = [...norm.domains].sort().join(',');
    if (manifestDomains !== lessonDomains) {
      errors.push(
        `Domains mismatch on "${slot.lessonId}": manifest=[${manifestDomains}] vs lesson=[${lessonDomains}].`
      );
    }

    if (!extensions[slot.lessonId]) {
      warnings.push(`Lesson "${slot.lessonId}" uses fallback metadata (no LESSON_PEDAGOGICAL_EXTENSIONS entry).`);
    }
    if (norm.learningObjectives.length < 2) {
      errors.push(`Lesson "${slot.lessonId}" must have at least 2 learningObjectives.`);
    }
    if (norm.sections.length < 3) {
      errors.push(`Lesson "${slot.lessonId}" must have at least 3 sections.`);
    }

    if (!meta) {
      errors.push(`Lesson "${slot.lessonId}" is missing from LESSON_CURRICULUM_METADATA.`);
    } else {
      if (meta.order !== lesson.order) {
        errors.push(`LESSON_CURRICULUM_METADATA order mismatch on "${slot.lessonId}".`);
      }
      if (meta.title !== lesson.title) {
        errors.push(`LESSON_CURRICULUM_METADATA title mismatch on "${slot.lessonId}".`);
      }
      if (meta.levelId !== slot.levelId || meta.primaryDomain !== slot.primaryDomain) {
        errors.push(`LESSON_CURRICULUM_METADATA domain/level mismatch on "${slot.lessonId}".`);
      }
    }

    // Repertoire links
    for (const repId of slot.repertoirePieceIds) {
      if (!repertoireIds.has(repId)) {
        errors.push(`Manifest "${slot.lessonId}" references unknown repertoirePieceId "${repId}".`);
      }
    }
    if (lesson.followUpPieceId && !repertoireIds.has(lesson.followUpPieceId)) {
      errors.push(`Lesson "${slot.lessonId}" references unknown followUpPieceId "${lesson.followUpPieceId}".`);
    }
    for (const link of norm.repertoireLinks) {
      if (!repertoireIds.has(link.pieceId)) {
        errors.push(`Normalized lesson "${slot.lessonId}" repertoireLink references unknown pieceId "${link.pieceId}".`);
      }
    }

    // Skill mapping consistency between CURRICULUM_MANIFEST & LESSON_SKILL_MAPPINGS
    const mapping = mappingById.get(slot.lessonId);
    if (!mapping) {
      errors.push(`Manifest "${slot.lessonId}" is missing from LESSON_SKILL_MAPPINGS.`);
    } else {
      for (const sid of slot.primarySkillIds) {
        if (!skillById.has(sid)) {
          errors.push(`Manifest "${slot.lessonId}" references unknown primarySkillId "${sid}".`);
        }
        if (!mapping.primarySkillIds.includes(sid)) {
          errors.push(
            `Manifest primarySkillId "${sid}" on "${slot.lessonId}" disagrees with LESSON_SKILL_MAPPINGS.`
          );
        }
      }
      for (const sid of slot.supportingSkillIds) {
        if (!skillById.has(sid)) {
          errors.push(`Manifest "${slot.lessonId}" references unknown supportingSkillId "${sid}".`);
        }
        if (!mapping.supportingSkillIds.includes(sid) && !mapping.primarySkillIds.includes(sid)) {
          errors.push(
            `Manifest supportingSkillId "${sid}" on "${slot.lessonId}" is missing from LESSON_SKILL_MAPPINGS.`
          );
        }
      }
    }

    // Follow-up skill & exercise alignment
    if (lesson.followUpSkillId) {
      if (!skillById.has(lesson.followUpSkillId)) {
        errors.push(`Lesson "${slot.lessonId}" followUpSkillId "${lesson.followUpSkillId}" is unknown.`);
      } else if (!isSkillEnabledForLearning(lesson.followUpSkillId, registry)) {
        errors.push(
          `Lesson "${slot.lessonId}" followUpSkillId "${lesson.followUpSkillId}" is not enabled in capability matrix.`
        );
      } else if (lesson.followUpExerciseType) {
        const enabledTypes = getEnabledExerciseTypesForSkill(lesson.followUpSkillId, registry);
        if (!enabledTypes.includes(lesson.followUpExerciseType)) {
          errors.push(
            `Lesson "${slot.lessonId}" followUpExerciseType "${lesson.followUpExerciseType}" is not enabled on "${lesson.followUpSkillId}".`
          );
        }
      }
    }

    // Every compatibleExerciseType declared on a manifest slot must belong to at least one mapped skill
    const allLessonSkills = new Set([
      ...slot.primarySkillIds,
      ...slot.supportingSkillIds,
      ...(mapping?.primarySkillIds ?? []),
      ...(mapping?.supportingSkillIds ?? []),
    ]);

    for (const exType of slot.compatibleExerciseTypes) {
      const supportedInCatalog = Array.from(allLessonSkills).some((sid) =>
        skillById.get(sid)?.supportedExerciseTypes.includes(exType)
      );
      if (!supportedInCatalog) {
        errors.push(
          `Manifest "${slot.lessonId}" compatibleExerciseType "${exType}" is not supported by any of its mapped skills [${Array.from(allLessonSkills).join(', ')}].`
        );
      } else {
        const activeInMatrix = Array.from(allLessonSkills).some((sid) =>
          matrix[sid]?.enabledExerciseTypes.includes(exType)
        );
        if (!activeInMatrix) {
          warnings.push(
            `Lesson "${slot.lessonId}" lists planned/inactive exerciseType "${exType}" (gated in capability matrix).`
          );
        }
      }
    }
  });

  // Catalog, capability matrix, and graph checks
  const catalogCheck = validateSkillCatalog(lessons);
  if (!catalogCheck.valid) {
    errors.push(...catalogCheck.errors);
  }

  const capabilityCheck = validateSkillCapabilityMatrix(skills, { matrix, registry });
  if (!capabilityCheck.valid) {
    errors.push(...capabilityCheck.errors);
  }

  const graphCheck = validateCurriculumGraph(lessons, skills, repertoire, edges);
  if (!graphCheck.valid) {
    errors.push(...graphCheck.errors);
  }
  if (graphCheck.warnings.length > 0) {
    warnings.push(...graphCheck.warnings);
  }

  // Pathways consistency
  const seenPathways = new Set<string>();
  for (const pathway of pathways) {
    if (seenPathways.has(pathway.id)) {
      errors.push(`Duplicate pathway id "${pathway.id}".`);
    }
    seenPathways.add(pathway.id);
    if (pathway.lessonIds.length === 0) {
      errors.push(`Pathway "${pathway.id}" has zero lessons.`);
    }
    for (const lid of pathway.lessonIds) {
      const slot = manifest.find((s) => s.lessonId === lid);
      if (!slot) {
        errors.push(`Pathway "${pathway.id}" references missing lesson "${lid}".`);
      } else if (!slot.pathwayIds.includes(pathway.id)) {
        errors.push(
          `Pathway "${pathway.id}" includes "${lid}", but manifest slot omits "${pathway.id}" in pathwayIds.`
        );
      }
    }
  }

  // Non-enabled capability safety invariant: planned/implemented must never have enabled types
  let enabledSkillCount = 0;
  let plannedSkillCount = 0;
  for (const skill of skills) {
    const cap = matrix[skill.id];
    if (!cap) continue;
    if (cap.capabilityState === 'enabled') {
      enabledSkillCount++;
      for (const gid of cap.generatorIds) {
        if (!registry.getById(gid)) {
          errors.push(`Enabled skill "${skill.id}" generator "${gid}" is not registered.`);
        }
      }
    } else {
      if (cap.capabilityState === 'planned') plannedSkillCount++;
      if (cap.enabledExerciseTypes.length > 0) {
        errors.push(
          `Non-enabled skill "${skill.id}" (${cap.capabilityState}) must never expose enabledExerciseTypes.`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary: {
      manifestCount: manifest.length,
      lessonCount: lessons.length,
      skillCount: skills.length,
      enabledSkillCount,
      plannedSkillCount,
      pathwayCount: pathways.length,
      repertoireCount: repertoire.length,
    },
  };
}

export function buildCurriculumCoverageMatrix(
  manifest: ReadonlyArray<CurriculumLessonSlot> = CURRICULUM_MANIFEST,
  registry: ExerciseGeneratorRegistry = defaultExerciseRegistry
): CurriculumCoverageRow[] {
  const lessonById = new Map(LESSONS_CURRICULUM.map((l) => [l.id, l]));

  return manifest.map((slot) => {
    const lesson = lessonById.get(slot.lessonId);
    const norm = lesson ? getNormalizedLesson(lesson) : null;
    const activities: LessonActivityType[] = norm
      ? norm.sections
          .filter((s): s is Extract<typeof s, { kind: 'activity' }> => s.kind === 'activity')
          .map((s) => s.activity.type)
      : [];

    const mapping = getLessonSkillMapping(slot.lessonId);
    const primarySkillIds = [...(mapping?.primarySkillIds ?? slot.primarySkillIds)];
    const supportingSkillIds = [...(mapping?.supportingSkillIds ?? slot.supportingSkillIds)];
    const allSkills = Array.from(new Set([...primarySkillIds, ...supportingSkillIds]));

    const activeGenerators = new Set<string>();
    const capabilityStates: Record<string, SkillCapabilityState> = {};
    let evaluatorSupported = false;

    for (const sid of allSkills) {
      const cap = SKILL_CAPABILITY_MATRIX[sid];
      if (!cap) continue;
      capabilityStates[sid] = cap.capabilityState;
      if (cap.capabilityState === 'enabled' && cap.evaluatorSupported) {
        evaluatorSupported = true;
        for (const gid of cap.generatorIds) {
          if (registry.getById(gid)) {
            activeGenerators.add(gid);
          }
        }
      }
    }

    const evidenceChannels = new Set<string>();
    if (lesson?.drillPiece) evidenceChannels.add('guided-drill');
    if (norm?.sections.some((s) => s.kind === 'knowledge-check')) {
      evidenceChannels.add('formative-knowledge-check');
    }
    if (activities.includes('create')) evidenceChannels.add('creative-constraints');
    if (activeGenerators.size > 0) evidenceChannels.add('adaptive-exercise-evaluation');
    if (slot.repertoirePieceIds.length > 0) evidenceChannels.add('repertoire-transfer');

    return {
      slotCode: slot.slotCode,
      lessonId: slot.lessonId,
      levelId: slot.levelId,
      title: slot.title,
      activities,
      primarySkillIds,
      supportingSkillIds,
      compatibleExerciseTypes: [...slot.compatibleExerciseTypes],
      activeGenerators: Array.from(activeGenerators),
      evaluatorSupported,
      capabilityStates,
      evidenceChannels: Array.from(evidenceChannels),
    };
  });
}

export function describeCurriculumSkillCoverage(skillId: string): {
  skill: SkillDefinition | undefined;
  capability: SkillCapabilityEntry | undefined;
  mappedLessons: string[];
} {
  return {
    skill: getSkillDefinition(skillId),
    capability: SKILL_CAPABILITY_MATRIX[skillId],
    mappedLessons: LESSON_SKILL_MAPPINGS.filter(
      (m) => m.primarySkillIds.includes(skillId) || m.supportingSkillIds.includes(skillId)
    ).map((m) => m.lessonId),
  };
}
