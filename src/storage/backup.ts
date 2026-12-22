import {
  ANALYSIS_SCHEMA_VERSION,
  PREPARATION_PLAN_SCHEMA_VERSION,
  type PreparationPlan,
} from '../compositionIntelligence/types';
import type { PersistedCompositionAnalysisEntry } from '../compositionIntelligence/storage/analysisStore';
import {
  PersistedLearningState,
  createEmptyLearningState,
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
  LIBRARY_METADATA_KEY,
  MANAGED_STORAGE_KEYS,
  ONBOARDING_DISMISSED_KEY,
  PREPARATION_PLAN_KEY,
  REPERTOIRE_EXPOSURE_KEY,
  SAMPLE_LIBRARY_KEY,
  SCHEMA_VERSION_KEY,
  SESSIONS_KEY,
  TEACHER_WORKSPACE_KEY,
  THEME_KEY,
  UI_ACCESSIBILITY_KEY,
  UserPreferences,
} from './storageKeys';
import { syncSampleBlobsWithLibrary } from '../audio/sampleBlobStore';
import {
  loadSampleLibraryState,
  mergeSampleLibraryStates,
} from './sampleLibraryStore';
import {
  DEFAULT_UI_ACCESSIBILITY_PREFS,
  loadUiAccessibilityPrefs,
} from './uiPreferencesStore';
import {
  loadTeacherWorkspace,
  mergeTeacherWorkspaces,
} from './teacherWorkspaceStore';
import {
  mergeLibraryMetadata,
  readLibraryMetadataWithSafety,
} from './libraryMetadataStore';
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
import {
  boundAnalysisEntries,
  boundPreparationPlans,
  readStoredAnalysesMap,
  readStoredPlansMap,
} from './backupCompositionHelpers';
import { parseValidatedBackupPayload } from './backupValidation';

