import {
  ANALYSIS_SCHEMA_VERSION,
  PREPARATION_PLAN_SCHEMA_VERSION,
  type CompositionAnalysis,
  type PreparationPlan,
  type PreparationPlanStep,
} from '../compositionIntelligence/types';
import { validateCompositionAnalysis } from '../compositionIntelligence/validation/validateAnalysis';
import type { PersistedCompositionAnalysisEntry } from '../compositionIntelligence/storage/analysisStore';
import {
  MAX_ANALYSIS_CACHE_BYTES,
  MAX_CACHED_ANALYSES,
  measureUtf8Bytes,
} from '../compositionIntelligence/storage/analysisStore';
import {
  MAX_SAVED_PREPARATION_PLANS,
  migratePreparationPlanRecord,
} from '../compositionIntelligence/storage/preparationPlanStore';
import {
  PersistedLearningState,
  createEmptyLearningState,
  normalizeLearningState,
} from '../learning/skillTracker';
import type { PersistedLessonProgressMap } from '../learning/curriculumTypes';
import { Piece, PracticeSessionRecord } from '../types/music';
import {
  ACTIVE_PIECE_KEY,
  COMPLETED_LESSONS_KEY,
  COMPOSITION_ANALYSIS_KEY,
  CREATIVE_PORTFOLIO_KEY,
  CURRENT_BACKUP_VERSION,
  CURRENT_SCHEMA_VERSION,
  CUSTOM_PIECES_KEY,
  LEARNING_STATE_KEY,
  LESSON_PROGRESS_KEY,
  MANAGED_STORAGE_KEYS,
  MAX_BACKUP_TEXT_LENGTH,
  ONBOARDING_DISMISSED_KEY,
  PREPARATION_PLAN_KEY,
  REPERTOIRE_EXPOSURE_KEY,
  SCHEMA_VERSION_KEY,
  SESSIONS_KEY,
  THEME_KEY,
  ThemePreference,
  UserPreferences,
  isRecord,
} from './storageKeys';
import {
  getSafeStorage,
  reportBlockedWrite,
  reportWriteResult,
  wrapVersioned,
} from './storageHealth';
import {
  CreativePortfolioArtifact,
  RepertoireExposureRecord,
  applySessionStorageBounds,
  dedupeCreativePortfolio,
  dedupePieces,
  dedupeRepertoireExposure,
  mergeLearningStates,
  mergeLessonProgressMaps,
  normalizeCompletedLessons,
  normalizeCreativePortfolioArtifact,
  normalizeLessonProgressMap,
  normalizePieceRecord,
  normalizeRepertoireExposureRecord,
  normalizeSessionRecord,
} from './normalizers';
import {
  hasDismissedOnboarding,
  loadCompletedLessons,
  loadCompletedLessonsWithSafety,
  loadCreativePortfolio,
  loadCreativePortfolioWithSafety,
  loadCustomPieces,
  loadCustomPiecesWithSafety,
  loadLearningState,
  loadLearningStateWithSafety,
  loadLessonProgress,
  loadPreferences,
  loadRepertoireExposure,
  loadRepertoireExposureWithSafety,
  loadSessions,
  loadSessionsWithSafety,
  readRawLessonProgressWithSafety,
} from './collectionsStore';

const VALID_STEP_KINDS = new Set([
  'skill-drill',
  'lesson',
  'passage-loop',
  'review',
  'full-piece',
  'custom-note',
]);
const VALID_STEP_STATUSES = new Set(['pending', 'done', 'skipped', 'paused']);
const VALID_DUPLICATE_CHOICES = new Set(['unreviewed', 'keep-all', 'deduped']);

