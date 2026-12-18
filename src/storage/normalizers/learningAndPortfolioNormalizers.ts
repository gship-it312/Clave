import {
  ExerciseAttemptSummary,
  MAX_EXERCISE_ATTEMPTS,
  PersistedLearningState,
  refreshAllSkillStatuses,
} from '../../learning/skillTracker';
import { MAX_RECENT_FINGERPRINTS } from '../../learning/exercise/exerciseRegistry';
import type {
  LessonProgressEntry,
  PersistedLessonProgressMap,
} from '../../learning/curriculumTypes';
import {
  MAX_CREATIVE_PORTFOLIO,
  MAX_REPERTOIRE_EXPOSURE,
  clampInt,
  isRecord,
  isValidSchemaVersionNumber,
} from '../storageKeys';

export function isValidLearningStateEnvelope(parsed: unknown): parsed is Record<string, unknown> {
  if (!isRecord(parsed)) return false;
  if (parsed.schemaVersion !== undefined && !isValidSchemaVersionNumber(parsed.schemaVersion)) {
    return false;
  }
  if (parsed.skillEvidence !== undefined && !isRecord(parsed.skillEvidence)) return false;
  if (parsed.reviewStates !== undefined && !isRecord(parsed.reviewStates)) return false;
  if (parsed.attemptSummaries !== undefined && !Array.isArray(parsed.attemptSummaries)) return false;
  if (parsed.recentFingerprints !== undefined && !Array.isArray(parsed.recentFingerprints)) return false;
  if (parsed.preferences !== undefined && !isRecord(parsed.preferences)) return false;
  return true;
}

export function mergeLearningStates(
  existing: PersistedLearningState,
  incoming: PersistedLearningState,
  completedLessons: readonly string[]
): PersistedLearningState {
  const attemptMap = new Map<string, ExerciseAttemptSummary>();
  for (const a of [...existing.attemptSummaries, ...incoming.attemptSummaries]) {
    if (!attemptMap.has(a.id)) {
      attemptMap.set(a.id, a);
    }
  }
  const attemptSummaries = Array.from(attemptMap.values())
    .sort((a, b) => a.timestampMs - b.timestampMs)
    .slice(-MAX_EXERCISE_ATTEMPTS);

  const reviewStates = { ...incoming.reviewStates };
  for (const [sid, existingRev] of Object.entries(existing.reviewStates)) {
    const incomingRev = reviewStates[sid];
    if (!incomingRev) {
      reviewStates[sid] = existingRev;
    } else {
      const exTs = existingRev.lastReviewedAt ?? 0;
      const inTs = incomingRev.lastReviewedAt ?? 0;
      reviewStates[sid] = exTs >= inTs ? existingRev : incomingRev;
    }
  }

  const fpSet = new Set<string>([
    ...incoming.recentFingerprints,
    ...existing.recentFingerprints,
  ]);
  const recentFingerprints = Array.from(fpSet).slice(-MAX_RECENT_FINGERPRINTS);

  const combinedEvidenceSeed = { ...incoming.skillEvidence, ...existing.skillEvidence };
  const mergedDraft: PersistedLearningState = {
    catalogVersion: existing.catalogVersion,
    skillEvidence: combinedEvidenceSeed,
    reviewStates,
    attemptSummaries,
    recentFingerprints,
    preferences: existing.preferences,
  };

  const refreshed = refreshAllSkillStatuses(mergedDraft, completedLessons);
  const sparseOrActiveEvidence: typeof refreshed = {};
  for (const [sid, ev] of Object.entries(refreshed)) {
    if (
      ev.attempts > 0 ||
      ev.estimatedStatus !== 'not-introduced' ||
      combinedEvidenceSeed[sid] !== undefined
    ) {
      sparseOrActiveEvidence[sid] = ev;
    }
  }

  return {
    ...mergedDraft,
    skillEvidence: sparseOrActiveEvidence,
  };
}

export function createEmptyLessonProgressEntry(lessonId: string): LessonProgressEntry {
  return {
    lessonId,
    completedKnowledgeCheckIds: [],
    completedActivityIds: [],
    creativeCheckPassedIds: [],
    reflections: {},
    bestDrillAccuracyPct: null,
    lastVisitedAt: null,
  };
}

function normalizeStringIdArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && !seen.has(item.trim())) {
      const clean = item.trim();
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function normalizeLessonProgressMap(raw: unknown): PersistedLessonProgressMap {
  if (!isRecord(raw)) return {};
  const source = isRecord(raw.entries) ? raw.entries : raw;
  const result: PersistedLessonProgressMap = {};
  for (const [key, entryRaw] of Object.entries(source)) {
    if (key === 'schemaVersion' || !isRecord(entryRaw)) continue;
    const lessonId =
      typeof entryRaw.lessonId === 'string' && entryRaw.lessonId.trim()
        ? entryRaw.lessonId.trim()
        : key.trim();
    if (!lessonId) continue;

    const reflections: Record<string, string> = {};
    if (isRecord(entryRaw.reflections)) {
      for (const [rk, rv] of Object.entries(entryRaw.reflections)) {
        if (typeof rv === 'string' && rv.trim()) {
          reflections[rk] = rv.trim().slice(0, 600);
        }
      }
    }

    const rawAcc = entryRaw.bestDrillAccuracyPct;
    const bestDrillAccuracyPct =
      typeof rawAcc === 'number' && Number.isFinite(rawAcc)
        ? clampInt(rawAcc, 0, 100)
        : null;

    const rawVisited = entryRaw.lastVisitedAt;
    const lastVisitedAt =
      typeof rawVisited === 'number' && Number.isFinite(rawVisited) && rawVisited > 0
        ? Math.round(rawVisited)
        : null;

    result[lessonId] = {
      lessonId,
      completedKnowledgeCheckIds: normalizeStringIdArray(entryRaw.completedKnowledgeCheckIds),
      completedActivityIds: normalizeStringIdArray(entryRaw.completedActivityIds),
      creativeCheckPassedIds: normalizeStringIdArray(entryRaw.creativeCheckPassedIds),
      reflections,
      bestDrillAccuracyPct,
      lastVisitedAt,
    };
  }
  return result;
}

export function mergeLessonProgressMaps(
  existing: PersistedLessonProgressMap,
  incoming: PersistedLessonProgressMap
): PersistedLessonProgressMap {
  const allIds = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
  const merged: PersistedLessonProgressMap = {};
  for (const id of allIds) {
    const a = existing[id];
    const b = incoming[id];
    if (!a) {
      merged[id] = b;
      continue;
    }
    if (!b) {
      merged[id] = a;
      continue;
    }
    const best =
      a.bestDrillAccuracyPct === null
        ? b.bestDrillAccuracyPct
        : b.bestDrillAccuracyPct === null
          ? a.bestDrillAccuracyPct
          : Math.max(a.bestDrillAccuracyPct, b.bestDrillAccuracyPct);
    const lastVisited =
      a.lastVisitedAt === null
        ? b.lastVisitedAt
        : b.lastVisitedAt === null
          ? a.lastVisitedAt
          : Math.max(a.lastVisitedAt, b.lastVisitedAt);
    merged[id] = {
      lessonId: id,
      completedKnowledgeCheckIds: normalizeStringIdArray([
        ...a.completedKnowledgeCheckIds,
        ...b.completedKnowledgeCheckIds,
      ]),
      completedActivityIds: normalizeStringIdArray([
        ...a.completedActivityIds,
        ...b.completedActivityIds,
      ]),
      creativeCheckPassedIds: normalizeStringIdArray([
        ...a.creativeCheckPassedIds,
        ...b.creativeCheckPassedIds,
      ]),
      reflections: { ...b.reflections, ...a.reflections },
      bestDrillAccuracyPct: best,
      lastVisitedAt: lastVisited,
    };
  }
  return merged;
}

export type CreativeSelfRatingScore = 1 | 2 | 3 | 4;

export interface CreativePortfolioSelfRating {
  coherence: CreativeSelfRatingScore;
  motifUse: CreativeSelfRatingScore;
  contrast: CreativeSelfRatingScore;
  phraseShape: CreativeSelfRatingScore;
  harmonicFit: CreativeSelfRatingScore;
  revisionEffort: CreativeSelfRatingScore;
}

export interface CreativePortfolioNote {
  midi: number;
  onsetMs?: number;
  durationMs?: number;
  section?: 'A' | 'B';
}

export interface CreativePortfolioConstraintResult {
  dimension: string;
  label?: string;
  passed: boolean;
  detail: string;
}

export interface CreativePortfolioVersion {
  versionNumber: number;
  savedAt: string;
  title: string;
  notes: CreativePortfolioNote[];
  midiSequence?: CreativePortfolioNote[];
  reflection: string;
  selfRatings: CreativePortfolioSelfRating;
  constraintsSummary: string[];
  constraintResults?: CreativePortfolioConstraintResult[];
}

export interface CreativePortfolioArtifact {
  id: string;
  lessonId: string;
  activityId: string;
  title: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
  constraintsSummary: string[];
  notes: CreativePortfolioNote[];
  reflection: string;
  selfRatings: CreativePortfolioSelfRating;
  creativeStage?: string;
  taskBrief?: string;
  midiSequence?: CreativePortfolioNote[];
  constraintResults?: CreativePortfolioConstraintResult[];
  currentVersionNumber?: number;
  versions?: CreativePortfolioVersion[];
}

function clampSelfRating(value: unknown, fallback: CreativeSelfRatingScore = 3): CreativeSelfRatingScore {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return clampInt(num, 1, 4) as CreativeSelfRatingScore;
}

function normalizeCreativePortfolioNotes(rawNotes: unknown): CreativePortfolioNote[] {
  if (!Array.isArray(rawNotes)) return [];
  const notes: CreativePortfolioNote[] = [];
  for (const item of rawNotes) {
    if (!isRecord(item)) continue;
    const midi = Number(item.midi);
    if (!Number.isInteger(midi) || midi < 21 || midi > 108) continue;
    const onsetMs =
      item.onsetMs !== undefined && Number.isFinite(Number(item.onsetMs)) && Number(item.onsetMs) >= 0
        ? Math.round(Number(item.onsetMs))
        : undefined;
    const durationMs =
      item.durationMs !== undefined &&
      Number.isFinite(Number(item.durationMs)) &&
      Number(item.durationMs) > 0
        ? Math.round(Number(item.durationMs))
        : undefined;
    const section = item.section === 'A' || item.section === 'B' ? item.section : undefined;
    notes.push({
      midi,
      ...(onsetMs !== undefined ? { onsetMs } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
      ...(section ? { section } : {}),
    });
  }
  return notes;
}

function normalizeCreativeConstraintResults(
  rawResults: unknown
): CreativePortfolioConstraintResult[] | undefined {
  if (!Array.isArray(rawResults)) return undefined;
  const results: CreativePortfolioConstraintResult[] = [];
  for (const entry of rawResults) {
    if (!isRecord(entry) || typeof entry.dimension !== 'string' || typeof entry.detail !== 'string') {
      continue;
    }
    results.push({
      dimension: entry.dimension.trim().slice(0, 80),
      ...(typeof entry.label === 'string' && entry.label.trim()
        ? { label: entry.label.trim().slice(0, 120) }
        : {}),
      passed: Boolean(entry.passed),
      detail: entry.detail.trim().slice(0, 260),
    });
  }
  return results.length > 0 ? results : undefined;
}

function normalizeSelfRatings(rawRatings: unknown): CreativePortfolioSelfRating {
  const ratingsRaw = isRecord(rawRatings) ? rawRatings : {};
  return {
    coherence: clampSelfRating(ratingsRaw.coherence),
    motifUse: clampSelfRating(ratingsRaw.motifUse),
    contrast: clampSelfRating(ratingsRaw.contrast),
    phraseShape: clampSelfRating(ratingsRaw.phraseShape),
    harmonicFit: clampSelfRating(ratingsRaw.harmonicFit),
    revisionEffort: clampSelfRating(ratingsRaw.revisionEffort),
  };
}

export function normalizeCreativePortfolioArtifact(raw: unknown): CreativePortfolioArtifact | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.lessonId !== 'string' || !raw.lessonId.trim()) return null;
  if (typeof raw.activityId !== 'string' || !raw.activityId.trim()) return null;

  const notes = normalizeCreativePortfolioNotes(raw.notes);
  if (notes.length === 0) return null;

  const fallbackNow = new Date().toISOString();
  const createdRaw = typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt : fallbackNow;
  const createdMs = Date.parse(createdRaw);
  if (!Number.isFinite(createdMs)) return null;

  const updatedRaw = typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt : createdRaw;
  const updatedMs = Date.parse(updatedRaw);
  if (!Number.isFinite(updatedMs)) return null;

  const constraintsSummary = Array.isArray(raw.constraintsSummary)
    ? raw.constraintsSummary
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 240))
    : [];

  const selfRatings = normalizeSelfRatings(raw.selfRatings);
  const midiSequenceRaw = normalizeCreativePortfolioNotes(raw.midiSequence);
  const constraintResults = normalizeCreativeConstraintResults(raw.constraintResults);

  let versions: CreativePortfolioVersion[] | undefined;
  if (Array.isArray(raw.versions)) {
    const normalizedVersions: CreativePortfolioVersion[] = [];
    for (const v of raw.versions) {
      if (!isRecord(v)) continue;
      const vNotes = normalizeCreativePortfolioNotes(v.notes);
      if (vNotes.length === 0) continue;
      const savedMs = typeof v.savedAt === 'string' ? Date.parse(v.savedAt) : NaN;
      if (!Number.isFinite(savedMs)) continue;
      const vNum = Number(v.versionNumber);
      const vMidi = normalizeCreativePortfolioNotes(v.midiSequence);
      const vConstraints = normalizeCreativeConstraintResults(v.constraintResults);
      normalizedVersions.push({
        versionNumber: Number.isInteger(vNum) && vNum >= 1 ? vNum : normalizedVersions.length + 1,
        savedAt: new Date(savedMs).toISOString(),
        title:
          typeof v.title === 'string' && v.title.trim()
            ? v.title.trim().slice(0, 120)
            : 'Untitled Revision',
        notes: vNotes,
        ...(vMidi.length > 0 ? { midiSequence: vMidi } : {}),
        reflection: typeof v.reflection === 'string' ? v.reflection.trim().slice(0, 1000) : '',
        selfRatings: normalizeSelfRatings(v.selfRatings),
        constraintsSummary: Array.isArray(v.constraintsSummary)
          ? v.constraintsSummary
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 240))
          : [],
        ...(vConstraints ? { constraintResults: vConstraints } : {}),
      });
    }
    if (normalizedVersions.length > 0) {
      versions = normalizedVersions
        .sort((a, b) => a.versionNumber - b.versionNumber || Date.parse(a.savedAt) - Date.parse(b.savedAt))
        .slice(-25);
    }
  }

  const currentVersionNumber =
    typeof raw.currentVersionNumber === 'number' &&
    Number.isInteger(raw.currentVersionNumber) &&
    raw.currentVersionNumber >= 1
      ? raw.currentVersionNumber
      : versions && versions.length > 0
        ? versions[versions.length - 1].versionNumber
        : undefined;

  return {
    id: raw.id.trim(),
    lessonId: raw.lessonId.trim(),
    activityId: raw.activityId.trim(),
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 120)
        : 'Untitled Creative Study',
    prompt:
      typeof raw.prompt === 'string' && raw.prompt.trim()
        ? raw.prompt.trim().slice(0, 600)
        : 'Creative study',
    createdAt: new Date(createdMs).toISOString(),
    updatedAt: new Date(updatedMs).toISOString(),
    constraintsSummary,
    notes,
    reflection:
      typeof raw.reflection === 'string' ? raw.reflection.trim().slice(0, 1000) : '',
    selfRatings,
    ...(typeof raw.creativeStage === 'string' && raw.creativeStage.trim()
      ? { creativeStage: raw.creativeStage.trim().slice(0, 20) }
      : {}),
    ...(typeof raw.taskBrief === 'string' && raw.taskBrief.trim()
      ? { taskBrief: raw.taskBrief.trim().slice(0, 600) }
      : {}),
    ...(midiSequenceRaw.length > 0 ? { midiSequence: midiSequenceRaw } : {}),
    ...(constraintResults ? { constraintResults } : {}),
    ...(currentVersionNumber !== undefined ? { currentVersionNumber } : {}),
    ...(versions ? { versions } : {}),
  };
}

