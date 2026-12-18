import { normalizeLearningState, syncLessonIntroductions } from '../../learning/skillTracker';
import { Piece, PracticeSessionRecord } from '../../types/music';
import {
  ACTIVE_PIECE_KEY,
  COMPLETED_LESSONS_KEY,
  CURRENT_SCHEMA_VERSION,
  CUSTOM_PIECES_KEY,
  LEARNING_STATE_KEY,
  ONBOARDING_DISMISSED_KEY,
  SCHEMA_VERSION_KEY,
  SESSIONS_KEY,
  THEME_KEY,
  ThemePreference,
  UserPreferences,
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
  applySessionStorageBounds,
  dedupeAndSortSessions,
  dedupePieces,
  normalizeCompletedLessons,
  normalizePieceRecord,
  normalizeSessionRecord,
} from '../normalizers/sessionAndPieceNormalizers';

export function getStorageSchemaVersion(): number {
  const storage = getSafeStorage();
  if (!storage) return CURRENT_SCHEMA_VERSION;
  try {
    const raw = storage.getItem(SCHEMA_VERSION_KEY);
    if (!raw) {
      const hasLegacy =
        storage.getItem(SESSIONS_KEY) !== null ||
        storage.getItem(CUSTOM_PIECES_KEY) !== null ||
        storage.getItem(COMPLETED_LESSONS_KEY) !== null ||
        storage.getItem(LEARNING_STATE_KEY) !== null;
      return hasLegacy ? 1 : 0;
    }
    const num = parseInt(raw, 10);
    return Number.isFinite(num) && num >= 0 ? num : 1;
  } catch {
    return CURRENT_SCHEMA_VERSION;
  }
}

export function migrateStorage(): number {
  const storage = getSafeStorage();
  if (!storage) return CURRENT_SCHEMA_VERSION;

  const currentVersion = getStorageSchemaVersion();
  if (currentVersion === 0 || currentVersion >= CURRENT_SCHEMA_VERSION) {
    return currentVersion === 0 ? CURRENT_SCHEMA_VERSION : currentVersion;
  }

  const rawLessons = readRawItems(storage, COMPLETED_LESSONS_KEY);
  const validLessons = normalizeCompletedLessons(rawLessons.items);

  const rawSessions = readRawItems(storage, SESSIONS_KEY);
  const validSessions = dedupeAndSortSessions(
    rawSessions.items
      .map(normalizeSessionRecord)
      .filter((s): s is PracticeSessionRecord => s !== null)
  );

  const rawPieces = readRawItems(storage, CUSTOM_PIECES_KEY);
  const validPieces = dedupePieces(
    rawPieces.items.map(normalizePieceRecord).filter((p): p is Piece => p !== null)
  );

  let parsedLearningRaw: unknown = null;
  let learningFutureSchema = false;
  let learningQuarantineFailed = false;
  let rawLearningStr: string | null;
  try {
    rawLearningStr = storage.getItem(LEARNING_STATE_KEY);
  } catch {
    rawLearningStr = null;
  }
  if (rawLearningStr !== null) {
    try {
      const candidate = JSON.parse(rawLearningStr);
      if (!isRecord(candidate)) {
        const q = quarantineRaw(storage, LEARNING_STATE_KEY, rawLearningStr);
        learningQuarantineFailed = !q.ok;
        parsedLearningRaw = null;
      } else if (
        candidate.schemaVersion !== undefined &&
        isValidSchemaVersionNumber(candidate.schemaVersion) &&
        candidate.schemaVersion > CURRENT_SCHEMA_VERSION
      ) {
        learningFutureSchema = true;
      } else if (
        candidate.schemaVersion !== undefined &&
        !isValidSchemaVersionNumber(candidate.schemaVersion)
      ) {
        const q = quarantineRaw(storage, LEARNING_STATE_KEY, rawLearningStr);
        learningQuarantineFailed = !q.ok;
        parsedLearningRaw = null;
      } else {
        parsedLearningRaw = candidate;
      }
    } catch {
      const q = quarantineRaw(storage, LEARNING_STATE_KEY, rawLearningStr);
      learningQuarantineFailed = !q.ok;
      parsedLearningRaw = null;
    }
  }
  const normalizedLearning = syncLessonIntroductions(
    normalizeLearningState(parsedLearningRaw),
    validLessons
  );

  if (
    rawLessons.safeToModify &&
    (storage.getItem(COMPLETED_LESSONS_KEY) !== null || validLessons.length > 0)
  ) {
    reportWriteResult(
      COMPLETED_LESSONS_KEY,
      writeVersionedCollection(storage, COMPLETED_LESSONS_KEY, validLessons)
    );
  }
  if (
    rawSessions.safeToModify &&
    (storage.getItem(SESSIONS_KEY) !== null || validSessions.length > 0)
  ) {
    reportWriteResult(
      SESSIONS_KEY,
      writeVersionedCollection(storage, SESSIONS_KEY, validSessions)
    );
  }
  if (
    rawPieces.safeToModify &&
    (storage.getItem(CUSTOM_PIECES_KEY) !== null || validPieces.length > 0)
  ) {
    reportWriteResult(
      CUSTOM_PIECES_KEY,
      writeVersionedCollection(storage, CUSTOM_PIECES_KEY, validPieces)
    );
  }
  if (
    !learningFutureSchema &&
    !learningQuarantineFailed &&
    (rawLearningStr !== null ||
      Object.keys(normalizedLearning.skillEvidence).length > 0 ||
      normalizedLearning.attemptSummaries.length > 0)
  ) {
    try {
      storage.setItem(
        LEARNING_STATE_KEY,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, ...normalizedLearning })
      );
      reportWriteResult(LEARNING_STATE_KEY, true);
    } catch {
      reportWriteResult(LEARNING_STATE_KEY, false);
    }
  }

  const anyFutureSchema =
    rawLessons.status === 'future-schema' ||
    rawSessions.status === 'future-schema' ||
    rawPieces.status === 'future-schema' ||
    learningFutureSchema;
  const anyWriteBlocked =
    !rawLessons.safeToModify ||
    !rawSessions.safeToModify ||
    !rawPieces.safeToModify ||
    learningQuarantineFailed;

  try {
    const theme = storage.getItem(THEME_KEY);
    if (theme !== null && theme !== 'light' && theme !== 'dark') {
      storage.removeItem(THEME_KEY);
    }
    const activePiece = storage.getItem(ACTIVE_PIECE_KEY);
    if (activePiece !== null && !activePiece.trim()) {
      storage.removeItem(ACTIVE_PIECE_KEY);
    }
    if (!anyFutureSchema && !anyWriteBlocked) {
      storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
    }
  } catch {
    // Ignore quota / security errors during migration marker write
  }

  return CURRENT_SCHEMA_VERSION;
}

