import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pianoSynth } from '../audio/pianoSynth';
import { getSampleBlob, syncSampleBlobsWithLibrary } from '../audio/sampleBlobStore';
import { BUILTIN_REPERTOIRE } from '../data/repertoire';
import type { PersistedLessonProgressMap } from '../learning/curriculumTypes';
import type { GeneratedExercise } from '../learning/exercise/exerciseTypes';
import type {
  MidiNavigationMapping,
  PracticeKeyboardShortcuts,
  PracticeLayoutMode,
} from '../learning/practiceNavigation';
import { DAY_MS } from '../learning/reviewScheduler';
import type { ExerciseAttemptSummary, PersistedLearningState } from '../learning/skillTracker';
import {
  computeRehearsedPieceIds,
  resolveExcerptExposurePayload,
  resolveImportedActivePieceId,
  resolveImportedThemePreference,
  resolveSessionExposurePayload,
} from '../storage/appStateHelpers';
import { requestPersistentStorage } from '../storage/persistence';
import {
  CreativePortfolioArtifact,
  type ImportBackupMode,
  MANAGED_STORAGE_KEYS,
  RepertoireExposureRecord,
  clearAllSessions,
  deleteCreativePortfolioArtifact,
  deleteCustomPiece,
  importProgressJson,
  loadActivePieceId,
  loadCompletedLessons,
  loadCreativePortfolio,
  loadCustomPieces,
  loadLearningState,
  loadLessonProgress,
  loadPreferences,
  loadRepertoireExposure,
  loadSessions,
  markLessonCompleted,
  recordLearningAttempt,
  recordLessonActivityCompletion,
  recordLessonDrillAccuracy,
  recordLessonKnowledgeCheck,
  recordRepertoireExposure,
  resetLearningProgress,
  saveActivePieceId,
  saveCreativePortfolioArtifact,
  saveCustomPiece,
  saveLearningState,
  saveLessonReflection,
  saveSession,
  saveThemePreference,
} from '../storage/progressStore';
import { loadSampleLibraryState } from '../storage/sampleLibraryStore';
import type { Piece, PracticeSessionRecord } from '../types/music';

export function deleteCustomPieceWithActiveFallback(
  pieceId: string,
  currentActivePieceId: string,
  fallbackPieceId = BUILTIN_REPERTOIRE[0].id
): { customPieces: Piece[]; nextActivePieceId: string | null } {
  const updated = deleteCustomPiece(pieceId);
  if (currentActivePieceId === pieceId && !updated.some((piece) => piece.id === pieceId)) {
    saveActivePieceId(fallbackPieceId);
    return { customPieces: updated, nextActivePieceId: fallbackPieceId };
  }
  return { customPieces: updated, nextActivePieceId: null };
}

export interface LearningPreferencesPatch {
  dailyGoalMinutes?: number;
  hintsEnabledByDefault?: boolean;
  showInstructionalKeyHighlights?: boolean;
  practiceLayoutMode?: PracticeLayoutMode;
  practiceShortcuts?: PracticeKeyboardShortcuts;
  midiNavigationMapping?: MidiNavigationMapping;
  flowCountInMode?: 'off' | '3s' | '1-measure';
  flowStartOnFirstCorrectNote?: boolean;
}

export interface UseAppPersistenceOptions {
  onDismissOnboarding?: () => void;
}