export function exportProgressJson(): string {
  const preferences = loadPreferences();
  const learningState = loadLearningState();
  const lessonProgress = loadLessonProgress();
  const creativePortfolio = loadCreativePortfolio();
  const repertoireExposure = loadRepertoireExposure();
  const storage = getSafeStorage();
  const { entries: compositionAnalyses } = readStoredAnalysesMap(storage);
  const { plans: preparationPlans } = readStoredPlansMap(storage);
  const { metadata: libraryMetadata } = readLibraryMetadataWithSafety(storage);
  const sampleLibrary = loadSampleLibraryState();
  const uiAccessibility = loadUiAccessibilityPrefs();
  const teacherWorkspace = loadTeacherWorkspace();
  const onboardingDismissed = hasDismissedOnboarding();
  const hasLibraryMeta =
    libraryMetadata.favorites.length > 0 ||
    libraryMetadata.recentPieceIds.length > 0 ||
    Object.keys(libraryMetadata.tagsByPieceId).length > 0 ||
    libraryMetadata.collections.length > 0;
  const hasSampleLibrary =
    sampleLibrary.samples.length > 0 ||
    sampleLibrary.instruments.length > 0 ||
    sampleLibrary.activeInstrumentId !== null;
  const hasTeacherData =
    teacherWorkspace.groups.length > 0 ||
    teacherWorkspace.assignments.length > 0 ||
    teacherWorkspace.comments.length > 0 ||
    teacherWorkspace.students.length > 1 ||
    teacherWorkspace.activeRole !== 'student';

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
      ...(hasLibraryMeta ? { libraryMetadata } : {}),
      ...(hasSampleLibrary ? { sampleLibrary } : {}),
      uiAccessibility,
      ...(hasTeacherData ? { teacherWorkspace } : {}),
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
  retainedSampleIds: string[];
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
    incomingLibraryMetadata,
    hasIncomingLibraryMetadata,
    incomingSampleLibrary,
    hasIncomingSampleLibrary,
    incomingUiAccessibility,
    incomingTeacherWorkspace,
    hasIncomingTeacherWorkspace,
  } = parseValidatedBackupPayload(jsonText);

  const storage = getSafeStorage();
  if (!storage) {
    throw new Error(
      'Local storage is unavailable in this browser context; backup could not be saved.'
    );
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
  const libraryMetaSafety = readLibraryMetadataWithSafety(storage);
  const existingSampleLibrary = loadSampleLibraryState();
  const existingUiAccessibility = loadUiAccessibilityPrefs();
  const existingTeacherWorkspace = loadTeacherWorkspace();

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
  if (
    !analysesSafety.safeToModify ||
    !plansSafety.safeToModify ||
    !libraryMetaSafety.safeToModify
  ) {
    throw new Error(
      'Existing analysis, preparation plan, or library metadata uses a newer schema version and was preserved without overwriting.'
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

  const mergedLibraryMetadata =
    mode === 'replace'
      ? incomingLibraryMetadata
      : mergeLibraryMetadata(libraryMetaSafety.metadata, incomingLibraryMetadata);

  const mergedSampleLibrary =
    mode === 'replace'
      ? incomingSampleLibrary
      : mergeSampleLibraryStates(existingSampleLibrary, incomingSampleLibrary);

  const mergedUiAccessibility =
    mode === 'replace'
      ? incomingUiAccessibility ?? { ...DEFAULT_UI_ACCESSIBILITY_PREFS }
      : incomingUiAccessibility ?? existingUiAccessibility;

  const mergedTeacherWorkspace =
    mode === 'replace'
      ? incomingTeacherWorkspace
      : hasIncomingTeacherWorkspace
        ? mergeTeacherWorkspaces(existingTeacherWorkspace, incomingTeacherWorkspace)
        : existingTeacherWorkspace;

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

    const hasLibraryMetaPayload =
      hasIncomingLibraryMetadata ||
      mergedLibraryMetadata.favorites.length > 0 ||
      mergedLibraryMetadata.recentPieceIds.length > 0 ||
      Object.keys(mergedLibraryMetadata.tagsByPieceId).length > 0 ||
      mergedLibraryMetadata.collections.length > 0;
    if (hasLibraryMetaPayload) {
      storage.setItem(LIBRARY_METADATA_KEY, JSON.stringify(mergedLibraryMetadata));
      reportWriteResult(LIBRARY_METADATA_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(LIBRARY_METADATA_KEY);
      reportWriteResult(LIBRARY_METADATA_KEY, true);
    }

    const hasSampleLibraryPayload =
      hasIncomingSampleLibrary ||
      mergedSampleLibrary.samples.length > 0 ||
      mergedSampleLibrary.instruments.length > 0 ||
      mergedSampleLibrary.activeInstrumentId !== null;
    if (hasSampleLibraryPayload) {
      storage.setItem(SAMPLE_LIBRARY_KEY, JSON.stringify(mergedSampleLibrary));
      reportWriteResult(SAMPLE_LIBRARY_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(SAMPLE_LIBRARY_KEY);
      reportWriteResult(SAMPLE_LIBRARY_KEY, true);
    }

    if (incomingUiAccessibility !== null || mode === 'merge') {
      if (incomingUiAccessibility !== null || storage.getItem(UI_ACCESSIBILITY_KEY) !== null) {
        storage.setItem(UI_ACCESSIBILITY_KEY, JSON.stringify(mergedUiAccessibility));
        reportWriteResult(UI_ACCESSIBILITY_KEY, true);
      }
    } else if (mode === 'replace') {
      storage.removeItem(UI_ACCESSIBILITY_KEY);
      reportWriteResult(UI_ACCESSIBILITY_KEY, true);
    }

    const hasTeacherPayload =
      hasIncomingTeacherWorkspace ||
      mergedTeacherWorkspace.groups.length > 0 ||
      mergedTeacherWorkspace.assignments.length > 0 ||
      mergedTeacherWorkspace.comments.length > 0 ||
      mergedTeacherWorkspace.students.length > 1 ||
      mergedTeacherWorkspace.activeRole !== 'student';
    if (hasTeacherPayload) {
      storage.setItem(TEACHER_WORKSPACE_KEY, JSON.stringify(mergedTeacherWorkspace));
      reportWriteResult(TEACHER_WORKSPACE_KEY, true);
    } else if (mode === 'replace') {
      storage.removeItem(TEACHER_WORKSPACE_KEY);
      reportWriteResult(TEACHER_WORKSPACE_KEY, true);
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
    retainedSampleIds: mergedSampleLibrary.samples.map((s) => s.id),
    mode,
  };
}

export async function importProgressBackupAndSyncBlobs(
  jsonText: string,
  options: ImportProgressOptions = {}
): Promise<ImportProgressResult> {
  const result = importProgressJson(jsonText, options);
  if (result.mode === 'replace') {
    await syncSampleBlobsWithLibrary(result.retainedSampleIds);
  }
  return result;
}