function mergeArtifactVersions(
  older?: CreativePortfolioVersion[],
  newer?: CreativePortfolioVersion[]
): CreativePortfolioVersion[] | undefined {
  const combined = [...(older ?? []), ...(newer ?? [])];
  if (combined.length === 0) return undefined;
  const byKey = new Map<string, CreativePortfolioVersion>();
  for (const v of combined) {
    const key = `${v.versionNumber}::${v.savedAt}`;
    byKey.set(key, v);
  }
  return Array.from(byKey.values())
    .sort((a, b) => a.versionNumber - b.versionNumber || Date.parse(a.savedAt) - Date.parse(b.savedAt))
    .slice(-25);
}

export function dedupeCreativePortfolio(
  items: CreativePortfolioArtifact[]
): CreativePortfolioArtifact[] {
  const byId = new Map<string, CreativePortfolioArtifact>();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const itemNewer = Date.parse(item.updatedAt) >= Date.parse(existing.updatedAt);
    const primary = itemNewer ? item : existing;
    const secondary = itemNewer ? existing : item;
    const mergedVersions = mergeArtifactVersions(secondary.versions, primary.versions);
    byId.set(item.id, {
      ...primary,
      ...(mergedVersions ? { versions: mergedVersions } : {}),
    });
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, MAX_CREATIVE_PORTFOLIO);
}

