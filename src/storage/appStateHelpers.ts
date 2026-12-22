import { extractEligibleCustomRepertoireExcerpts } from '../data/unrehearsedSightReadingPool';
import type { GeneratedExercise } from '../learning/exercise/exerciseTypes';
import type { Piece, PracticeSessionRecord } from '../types/music';
import type { AppNavView, AppOnboardingMode } from '../utils/navigationHistory';
import type { ImportBackupMode } from './backup';
import type {
  RepertoireExposureRecord,
  RepertoireExposureSourceCategory,
  RepertoireExposureStatus,
} from './normalizers';

export interface BootNavigationFlagsInput {
  hasStorageApi: boolean;
  completedLessonsCount: number;
  sessionsCount: number;
  onboardingDismissed: boolean;
  firstLessonId: string;
}

export interface BootNavigationFlags {
  isZeroProgressAtBoot: boolean;
  initialView: AppNavView;
  initialLessonId: string | null;
  initialOpenLessonId: string | null;
  initialOnboardingMode: AppOnboardingMode;
}

export interface RepertoireExposureMutationInput {
  stimulusId: string;
  excerptFingerprint?: string;
  sourcePieceId?: string;
  sourceCategory?: RepertoireExposureSourceCategory;
  status: RepertoireExposureStatus;
  timestampMs?: number;
  attemptIncrement?: number;
  lastAccuracy?: number;
  hintsUsed?: boolean;
}

export function resolveBootNavigationFlags(
  input: BootNavigationFlagsInput
): BootNavigationFlags {
  const isZeroProgressAtBoot =
    input.hasStorageApi && input.completedLessonsCount === 0 && input.sessionsCount === 0;
  return {
    isZeroProgressAtBoot,
    initialView: isZeroProgressAtBoot ? 'lessons' : 'practice',
    initialLessonId: isZeroProgressAtBoot ? input.firstLessonId : null,
    initialOpenLessonId: isZeroProgressAtBoot ? input.firstLessonId : null,
    initialOnboardingMode:
      isZeroProgressAtBoot && !input.onboardingDismissed ? 'first-run' : 'none',
  };
}

export function computeRehearsedPieceIds(
  sessions: readonly PracticeSessionRecord[],
  repertoireExposure: readonly RepertoireExposureRecord[]
): string[] {
  const ids = new Set<string>();
  for (const session of sessions) {
    if (session.pieceId) {
      ids.add(session.pieceId);
    }
  }
  for (const exposure of repertoireExposure) {
    if (exposure.status === 'rehearsed') {
      ids.add(exposure.stimulusId);
      if (exposure.sourcePieceId) {
        ids.add(exposure.sourcePieceId);
      }
    }
  }
  return Array.from(ids);
}

export function resolveImportedThemePreference(
  mode: ImportBackupMode,
  importedTheme: 'light' | 'dark' | undefined,
  prefersDark: boolean
): 'light' | 'dark' | null {
  if (importedTheme) {
    return importedTheme;
  }
  if (mode === 'replace') {
    return prefersDark ? 'dark' : 'light';
  }
  return null;
}

export function resolveImportedActivePieceId(
  mode: ImportBackupMode,
  importedPieceId: string | undefined,
  allMergedPieces: readonly Piece[],
  defaultPieceId: string
): string | null {
  if (importedPieceId && allMergedPieces.some((piece) => piece.id === importedPieceId)) {
    return importedPieceId;
  }
  if (mode === 'replace') {
    return defaultPieceId;
  }
  return null;
}

export function resolveSessionExposurePayload(
  record: PracticeSessionRecord,
  customPieces: readonly Piece[]
): RepertoireExposureMutationInput | null {
  if (!record.pieceId) {
    return null;
  }
  const customMatch = customPieces.find((piece) => piece.id === record.pieceId);
  if (customMatch) {
    const extracted = extractEligibleCustomRepertoireExcerpts([customMatch])[0];
    return {
      stimulusId: extracted ? extracted.stimulusId : record.pieceId,
      excerptFingerprint: extracted?.meta.excerptFingerprint,
      sourcePieceId: customMatch.id,
      sourceCategory: 'userImport',
      status: 'rehearsed',
      lastAccuracy: record.accuracyPct / 100,
    };
  }
  return {
    stimulusId: record.pieceId,
    sourcePieceId: record.pieceId,
    sourceCategory:
      record.pieceId.startsWith('sr-pd-') || record.pieceId.startsWith('sr-clave-')
        ? 'curatedRepertoire'
        : 'builtinRepertoire',
    status: 'rehearsed',
    lastAccuracy: record.accuracyPct / 100,
  };
}

export function resolveExcerptExposurePayload(
  exercise: GeneratedExercise
): RepertoireExposureMutationInput | null {
  if (exercise.answerPayload.kind !== 'sight-reading') {
    return null;
  }
  const payload = exercise.answerPayload;
  if (!payload.stimulusId || payload.stimulusSourceCategory !== 'unfamiliar-repertoire') {
    return null;
  }
  const isUser = payload.repertoireSourceMeta?.rightsStatus === 'user-supplied';
  return {
    stimulusId: payload.stimulusId,
    excerptFingerprint: payload.repertoireSourceMeta?.excerptFingerprint,
    sourceCategory: isUser ? 'userImport' : 'curatedRepertoire',
    status: 'seen',
    attemptIncrement: 0,
  };
}
