import {
  ANALYSIS_SCHEMA_VERSION,
  PREPARATION_PLAN_SCHEMA_VERSION,
  type PreparationPlan,
} from '../compositionIntelligence/types';
import type { PersistedCompositionAnalysisEntry } from '../compositionIntelligence/storage/analysisStore';
import {
  PersistedLearningState,
  createEmptyLearningState,
  normalizeLearningState,
} from '../learning/skillTracker';
import type { PersistedLessonProgressMap } from '../learning/curriculumTypes';
import { Piece, PracticeSessionRecord } from '../types/music';
import {
  CURRENT_BACKUP_VERSION,
  MAX_BACKUP_TEXT_LENGTH,
  ThemePreference,
  isRecord,
} from './storageKeys';
import {
  SAMPLE_LIBRARY_SCHEMA_VERSION,
  type SampleLibraryState,
} from '../audio/sampleInstrumentTypes';
import {
  createEmptySampleLibraryState,
  normalizeSampleLibraryState,
} from './sampleLibraryStore';
import {
  normalizeUiAccessibilityPrefs,
  type UiAccessibilityPreferences,
} from './uiPreferencesStore';
import {
  createEmptyTeacherWorkspace,
  TEACHER_WORKSPACE_SCHEMA_VERSION,
  type TeacherWorkspaceState,
} from '../teacher';
import { normalizeTeacherWorkspace } from './teacherWorkspaceStore';
import {
  LIBRARY_METADATA_SCHEMA_VERSION,
  createEmptyLibraryMetadata,
  normalizeLibraryMetadata,
  type LibraryMetadata,
} from './libraryMetadataStore';
import {
  CreativePortfolioArtifact,
  RepertoireExposureRecord,
  normalizeCreativePortfolioArtifact,
  normalizeLessonProgressMap,
  normalizePieceRecord,
  normalizeRepertoireExposureRecord,
  normalizeSessionRecord,
} from './normalizers';
import {
  isValidAnalysisEntry,
  normalizeBackupPlanRecord,
} from './backupCompositionHelpers';

export interface ParsedBackupPayload {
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
  incomingLibraryMetadata: LibraryMetadata;
  hasIncomingLibraryMetadata: boolean;
  incomingSampleLibrary: SampleLibraryState;
  hasIncomingSampleLibrary: boolean;
  incomingUiAccessibility: UiAccessibilityPreferences | null;
  incomingTeacherWorkspace: TeacherWorkspaceState;
  hasIncomingTeacherWorkspace: boolean;
}

export function parseValidatedBackupPayload(jsonText: string): ParsedBackupPayload {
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
    'libraryMetadata' in parsed ||
    'sampleLibrary' in parsed ||
    'uiAccessibility' in parsed ||
    'teacherWorkspace' in parsed ||
    'onboardingDismissed' in parsed;
  if (!hasKnownKey) {
    throw new Error(
      'Invalid Clave backup file: missing sessions, customPieces, completedLessons, or learningState.'
    );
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
        throw new Error(
          `Invalid Clave backup: completed lesson #${i + 1} must be a non-empty string.`
        );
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
        throw new Error(
          'Invalid Clave backup: preference "activePieceId" must be a non-empty string.'
        );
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
      throw new Error(
        'Invalid Clave backup: "compositionAnalyses" must be an object with entries.'
      );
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

  let incomingLibraryMetadata = createEmptyLibraryMetadata();
  const hasIncomingLibraryMetadata = parsed.libraryMetadata !== undefined;
  if (hasIncomingLibraryMetadata) {
    if (!isRecord(parsed.libraryMetadata)) {
      throw new Error('Invalid Clave backup: "libraryMetadata" must be an object.');
    }
    if (
      typeof parsed.libraryMetadata.schemaVersion === 'number' &&
      parsed.libraryMetadata.schemaVersion > LIBRARY_METADATA_SCHEMA_VERSION
    ) {
      throw new Error('Invalid Clave backup: unsupported libraryMetadata schema version.');
    }
    incomingLibraryMetadata = normalizeLibraryMetadata(parsed.libraryMetadata);
  }

  let incomingSampleLibrary = createEmptySampleLibraryState();
  const hasIncomingSampleLibrary = parsed.sampleLibrary !== undefined;
  if (hasIncomingSampleLibrary) {
    if (!isRecord(parsed.sampleLibrary)) {
      throw new Error('Invalid Clave backup: "sampleLibrary" must be an object.');
    }
    if (
      typeof parsed.sampleLibrary.schemaVersion === 'number' &&
      parsed.sampleLibrary.schemaVersion > SAMPLE_LIBRARY_SCHEMA_VERSION
    ) {
      throw new Error('Invalid Clave backup: unsupported sampleLibrary schema version.');
    }
    incomingSampleLibrary = normalizeSampleLibraryState(parsed.sampleLibrary);
  }

  let incomingUiAccessibility: UiAccessibilityPreferences | null = null;
  if (parsed.uiAccessibility !== undefined) {
    if (!isRecord(parsed.uiAccessibility)) {
      throw new Error('Invalid Clave backup: "uiAccessibility" must be an object.');
    }
    incomingUiAccessibility = normalizeUiAccessibilityPrefs(parsed.uiAccessibility);
  }

  let incomingTeacherWorkspace = createEmptyTeacherWorkspace();
  const hasIncomingTeacherWorkspace = parsed.teacherWorkspace !== undefined;
  if (hasIncomingTeacherWorkspace) {
    if (!isRecord(parsed.teacherWorkspace)) {
      throw new Error('Invalid Clave backup: "teacherWorkspace" must be an object.');
    }
    if (
      typeof parsed.teacherWorkspace.schemaVersion === 'number' &&
      parsed.teacherWorkspace.schemaVersion > TEACHER_WORKSPACE_SCHEMA_VERSION
    ) {
      throw new Error('Invalid Clave backup: unsupported teacherWorkspace schema version.');
    }
    incomingTeacherWorkspace = normalizeTeacherWorkspace(parsed.teacherWorkspace);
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
    incomingLibraryMetadata,
    hasIncomingLibraryMetadata,
    incomingSampleLibrary,
    hasIncomingSampleLibrary,
    incomingUiAccessibility,
    incomingTeacherWorkspace,
    hasIncomingTeacherWorkspace,
  };
}
