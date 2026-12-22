import { LESSON_CURRICULUM_METADATA, LessonSummaryMetadata } from '../data/lessonMetadata';
import {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  SKILL_CATALOG_VERSION,
  SKILL_DOMAIN_LABELS,
  SKILL_STATUS_LABELS,
} from './skillCatalogData';
import {
  EvidenceCategory,
  LessonSkillMapping,
  SkillCatalogValidationResult,
  SkillConfidence,
  SkillDefinition,
  SkillDomain,
  SkillErrorCategory,
  SkillEvidence,
  SkillStatus,
} from './skillTypes';

export {
  LESSON_SKILL_MAPPINGS,
  SKILL_CATALOG,
  SKILL_CATALOG_VERSION,
  SKILL_DOMAIN_LABELS,
  SKILL_STATUS_LABELS,
};

const SKILL_BY_ID: ReadonlyMap<string, SkillDefinition> = new Map(
  SKILL_CATALOG.map((skill) => [skill.id, skill])
);
const LESSON_MAPPING_BY_ID: ReadonlyMap<string, LessonSkillMapping> = new Map(
  LESSON_SKILL_MAPPINGS.map((m) => [m.lessonId, m])
);

export function getSkillDefinition(skillId: string): SkillDefinition | undefined {
  return SKILL_BY_ID.get(skillId);
}

export function isKnownSkillId(skillId: string): boolean {
  return SKILL_BY_ID.has(skillId);
}

export function getSkillsByDomain(domain: SkillDomain): SkillDefinition[] {
  return SKILL_CATALOG.filter((s) => s.domain === domain);
}

export function getLessonSkillMapping(lessonId: string): LessonSkillMapping | undefined {
  return LESSON_MAPPING_BY_ID.get(lessonId);
}

export function getLessonsForSkill(
  skillId: string,
  lessons: ReadonlyArray<LessonSummaryMetadata> = LESSON_CURRICULUM_METADATA
): LessonSummaryMetadata[] {
  const matchedIds = new Set(
    LESSON_SKILL_MAPPINGS.filter(
      (m) => m.primarySkillIds.includes(skillId) || m.supportingSkillIds.includes(skillId)
    ).map((m) => m.lessonId)
  );
  return lessons.filter((l) => matchedIds.has(l.id));
}

export function getSkillPrerequisites(skillId: string): SkillDefinition[] {
  const skill = SKILL_BY_ID.get(skillId);
  if (!skill) return [];
  return skill.prerequisites
    .map((pid) => SKILL_BY_ID.get(pid))
    .filter((s): s is SkillDefinition => Boolean(s));
}