function isValidPlanStep(raw: unknown): raw is PreparationPlanStep {
  if (!isRecord(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.kind !== 'string' || !VALID_STEP_KINDS.has(raw.kind)) return false;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return false;
  if (typeof raw.reason !== 'string') return false;
  if (
    raw.estimatedMinutes !== undefined &&
    (typeof raw.estimatedMinutes !== 'number' || !Number.isFinite(raw.estimatedMinutes) || raw.estimatedMinutes <= 0)
  ) {
    return false;
  }
  if (typeof raw.status !== 'string' || !VALID_STEP_STATUSES.has(raw.status)) return false;
  return true;
}

function normalizeBackupPlanRecord(raw: unknown): PreparationPlan | null {
  const migrated = migratePreparationPlanRecord(raw);
  if (!migrated) return null;
  return migrated.steps.every(isValidPlanStep) ? migrated : null;
}

const VALID_CACHED_SOURCE_KINDS = new Set([
  'midi',
  'musicxml',
  'abc',
  'clave-score',
  'csv',
  'json',
  'sequence',
  'unknown',
  'unspecified',
]);

function isValidAnalysisEntry(raw: unknown): raw is PersistedCompositionAnalysisEntry {
  if (!isRecord(raw)) return false;
  if (typeof raw.pieceId !== 'string' || !raw.pieceId.trim()) return false;
  if (typeof raw.pieceFingerprint !== 'string' || !raw.pieceFingerprint.trim()) return false;
  if (
    raw.sourceKind !== undefined &&
    (typeof raw.sourceKind !== 'string' || !VALID_CACHED_SOURCE_KINDS.has(raw.sourceKind))
  ) {
    return false;
  }
  if (raw.schemaVersion !== ANALYSIS_SCHEMA_VERSION) return false;
  if (typeof raw.analyzerVersion !== 'string' || !raw.analyzerVersion.trim()) return false;
  if (typeof raw.mappingVersion !== 'string' || !raw.mappingVersion.trim()) return false;
  if (typeof raw.difficultyModelVersion !== 'string' || !raw.difficultyModelVersion.trim()) {
    return false;
  }
  if (
    typeof raw.duplicateReviewChoice !== 'string' ||
    !VALID_DUPLICATE_CHOICES.has(raw.duplicateReviewChoice)
  ) {
    return false;
  }
  if (typeof raw.updatedAt !== 'string' || !Number.isFinite(Date.parse(raw.updatedAt))) {
    return false;
  }
  if (!isRecord(raw.analysis)) return false;
  const analysis = raw.analysis as unknown as CompositionAnalysis;
  if (analysis.pieceId !== raw.pieceId || analysis.pieceFingerprint !== raw.pieceFingerprint) {
    return false;
  }
  return validateCompositionAnalysis(analysis).valid;
}

function readStoredAnalysesMap(storage: Storage | null): {
  entries: Record<string, PersistedCompositionAnalysisEntry>;
  safeToModify: boolean;
} {
  if (!storage) return { entries: {}, safeToModify: true };
  let raw: string | null;
  try {
    raw = storage.getItem(COMPOSITION_ANALYSIS_KEY);
  } catch {
    return { entries: {}, safeToModify: false };
  }
  if (!raw) return { entries: {}, safeToModify: true };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return { entries: {}, safeToModify: true };
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > ANALYSIS_SCHEMA_VERSION
    ) {
      return { entries: {}, safeToModify: false };
    }
    if (parsed.schemaVersion !== ANALYSIS_SCHEMA_VERSION || !isRecord(parsed.entries)) {
      return { entries: {}, safeToModify: true };
    }
    const entries: Record<string, PersistedCompositionAnalysisEntry> = {};
    for (const [k, v] of Object.entries(parsed.entries)) {
      if (isValidAnalysisEntry(v)) {
        entries[k] = v;
      }
    }
    return { entries, safeToModify: true };
  } catch {
    return { entries: {}, safeToModify: true };
  }
}

function readStoredPlansMap(storage: Storage | null): {
  plans: Record<string, PreparationPlan>;
  safeToModify: boolean;
} {
  if (!storage) return { plans: {}, safeToModify: true };
  let raw: string | null;
  try {
    raw = storage.getItem(PREPARATION_PLAN_KEY);
  } catch {
    return { plans: {}, safeToModify: false };
  }
  if (!raw) return { plans: {}, safeToModify: true };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return { plans: {}, safeToModify: true };
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > PREPARATION_PLAN_SCHEMA_VERSION
    ) {
      return { plans: {}, safeToModify: false };
    }
    if (
      (parsed.schemaVersion !== 1 && parsed.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION) ||
      !isRecord(parsed.plans)
    ) {
      return { plans: {}, safeToModify: true };
    }
    const plans: Record<string, PreparationPlan> = {};
    for (const [k, v] of Object.entries(parsed.plans)) {
      const normalized = normalizeBackupPlanRecord(v);
      if (normalized) {
        plans[k] = normalized;
      }
    }
    return { plans, safeToModify: true };
  } catch {
    return { plans: {}, safeToModify: true };
  }
}