export function loadCompletedLessonsWithSafety(storage: Storage): {
  items: string[];
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  migrateStorage();
  const raw = readRawItems(storage, COMPLETED_LESSONS_KEY);
  return {
    items: normalizeCompletedLessons(raw.items),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadCompletedLessons(): string[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  return loadCompletedLessonsWithSafety(storage).items;
}

export function markLessonCompleted(lessonId: string): string[] {
  const cleanId = typeof lessonId === 'string' ? lessonId.trim() : '';
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: COMPLETED_LESSONS_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return cleanId ? [cleanId] : [];
  }
  const safety = loadCompletedLessonsWithSafety(storage);
  const existing = safety.items;
  if (!cleanId) return existing;
  if (!safety.safeToModify) {
    reportBlockedWrite(COMPLETED_LESSONS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }
  if (existing.includes(cleanId)) {
    reportWriteResult(COMPLETED_LESSONS_KEY, true);
    return existing;
  }
  const updated = [...existing, cleanId];
  const ok = writeVersionedCollection(storage, COMPLETED_LESSONS_KEY, updated);
  reportWriteResult(COMPLETED_LESSONS_KEY, ok);
  if (ok) {
    try {
      storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
    } catch {
      // Ignore quota errors on marker write
    }
  }
  return updated;
}

export function loadSessionsWithSafety(storage: Storage): {
  items: PracticeSessionRecord[];
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  migrateStorage();
  const raw = readRawItems(storage, SESSIONS_KEY);
  return {
    items: dedupeAndSortSessions(
      raw.items.map(normalizeSessionRecord).filter((s): s is PracticeSessionRecord => s !== null)
    ),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadSessions(): PracticeSessionRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  return loadSessionsWithSafety(storage).items;
}

export function saveSession(session: PracticeSessionRecord): PracticeSessionRecord[] {
  const normalized = normalizeSessionRecord(session);
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: SESSIONS_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return normalized ? [normalized] : [];
  }
  const safety = loadSessionsWithSafety(storage);
  const existing = safety.items;
  if (!safety.safeToModify) {
    reportBlockedWrite(SESSIONS_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }
  if (!normalized) return existing;

  const updated = applySessionStorageBounds([normalized, ...existing]);
  const fallbackCaps = [100, 50, 20, 5].filter((c) => c < updated.length);
  const caps = [updated.length, ...fallbackCaps];
  for (const cap of caps) {
    const candidate = updated.slice(0, cap);
    if (writeVersionedCollection(storage, SESSIONS_KEY, candidate)) {
      reportWriteResult(SESSIONS_KEY, true);
      try {
        storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
      } catch {
        // Ignore marker error
      }
      return candidate;
    }
    if (cap >= updated.length && updated.length <= 5) break;
  }
  reportWriteResult(SESSIONS_KEY, false);
  return updated;
}

export function clearAllSessions(): boolean {
  const storage = getSafeStorage();
  return removeManagedStorageKey(
    storage,
    SESSIONS_KEY,
    'Unable to clear saved practice sessions from browser storage.'
  );
}

export function loadCustomPiecesWithSafety(storage: Storage): {
  items: Piece[];
  safeToModify: boolean;
  blockedReason?: Exclude<StorageWriteBlockedReason, 'write-error' | 'storage-unavailable'>;
} {
  migrateStorage();
  const raw = readRawItems(storage, CUSTOM_PIECES_KEY);
  return {
    items: dedupePieces(raw.items.map(normalizePieceRecord).filter((p): p is Piece => p !== null)),
    safeToModify: raw.safeToModify,
    blockedReason: raw.blockedReason,
  };
}

export function loadCustomPieces(): Piece[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  return loadCustomPiecesWithSafety(storage).items;
}

export function saveCustomPiece(piece: Piece): Piece[] {
  const normalized = normalizePieceRecord(piece);
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: CUSTOM_PIECES_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return normalized ? [normalized] : [];
  }
  const safety = loadCustomPiecesWithSafety(storage);
  const existing = safety.items;
  if (!safety.safeToModify) {
    reportBlockedWrite(CUSTOM_PIECES_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }
  if (!normalized) return existing;

  const updated = dedupePieces([normalized, ...existing.filter((p) => p.id !== normalized.id)]);
  const ok = writeVersionedCollection(storage, CUSTOM_PIECES_KEY, updated);
  reportWriteResult(CUSTOM_PIECES_KEY, ok);
  if (ok) {
    try {
      storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
    } catch {
      // Ignore quota errors on marker write
    }
  }
  return updated;
}

export function deleteCustomPiece(pieceId: string): Piece[] {
  const storage = getSafeStorage();
  if (!storage) {
    setLastStorageWriteResult({
      key: CUSTOM_PIECES_KEY,
      ok: false,
      blockedReason: 'storage-unavailable',
      message: 'Browser storage is unavailable.',
    });
    return [];
  }
  const safety = loadCustomPiecesWithSafety(storage);
  const existing = safety.items;
  if (!safety.safeToModify) {
    reportBlockedWrite(CUSTOM_PIECES_KEY, safety.blockedReason ?? 'quarantine-failed');
    return existing;
  }
  const updated = existing.filter((p) => p.id !== pieceId);
  const ok = writeVersionedCollection(storage, CUSTOM_PIECES_KEY, updated);
  reportWriteResult(CUSTOM_PIECES_KEY, ok);
  if (!ok) {
    return loadCustomPieces();
  }
  return updated;
}

export function loadActivePieceId(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const val = storage.getItem(ACTIVE_PIECE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveActivePieceId(pieceId: string): void {
  if (typeof pieceId !== 'string' || !pieceId.trim()) return;
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(ACTIVE_PIECE_KEY, pieceId.trim());
  } catch {
    // Ignore quota errors
  }
}

export function loadThemePreference(): ThemePreference | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const val = storage.getItem(THEME_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function saveThemePreference(theme: ThemePreference): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore quota errors
  }
}

export function hasDismissedOnboarding(): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    return storage.getItem(ONBOARDING_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingDismissed(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_DISMISSED_KEY, '1');
  } catch {
    // Ignore quota errors
  }
}

export function loadPreferences(): UserPreferences {
  const activePieceId = loadActivePieceId();
  const theme = loadThemePreference();
  return {
    ...(activePieceId ? { activePieceId } : {}),
    ...(theme ? { theme } : {}),
  };
}