export function artifactSnapshotToVersion(
  artifact: CreativePortfolioArtifact,
  versionNumber: number,
  savedAt: string
): CreativePortfolioVersion {
  return {
    versionNumber,
    savedAt,
    title: artifact.title,
    notes: artifact.notes,
    ...(artifact.midiSequence ? { midiSequence: artifact.midiSequence } : {}),
    reflection: artifact.reflection,
    selfRatings: artifact.selfRatings,
    constraintsSummary: artifact.constraintsSummary,
    ...(artifact.constraintResults ? { constraintResults: artifact.constraintResults } : {}),
  };
}

export type RepertoireExposureStatus = 'new' | 'seen' | 'rehearsed' | 'unknown';
export type RepertoireExposureSourceCategory =
  | 'curatedRepertoire'
  | 'userImport'
  | 'builtinRepertoire'
  | 'synthetic';

export interface RepertoireExposureRecord {
  stimulusId: string;
  excerptFingerprint?: string;
  sourcePieceId?: string;
  sourceCategory: RepertoireExposureSourceCategory;
  status: RepertoireExposureStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  attemptCount: number;
  lastAccuracy?: number;
  hintsUsed?: boolean;
}

const VALID_EXPOSURE_STATUSES: ReadonlySet<RepertoireExposureStatus> = new Set([
  'new',
  'seen',
  'rehearsed',
  'unknown',
]);

