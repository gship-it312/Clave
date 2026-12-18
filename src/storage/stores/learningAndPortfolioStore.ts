import {
  ExerciseAttemptSummary,
  PersistedLearningState,
  createEmptyLearningState,
  normalizeLearningState,
  recordExerciseAttempt,
  syncLessonIntroductions,
} from '../../learning/skillTracker';
import type { PersistedLessonProgressMap } from '../../learning/curriculumTypes';
import {
  CREATIVE_PORTFOLIO_KEY,
  CURRENT_SCHEMA_VERSION,
  LEARNING_STATE_KEY,
  LESSON_PROGRESS_KEY,
  MAX_CREATIVE_PORTFOLIO,
  REPERTOIRE_EXPOSURE_KEY,
  SCHEMA_VERSION_KEY,
  clampInt,
  isRecord,
  isValidSchemaVersionNumber,
} from '../storageKeys';
import {
  StorageWriteBlockedReason,
  getSafeStorage,
  quarantineRaw,
  readRawItems,
  removeManagedStorageKey,
  reportBlockedWrite,
  reportWriteResult,
  setLastStorageWriteResult,
  writeVersionedCollection,
} from '../storageHealth';
import {
  CreativePortfolioArtifact,
  CreativePortfolioVersion,
  EXPOSURE_STATUS_RANK,
  RepertoireExposureRecord,
  RepertoireExposureSourceCategory,
  RepertoireExposureStatus,
  artifactSnapshotToVersion,
  createEmptyLessonProgressEntry,
  dedupeCreativePortfolio,
  dedupeRepertoireExposure,
  isValidLearningStateEnvelope,
  normalizeCreativePortfolioArtifact,
  normalizeLessonProgressMap,
  normalizeRepertoireExposureRecord,
} from '../normalizers/learningAndPortfolioNormalizers';
import { loadCompletedLessons, migrateStorage } from './practiceAndPiecesStore';

export interface ReadRawLearningStateResult {
  state: PersistedLearningState;
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
}

