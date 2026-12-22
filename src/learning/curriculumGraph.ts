import {
  CURRICULUM_LEVELS,
  CurriculumDomainId,
  CurriculumEdge,
  CurriculumEdgeType,
  CurriculumGraphValidationResult,
  CurriculumLevelId,
  CurriculumPathwayDefinition,
  CurriculumPathwayId,
  LessonGraphContext,
  LessonPrerequisiteStatusItem,
} from './curriculumTypes';
import { CURRICULUM_PATHWAYS } from '../data/curriculumManifest';
import type { Lesson } from '../data/lessons';
import { LESSON_METADATA_BY_ID, LessonSummaryMetadata } from '../data/lessonMetadata';
import { BUILTIN_REPERTOIRE } from '../data/repertoire';
import type { Piece } from '../types/music';
import {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  getLessonSkillMapping,
  getSkillDefinition,
} from './skillCatalog';
import type { SkillDefinition, SkillEvidence } from './skillTypes';
import { CURRICULUM_EDGES } from './curriculumEdges';

export { CURRICULUM_PATHWAYS, CURRICULUM_EDGES };

export function validateCurriculumGraph(
  lessons: readonly Lesson[],
  skills: readonly SkillDefinition[] = SKILL_CATALOG,
  repertoire: readonly Piece[] = BUILTIN_REPERTOIRE,
  edges: readonly CurriculumEdge[] = CURRICULUM_EDGES
): CurriculumGraphValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const lessonIds = new Set<string>();
  for (const lesson of lessons) {
    if (lessonIds.has(lesson.id)) {
      errors.push(`Duplicate lesson node ID "${lesson.id}".`);
    }
    lessonIds.add(lesson.id);
  }

  const skillIds = new Set(skills.map((s) => s.id));
  const pieceIds = new Set(repertoire.map((p) => p.id));

  const nodeExists = (id: string, kind: CurriculumEdge['fromKind']): boolean => {
    if (kind === 'lesson') return lessonIds.has(id);
    if (kind === 'skill') return skillIds.has(id);
    return pieceIds.has(id);
  };

  const edgeIds = new Set<string>();
  const prereqAdj = new Map<string, string[]>(); // lesson -> lessons it unlocks
  const allLessonAdj = new Map<string, string[]>(); // undirected/forward reachability across lesson edges

  for (const edge of edges) {
    if (edgeIds.has(edge.id)) {
      errors.push(`Duplicate curriculum edge ID "${edge.id}".`);
    }
    edgeIds.add(edge.id);

    if (!nodeExists(edge.from, edge.fromKind)) {
      errors.push(`Edge "${edge.id}" references missing source ${edge.fromKind} node "${edge.from}".`);
    }
    if (!nodeExists(edge.to, edge.toKind)) {
      errors.push(`Edge "${edge.id}" references missing target ${edge.toKind} node "${edge.to}".`);
    }
    if (edge.from === edge.to && edge.fromKind === edge.toKind) {
      errors.push(`Edge "${edge.id}" cannot form a self-loop on "${edge.from}".`);
    }

    if (edge.fromKind === 'lesson' && edge.toKind === 'lesson') {
      if (
        edge.type === 'required-prerequisite' ||
        edge.type === 'recommended-prerequisite'
      ) {
        const list = prereqAdj.get(edge.from) ?? [];
        list.push(edge.to);
        prereqAdj.set(edge.from, list);
      }
      const fwd = allLessonAdj.get(edge.from) ?? [];
      fwd.push(edge.to);
      allLessonAdj.set(edge.from, fwd);
    }
  }

  // Cycle detection on prerequisite DAG (required + recommended edges)
  const visitState = new Map<string, 'visiting' | 'visited'>();
  const hasPrereqCycle = (id: string): boolean => {
    const st = visitState.get(id);
    if (st === 'visiting') return true;
    if (st === 'visited') return false;
    visitState.set(id, 'visiting');
    for (const nextId of prereqAdj.get(id) ?? []) {
      if (hasPrereqCycle(nextId)) return true;
    }
    visitState.set(id, 'visited');
    return false;
  };

  for (const lid of lessonIds) {
    if (hasPrereqCycle(lid)) {
      errors.push(`Cycle detected in prerequisite graph involving lesson "${lid}".`);
      break;
    }
  }

  const resolveMeta = (lesson: Lesson | LessonSummaryMetadata) => {
    const meta = LESSON_METADATA_BY_ID.get(lesson.id);
    const levelId = lesson.levelId ?? meta?.levelId ?? 1;
    const primaryDomain = lesson.primaryDomain ?? meta?.primaryDomain ?? 'A';
    const domains = lesson.domains ?? meta?.domains ?? [primaryDomain];
    return {
      ...lesson,
      levelId,
      primaryDomain,
      domains,
      repertoireLinks: 'repertoireLinks' in lesson && lesson.repertoireLinks ? lesson.repertoireLinks : [],
      followUpSkillId: 'followUpSkillId' in lesson ? lesson.followUpSkillId : undefined,
      followUpPieceId: 'followUpPieceId' in lesson ? lesson.followUpPieceId : undefined,
    };
  };

  // Reachability from Level 1 roots (or first lesson fallback)
  const normalizedLessons = lessons.map(resolveMeta);
  const rootIds = normalizedLessons
    .filter((l) => l.levelId === 1 || l.id === 'lesson-middle-c')
    .map((l) => l.id);
  const reachable = new Set<string>(rootIds);
  const queue = [...rootIds];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const nextId of allLessonAdj.get(curr) ?? []) {
      if (!reachable.has(nextId)) {
        reachable.add(nextId);
        queue.push(nextId);
      }
    }
  }

  for (const lid of lessonIds) {
    if (!reachable.has(lid)) {
      errors.push(`Lesson node "${lid}" is unreachable from Level 1 curriculum roots.`);
    }
  }

  // Verify lesson -> skill & repertoire references
  for (const lesson of normalizedLessons) {
    const mapping = getLessonSkillMapping(lesson.id);
    if (!mapping) {
      errors.push(`Lesson "${lesson.id}" is missing from LESSON_SKILL_MAPPINGS.`);
    } else {
      for (const sid of [...mapping.primarySkillIds, ...mapping.supportingSkillIds]) {
        if (!skillIds.has(sid)) {
          errors.push(`Lesson "${lesson.id}" skill mapping references unknown skill "${sid}".`);
        }
      }
    }
    if (lesson.followUpSkillId && !skillIds.has(lesson.followUpSkillId)) {
      errors.push(`Lesson "${lesson.id}" references unknown followUpSkillId "${lesson.followUpSkillId}".`);
    }
    if (lesson.followUpPieceId && !pieceIds.has(lesson.followUpPieceId)) {
      errors.push(`Lesson "${lesson.id}" references unknown followUpPieceId "${lesson.followUpPieceId}".`);
    }
    for (const link of lesson.repertoireLinks) {
      if (!pieceIds.has(link.pieceId)) {
        errors.push(`Lesson "${lesson.id}" repertoire link references unknown piece "${link.pieceId}".`);
      }
    }
  }

  // Warn about unmapped active skills (non-fatal informational warning for curriculum authoring)
  const mappedSkills = new Set<string>();
  for (const m of LESSON_SKILL_MAPPINGS) {
    for (const sid of [...m.primarySkillIds, ...m.supportingSkillIds]) mappedSkills.add(sid);
  }
  for (const skill of skills) {
    if (skill.availableAtLaunch && !mappedSkills.has(skill.id)) {
      warnings.push(`Enabled skill "${skill.id}" is not yet directly mapped in LESSON_SKILL_MAPPINGS.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function getLessonGraphContext(params: {
  lessonId: string;
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  repertoire?: readonly Piece[];
  edges?: readonly CurriculumEdge[];
}): LessonGraphContext {
  const {
    lessonId,
    lessons,
    completedLessonIds,
    evidenceMap = {},
    repertoire = BUILTIN_REPERTOIRE,
    edges = CURRICULUM_EDGES,
  } = params;

  const completedSet = new Set(completedLessonIds);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const pieceById = new Map(repertoire.map((p) => [p.id, p]));

  const resolveTitle = (id: string, kind: CurriculumEdge['fromKind']): string => {
    if (kind === 'lesson') return lessonById.get(id)?.title ?? id;
    if (kind === 'skill') return getSkillDefinition(id)?.title ?? id;
    return pieceById.get(id)?.title ?? id;
  };

  const isSatisfied = (id: string, kind: CurriculumEdge['fromKind']): boolean => {
    if (kind === 'lesson') return completedSet.has(id);
    if (kind === 'skill') {
      const st = evidenceMap[id]?.estimatedStatus;
      return st === 'developing' || st === 'consistent' || st === 'fluent' || (evidenceMap[id]?.attempts ?? 0) >= 2;
    }
    return false;
  };

  const toItem = (
    edge: CurriculumEdge,
    nodeId: string,
    nodeKind: CurriculumEdge['fromKind'],
    edgeType: CurriculumEdgeType
  ): LessonPrerequisiteStatusItem => ({
    nodeId,
    nodeKind,
    title: resolveTitle(nodeId, nodeKind),
    edgeType,
    reason: edge.reason,
    satisfied: isSatisfied(nodeId, nodeKind),
    skillStatus: nodeKind === 'skill' ? evidenceMap[nodeId]?.estimatedStatus : undefined,
  });

  const requiredPrerequisites: LessonPrerequisiteStatusItem[] = [];
  const recommendedPrerequisites: LessonPrerequisiteStatusItem[] = [];
  const coRequisites: LessonPrerequisiteStatusItem[] = [];
  const supports: LessonPrerequisiteStatusItem[] = [];
  const applications: LessonPrerequisiteStatusItem[] = [];
  const suggestedNextLessonIds: string[] = [];

  for (const edge of edges) {
    if (edge.to === lessonId && edge.toKind === 'lesson') {
      if (edge.type === 'required-prerequisite') {
        requiredPrerequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'recommended-prerequisite') {
        recommendedPrerequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'co-requisite') {
        coRequisites.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      } else if (edge.type === 'supports') {
        supports.push(toItem(edge, edge.from, edge.fromKind, edge.type));
      }
    } else if (edge.from === lessonId && edge.fromKind === 'lesson') {
      if (edge.type === 'co-requisite') {
        coRequisites.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (edge.type === 'supports') {
        supports.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (edge.type === 'application-transfer') {
        applications.push(toItem(edge, edge.to, edge.toKind, edge.type));
      } else if (
        edge.toKind === 'lesson' &&
        (edge.type === 'required-prerequisite' || edge.type === 'recommended-prerequisite')
      ) {
        if (!suggestedNextLessonIds.includes(edge.to)) {
          suggestedNextLessonIds.push(edge.to);
        }
      }
    }
  }

  const missingRequired = requiredPrerequisites.some((p) => !p.satisfied);
  const missingRecommended = recommendedPrerequisites.some((p) => !p.satisfied);

  const readiness: LessonGraphContext['readiness'] = missingRequired
    ? 'prerequisites-missing'
    : missingRecommended
      ? 'recommended-review'
      : 'ready';

  return {
    lessonId,
    readiness,
    requiredPrerequisites,
    recommendedPrerequisites,
    coRequisites,
    supports,
    applications,
    suggestedNextLessonIds,
  };
}

function resolveLessonDomainsAndLevel(lesson: Lesson | LessonSummaryMetadata): {
  primaryDomain: CurriculumDomainId;
  domains: readonly CurriculumDomainId[];
  levelId: CurriculumLevelId;
} {
  const meta = LESSON_METADATA_BY_ID.get(lesson.id);
  const primaryDomain = lesson.primaryDomain ?? meta?.primaryDomain ?? 'A';
  const domains = lesson.domains ?? meta?.domains ?? [primaryDomain];
  const levelId = lesson.levelId ?? meta?.levelId ?? 1;
  return { primaryDomain, domains, levelId };
}

export function filterLessonsByDomain(
  lessons: readonly Lesson[],
  domainId: CurriculumDomainId
): Lesson[] {
  return lessons.filter((l) => resolveLessonDomainsAndLevel(l).domains.includes(domainId));
}

export function filterLessonsByLevel(
  lessons: readonly Lesson[],
  levelId: CurriculumLevelId
): Lesson[] {
  return lessons.filter((l) => resolveLessonDomainsAndLevel(l).levelId === levelId);
}

export interface CurriculumDomainOverview {
  domainId: CurriculumDomainId;
  code: string;
  title: string;
  totalLessons: number;
  completedLessons: number;
}

export interface CurriculumLevelOverview {
  levelId: CurriculumLevelId;
  title: string;
  outcome: string;
  totalLessons: number;
  completedLessons: number;
  readyLessons: number;
}

export interface CurriculumOverviewStats {
  totalLessons: number;
  completedLessons: number;
  completionPct: number;
  currentLevelId: CurriculumLevelId;
  domains: CurriculumDomainOverview[];
  levels: CurriculumLevelOverview[];
  skillsMasteredCount: number;
  skillsPracticedCount: number;
}

export interface CurriculumLessonRecommendation {
  lessonId: string;
  order: number;
  title: string;
  levelId: CurriculumLevelId;
  primaryDomain: CurriculumDomainId;
  readiness: LessonGraphContext['readiness'];
  reason: string;
  matchedSkillIds: string[];
  priorityScore: number;
}

const DOMAIN_IDS: readonly CurriculumDomainId[] = ['A', 'B', 'C', 'D', 'E'];

const DOMAIN_META: Readonly<Record<CurriculumDomainId, { code: string; title: string }>> = {
  A: { code: 'Domain A', title: 'Music Literacy' },
  B: { code: 'Domain B', title: 'Piano Technique & Motor Development' },
  C: { code: 'Domain C', title: 'Music Theory' },
  D: { code: 'Domain D', title: 'Aural Skills & Musicianship' },
  E: { code: 'Domain E', title: 'Creativity & Musical Independence' },
};

export function getPathwaysForLesson(lessonId: string): CurriculumPathwayDefinition[] {
  return CURRICULUM_PATHWAYS.filter((pathway) => pathway.lessonIds.includes(lessonId));
}

export function filterLessonsByPathway(
  lessons: readonly Lesson[],
  pathwayId: CurriculumPathwayId
): Lesson[] {
  const pathway = CURRICULUM_PATHWAYS.find((p) => p.id === pathwayId);
  if (!pathway) return [];
  const orderIndex = new Map(pathway.lessonIds.map((id, idx) => [id, idx]));
  return lessons
    .filter((l) => orderIndex.has(l.id))
    .sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
}

const LEVEL_META: ReadonlyArray<{ id: CurriculumLevelId; title: string; outcome: string }> =
  CURRICULUM_LEVELS;

export function getCurriculumOverviewStats(params: {
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  edges?: readonly CurriculumEdge[];
}): CurriculumOverviewStats {
  const { lessons, completedLessonIds, evidenceMap = {}, edges = CURRICULUM_EDGES } = params;
  const completedSet = new Set(completedLessonIds);
  const normalizedList = lessons.map((lesson) => ({
    lesson,
    normalized: resolveLessonDomainsAndLevel(lesson),
  }));

  const domains: CurriculumDomainOverview[] = DOMAIN_IDS.map((domainId) => {
    const matching = normalizedList.filter(
      ({ normalized }) =>
        normalized.primaryDomain === domainId || normalized.domains.includes(domainId)
    );
    const completed = matching.filter(({ lesson }) => completedSet.has(lesson.id)).length;
    return {
      domainId,
      code: DOMAIN_META[domainId].code,
      title: DOMAIN_META[domainId].title,
      totalLessons: matching.length,
      completedLessons: completed,
    };
  });

  const levels: CurriculumLevelOverview[] = LEVEL_META.map((lvl) => {
    const matching = normalizedList.filter(({ normalized }) => normalized.levelId === lvl.id);
    const completed = matching.filter(({ lesson }) => completedSet.has(lesson.id)).length;
    const readyLessons = matching.filter(({ lesson }) => {
      if (completedSet.has(lesson.id)) return false;
      const ctx = getLessonGraphContext({
        lessonId: lesson.id,
        lessons,
        completedLessonIds,
        evidenceMap,
        edges,
      });
      return ctx.readiness !== 'prerequisites-missing';
    }).length;
    return {
      levelId: lvl.id,
      title: lvl.title,
      outcome: lvl.outcome,
      totalLessons: matching.length,
      completedLessons: completed,
      readyLessons,
    };
  });

  const currentLevelEntry = levels.find((l) => l.totalLessons > 0 && l.completedLessons < l.totalLessons);
  const currentLevelId: CurriculumLevelId = currentLevelEntry ? currentLevelEntry.levelId : 12;

  let skillsMasteredCount = 0;
  let skillsPracticedCount = 0;
  for (const skill of SKILL_CATALOG) {
    const ev = evidenceMap[skill.id];
    if (!ev) continue;
    if (ev.attempts > 0) skillsPracticedCount += 1;
    if (ev.estimatedStatus === 'consistent' || ev.estimatedStatus === 'fluent') {
      skillsMasteredCount += 1;
    }
  }

  const completedCount = lessons.filter((l) => completedSet.has(l.id)).length;
  const totalLessons = lessons.length;

  return {
    totalLessons,
    completedLessons: completedCount,
    completionPct: totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0,
    currentLevelId,
    domains,
    levels,
    skillsMasteredCount,
    skillsPracticedCount,
  };
}

export function getRecommendedNextLessons(params: {
  lessons: ReadonlyArray<Lesson | LessonSummaryMetadata>;
  completedLessonIds: readonly string[];
  evidenceMap?: Readonly<Record<string, SkillEvidence>>;
  focusSkillId?: string;
  limit?: number;
  edges?: readonly CurriculumEdge[];
}): CurriculumLessonRecommendation[] {
  const {
    lessons,
    completedLessonIds,
    evidenceMap = {},
    focusSkillId,
    limit = 3,
    edges = CURRICULUM_EDGES,
  } = params;

  const completedSet = new Set(completedLessonIds);
  const uncompleted = lessons.filter((l) => !completedSet.has(l.id));
  if (uncompleted.length === 0) return [];

  const scored: CurriculumLessonRecommendation[] = uncompleted.map((lesson) => {
    const normalized = resolveLessonDomainsAndLevel(lesson);
    const ctx = getLessonGraphContext({
      lessonId: lesson.id,
      lessons,
      completedLessonIds,
      evidenceMap,
      edges,
    });
    const mapping = getLessonSkillMapping(lesson.id);
    const matchedSkillIds = mapping
      ? [...mapping.primarySkillIds, ...mapping.supportingSkillIds]
      : [];

    let score = 0;
    if (ctx.readiness === 'ready') score += 60;
    else if (ctx.readiness === 'recommended-review') score += 38;
    else score += 5;

    const satisfiedReq = ctx.requiredPrerequisites.find((p) => p.satisfied);
    const satisfiedRec = ctx.recommendedPrerequisites.find((p) => p.satisfied);
    const satisfiedCoReq = ctx.coRequisites.find((c) => c.satisfied);

    if (satisfiedCoReq) score += 14;
    if (satisfiedReq) score += 10;

    if (focusSkillId && matchedSkillIds.includes(focusSkillId)) {
      score += mapping?.primarySkillIds.includes(focusSkillId) ? 45 : 32;
    }

    const hasWeakLinkedSkill = (mapping?.primarySkillIds ?? []).some((sid) => {
      const ev = evidenceMap[sid];
      return (
        ev &&
        ev.attempts > 0 &&
        (ev.estimatedStatus === 'needs-review' ||
          (ev.recentAccuracy !== null && ev.recentAccuracy < 0.78))
      );
    });
    if (hasWeakLinkedSkill) score += 12;

    // Gentle progression preference for earlier levels and curriculum order
    score -= normalized.levelId * 2.5 + lesson.order * 0.15;

    const domainMeta = DOMAIN_META[normalized.primaryDomain];
    let reason: string;
    if (focusSkillId && matchedSkillIds.includes(focusSkillId)) {
      const skillTitle = getSkillDefinition(focusSkillId)?.title ?? focusSkillId;
      reason = `Explains core concepts behind ${skillTitle} in Level ${normalized.levelId} (${domainMeta.code}).`;
    } else if (hasWeakLinkedSkill) {
      reason = `Reviews conceptual foundations for skills currently needing reinforcement in ${domainMeta.code}.`;
    } else if (satisfiedCoReq) {
      reason = `Pairs directly alongside "${satisfiedCoReq.title}" in Level ${normalized.levelId}.`;
    } else if (satisfiedReq) {
      reason = `Unlocked after "${satisfiedReq.title}" — natural next step in ${domainMeta.title}.`;
    } else if (satisfiedRec) {
      reason = `Builds naturally on "${satisfiedRec.title}" in Level ${normalized.levelId}.`;
    } else if (normalized.levelId === 1) {
      reason = `Foundational Level 1 entry point in ${domainMeta.title}.`;
    } else {
      reason = `Ready next lesson in Level ${normalized.levelId} (${domainMeta.title}).`;
    }

    return {
      lessonId: lesson.id,
      order: lesson.order,
      title: lesson.title,
      levelId: normalized.levelId,
      primaryDomain: normalized.primaryDomain,
      readiness: ctx.readiness,
      reason,
      matchedSkillIds,
      priorityScore: Math.round(score * 100) / 100,
    };
  });

  const readyFirst = scored.filter((item) => item.readiness !== 'prerequisites-missing');
  const pool = readyFirst.length > 0 ? readyFirst : scored;

  pool.sort((a, b) => {
    if (Math.abs(b.priorityScore - a.priorityScore) > 1e-6) {
      return b.priorityScore - a.priorityScore;
    }
    return a.order - b.order;
  });

  return pool.slice(0, Math.max(1, limit));
}