const VALID_EXPOSURE_SOURCE_CATEGORIES: ReadonlySet<RepertoireExposureSourceCategory> = new Set([
  'curatedRepertoire',
  'userImport',
  'builtinRepertoire',
  'synthetic',
]);

export const EXPOSURE_STATUS_RANK: Readonly<Record<RepertoireExposureStatus, number>> = {
  new: 1,
  unknown: 2,
  seen: 3,
  rehearsed: 4,
};

export function normalizeRepertoireExposureRecord(raw: unknown): RepertoireExposureRecord | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.stimulusId !== 'string' || !raw.stimulusId.trim()) return null;

  const status: RepertoireExposureStatus = VALID_EXPOSURE_STATUSES.has(
    raw.status as RepertoireExposureStatus
  )
    ? (raw.status as RepertoireExposureStatus)
    : 'unknown';

  const sourceCategory: RepertoireExposureSourceCategory = VALID_EXPOSURE_SOURCE_CATEGORIES.has(
    raw.sourceCategory as RepertoireExposureSourceCategory
  )
    ? (raw.sourceCategory as RepertoireExposureSourceCategory)
    : 'curatedRepertoire';

  const fallbackIso = new Date().toISOString();
  const firstSeenRaw =
    typeof raw.firstSeenAt === 'string' && raw.firstSeenAt.trim() ? raw.firstSeenAt : fallbackIso;
  const firstMs = Date.parse(firstSeenRaw);
  if (!Number.isFinite(firstMs)) return null;

  const lastSeenRaw =
    typeof raw.lastSeenAt === 'string' && raw.lastSeenAt.trim() ? raw.lastSeenAt : firstSeenRaw;
  const lastMs = Date.parse(lastSeenRaw);
  if (!Number.isFinite(lastMs)) return null;

  const attemptCount = clampInt(Number(raw.attemptCount ?? 0), 0, 10000);
  const lastAccuracyRaw = Number(raw.lastAccuracy);
  const lastAccuracy =
    raw.lastAccuracy !== undefined && Number.isFinite(lastAccuracyRaw)
      ? Math.max(0, Math.min(1, Math.round(lastAccuracyRaw * 1000) / 1000))
      : undefined;

  return {
    stimulusId: raw.stimulusId.trim().slice(0, 180),
    ...(typeof raw.excerptFingerprint === 'string' && raw.excerptFingerprint.trim()
      ? { excerptFingerprint: raw.excerptFingerprint.trim().slice(0, 120) }
      : {}),
    ...(typeof raw.sourcePieceId === 'string' && raw.sourcePieceId.trim()
      ? { sourcePieceId: raw.sourcePieceId.trim().slice(0, 120) }
      : {}),
    sourceCategory,
    status,
    firstSeenAt: new Date(Math.min(firstMs, lastMs)).toISOString(),
    lastSeenAt: new Date(Math.max(firstMs, lastMs)).toISOString(),
    attemptCount,
    ...(lastAccuracy !== undefined ? { lastAccuracy } : {}),
    ...(typeof raw.hintsUsed === 'boolean' ? { hintsUsed: raw.hintsUsed } : {}),
  };
}