export function readRawLearningStateWithSafety(storage: Storage): ReadRawLearningStateResult {
  let raw: string | null;
  try {
    raw = storage.getItem(LEARNING_STATE_KEY);
  } catch {
    return {
      state: createEmptyLearningState(),
      safeToModify: false,
      blockedReason: 'read-error',
    };
  }
  if (raw === null) {
    return { state: createEmptyLearningState(), safeToModify: true };
  }
  if (raw.trim() === '') {
    const q = quarantineRaw(storage, LEARNING_STATE_KEY, raw);
    return {
      state: createEmptyLearningState(),
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const q = quarantineRaw(storage, LEARNING_STATE_KEY, raw);
    return {
      state: createEmptyLearningState(),
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  if (!isValidLearningStateEnvelope(parsed)) {
    const q = quarantineRaw(storage, LEARNING_STATE_KEY, raw);
    return {
      state: createEmptyLearningState(),
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  if (
    isValidSchemaVersionNumber(parsed.schemaVersion) &&
    parsed.schemaVersion > CURRENT_SCHEMA_VERSION
  ) {
    return {
      state: createEmptyLearningState(),
      safeToModify: false,
      blockedReason: 'future-schema',
    };
  }
  return {
    state: normalizeLearningState(parsed),
    safeToModify: true,
  };
}

export function loadLearningStateWithSafety(storage: Storage): {
  state: PersistedLearningState;
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  migrateStorage();
  const completedLessons = loadCompletedLessons();
  const raw = readRawLearningStateWithSafety(storage);
  return {
    state: syncLessonIntroductions(raw.state, completedLessons),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadLearningState(): PersistedLearningState {
  const storage = getSafeStorage();
  if (!storage) return createEmptyLearningState();
  return loadLearningStateWithSafety(storage).state;
}

export function saveLearningState(state: PersistedLearningState): boolean {
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: LEARNING_STATE_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return false;
  }
  const existingSafety = readRawLearningStateWithSafety(storage);
  if (!existingSafety.safeToModify) {
    reportBlockedWrite(LEARNING_STATE_KEY, existingSafety.blockedReason ?? 'quarantine-failed');
    return false;
  }
  const normalized = normalizeLearningState(state);
  const totalAttempts = normalized.attemptSummaries.length;
  const caps = [totalAttempts, 150, 75, 25, 0];

  for (const cap of caps) {
    if (cap > totalAttempts && totalAttempts > 0) continue;
    const candidate: PersistedLearningState =
      cap >= totalAttempts
        ? normalized
        : {
            ...normalized,
            attemptSummaries: normalized.attemptSummaries.slice(-cap),
          };
    try {
      storage.setItem(
        LEARNING_STATE_KEY,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, ...candidate })
      );
      reportWriteResult(LEARNING_STATE_KEY, true);
      try {
        storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
      } catch {
        // Ignore non-critical marker error
      }
      return true;
    } catch {
      if (cap === 0) {
        reportWriteResult(LEARNING_STATE_KEY, false);
        return false;
      }
    }
  }
  reportWriteResult(LEARNING_STATE_KEY, false);
  return false;
}

export function recordLearningAttempt(
  summary: ExerciseAttemptSummary
): PersistedLearningState {
  const storage = getSafeStorage();
  const completedLessons = loadCompletedLessons();
  if (!storage) {
    const current = createEmptyLearningState();
    const updated = recordExerciseAttempt(current, summary, completedLessons);
    setLastStorageWriteResult({
      key: LEARNING_STATE_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return updated;
  }
  const safety = loadLearningStateWithSafety(storage);
  if (!safety.safeToModify) {
    reportBlockedWrite(LEARNING_STATE_KEY, safety.blockedReason ?? 'quarantine-failed');
    return safety.state;
  }
  const updated = recordExerciseAttempt(safety.state, summary, completedLessons);
  saveLearningState(updated);
  return updated;
}

export function resetLearningProgress(): PersistedLearningState {
  const storage = getSafeStorage();
  const empty = createEmptyLearningState();
  const ok = removeManagedStorageKey(
    storage,
    LEARNING_STATE_KEY,
    'Unable to reset adaptive learning progress in browser storage.'
  );
  return ok ? empty : loadLearningState();
}

export interface ReadRawLessonProgressResult {
  map: PersistedLessonProgressMap;
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
}

export function readRawLessonProgressWithSafety(storage: Storage): ReadRawLessonProgressResult {
  let raw: string | null;
  try {
    raw = storage.getItem(LESSON_PROGRESS_KEY);
  } catch {
    return { map: {}, safeToModify: false, blockedReason: 'read-error' };
  }
  if (raw === null) return { map: {}, safeToModify: true };
  if (raw.trim() === '') {
    const q = quarantineRaw(storage, LESSON_PROGRESS_KEY, raw);
    return {
      map: {},
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const q = quarantineRaw(storage, LESSON_PROGRESS_KEY, raw);
    return {
      map: {},
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  if (!isRecord(parsed)) {
    const q = quarantineRaw(storage, LESSON_PROGRESS_KEY, raw);
    return {
      map: {},
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  if (parsed.schemaVersion !== undefined) {
    if (!isValidSchemaVersionNumber(parsed.schemaVersion)) {
      const q = quarantineRaw(storage, LESSON_PROGRESS_KEY, raw);
      return {
        map: {},
        safeToModify: q.ok,
        ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
      };
    }
    if (parsed.schemaVersion > CURRENT_SCHEMA_VERSION) {
      return { map: {}, safeToModify: false, blockedReason: 'future-schema' };
    }
  }
  if ('entries' in parsed && !isRecord(parsed.entries)) {
    const q = quarantineRaw(storage, LESSON_PROGRESS_KEY, raw);
    return {
      map: {},
      safeToModify: q.ok,
      ...(!q.ok ? { blockedReason: 'quarantine-failed' as const } : {}),
    };
  }
  return {
    map: normalizeLessonProgressMap(parsed),
    safeToModify: true,
  };
}

function saveLessonProgressMap(map: PersistedLessonProgressMap): boolean {
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: LESSON_PROGRESS_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return false;
  }
  const existingSafety = readRawLessonProgressWithSafety(storage);
  if (!existingSafety.safeToModify) {
    reportBlockedWrite(LESSON_PROGRESS_KEY, existingSafety.blockedReason ?? 'quarantine-failed');
    return false;
  }
  try {
    storage.setItem(
      LESSON_PROGRESS_KEY,
      JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, entries: map })
    );
    reportWriteResult(LESSON_PROGRESS_KEY, true);
    return true;
  } catch {
    reportWriteResult(LESSON_PROGRESS_KEY, false);
    return false;
  }
}

export function loadLessonProgress(): PersistedLessonProgressMap {
  const storage = getSafeStorage();
  if (!storage) return {};
  return readRawLessonProgressWithSafety(storage).map;
}

export function recordLessonKnowledgeCheck(
  lessonId: string,
  checkId: string,
  nowMs = Date.now()
): PersistedLessonProgressMap {
  const storage = getSafeStorage();
  const safety = storage ? readRawLessonProgressWithSafety(storage) : { map: {}, safeToModify: true };
  const map = safety.map;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(LESSON_PROGRESS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return map;
  }
  const prev = map[lessonId] ?? createEmptyLessonProgressEntry(lessonId);
  const nextChecks = prev.completedKnowledgeCheckIds.includes(checkId)
    ? prev.completedKnowledgeCheckIds
    : [...prev.completedKnowledgeCheckIds, checkId];
  const updated: PersistedLessonProgressMap = {
    ...map,
    [lessonId]: {
      ...prev,
      completedKnowledgeCheckIds: nextChecks,
      lastVisitedAt: nowMs,
    },
  };
  saveLessonProgressMap(updated);
  return updated;
}

export function recordLessonActivityCompletion(
  lessonId: string,
  activityId: string,
  options: { isCreative?: boolean; nowMs?: number } = {}
): PersistedLessonProgressMap {
  const { isCreative = false, nowMs = Date.now() } = options;
  const storage = getSafeStorage();
  const safety = storage ? readRawLessonProgressWithSafety(storage) : { map: {}, safeToModify: true };
  const map = safety.map;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(LESSON_PROGRESS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return map;
  }
  const prev = map[lessonId] ?? createEmptyLessonProgressEntry(lessonId);
  const nextActivities = prev.completedActivityIds.includes(activityId)
    ? prev.completedActivityIds
    : [...prev.completedActivityIds, activityId];
  const nextCreative =
    isCreative && !prev.creativeCheckPassedIds.includes(activityId)
      ? [...prev.creativeCheckPassedIds, activityId]
      : prev.creativeCheckPassedIds;
  const updated: PersistedLessonProgressMap = {
    ...map,
    [lessonId]: {
      ...prev,
      completedActivityIds: nextActivities,
      creativeCheckPassedIds: nextCreative,
      lastVisitedAt: nowMs,
    },
  };
  saveLessonProgressMap(updated);
  return updated;
}

export function saveLessonReflection(
  lessonId: string,
  sectionId: string,
  text: string,
  nowMs = Date.now()
): PersistedLessonProgressMap {
  const storage = getSafeStorage();
  const safety = storage ? readRawLessonProgressWithSafety(storage) : { map: {}, safeToModify: true };
  const map = safety.map;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(LESSON_PROGRESS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return map;
  }
  const prev = map[lessonId] ?? createEmptyLessonProgressEntry(lessonId);
  const trimmed = text.trim().slice(0, 600);
  const nextReflections = { ...prev.reflections };
  if (trimmed) {
    nextReflections[sectionId] = trimmed;
  } else {
    delete nextReflections[sectionId];
  }
  const updated: PersistedLessonProgressMap = {
    ...map,
    [lessonId]: {
      ...prev,
      reflections: nextReflections,
      lastVisitedAt: nowMs,
    },
  };
  saveLessonProgressMap(updated);
  return updated;
}

export function recordLessonDrillAccuracy(
  lessonId: string,
  accuracyPct: number,
  nowMs = Date.now()
): PersistedLessonProgressMap {
  const storage = getSafeStorage();
  const safety = storage ? readRawLessonProgressWithSafety(storage) : { map: {}, safeToModify: true };
  const map = safety.map;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(LESSON_PROGRESS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return map;
  }
  const prev = map[lessonId] ?? createEmptyLessonProgressEntry(lessonId);
  const clamped = clampInt(accuracyPct, 0, 100);
  const bestDrillAccuracyPct =
    prev.bestDrillAccuracyPct === null ? clamped : Math.max(prev.bestDrillAccuracyPct, clamped);
  const updated: PersistedLessonProgressMap = {
    ...map,
    [lessonId]: {
      ...prev,
      bestDrillAccuracyPct,
      lastVisitedAt: nowMs,
    },
  };
  saveLessonProgressMap(updated);
  return updated;
}

export function resetLessonProgress(): boolean {
  const storage = getSafeStorage();
  return removeManagedStorageKey(
    storage,
    LESSON_PROGRESS_KEY,
    'Unable to reset lesson progress in browser storage.'
  );
}

export function loadCreativePortfolioWithSafety(storage: Storage): {
  items: CreativePortfolioArtifact[];
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  const raw = readRawItems(storage, CREATIVE_PORTFOLIO_KEY);
  return {
    items: dedupeCreativePortfolio(
      raw.items
        .map(normalizeCreativePortfolioArtifact)
        .filter((a): a is CreativePortfolioArtifact => a !== null)
    ),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadCreativePortfolio(): CreativePortfolioArtifact[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  return loadCreativePortfolioWithSafety(storage).items;
}

export function saveCreativePortfolioArtifact(
  artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'> & {
    createdAt?: string;
    updatedAt?: string;
  }
): CreativePortfolioArtifact[] {
  const storage = getSafeStorage();
  const safety = storage
    ? loadCreativePortfolioWithSafety(storage)
    : { items: [], safeToModify: true };
  const existing = safety.items;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(CREATIVE_PORTFOLIO_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }

  const prevMatch = existing.find((a) => a.id === artifact.id);
  const nowIso = new Date().toISOString();
  const updatedAtIso = artifact.updatedAt ?? nowIso;

  let priorVersions: CreativePortfolioVersion[] = [];
  if (prevMatch) {
    priorVersions =
      prevMatch.versions && prevMatch.versions.length > 0
        ? [...prevMatch.versions]
        : [artifactSnapshotToVersion(prevMatch, 1, prevMatch.updatedAt)];
  }

  const nextVersionNumber = prevMatch ? priorVersions.length + 1 : 1;
  const candidate = normalizeCreativePortfolioArtifact({
    ...artifact,
    createdAt: artifact.createdAt ?? prevMatch?.createdAt ?? nowIso,
    updatedAt: updatedAtIso,
  });
  if (!candidate) return existing;

  const newVersionSnapshot = artifactSnapshotToVersion(
    candidate,
    nextVersionNumber,
    candidate.updatedAt
  );
  const versions = prevMatch
    ? [...priorVersions, newVersionSnapshot].slice(-25)
    : [newVersionSnapshot];

  const versionedNormalized: CreativePortfolioArtifact = {
    ...candidate,
    currentVersionNumber: nextVersionNumber,
    versions,
  };

  const withoutPrev = existing.filter((a) => a.id !== versionedNormalized.id);
  const updated = [versionedNormalized, ...withoutPrev]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, MAX_CREATIVE_PORTFOLIO);

  if (storage) {
    const ok = writeVersionedCollection(storage, CREATIVE_PORTFOLIO_KEY, updated);
    reportWriteResult(CREATIVE_PORTFOLIO_KEY, ok);
    if (ok) {
      try {
        storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
      } catch {
        // Ignore quota errors on marker write
      }
    }
  }
  return updated;
}

export function deleteCreativePortfolioArtifact(id: string): CreativePortfolioArtifact[] {
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: CREATIVE_PORTFOLIO_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return [];
  }
  const safety = loadCreativePortfolioWithSafety(storage);
  const existing = safety.items;
  if (!safety.safeToModify) {
    reportBlockedWrite(CREATIVE_PORTFOLIO_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }
  const updated = existing.filter((a) => a.id !== id);
  const ok = writeVersionedCollection(storage, CREATIVE_PORTFOLIO_KEY, updated);
  reportWriteResult(CREATIVE_PORTFOLIO_KEY, ok);
  if (!ok) {
    return loadCreativePortfolio();
  }
  return updated;
}

export function loadRepertoireExposureWithSafety(storage: Storage): {
  items: RepertoireExposureRecord[];
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  const raw = readRawItems(storage, REPERTOIRE_EXPOSURE_KEY);
  return {
    items: dedupeRepertoireExposure(
      raw.items
        .map(normalizeRepertoireExposureRecord)
        .filter((r): r is RepertoireExposureRecord => r !== null)
    ),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadRepertoireExposure(): RepertoireExposureRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  return loadRepertoireExposureWithSafety(storage).items;
}

export function recordRepertoireExposure(input: {
  stimulusId: string;
  excerptFingerprint?: string;
  sourcePieceId?: string;
  sourceCategory?: RepertoireExposureSourceCategory;
  status: RepertoireExposureStatus;
  timestampMs?: number;
  attemptIncrement?: number;
  lastAccuracy?: number;
  hintsUsed?: boolean;
}): RepertoireExposureRecord[] {
  const storage = getSafeStorage();
  const safety = storage
    ? loadRepertoireExposureWithSafety(storage)
    : { items: [], safeToModify: true };
  const existing = safety.items;
  if (storage && !safety.safeToModify) {
    reportBlockedWrite(REPERTOIRE_EXPOSURE_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }

  const prev = existing.find((r) => r.stimulusId === input.stimulusId);
  const nowIso = new Date(input.timestampMs ?? Date.now()).toISOString();
  const inc = Math.max(
    0,
    Math.round(input.attemptIncrement ?? (input.status === 'seen' || input.status === 'rehearsed' ? 1 : 0))
  );

  const incomingStatusRank = EXPOSURE_STATUS_RANK[input.status];
  const prevStatusRank = prev ? EXPOSURE_STATUS_RANK[prev.status] : 0;
  const resolvedStatus =
    prev && prevStatusRank > incomingStatusRank ? prev.status : input.status;

  const candidate = normalizeRepertoireExposureRecord({
    stimulusId: input.stimulusId,
    excerptFingerprint: input.excerptFingerprint ?? prev?.excerptFingerprint,
    sourcePieceId: input.sourcePieceId ?? prev?.sourcePieceId,
    sourceCategory: input.sourceCategory ?? prev?.sourceCategory ?? 'curatedRepertoire',
    status: resolvedStatus,
    firstSeenAt: prev?.firstSeenAt ?? nowIso,
    lastSeenAt: nowIso,
    attemptCount: (prev?.attemptCount ?? 0) + inc,
    lastAccuracy: input.lastAccuracy ?? prev?.lastAccuracy,
    hintsUsed: input.hintsUsed !== undefined ? Boolean(prev?.hintsUsed || input.hintsUsed) : prev?.hintsUsed,
  });

  if (!candidate) return existing;

  const updated = dedupeRepertoireExposure([candidate, ...existing]);
  if (storage) {
    const ok = writeVersionedCollection(storage, REPERTOIRE_EXPOSURE_KEY, updated);
    reportWriteResult(REPERTOIRE_EXPOSURE_KEY, ok);
    if (ok) {
      try {
        storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
      } catch {
        // Ignore quota errors on marker write
      }
    }
  }
  return updated;
}

export function getSeenStimulusIdsFromExposure(
  records: readonly RepertoireExposureRecord[] = loadRepertoireExposure()
): string[] {
  const seen = new Set<string>();
  for (const r of records) {
    if (r.status === 'seen' || r.status === 'rehearsed') {
      seen.add(r.stimulusId);
      if (r.excerptFingerprint) seen.add(r.excerptFingerprint);
      if (r.sourcePieceId) seen.add(r.sourcePieceId);
    }
  }
  return Array.from(seen);
}