export function useAppPersistence(options: UseAppPersistenceOptions = {}) {
  const onDismissOnboardingRef = useRef(options.onDismissOnboarding);
  onDismissOnboardingRef.current = options.onDismissOnboarding;

  const [sessions, setSessions] = useState<PracticeSessionRecord[]>(() => loadSessions());
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });

  const [customPieces, setCustomPieces] = useState<Piece[]>(() => loadCustomPieces());
  const allPieces = useMemo(() => [...customPieces, ...BUILTIN_REPERTOIRE], [customPieces]);

  const [activePieceId, setActivePieceId] = useState<string>(() => {
    const saved = loadActivePieceId();
    return saved || BUILTIN_REPERTOIRE[0].id;
  });

  const activePiece = useMemo(
    () => allPieces.find((piece) => piece.id === activePieceId) || BUILTIN_REPERTOIRE[0],
    [allPieces, activePieceId]
  );

  const [lessonProgress, setLessonProgress] = useState<PersistedLessonProgressMap>(() =>
    loadLessonProgress()
  );
  const [creativePortfolio, setCreativePortfolio] = useState<CreativePortfolioArtifact[]>(() =>
    loadCreativePortfolio()
  );
  const [repertoireExposure, setRepertoireExposure] = useState<RepertoireExposureRecord[]>(() =>
    loadRepertoireExposure()
  );
  const [learningState, setLearningState] = useState<PersistedLearningState>(() => loadLearningState());
  const learningStateRef = useRef<PersistedLearningState>(learningState);
  learningStateRef.current = learningState;

  const rehearsedPieceIds = useMemo(
    () => computeRehearsedPieceIds(sessions, repertoireExposure),
    [sessions, repertoireExposure]
  );

  const persistenceRequestedRef = useRef(false);
  const ensurePersistentStorageOnce = useCallback(() => {
    if (persistenceRequestedRef.current) return;
    persistenceRequestedRef.current = true;
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Note: last-write-wins still applies when two tabs write within the same tick;
  // a complete fix requires an IndexedDB layer with transactions (out of scope for Phase 12).
  useEffect(() => {
    let timerId: number | null = null;
    const managedKeySet = new Set<string>(MANAGED_STORAGE_KEYS);

    const syncFromStorage = () => {
      setSessions(loadSessions());
      setCustomPieces(loadCustomPieces());
      setCompletedLessons(loadCompletedLessons());
      setLessonProgress(loadLessonProgress());
      setCreativePortfolio(loadCreativePortfolio());
      setRepertoireExposure(loadRepertoireExposure());
      const nextLearning = loadLearningState();
      learningStateRef.current = nextLearning;
      setLearningState(nextLearning);
      const prefs = loadPreferences();
      if (prefs.theme) {
        setTheme(prefs.theme);
      }
      if (prefs.activePieceId) {
        setActivePieceId(prefs.activePieceId);
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && !managedKeySet.has(event.key)) {
        return;
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      timerId = window.setTimeout(() => {
        timerId = null;
        syncFromStorage();
      }, 150);
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveThemePreference(next);
  }, [theme]);

  const selectActivePieceId = useCallback((pieceId: string) => {
    setActivePieceId(pieceId);
    saveActivePieceId(pieceId);
  }, []);

  const handleSessionComplete = useCallback(
    (record: PracticeSessionRecord) => {
      const updated = saveSession(record);
      setSessions(updated);
      const exposurePayload = resolveSessionExposurePayload(record, customPieces);
      if (exposurePayload) {
        const nextExp = recordRepertoireExposure(exposurePayload);
        setRepertoireExposure(nextExp);
      }
      ensurePersistentStorageOnce();
    },
    [customPieces, ensurePersistentStorageOnce]
  );

  const handleAddCustomPiece = useCallback((piece: Piece) => {
    const updated = saveCustomPiece(piece);
    setCustomPieces(updated);
  }, []);

  const handleDeleteCustomPiece = useCallback(
    (pieceId: string) => {
      const { customPieces: updated, nextActivePieceId } = deleteCustomPieceWithActiveFallback(
        pieceId,
        activePieceId
      );
      setCustomPieces(updated);
      if (nextActivePieceId) {
        setActivePieceId(nextActivePieceId);
      }
    },
    [activePieceId]
  );

  const handleImportBackup = useCallback((jsonText: string, mode: ImportBackupMode = 'merge') => {
    const {
      sessions: mergedSessions,
      customPieces: mergedPieces,
      completedLessons: mergedLessons,
      preferences,
      learningState: mergedLearning,
      lessonProgress: mergedLessonProgress,
      creativePortfolio: mergedPortfolio,
      repertoireExposure: mergedExposure,
      onboardingDismissed,
      retainedSampleIds,
    } = importProgressJson(jsonText, { mode });
    setSessions(mergedSessions);
    setCustomPieces(mergedPieces);
    setCompletedLessons(mergedLessons);
    setLessonProgress(mergedLessonProgress);
    setCreativePortfolio(mergedPortfolio);
    setRepertoireExposure(mergedExposure);
    learningStateRef.current = mergedLearning;
    setLearningState(mergedLearning);

    if (mode === 'replace') {
      void syncSampleBlobsWithLibrary(retainedSampleIds).finally(() => {
        pianoSynth.invalidateCustomSampleCache();
        const sampleLib = loadSampleLibraryState();
        const activeInst = sampleLib.activeInstrumentId
          ? sampleLib.instruments.find((i) => i.id === sampleLib.activeInstrumentId) ?? null
          : null;
        pianoSynth.setCustomInstrument(
          activeInst,
          activeInst ? (id) => getSampleBlob(id) : undefined
        );
      });
    }

    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const nextTheme = resolveImportedThemePreference(mode, preferences.theme, prefersDark);
    if (nextTheme) {
      setTheme(nextTheme);
    }

    const nextActivePieceId = resolveImportedActivePieceId(
      mode,
      preferences.activePieceId,
      [...mergedPieces, ...BUILTIN_REPERTOIRE],
      BUILTIN_REPERTOIRE[0].id
    );
    if (nextActivePieceId) {
      setActivePieceId(nextActivePieceId);
    }

    if (onboardingDismissed) {
      onDismissOnboardingRef.current?.();
    }
  }, []);

  const handleCompleteLesson = useCallback(
    (lessonId: string) => {
      const updated = markLessonCompleted(lessonId);
      setCompletedLessons(updated);
      const reloadedLearning = loadLearningState();
      learningStateRef.current = reloadedLearning;
      setLearningState(reloadedLearning);
      ensurePersistentStorageOnce();
    },
    [ensurePersistentStorageOnce]
  );

  const handleKnowledgeCheckPassed = useCallback((lessonId: string, checkId: string) => {
    setLessonProgress(recordLessonKnowledgeCheck(lessonId, checkId));
  }, []);

  const handleActivityCompleted = useCallback(
    (lessonId: string, activityId: string, isCreative?: boolean) => {
      setLessonProgress(recordLessonActivityCompletion(lessonId, activityId, { isCreative }));
    },
    []
  );

  const handleSaveLessonReflection = useCallback(
    (lessonId: string, sectionId: string, text: string) => {
      setLessonProgress(saveLessonReflection(lessonId, sectionId, text));
    },
    []
  );

  const handleLessonDrillAccuracy = useCallback((lessonId: string, accuracyPct: number) => {
    setLessonProgress(recordLessonDrillAccuracy(lessonId, accuracyPct));
  }, []);

  const handleSaveCreativeArtifact = useCallback(
    (artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>) => {
      setCreativePortfolio(saveCreativePortfolioArtifact(artifact));
      ensurePersistentStorageOnce();
    },
    [ensurePersistentStorageOnce]
  );

  const handleDeleteCreativeArtifact = useCallback((id: string) => {
    setCreativePortfolio(deleteCreativePortfolioArtifact(id));
  }, []);

  const handleExcerptExposed = useCallback((exercise: GeneratedExercise) => {
    const exposurePayload = resolveExcerptExposurePayload(exercise);
    if (!exposurePayload) return;
    const nextExp = recordRepertoireExposure(exposurePayload);
    setRepertoireExposure(nextExp);
  }, []);

  const handleLearningAttempt = useCallback(
    (summary: ExerciseAttemptSummary) => {
      const updated = recordLearningAttempt(summary);
      learningStateRef.current = updated;
      setLearningState(updated);
      if (
        summary.stimulusId &&
        (summary.sourceCategory === 'curatedRepertoire' ||
          summary.sourceCategory === 'userImport' ||
          summary.stimulusSourceCategory === 'unfamiliar-repertoire')
      ) {
        const nextExp = recordRepertoireExposure({
          stimulusId: summary.stimulusId,
          excerptFingerprint: summary.fingerprint,
          sourceCategory:
            summary.sourceCategory === 'userImport' ? 'userImport' : 'curatedRepertoire',
          status: summary.isFirstAttempt === false ? 'rehearsed' : 'seen',
          attemptIncrement: 1,
          lastAccuracy: summary.accuracy,
          hintsUsed: summary.usedHint,
        });
        setRepertoireExposure(nextExp);
      }
      ensurePersistentStorageOnce();
    },
    [ensurePersistentStorageOnce]
  );

  const handlePostponeReview = useCallback((skillId: string, days = 1) => {
    const prev = learningStateRef.current;
    const existing = prev.reviewStates[skillId];
    if (!existing) return;
    const next: PersistedLearningState = {
      ...prev,
      reviewStates: {
        ...prev.reviewStates,
        [skillId]: {
          ...existing,
          dueAt: Date.now() + days * DAY_MS,
        },
      },
    };
    learningStateRef.current = next;
    setLearningState(next);
    saveLearningState(next);
  }, []);

  const handleUpdateLearningPrefs = useCallback((prefs: LearningPreferencesPatch) => {
    const prev = learningStateRef.current;
    const next: PersistedLearningState = {
      ...prev,
      preferences: {
        ...prev.preferences,
        ...prefs,
      },
    };
    learningStateRef.current = next;
    setLearningState(next);
    saveLearningState(next);
  }, []);

  const handleResetLearningProgress = useCallback(() => {
    resetLearningProgress();
    const reloaded = loadLearningState();
    learningStateRef.current = reloaded;
    setLearningState(reloaded);
  }, []);

  const handleClearHistory = useCallback(() => {
    const ok = clearAllSessions();
    setSessions(ok ? [] : loadSessions());
  }, []);

  return {
    sessions,
    completedLessons,
    customPieces,
    allPieces,
    activePieceId,
    activePiece,
    lessonProgress,
    creativePortfolio,
    repertoireExposure,
    learningState,
    learningStateRef,
    rehearsedPieceIds,
    theme,
    toggleTheme,
    selectActivePieceId,
    handleSessionComplete,
    handleAddCustomPiece,
    handleDeleteCustomPiece,
    handleImportBackup,
    handleCompleteLesson,
    handleKnowledgeCheckPassed,
    handleActivityCompleted,
    handleSaveLessonReflection,
    handleLessonDrillAccuracy,
    handleSaveCreativeArtifact,
    handleDeleteCreativeArtifact,
    handleExcerptExposed,
    handleLearningAttempt,
    handlePostponeReview,
    handleUpdateLearningPrefs,
    handleResetLearningProgress,
    handleClearHistory,
  };
}