function mergeTwoExposureRecords(
  a: RepertoireExposureRecord,
  b: RepertoireExposureRecord
): RepertoireExposureRecord {
  const rankA = EXPOSURE_STATUS_RANK[a.status];
  const rankB = EXPOSURE_STATUS_RANK[b.status];
  const mergedStatus = rankA >= rankB ? a.status : b.status;
  const aNewer = Date.parse(a.lastSeenAt) >= Date.parse(b.lastSeenAt);
  const newer = aNewer ? a : b;
  const older = aNewer ? b : a;
  const firstMs = Math.min(Date.parse(a.firstSeenAt), Date.parse(b.firstSeenAt));
  const lastMs = Math.max(Date.parse(a.lastSeenAt), Date.parse(b.lastSeenAt));

  return {
    stimulusId: newer.stimulusId,
    ...(newer.excerptFingerprint ?? older.excerptFingerprint
      ? { excerptFingerprint: newer.excerptFingerprint ?? older.excerptFingerprint }
      : {}),
    ...(newer.sourcePieceId ?? older.sourcePieceId
      ? { sourcePieceId: newer.sourcePieceId ?? older.sourcePieceId }
      : {}),
    sourceCategory:
      newer.sourceCategory === 'userImport' || older.sourceCategory === 'userImport'
        ? 'userImport'
        : newer.sourceCategory,
    status: mergedStatus,
    firstSeenAt: new Date(firstMs).toISOString(),
    lastSeenAt: new Date(lastMs).toISOString(),
    attemptCount: Math.max(a.attemptCount, b.attemptCount),
    ...(newer.lastAccuracy !== undefined
      ? { lastAccuracy: newer.lastAccuracy }
      : older.lastAccuracy !== undefined
        ? { lastAccuracy: older.lastAccuracy }
        : {}),
    ...(typeof newer.hintsUsed === 'boolean'
      ? { hintsUsed: Boolean(a.hintsUsed || b.hintsUsed) }
      : typeof older.hintsUsed === 'boolean'
        ? { hintsUsed: older.hintsUsed }
        : {}),
  };
}

export function dedupeRepertoireExposure(
  items: RepertoireExposureRecord[]
): RepertoireExposureRecord[] {
  const byId = new Map<string, RepertoireExposureRecord>();
  for (const item of items) {
    const prev = byId.get(item.stimulusId);
    byId.set(item.stimulusId, prev ? mergeTwoExposureRecords(prev, item) : item);
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))
    .slice(0, MAX_REPERTOIRE_EXPOSURE);
}