export function validateSkillCatalog(
  lessons: ReadonlyArray<{ id: string }> = LESSON_CURRICULUM_METADATA
): SkillCatalogValidationResult {
  const errors: string[] = [];
  const seenSkillIds = new Set<string>();

  for (const skill of SKILL_CATALOG) {
    if (!skill.id.trim()) {
      errors.push('Skill with empty id found.');
      continue;
    }
    if (seenSkillIds.has(skill.id)) {
      errors.push(`Duplicate skill id: "${skill.id}".`);
    }
    seenSkillIds.add(skill.id);

    if (
      !Array.isArray(skill.difficultyRange) ||
      skill.difficultyRange.length !== 2 ||
      skill.difficultyRange[0] < 1 ||
      skill.difficultyRange[0] > skill.difficultyRange[1]
    ) {
      errors.push(`Invalid difficultyRange on skill "${skill.id}".`);
    }

    if (skill.supportedExerciseTypes.length === 0) {
      errors.push(`Skill "${skill.id}" has no supportedExerciseTypes.`);
    }
  }

  for (const skill of SKILL_CATALOG) {
    for (const prereq of skill.prerequisites) {
      if (prereq === skill.id) {
        errors.push(`Skill "${skill.id}" cannot depend on itself.`);
      } else if (!SKILL_BY_ID.has(prereq)) {
        errors.push(`Skill "${skill.id}" references unknown prerequisite "${prereq}".`);
      }
    }
  }

  // DFS cycle check across prerequisite DAG
  const visitState = new Map<string, 'visiting' | 'visited'>();
  const hasCycle = (id: string): boolean => {
    const state = visitState.get(id);
    if (state === 'visiting') return true;
    if (state === 'visited') return false;
    visitState.set(id, 'visiting');
    const skill = SKILL_BY_ID.get(id);
    if (skill) {
      for (const prereq of skill.prerequisites) {
        if (hasCycle(prereq)) return true;
      }
    }
    visitState.set(id, 'visited');
    return false;
  };

  for (const skill of SKILL_CATALOG) {
    if (hasCycle(skill.id)) {
      errors.push(`Circular prerequisite chain detected involving "${skill.id}".`);
      break;
    }
  }

  // Verify every lesson maps to valid skills
  const lessonIds = new Set(lessons.map((l) => l.id));
  for (const lesson of lessons) {
    const mapping = LESSON_MAPPING_BY_ID.get(lesson.id);
    if (!mapping) {
      errors.push(`Lesson "${lesson.id}" is missing from LESSON_SKILL_MAPPINGS.`);
      continue;
    }
    if (mapping.primarySkillIds.length === 0) {
      errors.push(`Lesson "${lesson.id}" must map to at least one primary skill.`);
    }
    for (const sid of [...mapping.primarySkillIds, ...mapping.supportingSkillIds]) {
      if (!SKILL_BY_ID.has(sid)) {
        errors.push(`Lesson "${lesson.id}" references unknown skill "${sid}".`);
      }
    }
  }

  for (const mapping of LESSON_SKILL_MAPPINGS) {
    if (!lessonIds.has(mapping.lessonId)) {
      errors.push(`Mapping references unknown lessonId "${mapping.lessonId}".`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

const VALID_SKILL_STATUSES: ReadonlySet<SkillStatus> = new Set([
  'not-introduced',
  'introduced',
  'learning',
  'needs-review',
  'developing',
  'consistent',
  'fluent',
]);

const VALID_CONFIDENCES: ReadonlySet<SkillConfidence> = new Set(['low', 'medium', 'high']);

const VALID_ERROR_CATEGORIES: ReadonlySet<SkillErrorCategory> = new Set([
  'wrong-pitch',
  'wrong-octave',
  'missed-note',
  'extra-note',
  'wrong-order',
  'early-onset',
  'late-onset',
  'short-duration',
  'long-duration',
  'incomplete-chord',
  'wrong-hand',
  'rhythm-mismatch',
  'timeout',
  'unsupported-input',
]);

export function createEmptySkillEvidence(skillId: string): SkillEvidence {
  return {
    skillId,
    attempts: 0,
    correctAttempts: 0,
    recentAccuracy: null,
    timingStability: null,
    medianResponseMs: null,
    hintRate: null,
    lastPracticedAt: null,
    lastSuccessfulDelayedReviewAt: null,
    exerciseVarietyCount: 0,
    errorCounts: {},
    estimatedStatus: 'not-introduced',
    confidence: 'low',
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function optionalBoundedNumber(val: unknown, min: number, max: number): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function optionalPositiveTimestamp(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

/**
 * Safely normalizes stored SkillEvidence, returning null when the skillId is
 * unknown/retired or the record shape is invalid so retired IDs never corrupt state.
 */
export function normalizeSkillEvidence(raw: unknown): SkillEvidence | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.skillId !== 'string') return null;
  const skillId = raw.skillId.trim();
  if (!skillId || !SKILL_BY_ID.has(skillId)) return null;

  const rawAttempts = Number(raw.attempts ?? 0);
  const rawCorrect = Number(raw.correctAttempts ?? 0);
  if (!Number.isFinite(rawAttempts) || !Number.isFinite(rawCorrect)) return null;

  const attempts = Math.max(0, Math.round(rawAttempts));
  const correctAttempts = Math.max(0, Math.min(attempts, Math.round(rawCorrect)));

  const errorCounts: Partial<Record<SkillErrorCategory, number>> = {};
  if (isPlainObject(raw.errorCounts)) {
    for (const [key, countVal] of Object.entries(raw.errorCounts)) {
      if (!VALID_ERROR_CATEGORIES.has(key as SkillErrorCategory)) continue;
      const count = Number(countVal);
      if (Number.isFinite(count) && count > 0) {
        errorCounts[key as SkillErrorCategory] = Math.round(count);
      }
    }
  }

  const estimatedStatus = VALID_SKILL_STATUSES.has(raw.estimatedStatus as SkillStatus)
    ? (raw.estimatedStatus as SkillStatus)
    : attempts > 0
      ? 'learning'
      : 'not-introduced';

  const confidence = VALID_CONFIDENCES.has(raw.confidence as SkillConfidence)
    ? (raw.confidence as SkillConfidence)
    : 'low';

  const rawVariety = Number(raw.exerciseVarietyCount ?? 0);

  let evidenceDimensions = undefined;
  if (isPlainObject(raw.evidenceDimensions)) {
    const acc = optionalBoundedNumber(raw.evidenceDimensions.accuracy, 0, 1);
    const tim = optionalBoundedNumber(raw.evidenceDimensions.timing, 0, 1);
    const div = optionalBoundedNumber(raw.evidenceDimensions.diversity, 0, 1);
    const ses = optionalBoundedNumber(raw.evidenceDimensions.sessionIndependence, 0, 1);
    const ret = optionalBoundedNumber(raw.evidenceDimensions.delayedRetention, 0, 1);
    const trn = optionalBoundedNumber(raw.evidenceDimensions.transfer, 0, 1);
    const conf = optionalBoundedNumber(raw.evidenceDimensions.evidenceConfidence, 0, 1);
    if (
      acc !== null &&
      div !== null &&
      ses !== null &&
      ret !== null &&
      trn !== null &&
      conf !== null
    ) {
      evidenceDimensions = {
        accuracy: acc,
        timing: tim,
        diversity: div,
        sessionIndependence: ses,
        delayedRetention: ret,
        transfer: trn,
        evidenceConfidence: conf,
      };
    }
  }

  const transferCount = optionalBoundedNumber(raw.transferCount, 0, 10000);
  const unfamiliarContextCount = optionalBoundedNumber(raw.unfamiliarContextCount, 0, 10000);
  const legacyInferredTransferCount = optionalBoundedNumber(
    raw.legacyInferredTransferCount,
    0,
    10000
  );
  const transferSchemaVersion = optionalBoundedNumber(raw.transferSchemaVersion, 1, 100);
  const quarantinedEvidenceCount = optionalBoundedNumber(raw.quarantinedEvidenceCount, 0, 10000);
  const quarantineReasons = Array.isArray(raw.quarantineReasons)
    ? raw.quarantineReasons
        .filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
        .slice(0, 12)
    : undefined;

  const completedTaskModes = Array.isArray(raw.completedTaskModes)
    ? Array.from(
        new Set(
          raw.completedTaskModes
            .filter((m): m is string => typeof m === 'string' && Boolean(m.trim()))
            .map((m) => m.trim().slice(0, 64))
        )
      )
    : undefined;

  let dimensionAccuracy: SkillEvidence['dimensionAccuracy'];
  if (isPlainObject(raw.dimensionAccuracy)) {
    const parsedDims: NonNullable<SkillEvidence['dimensionAccuracy']> = {};
    for (const [dimKey, dimVal] of Object.entries(raw.dimensionAccuracy)) {
      if (!dimKey.trim() || !isPlainObject(dimVal)) continue;
      const dAttempts = optionalBoundedNumber(dimVal.attempts, 0, 100000);
      const dPassed = optionalBoundedNumber(dimVal.passed, 0, 100000);
      const dAvg = optionalBoundedNumber(dimVal.averageScore, 0, 1);
      if (dAttempts !== null && dPassed !== null && dAvg !== null) {
        parsedDims[dimKey.trim().slice(0, 64)] = {
          attempts: Math.round(dAttempts),
          passed: Math.min(Math.round(dAttempts), Math.round(dPassed)),
          averageScore: Math.round(dAvg * 1000) / 1000,
        };
      }
    }
    if (Object.keys(parsedDims).length > 0) {
      dimensionAccuracy = parsedDims;
    }
  }

  const VALID_EVIDENCE_CATEGORIES: ReadonlySet<EvidenceCategory> = new Set([
    'acquisition',
    'retention',
    'transfer',
    'independence',
  ]);
  let evidenceCategoryCounts: SkillEvidence['evidenceCategoryCounts'];
  if (isPlainObject(raw.evidenceCategoryCounts)) {
    const parsedCats: Partial<Record<EvidenceCategory, number>> = {};
    for (const [catKey, catVal] of Object.entries(raw.evidenceCategoryCounts)) {
      if (!VALID_EVIDENCE_CATEGORIES.has(catKey as EvidenceCategory)) continue;
      const cnt = optionalBoundedNumber(catVal, 0, 100000);
      if (cnt !== null && cnt > 0) {
        parsedCats[catKey as EvidenceCategory] = Math.round(cnt);
      }
    }
    if (Object.keys(parsedCats).length > 0) {
      evidenceCategoryCounts = parsedCats;
    }
  }
  const independentCorrectCount = optionalBoundedNumber(raw.independentCorrectCount, 0, 100000);
  const assistedAttemptCount = optionalBoundedNumber(raw.assistedAttemptCount, 0, 100000);
  const distinctItemCount = optionalBoundedNumber(raw.distinctItemCount, 0, 100000);

  return {
    skillId,
    attempts,
    correctAttempts,
    recentAccuracy: optionalBoundedNumber(raw.recentAccuracy, 0, 1),
    timingStability: optionalBoundedNumber(raw.timingStability, 0, 1),
    medianResponseMs: optionalBoundedNumber(raw.medianResponseMs, 0, 60000),
    hintRate: optionalBoundedNumber(raw.hintRate, 0, 1),
    lastPracticedAt: optionalPositiveTimestamp(raw.lastPracticedAt),
    lastSuccessfulDelayedReviewAt: optionalPositiveTimestamp(raw.lastSuccessfulDelayedReviewAt),
    exerciseVarietyCount: Number.isFinite(rawVariety) ? Math.max(0, Math.round(rawVariety)) : 0,
    errorCounts,
    estimatedStatus,
    confidence,
    ...(evidenceDimensions ? { evidenceDimensions } : {}),
    ...(transferCount !== null ? { transferCount: Math.round(transferCount) } : {}),
    ...(unfamiliarContextCount !== null
      ? { unfamiliarContextCount: Math.round(unfamiliarContextCount) }
      : {}),
    ...(legacyInferredTransferCount !== null
      ? { legacyInferredTransferCount: Math.round(legacyInferredTransferCount) }
      : {}),
    ...(transferSchemaVersion !== null
      ? { transferSchemaVersion: Math.round(transferSchemaVersion) }
      : {}),
    ...(quarantinedEvidenceCount !== null
      ? { quarantinedEvidenceCount: Math.round(quarantinedEvidenceCount) }
      : {}),
    ...(quarantineReasons && quarantineReasons.length > 0 ? { quarantineReasons } : {}),
    ...(completedTaskModes && completedTaskModes.length > 0 ? { completedTaskModes } : {}),
    ...(dimensionAccuracy ? { dimensionAccuracy } : {}),
    ...(evidenceCategoryCounts ? { evidenceCategoryCounts } : {}),
    ...(independentCorrectCount !== null
      ? { independentCorrectCount: Math.round(independentCorrectCount) }
      : {}),
    ...(assistedAttemptCount !== null
      ? { assistedAttemptCount: Math.round(assistedAttemptCount) }
      : {}),
    ...(distinctItemCount !== null ? { distinctItemCount: Math.round(distinctItemCount) } : {}),
  };
}

/**
 * Filters and normalizes a map or array of stored SkillEvidence items,
 * gracefully dropping unknown/retired skill IDs while preserving valid progress.
 */
export function sanitizeSkillEvidenceMap(raw: unknown): Record<string, SkillEvidence> {
  const result: Record<string, SkillEvidence> = {};
  const entries = Array.isArray(raw) ? raw : isPlainObject(raw) ? Object.values(raw) : [];

  for (const entry of entries) {
    const normalized = normalizeSkillEvidence(entry);
    if (normalized) {
      result[normalized.skillId] = normalized;
    }
  }
  return result;
}