function boundAnalysisEntries(
  entries: Record<string, PersistedCompositionAnalysisEntry>
): Record<string, PersistedCompositionAnalysisEntry> {
  const sorted = Object.entries(entries).sort((a, b) => {
    const ta = Date.parse(a[1].updatedAt) || 0;
    const tb = Date.parse(b[1].updatedAt) || 0;
    return tb - ta;
  });
  const bounded: Record<string, PersistedCompositionAnalysisEntry> = {};
  for (const [k, v] of sorted.slice(0, MAX_CACHED_ANALYSES)) {
    const nextPayload = JSON.stringify({
      schemaVersion: ANALYSIS_SCHEMA_VERSION,
      entries: { ...bounded, [k]: v },
    });
    if (measureUtf8Bytes(nextPayload) > MAX_ANALYSIS_CACHE_BYTES) {
      break;
    }
    bounded[k] = v;
  }
  return bounded;
}

function boundPreparationPlans(
  plans: Record<string, PreparationPlan>
): Record<string, PreparationPlan> {
  const sorted = Object.entries(plans).sort((a, b) => {
    const ta = Date.parse(a[1].updatedAt) || 0;
    const tb = Date.parse(b[1].updatedAt) || 0;
    return tb - ta;
  });
  const bounded: Record<string, PreparationPlan> = {};
  for (const [k, v] of sorted.slice(0, MAX_SAVED_PREPARATION_PLANS)) {
    bounded[k] = v;
  }
  return bounded;
}

export function exportProgressJson(): string {
  const preferences = loadPreferences();
  const learningState = loadLearningState();
  const lessonProgress = loadLessonProgress();
  const creativePortfolio = loadCreativePortfolio();
  const repertoireExposure = loadRepertoireExposure();
  const storage = getSafeStorage();
  const { entries: compositionAnalyses } = readStoredAnalysesMap(storage);
  const { plans: preparationPlans } = readStoredPlansMap(storage);
  const onboardingDismissed = hasDismissedOnboarding();

  return JSON.stringify(
    {
      version: CURRENT_BACKUP_VERSION,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      sessions: loadSessions(),
      customPieces: loadCustomPieces(),
      completedLessons: loadCompletedLessons(),
      preferences,
      learningState,
      ...(Object.keys(lessonProgress).length > 0 ? { lessonProgress } : {}),
      ...(creativePortfolio.length > 0 ? { creativePortfolio } : {}),
      ...(repertoireExposure.length > 0 ? { repertoireExposure } : {}),
      ...(Object.keys(compositionAnalyses).length > 0
        ? {
            compositionAnalyses: {
              schemaVersion: ANALYSIS_SCHEMA_VERSION,
              entries: compositionAnalyses,
            },
          }
        : {}),
      ...(Object.keys(preparationPlans).length > 0
        ? {
            preparationPlans: {
              schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
              plans: preparationPlans,
            },
          }
        : {}),
      ...(onboardingDismissed ? { onboardingDismissed: true } : {}),
    },
    null,
    2
  );
}

export type ImportBackupMode = 'merge' | 'replace';

export interface ImportProgressOptions {
  mode?: ImportBackupMode;
}

export interface ImportProgressResult {
  sessions: PracticeSessionRecord[];
  customPieces: Piece[];
  completedLessons: string[];
  preferences: UserPreferences;
  learningState: PersistedLearningState;
  lessonProgress: PersistedLessonProgressMap;
  creativePortfolio: CreativePortfolioArtifact[];
  repertoireExposure: RepertoireExposureRecord[];
  compositionAnalysisCount: number;
  preparationPlanCount: number;
  onboardingDismissed: boolean;
  mode: ImportBackupMode;
}

export interface BackupImportPreview {
  existing: {
    sessions: number;
    customPieces: number;
    completedLessons: number;
    creativePortfolio: number;
    repertoireExposure: number;
    compositionAnalyses: number;
    preparationPlans: number;
  };
  incoming: {
    sessions: number;
    customPieces: number;
    completedLessons: number;
    creativePortfolio: number;
    repertoireExposure: number;
    compositionAnalyses: number;
    preparationPlans: number;
    hasPreferences: boolean;
  };
}

interface ParsedBackupPayload {
  parsed: Record<string, unknown>;
  incomingSessions: PracticeSessionRecord[];
  incomingPieces: Piece[];
  incomingLessons: string[];
  incomingTheme: ThemePreference | undefined;
  incomingActivePieceId: string | undefined;
  incomingOnboardingDismissed: boolean | undefined;
  incomingLearning: PersistedLearningState;
  incomingLessonProgress: PersistedLessonProgressMap;
  incomingPortfolio: CreativePortfolioArtifact[];
  incomingExposure: RepertoireExposureRecord[];
  incomingAnalyses: Record<string, PersistedCompositionAnalysisEntry>;
  incomingPlans: Record<string, PreparationPlan>;
}

function parseValidatedBackupPayload(jsonText: string): ParsedBackupPayload {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    throw new Error('Backup file is empty.');
  }
  if (jsonText.length > MAX_BACKUP_TEXT_LENGTH) {
    throw new Error('Backup file exceeds the 5 MB safety limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid Clave backup JSON.');
  }

  if (!isRecord(parsed)) {
    throw new Error('Invalid Clave backup file: expected a JSON object.');
  }

  if (parsed.version !== undefined) {
    const ver = Number(parsed.version);
    if (!Number.isInteger(ver) || ver < 1 || ver > CURRENT_BACKUP_VERSION) {
      throw new Error(
        `Unsupported Clave backup version (${String(parsed.version)}). Please update Clave to import this backup.`
      );
    }
  }

  const hasKnownKey =
    'sessions' in parsed ||
    'customPieces' in parsed ||
    'completedLessons' in parsed ||
    'preferences' in parsed ||
    'learningState' in parsed ||
    'lessonProgress' in parsed ||
    'creativePortfolio' in parsed ||
    'repertoireExposure' in parsed ||
    'compositionAnalyses' in parsed ||
    'preparationPlans' in parsed ||
    'onboardingDismissed' in parsed;
  if (!hasKnownKey) {
    throw new Error('Invalid Clave backup file: missing sessions, customPieces, completedLessons, or learningState.');
  }

  const incomingSessions: PracticeSessionRecord[] = [];
  if (parsed.sessions !== undefined) {
    if (!Array.isArray(parsed.sessions)) {
      throw new Error('Invalid Clave backup: "sessions" must be an array.');
    }
    for (let i = 0; i < parsed.sessions.length; i++) {
      const normalized = normalizeSessionRecord(parsed.sessions[i]);
      if (!normalized) {
        throw new Error(`Invalid Clave backup: session entry #${i + 1} is malformed.`);
      }
      incomingSessions.push(normalized);
    }
  }

  const incomingPieces: Piece[] = [];
  if (parsed.customPieces !== undefined) {
    if (!Array.isArray(parsed.customPieces)) {
      throw new Error('Invalid Clave backup: "customPieces" must be an array.');
    }
    for (let i = 0; i < parsed.customPieces.length; i++) {
      const normalized = normalizePieceRecord(parsed.customPieces[i]);
      if (!normalized) {
        throw new Error(`Invalid Clave backup: custom piece entry #${i + 1} is malformed.`);
      }
      incomingPieces.push(normalized);
    }
  }

  const incomingLessons: string[] = [];
  if (parsed.completedLessons !== undefined) {
    if (!Array.isArray(parsed.completedLessons)) {
      throw new Error('Invalid Clave backup: "completedLessons" must be an array.');
    }
    for (let i = 0; i < parsed.completedLessons.length; i++) {
      const item = parsed.completedLessons[i];
      if (typeof item !== 'string' || !item.trim()) {
        throw new Error(`Invalid Clave backup: completed lesson #${i + 1} must be a non-empty string.`);
      }
      incomingLessons.push(item.trim());
    }
  }

  let incomingTheme: ThemePreference | undefined;
  let incomingActivePieceId: string | undefined;
  if (parsed.preferences !== undefined) {
    if (!isRecord(parsed.preferences)) {
      throw new Error('Invalid Clave backup: "preferences" must be an object.');
    }
    if (parsed.preferences.theme !== undefined) {
      if (parsed.preferences.theme !== 'light' && parsed.preferences.theme !== 'dark') {
        throw new Error('Invalid Clave backup: preference "theme" must be "light" or "dark".');
      }
      incomingTheme = parsed.preferences.theme;
    }
    if (parsed.preferences.activePieceId !== undefined) {
      if (
        typeof parsed.preferences.activePieceId !== 'string' ||
        !parsed.preferences.activePieceId.trim()
      ) {
        throw new Error('Invalid Clave backup: preference "activePieceId" must be a non-empty string.');
      }
      incomingActivePieceId = parsed.preferences.activePieceId.trim();
    }
  }

  let incomingOnboardingDismissed: boolean | undefined;
  if (parsed.onboardingDismissed !== undefined) {
    if (typeof parsed.onboardingDismissed !== 'boolean') {
      throw new Error('Invalid Clave backup: "onboardingDismissed" must be a boolean.');
    }
    incomingOnboardingDismissed = parsed.onboardingDismissed;
  }

  let incomingLearning = createEmptyLearningState();
  if (parsed.learningState !== undefined) {
    if (!isRecord(parsed.learningState)) {
      throw new Error('Invalid Clave backup: "learningState" must be an object.');
    }
    incomingLearning = normalizeLearningState(parsed.learningState);
  }

  let incomingLessonProgress: PersistedLessonProgressMap = {};
  if (parsed.lessonProgress !== undefined) {
    if (!isRecord(parsed.lessonProgress)) {
      throw new Error('Invalid Clave backup: "lessonProgress" must be an object.');
    }
    incomingLessonProgress = normalizeLessonProgressMap(parsed.lessonProgress);
  }

  const incomingPortfolio: CreativePortfolioArtifact[] = [];
  if (parsed.creativePortfolio !== undefined) {
    if (!Array.isArray(parsed.creativePortfolio)) {
      throw new Error('Invalid Clave backup: "creativePortfolio" must be an array.');
    }
    for (let i = 0; i < parsed.creativePortfolio.length; i++) {
      const normalized = normalizeCreativePortfolioArtifact(parsed.creativePortfolio[i]);
      if (!normalized) {
        throw new Error(
          `Invalid Clave backup: creative portfolio entry #${i + 1} is malformed.`
        );
      }
      incomingPortfolio.push(normalized);
    }
  }

  const incomingExposure: RepertoireExposureRecord[] = [];
  if (parsed.repertoireExposure !== undefined) {
    if (!Array.isArray(parsed.repertoireExposure)) {
      throw new Error('Invalid Clave backup: "repertoireExposure" must be an array.');
    }
    for (let i = 0; i < parsed.repertoireExposure.length; i++) {
      const normalized = normalizeRepertoireExposureRecord(parsed.repertoireExposure[i]);
      if (!normalized) {
        throw new Error(
          `Invalid Clave backup: repertoire exposure entry #${i + 1} is malformed.`
        );
      }
      incomingExposure.push(normalized);
    }
  }

  const incomingAnalyses: Record<string, PersistedCompositionAnalysisEntry> = {};
  if (parsed.compositionAnalyses !== undefined) {
    if (!isRecord(parsed.compositionAnalyses) || !isRecord(parsed.compositionAnalyses.entries)) {
      throw new Error('Invalid Clave backup: "compositionAnalyses" must be an object with entries.');
    }
    if (
      parsed.compositionAnalyses.schemaVersion !== undefined &&
      parsed.compositionAnalyses.schemaVersion !== ANALYSIS_SCHEMA_VERSION
    ) {
      throw new Error('Invalid Clave backup: unsupported compositionAnalyses schema version.');
    }
    for (const [k, v] of Object.entries(parsed.compositionAnalyses.entries)) {
      if (!isValidAnalysisEntry(v)) {
        throw new Error(`Invalid Clave backup: compositionAnalyses entry "${k}" is malformed.`);
      }
      incomingAnalyses[k] = v;
    }
  }

  const incomingPlans: Record<string, PreparationPlan> = {};
  if (parsed.preparationPlans !== undefined) {
    if (!isRecord(parsed.preparationPlans) || !isRecord(parsed.preparationPlans.plans)) {
      throw new Error('Invalid Clave backup: "preparationPlans" must be an object with plans.');
    }
    if (
      parsed.preparationPlans.schemaVersion !== undefined &&
      parsed.preparationPlans.schemaVersion !== 1 &&
      parsed.preparationPlans.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION
    ) {
      throw new Error('Invalid Clave backup: unsupported preparationPlans schema version.');
    }
    for (const [k, v] of Object.entries(parsed.preparationPlans.plans)) {
      const normalized = normalizeBackupPlanRecord(v);
      if (!normalized) {
        throw new Error(`Invalid Clave backup: preparationPlans entry "${k}" is malformed.`);
      }
      incomingPlans[k] = normalized;
    }
  }

  return {
    parsed,
    incomingSessions,
    incomingPieces,
    incomingLessons,
    incomingTheme,
    incomingActivePieceId,
    incomingOnboardingDismissed,
    incomingLearning,
    incomingLessonProgress,
    incomingPortfolio,
    incomingExposure,
    incomingAnalyses,
    incomingPlans,
  };
}

export function previewProgressBackupImport(jsonText: string): BackupImportPreview {
  const payload = parseValidatedBackupPayload(jsonText);
  const storage = getSafeStorage();
  const { entries: existingAnalyses } = readStoredAnalysesMap(storage);
  const { plans: existingPlans } = readStoredPlansMap(storage);
  return {
    existing: {
      sessions: loadSessions().length,
      customPieces: loadCustomPieces().length,
      completedLessons: loadCompletedLessons().length,
      creativePortfolio: loadCreativePortfolio().length,
      repertoireExposure: loadRepertoireExposure().length,
      compositionAnalyses: Object.keys(existingAnalyses).length,
      preparationPlans: Object.keys(existingPlans).length,
    },
    incoming: {
      sessions: payload.incomingSessions.length,
      customPieces: payload.incomingPieces.length,
      completedLessons: payload.incomingLessons.length,
      creativePortfolio: payload.incomingPortfolio.length,
      repertoireExposure: payload.incomingExposure.length,
      compositionAnalyses: Object.keys(payload.incomingAnalyses).length,
      preparationPlans: Object.keys(payload.incomingPlans).length,
      hasPreferences: Boolean(payload.incomingTheme || payload.incomingActivePieceId),
    },
  };
}

export function importProgressJson(
  jsonText: string,
  options: ImportProgressOptions = {}
): ImportProgressResult {
  const mode: ImportBackupMode = options.mode === 'replace' ? 'replace' : 'merge';
  const {
    parsed,
    incomingSessions,
    incomingPieces,
    incomingLessons,
    incomingTheme,
    incomingActivePieceId,
    incomingOnboardingDismissed,
    incomingLearning,
    incomingLessonProgress,
    incomingPortfolio,
    incomingExposure,
    incomingAnalyses,
    incomingPlans,
  } = parseValidatedBackupPayload(jsonText);

  const storage = getSafeStorage();
  if (!storage) {
    throw new Error('Local storage is unavailable in this browser context; backup could not be saved.');
  }

  const sessionsSafety = loadSessionsWithSafety(storage);
  const piecesSafety = loadCustomPiecesWithSafety(storage);
  const lessonsSafety = loadCompletedLessonsWithSafety(storage);
  const learningSafety = loadLearningStateWithSafety(storage);
  const lessonProgressSafety = readRawLessonProgressWithSafety(storage);
  const portfolioSafety = loadCreativePortfolioWithSafety(storage);
  const exposureSafety = loadRepertoireExposureWithSafety(storage);
  const analysesSafety = readStoredAnalysesMap(storage);
  const plansSafety = readStoredPlansMap(storage);

  const existingSafetyChecks = [
    { key: SESSIONS_KEY, safety: sessionsSafety },
    { key: CUSTOM_PIECES_KEY, safety: piecesSafety },
    { key: COMPLETED_LESSONS_KEY, safety: lessonsSafety },
    { key: LEARNING_STATE_KEY, safety: learningSafety },
    { key: LESSON_PROGRESS_KEY, safety: lessonProgressSafety },
    { key: CREATIVE_PORTFOLIO_KEY, safety: portfolioSafety },
    { key: REPERTOIRE_EXPOSURE_KEY, safety: exposureSafety },
  ];
  const blockedEntry = existingSafetyChecks.find((entry) => !entry.safety.safeToModify);
  if (blockedEntry) {
    reportBlockedWrite(
      blockedEntry.key,
      blockedEntry.safety.blockedReason ?? 'quarantine-failed'
    );
    throw new Error(
      blockedEntry.safety.blockedReason === 'future-schema'
        ? 'Existing data uses a newer schema version and was preserved without overwriting.'
        : 'Existing unreadable stored data could not be preserved in quarantine; existing data was kept intact without overwriting.'
    );
  }
  if (!analysesSafety.safeToModify || !plansSafety.safeToModify) {
    throw new Error(
      'Existing analysis or preparation plan data uses a newer schema version and was preserved without overwriting.'
    );
  }

  const existingSessions = sessionsSafety.items;
  const existingPieces = piecesSafety.items;
  const existingLessons = lessonsSafety.items;
  const existingPrefs = loadPreferences();
  const existingLearning = learningSafety.state;
  const existingLessonProgress = lessonProgressSafety.map;
  const existingPortfolio = portfolioSafety.items;
  const existingExposure = exposureSafety.items;
  const existingAnalyses = analysesSafety.entries;
  const existingPlans = plansSafety.plans;
  const existingOnboarding = hasDismissedOnboarding();

  const mergedSessions = applySessionStorageBounds(
    mode === 'replace' ? incomingSessions : [...incomingSessions, ...existingSessions]
  );
  const mergedPieces = dedupePieces(
    mode === 'replace' ? incomingPieces : [...incomingPieces, ...existingPieces]
  );
  const mergedLessons = normalizeCompletedLessons(
    mode === 'replace' ? incomingLessons : [...existingLessons, ...incomingLessons]
  );
  const mergedPrefs: UserPreferences =
    mode === 'replace'
      ? {
          ...(incomingActivePieceId ? { activePieceId: incomingActivePieceId } : {}),
          ...(incomingTheme ? { theme: incomingTheme } : {}),
        }
      : {
          activePieceId: existingPrefs.activePieceId ?? incomingActivePieceId,
          theme: existingPrefs.theme ?? incomingTheme,
        };

  const mergedLearning =
    mode === 'replace'
      ? {
          ...mergeLearningStates(createEmptyLearningState(), incomingLearning, mergedLessons),
          preferences: incomingLearning.preferences,
        }
      : mergeLearningStates(existingLearning, incomingLearning, mergedLessons);

  const mergedLessonProgress =
    mode === 'replace'
      ? incomingLessonProgress
      : mergeLessonProgressMaps(existingLessonProgress, incomingLessonProgress);

  const mergedPortfolio = dedupeCreativePortfolio(
    mode === 'replace' ? incomingPortfolio : [...incomingPortfolio, ...existingPortfolio]
  );
  const mergedExposure = dedupeRepertoireExposure(
    mode === 'replace' ? incomingExposure : [...incomingExposure, ...existingExposure]
  );

  const mergedAnalysesRaw: Record<string, PersistedCompositionAnalysisEntry> =
    mode === 'replace'
      ? { ...incomingAnalyses }
      : { ...existingAnalyses, ...incomingAnalyses };
  const mergedAnalyses = boundAnalysisEntries(mergedAnalysesRaw);

  const mergedPlansRaw: Record<string, PreparationPlan> =
    mode === 'replace' ? { ...incomingPlans } : { ...existingPlans };
  if (mode === 'merge') {
    for (const [k, incomingPlan] of Object.entries(incomingPlans)) {
      const existingPlan = mergedPlansRaw[k];
      if (
        !existingPlan ||
        Date.parse(incomingPlan.updatedAt) >= Date.parse(existingPlan.updatedAt)
      ) {
        mergedPlansRaw[k] = incomingPlan;
      }
    }
  }
  const mergedPlans = boundPreparationPlans(mergedPlansRaw);

  const mergedOnboardingDismissed =
    mode === 'replace'
      ? Boolean(incomingOnboardingDismissed)
      : existingOnboarding || Boolean(incomingOnboardingDismissed);

  const snapshot: Array<[string, string | null]> = [
    ...MANAGED_STORAGE_KEYS.map((key): [string, string | null] => [key, storage.getItem(key)]),
    [SCHEMA_VERSION_KEY, storage.getItem(SCHEMA_VERSION_KEY)],
  ];

  const hasLearningPayload =
    mode === 'replace'
      ? parsed.learningState !== undefined ||
        mergedLearning.attemptSummaries.length > 0 ||
        Object.keys(mergedLearning.skillEvidence).length > 0
      : parsed.learningState !== undefined ||
        storage.getItem(LEARNING_STATE_KEY) !== null ||
        mergedLearning.attemptSummaries.length > 0 ||
        Object.keys(mergedLearning.skillEvidence).length > 0;

  const hasLessonProgressPayload =
    mode === 'replace'
      ? parsed.lessonProgress !== undefined && Object.keys(mergedLessonProgress).length > 0
      : parsed.lessonProgress !== undefined ||
        storage.getItem(LESSON_PROGRESS_KEY) !== null ||
        Object.keys(mergedLessonProgress).length > 0;

  const hasCreativePortfolioPayload =
    mode === 'replace'
      ? mergedPortfolio.length > 0
      : parsed.creativePortfolio !== undefined ||
        storage.getItem(CREATIVE_PORTFOLIO_KEY) !== null ||
        mergedPortfolio.length > 0;

  const hasRepertoireExposurePayload =
    mode === 'replace'
      ? mergedExposure.length > 0
      : parsed.repertoireExposure !== undefined ||
        storage.getItem(REPERTOIRE_EXPOSURE_KEY) !== null ||
        mergedExposure.length > 0;

  const hasAnalysesPayload = Object.keys(mergedAnalyses).length > 0;
  const hasPlansPayload = Object.keys(mergedPlans).length > 0;

  try {
    storage.setItem(SESSIONS_KEY, JSON.stringify(wrapVersioned(mergedSessions)));
    reportWriteResult(SESSIONS_KEY, true);
    storage.setItem(CUSTOM_PIECES_KEY, JSON.stringify(wrapVersioned(mergedPieces)));
    reportWriteResult(CUSTOM_PIECES_KEY, true);
    storage.setItem(COMPLETED_LESSONS_KEY, JSON.stringify(wrapVersioned(mergedLessons)));
    reportWriteResult(COMPLETED_LESSONS_KEY, true);

    if (hasLearningPayload) {
      storage.setItem(
        LEARNING_STATE_KEY,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, ...mergedLearning })
      );
      reportWriteResult(LEARNING_STATE_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(LEARNING_STATE_KEY);
      reportWriteResult(LEARNING_STATE_KEY, true);
    }

    if (hasLessonProgressPayload) {
      storage.setItem(
        LESSON_PROGRESS_KEY,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, entries: mergedLessonProgress })
      );
      reportWriteResult(LESSON_PROGRESS_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(LESSON_PROGRESS_KEY);
      reportWriteResult(LESSON_PROGRESS_KEY, true);
    }

    if (hasCreativePortfolioPayload) {
      storage.setItem(CREATIVE_PORTFOLIO_KEY, JSON.stringify(wrapVersioned(mergedPortfolio)));
      reportWriteResult(CREATIVE_PORTFOLIO_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(CREATIVE_PORTFOLIO_KEY);
      reportWriteResult(CREATIVE_PORTFOLIO_KEY, true);
    }

    if (hasRepertoireExposurePayload) {
      storage.setItem(REPERTOIRE_EXPOSURE_KEY, JSON.stringify(wrapVersioned(mergedExposure)));
      reportWriteResult(REPERTOIRE_EXPOSURE_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(REPERTOIRE_EXPOSURE_KEY);
      reportWriteResult(REPERTOIRE_EXPOSURE_KEY, true);
    }

    if (hasAnalysesPayload) {
      storage.setItem(
        COMPOSITION_ANALYSIS_KEY,
        JSON.stringify({ schemaVersion: ANALYSIS_SCHEMA_VERSION, entries: mergedAnalyses })
      );
      reportWriteResult(COMPOSITION_ANALYSIS_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(COMPOSITION_ANALYSIS_KEY);
      reportWriteResult(COMPOSITION_ANALYSIS_KEY, true);
    }

    if (hasPlansPayload) {
      storage.setItem(
        PREPARATION_PLAN_KEY,
        JSON.stringify({ schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION, plans: mergedPlans })
      );
      reportWriteResult(PREPARATION_PLAN_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(PREPARATION_PLAN_KEY);
      reportWriteResult(PREPARATION_PLAN_KEY, true);
    }

    if (mergedPrefs.activePieceId) {
      storage.setItem(ACTIVE_PIECE_KEY, mergedPrefs.activePieceId);
    } else if (mode === 'replace') {
      storage.removeItem(ACTIVE_PIECE_KEY);
    }

    if (mergedPrefs.theme) {
      storage.setItem(THEME_KEY, mergedPrefs.theme);
    } else if (mode === 'replace') {
      storage.removeItem(THEME_KEY);
    }

    if (mergedOnboardingDismissed) {
      storage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    } else if (mode === 'replace') {
      storage.removeItem(ONBOARDING_DISMISSED_KEY);
    }

    storage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION));
  } catch (err) {
    for (const [k, prev] of snapshot) {
      try {
        if (prev === null) {
          storage.removeItem(k);
        } else {
          storage.setItem(k, prev);
        }
      } catch {
        // Best-effort rollback
      }
    }
    const reason =
      err instanceof Error && /quota/i.test(err.name + ' ' + err.message)
        ? 'Browser storage quota exceeded; your existing data was preserved.'
        : 'Failed to write backup to local storage; your existing data was preserved.';
    throw new Error(reason, { cause: err });
  }

  return {
    sessions: mergedSessions,
    customPieces: mergedPieces,
    completedLessons: mergedLessons,
    preferences: mergedPrefs,
    learningState: mergedLearning,
    lessonProgress: mergedLessonProgress,
    creativePortfolio: mergedPortfolio,
    repertoireExposure: mergedExposure,
    compositionAnalysisCount: Object.keys(mergedAnalyses).length,
    preparationPlanCount: Object.keys(mergedPlans).length,
    onboardingDismissed: mergedOnboardingDismissed,
    mode,
  };
}
