import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  GraduationCap,
  HelpCircle,
  Layers,
  Moon,
  Music,
  Sun,
} from 'lucide-react';
import { BUILTIN_REPERTOIRE } from './data/repertoire';
import { extractEligibleCustomRepertoireExcerpts } from './data/unrehearsedSightReadingPool';
import { GeneratedExercise } from './learning/exercise/exerciseTypes';
import { Piece, PracticeSessionRecord } from './types/music';
import { pianoSynth } from './audio/pianoSynth';
import { addActiveNote, clearActiveNotes, removeActiveNote } from './midi/activeNotesStore';
import { midiFromKeyboardEvent } from './utils/musicTheory';
import { useWebMidi } from './midi/useWebMidi';
import {
  type SustainChangeEvent,
  getNormalizedInputTimestampMs,
} from './midi/midiEventNormalizer';
import './learning/exercise/generators';
import { DAY_MS } from './learning/reviewScheduler';
import {
  ActiveNoteInputHandler,
  ActiveSustainInputHandler,
  NoteInputDispatchOptions,
  NoteInputSource,
  createActiveNoteInputRegistry,
  createActiveSustainInputRegistry,
} from './learning/activeNoteInput';
import { ExerciseAttemptSummary, PersistedLearningState } from './learning/skillTracker';
import { PersistedLessonProgressMap } from './learning/curriculumTypes';
import {
  CreativePortfolioArtifact,
  type ImportBackupMode,
  MANAGED_STORAGE_KEYS,
  RepertoireExposureRecord,
  clearAllSessions,
  deleteCreativePortfolioArtifact,
  deleteCustomPiece,
  hasDismissedOnboarding,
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
  markOnboardingDismissed,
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
} from './storage/progressStore';
import { requestPersistentStorage } from './storage/persistence';
import { AdaptivePracticeView } from './components/AdaptivePracticeView';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { PracticeLoopRequest } from './hooks/usePracticeSession';
import { HelpGuidePanel } from './components/HelpGuidePanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingFlow } from './components/OnboardingFlow';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StorageStatusBanner } from './components/StorageStatusBanner';
import {
  type AppNavView,
  type AppOnboardingMode,
  CLAVE_NAV_STATE_KEY,
  type NavigationLayerState,
  computeNavigationDepth,
  isClaveHistoryState,
  resolveBackStep,
} from './utils/navigationHistory';

import { loadWithChunkRetry } from './utils/lazyWithChunkRetry';

type LazyComponentConstraint =
  Parameters<typeof lazy>[0] extends () => Promise<{ default: infer C }> ? C : never;

function lazyWithChunkRetry<T extends LazyComponentConstraint>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(() => loadWithChunkRetry(importer));
}

const LessonsView = lazyWithChunkRetry(() =>
  import('./components/LessonsView').then((m) => ({ default: m.LessonsView }))
);
const ReviewQueueView = lazyWithChunkRetry(() =>
  import('./components/ReviewQueueView').then((m) => ({ default: m.ReviewQueueView }))
);
const SkillMapView = lazyWithChunkRetry(() =>
  import('./components/SkillMapView').then((m) => ({ default: m.SkillMapView }))
);
const RepertoireLibrary = lazyWithChunkRetry(() =>
  import('./components/RepertoireLibrary').then((m) => ({ default: m.RepertoireLibrary }))
);
const MetricsDashboard = lazyWithChunkRetry(() =>
  import('./components/MetricsDashboard').then((m) => ({ default: m.MetricsDashboard }))
);
const MidiSetupPanel = lazyWithChunkRetry(() =>
  import('./components/MidiSetupPanel').then((m) => ({ default: m.MidiSetupPanel }))
);

type AppView = AppNavView;

const VIEW_LABELS: Readonly<Record<AppView, string>> = {
  practice: 'Practice',
  lessons: 'Academy',
  review: 'Review',
  skills: 'Skills',
  library: 'Library',
  metrics: 'Metrics',
  midi: 'MIDI Setup',
};

const FIRST_LESSON_ID = 'lesson-middle-c';

export default function App() {
  const [sessions, setSessions] = useState<PracticeSessionRecord[]>(() => loadSessions());
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const hasStorageApi = typeof globalThis !== 'undefined' && 'localStorage' in globalThis;
  const isZeroProgressAtBoot =
    hasStorageApi && completedLessons.length === 0 && sessions.length === 0;

  const [view, setView] = useState<AppView>(() => (isZeroProgressAtBoot ? 'lessons' : 'practice'));
  const [viewStack, setViewStack] = useState<AppView[]>([]);
  const [practiceModeTab, setPracticeModeTab] = useState<'adaptive' | 'repertoire'>('adaptive');
  const [preferredSkillId, setPreferredSkillId] = useState<string | null>(null);
  const [practiceLoopRequest, setPracticeLoopRequest] = useState<PracticeLoopRequest | null>(null);
  const [initialLessonId, setInitialLessonId] = useState<string | null>(() =>
    isZeroProgressAtBoot ? FIRST_LESSON_ID : null
  );
  const [openLessonId, setOpenLessonId] = useState<string | null>(() =>
    isZeroProgressAtBoot ? FIRST_LESSON_ID : null
  );
  const [closeLessonSignal, setCloseLessonSignal] = useState<number>(0);
  const [onboardingMode, setOnboardingMode] = useState<AppOnboardingMode>(() =>
    isZeroProgressAtBoot && !hasDismissedOnboarding() ? 'first-run' : 'none'
  );
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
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
    () => allPieces.find((p) => p.id === activePieceId) || BUILTIN_REPERTOIRE[0],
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

  const rehearsedPieceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of sessions) {
      if (s.pieceId) ids.add(s.pieceId);
    }
    for (const r of repertoireExposure) {
      if (r.status === 'rehearsed') {
        ids.add(r.stimulusId);
        if (r.sourcePieceId) ids.add(r.sourcePieceId);
      }
    }
    return Array.from(ids);
  }, [sessions, repertoireExposure]);

  const [sustainActive, setSustainActive] = useState<boolean>(false);
  const [sustainThreshold, setSustainThreshold] = useState<number>(64);
  const [sustainConsumerActive, setSustainConsumerActive] = useState<boolean>(false);
  const [sustainDeliveryStats, setSustainDeliveryStats] = useState<{
    deliveredCount: number;
    lastDeliveredAtMs: number | null;
    lastDeliveredSource: string | null;
  }>({
    deliveredCount: 0,
    lastDeliveredAtMs: null,
    lastDeliveredSource: null,
  });

  const mainRef = useRef<HTMLElement | null>(null);
  const isInitialViewRenderRef = useRef(true);
  const persistenceRequestedRef = useRef(false);

  const ensurePersistentStorageOnce = useCallback(() => {
    if (persistenceRequestedRef.current) return;
    persistenceRequestedRef.current = true;
    void requestPersistentStorage();
  }, []);

  const noteInputRegistryRef = useRef(createActiveNoteInputRegistry());
  const sustainInputRegistryRef = useRef(createActiveSustainInputRegistry());
  const registerPracticeNoteHandler = useCallback(
    (fn: ActiveNoteInputHandler) => {
      noteInputRegistryRef.current.registerPracticeFallback(fn);
    },
    []
  );
  const registerActiveNoteInput = useCallback(
    (handler: ActiveNoteInputHandler) => noteInputRegistryRef.current.registerActiveInput(handler),
    []
  );
  const registerSustainConsumer = useCallback(
    (handler: ActiveSustainInputHandler) => sustainInputRegistryRef.current.registerSustainConsumer(handler),
    []
  );

  useEffect(() => {
    return sustainInputRegistryRef.current.subscribeConsumerChange((active) => {
      setSustainConsumerActive(active);
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (isInitialViewRenderRef.current) {
      isInitialViewRenderRef.current = false;
      if (onboardingMode !== 'none') {
        document.title = 'Welcome — Clave';
      } else {
        document.title = `${VIEW_LABELS[view]} — Clave`;
      }
      return;
    }
    document.title =
      onboardingMode !== 'none' ? 'Welcome — Clave' : `${VIEW_LABELS[view]} — Clave`;
    mainRef.current?.focus();
    clearActiveNotes();
  }, [view, onboardingMode]);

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

  const handleNoteOn = useCallback(
    (
      midi: number,
      velocity = 90,
      source: NoteInputSource = 'midi',
      options?: NoteInputDispatchOptions
    ) => {
      pianoSynth.noteOn(midi, velocity);
      addActiveNote(midi);
      if (options?.dispatchToActiveConsumer !== false) {
        noteInputRegistryRef.current.dispatch(midi, velocity, source, options?.eventTimeMs);
      }
    },
    []
  );

  const handleNoteOff = useCallback((midi: number) => {
    pianoSynth.noteOff(midi);
    removeActiveNote(midi);
  }, []);

  useEffect(() => {
    return () => {
      clearActiveNotes();
    };
  }, []);

  const handleSustainChange = useCallback(
    (active: boolean, event?: SustainChangeEvent) => {
      setSustainActive(active);
      pianoSynth.setSustain(active);
      const normalizedEvent: SustainChangeEvent = event ?? {
        eventType: 'sustain-change',
        active,
        state: active ? 'down' : 'up',
        value: active ? 127 : 0,
        threshold: sustainThreshold,
        channel: 0,
        deviceId: 'ui-button',
        timestampMs: getNormalizedInputTimestampMs(),
        source: 'ui-button',
      };
      const delivered = sustainInputRegistryRef.current.dispatch(normalizedEvent);
      if (delivered) {
        setSustainDeliveryStats((prev) => ({
          deliveredCount: prev.deliveredCount + 1,
          lastDeliveredAtMs: normalizedEvent.timestampMs,
          lastDeliveredSource: normalizedEvent.source,
        }));
      }
    },
    [sustainThreshold]
  );

  const midi = useWebMidi({
    onNoteOn: (m, v, eventTimeMs) => handleNoteOn(m, v, 'midi', { eventTimeMs }),
    onNoteOff: handleNoteOff,
    onSustainChange: handleSustainChange,
    sustainThreshold,
  });

  const handleChangeSustainThreshold = useCallback(
    (nextThreshold: number) => {
      setSustainThreshold(nextThreshold);
      midi.setSustainThreshold(nextThreshold);
    },
    [midi]
  );

  // Layout-independent QWERTY desktop keyboard listener (active when not typing or actuating interactive controls)
  useEffect(() => {
    const activeCodeToMidi = new Map<string, number>();
    let spaceHeld = false;

    const buildSpaceSustainEvent = (active: boolean, timeStamp?: number): SustainChangeEvent => ({
      eventType: 'sustain-change',
      active,
      state: active ? 'down' : 'up',
      value: active ? 127 : 0,
      threshold: sustainThreshold,
      channel: 0,
      deviceId: 'qwerty-space',
      timestampMs: getNormalizedInputTimestampMs(timeStamp),
      source: 'keyboard-space',
    });

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (
        e.code === 'Space' &&
        (view === 'lessons' ||
          (view === 'practice' && practiceModeTab === 'repertoire') ||
          sustainInputRegistryRef.current.hasActiveConsumer())
      ) {
        if (
          target &&
          typeof target.closest === 'function' &&
          target.closest('button, a, [role=button], summary, [role=tab]')
        ) {
          return;
        }
        e.preventDefault();
        if (!spaceHeld) {
          spaceHeld = true;
          handleSustainChange(true, buildSpaceSustainEvent(true, e.timeStamp));
        }
        return;
      }

      const mappedMidi = midiFromKeyboardEvent(e);
      if (mappedMidi !== undefined && !e.repeat && !activeCodeToMidi.has(e.code)) {
        activeCodeToMidi.set(e.code, mappedMidi);
        handleNoteOn(mappedMidi, 88, 'qwerty', { eventTimeMs: e.timeStamp });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (spaceHeld) {
          spaceHeld = false;
          handleSustainChange(false, buildSpaceSustainEvent(false, e.timeStamp));
        }
        return;
      }
      const mappedMidi = activeCodeToMidi.get(e.code);
      if (mappedMidi !== undefined) {
        activeCodeToMidi.delete(e.code);
        handleNoteOff(mappedMidi);
      }
    };

    const releaseAllQwerty = () => {
      if (spaceHeld) {
        spaceHeld = false;
        handleSustainChange(false, buildSpaceSustainEvent(false));
      }
      for (const mappedMidi of activeCodeToMidi.values()) {
        handleNoteOff(mappedMidi);
      }
      activeCodeToMidi.clear();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAllQwerty();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAllQwerty);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAllQwerty);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [view, practiceModeTab, handleNoteOn, handleNoteOff, handleSustainChange, sustainThreshold]);

  // Preload piano sample bytes immediately and unlock AudioContext on earliest user gesture
  useEffect(() => {
    pianoSynth.preloadSampleBytes();
    const warmUp = () => {
      pianoSynth.unlock();
    };
    window.addEventListener('pointerdown', warmUp, { once: true, capture: true, passive: true });
    window.addEventListener('keydown', warmUp, { once: true, capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', warmUp, { capture: true });
      window.removeEventListener('keydown', warmUp, { capture: true });
    };
  }, []);

  const handleSelectPiece = (piece: Piece) => {
    setPracticeLoopRequest(null);
    setActivePieceId(piece.id);
    saveActivePieceId(piece.id);
    setPracticeModeTab('repertoire');
    setView('practice');
  };

  const handleSessionComplete = useCallback(
    (record: PracticeSessionRecord) => {
      const updated = saveSession(record);
      setSessions(updated);
      if (record.pieceId) {
        const customMatch = customPieces.find((p) => p.id === record.pieceId);
        if (customMatch) {
          const extracted = extractEligibleCustomRepertoireExcerpts([customMatch])[0];
          const nextExp = recordRepertoireExposure({
            stimulusId: extracted ? extracted.stimulusId : record.pieceId,
            excerptFingerprint: extracted?.meta.excerptFingerprint,
            sourcePieceId: customMatch.id,
            sourceCategory: 'userImport',
            status: 'rehearsed',
            lastAccuracy: record.accuracyPct / 100,
          });
          setRepertoireExposure(nextExp);
        } else {
          const nextExp = recordRepertoireExposure({
            stimulusId: record.pieceId,
            sourcePieceId: record.pieceId,
            sourceCategory:
              record.pieceId.startsWith('sr-pd-') || record.pieceId.startsWith('sr-clave-')
                ? 'curatedRepertoire'
                : 'builtinRepertoire',
            status: 'rehearsed',
            lastAccuracy: record.accuracyPct / 100,
          });
          setRepertoireExposure(nextExp);
        }
      }
      ensurePersistentStorageOnce();
    },
    [customPieces, ensurePersistentStorageOnce]
  );

  const handleAddCustomPiece = (piece: Piece) => {
    const updated = saveCustomPiece(piece);
    setCustomPieces(updated);
  };

  const handleDeleteCustomPiece = (pieceId: string) => {
    const updated = deleteCustomPiece(pieceId);
    setCustomPieces(updated);
    if (activePieceId === pieceId && !updated.some((p) => p.id === pieceId)) {
      setActivePieceId(BUILTIN_REPERTOIRE[0].id);
    }
  };

  const handleImportBackup = (jsonText: string, mode: ImportBackupMode = 'merge') => {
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
    } = importProgressJson(jsonText, { mode });
    setSessions(mergedSessions);
    setCustomPieces(mergedPieces);
    setCompletedLessons(mergedLessons);
    setLessonProgress(mergedLessonProgress);
    setCreativePortfolio(mergedPortfolio);
    setRepertoireExposure(mergedExposure);
    learningStateRef.current = mergedLearning;
    setLearningState(mergedLearning);
    if (preferences.theme) {
      setTheme(preferences.theme);
    } else if (mode === 'replace') {
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      setTheme(prefersDark ? 'dark' : 'light');
    }
    if (
      preferences.activePieceId &&
      [...mergedPieces, ...BUILTIN_REPERTOIRE].some((p) => p.id === preferences.activePieceId)
    ) {
      setActivePieceId(preferences.activePieceId);
    } else if (mode === 'replace') {
      setActivePieceId(BUILTIN_REPERTOIRE[0].id);
    }
    if (onboardingDismissed) {
      setOnboardingMode('none');
    }
  };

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

  const handleExcerptExposed = useCallback(
    (exercise: GeneratedExercise) => {
      if (exercise.answerPayload.kind !== 'sight-reading') return;
      const payload = exercise.answerPayload;
      if (!payload.stimulusId || payload.stimulusSourceCategory !== 'unfamiliar-repertoire') return;
      const isUser = payload.repertoireSourceMeta?.rightsStatus === 'user-supplied';
      const nextExp = recordRepertoireExposure({
        stimulusId: payload.stimulusId,
        excerptFingerprint: payload.repertoireSourceMeta?.excerptFingerprint,
        sourceCategory: isUser ? 'userImport' : 'curatedRepertoire',
        status: 'seen',
        attemptIncrement: 0,
      });
      setRepertoireExposure(nextExp);
    },
    []
  );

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

  const handleUpdateLearningPrefs = useCallback(
    (prefs: {
      dailyGoalMinutes?: number;
      hintsEnabledByDefault?: boolean;
      showInstructionalKeyHighlights?: boolean;
    }) => {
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
    },
    []
  );

  const handleResetLearningProgress = useCallback(() => {
    resetLearningProgress();
    const reloaded = loadLearningState();
    learningStateRef.current = reloaded;
    setLearningState(reloaded);
  }, []);

  const viewRef = useRef<AppView>(view);
  viewRef.current = view;

  const navLayerRef = useRef<NavigationLayerState>({
    view,
    openLessonId,
    helpOpen,
    onboardingMode,
    viewStack,
  });
  navLayerRef.current = {
    view,
    openLessonId,
    helpOpen,
    onboardingMode,
    viewStack,
  };

  const historyInitializedRef = useRef(false);
  const browserDepthRef = useRef(0);
  const ignorePopCountRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.history === 'undefined') {
      return;
    }
    const targetDepth = computeNavigationDepth({
      view,
      openLessonId,
      helpOpen,
      onboardingMode,
      viewStack,
    });

    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      window.history.replaceState({ [CLAVE_NAV_STATE_KEY]: true, depth: 0 }, '');
      for (let d = 1; d <= targetDepth; d += 1) {
        window.history.pushState({ [CLAVE_NAV_STATE_KEY]: true, depth: d }, '');
      }
      browserDepthRef.current = targetDepth;
      return;
    }

    const prevDepth = browserDepthRef.current;
    if (targetDepth > prevDepth) {
      for (let d = prevDepth + 1; d <= targetDepth; d += 1) {
        window.history.pushState({ [CLAVE_NAV_STATE_KEY]: true, depth: d }, '');
      }
      browserDepthRef.current = targetDepth;
    } else if (targetDepth < prevDepth) {
      const delta = prevDepth - targetDepth;
      ignorePopCountRef.current += 1;
      browserDepthRef.current = targetDepth;
      window.history.go(-delta);
    }
  }, [view, openLessonId, helpOpen, onboardingMode, viewStack]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = (event: PopStateEvent) => {
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }

      const nextDepth = isClaveHistoryState(event.state)
        ? event.state.depth
        : Math.max(0, browserDepthRef.current - 1);
      browserDepthRef.current = nextDepth;

      const current = navLayerRef.current;
      const resolution = resolveBackStep(current);
      switch (resolution.action) {
        case 'close-onboarding':
          if (current.onboardingMode === 'first-run') {
            markOnboardingDismissed();
          }
          setOnboardingMode('none');
          break;
        case 'close-help':
          setHelpOpen(false);
          break;
        case 'close-lesson':
          setOpenLessonId(null);
          setInitialLessonId(null);
          setCloseLessonSignal((n) => n + 1);
          break;
        case 'pop-view':
          setViewStack(resolution.remainingStack);
          viewRef.current = resolution.nextView;
          setView(resolution.nextView);
          if (resolution.nextView !== 'lessons') {
            setOpenLessonId(null);
            setInitialLessonId(null);
          }
          break;
        case 'exit':
          break;
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToView = useCallback((nextView: AppView) => {
    const prev = viewRef.current;
    if (prev !== nextView) {
      setViewStack((stack) => [...stack, prev]);
      viewRef.current = nextView;
      setView(nextView);
    }
    if (nextView !== 'lessons') {
      setInitialLessonId(null);
      setOpenLessonId(null);
    }
  }, []);

  const handleClearInitialLesson = useCallback(() => {
    setInitialLessonId(null);
  }, []);

  const handlePracticeSkill = useCallback(
    (skillId: string) => {
      setPreferredSkillId(skillId);
      setPracticeModeTab('adaptive');
      navigateToView('practice');
    },
    [navigateToView]
  );

  const handleOpenLesson = useCallback(
    (lessonId: string) => {
      setInitialLessonId(lessonId);
      setOpenLessonId(lessonId);
      navigateToView('lessons');
    },
    [navigateToView]
  );

  const handleOpenPieceById = useCallback(
    (pieceId: string) => {
      const found = allPieces.find((p) => p.id === pieceId);
      if (found) {
        setPracticeLoopRequest(null);
        setActivePieceId(found.id);
        saveActivePieceId(found.id);
        setPracticeModeTab('repertoire');
        navigateToView('practice');
      }
    },
    [allPieces, navigateToView]
  );

  const handlePracticePassage = useCallback(
    (piece: Piece, startMeasure: number, endMeasure: number) => {
      setActivePieceId(piece.id);
      saveActivePieceId(piece.id);
      setPracticeLoopRequest({
        pieceId: piece.id,
        startMeasure,
        endMeasure,
        requestKey: Date.now(),
      });
      setPracticeModeTab('repertoire');
      navigateToView('practice');
    },
    [navigateToView]
  );

  const handleClearHistory = () => {
    const ok = clearAllSessions();
    setSessions(ok ? [] : loadSessions());
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'practice', label: 'Practice' },
    { id: 'lessons', label: 'Academy' },
    { id: 'review', label: 'Review' },
    { id: 'skills', label: 'Skills' },
    { id: 'library', label: 'Library' },
  ];

  const midiCtaLabel =
    midi.status === 'connected'
      ? `MIDI (${midi.devices.length})`
      : 'Connect MIDI';

  const handleOnboardingStartLesson1 = useCallback(() => {
    markOnboardingDismissed();
    setOnboardingMode('none');
    setHelpOpen(false);
    setInitialLessonId(FIRST_LESSON_ID);
    setOpenLessonId(FIRST_LESSON_ID);
    navigateToView('lessons');
  }, [navigateToView]);

  const handleOnboardingSkip = useCallback(() => {
    markOnboardingDismissed();
    const wasReopened = onboardingMode === 'reopened';
    setOnboardingMode('none');
    if (!wasReopened && isZeroProgressAtBoot) {
      setInitialLessonId(FIRST_LESSON_ID);
      setOpenLessonId(FIRST_LESSON_ID);
      navigateToView('lessons');
    }
  }, [onboardingMode, isZeroProgressAtBoot, navigateToView]);

  const viewFallback = (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-8 text-center text-sm text-slate-500 dark:text-slate-400"
    >
      Loading…
    </div>
  );

  if (onboardingMode !== 'none') {
    return (
      <OnboardingFlow
        onStartLesson1={handleOnboardingStartLesson1}
        onSkip={handleOnboardingSkip}
        skipLabel={onboardingMode === 'reopened' ? 'Close' : 'Skip intro'}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#111827] dark:bg-[#0B0E14] dark:text-[#F3F4F6] transition-colors">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white dark:focus:bg-[#131822] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 dark:focus:text-slate-100 focus:shadow-md focus:ring-2 focus:ring-blue-500"
      >
        Skip to content
      </a>

      {/* Top Bar: Strict 3-Zone Contract on Desktop, Compact App Bar on Mobile */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E4E7EC] dark:border-[#222938] bg-white/90 dark:bg-[#0B0E14]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateToView('practice')}
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            Clave
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateToView(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded ${
                    active
                      ? 'border-blue-600 dark:border-blue-400 text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                if (midi.status !== 'connected') {
                  void midi.connectMidi();
                }
                navigateToView('midi');
              }}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                midi.status === 'connected'
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
              }`}
            >
              {midiCtaLabel}
            </button>
          </div>
        </div>
      </header>

      <StorageStatusBanner onOpenMetrics={() => navigateToView('metrics')} />

      {/* Secondary Utility Bar (Theme Toggle + PWA Install + Active MIDI Device Readout) */}
      <div className="border-b border-[#E4E7EC]/70 dark:border-[#222938]/70 bg-[#F8F9FA] dark:bg-[#0B0E14]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2 flex items-center justify-between gap-4 text-xs">
          <div className="text-slate-500 dark:text-slate-400 truncate">
            {midi.status === 'connected' && midi.devices[0]
              ? `USB MIDI: ${midi.devices[0].name}`
              : 'Touch, QWERTY, or USB MIDI ready'}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-expanded={helpOpen}
              aria-controls="clave-help-panel"
              aria-label="Help & controls guide"
              onClick={() => setHelpOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                helpOpen
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Help</span>
            </button>
            <button
              type="button"
              aria-current={view === 'metrics' ? 'page' : undefined}
              onClick={() => navigateToView('metrics')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                view === 'metrics'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Metrics</span>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <HelpGuidePanel
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onReopenOnboarding={() => setOnboardingMode('reopened')}
      />

      {/* Main Content Container */}
      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-5 sm:py-6 pb-24 md:pb-8 focus:outline-none"
      >
        <ErrorBoundary label={VIEW_LABELS[view]} resetKey={view}>
          <Suspense fallback={viewFallback}>
            {view === 'practice' && (
              <AdaptivePracticeView
                learningState={learningState}
                completedLessonIds={completedLessons}
                activePiece={activePiece}
                customPieces={customPieces}
                repertoireExposure={repertoireExposure}
                rehearsedPieceIds={rehearsedPieceIds}
                onExcerptExposed={handleExcerptExposed}
                practiceModeTab={practiceModeTab}
                onChangePracticeModeTab={setPracticeModeTab}
                preferredSkillId={preferredSkillId}
                onClearPreferredSkill={() => setPreferredSkillId(null)}
                initialLoopRequest={practiceLoopRequest}
                onPracticeSkill={handlePracticeSkill}
                sustainActive={sustainActive}
                onSustainToggle={handleSustainChange}
                registerSustainConsumer={registerSustainConsumer}
                onReleaseSessionPedalAndNotes={midi.releaseSessionInput}
                midiDeviceConnected={midi.devices.length > 0}
                onTriggerNoteOn={handleNoteOn}
                onTriggerNoteOff={handleNoteOff}
                registerPracticeNoteHandler={registerPracticeNoteHandler}
                onAttemptRecorded={handleLearningAttempt}
                onSessionComplete={handleSessionComplete}
                onOpenLibrary={() => navigateToView('library')}
                onUpdatePreferences={handleUpdateLearningPrefs}
                onOpenLesson={handleOpenLesson}
                onOpenAcademy={() => navigateToView('lessons')}
                onOpenReview={() => navigateToView('review')}
                onSaveCreativeArtifact={handleSaveCreativeArtifact}
              />
            )}

            {view === 'lessons' && (
              <LessonsView
                completedLessonIds={completedLessons}
                lessonProgress={lessonProgress}
                learningState={learningState}
                onUpdatePreferences={handleUpdateLearningPrefs}
                initialLessonId={initialLessonId}
                onClearInitialLesson={handleClearInitialLesson}
                onActiveLessonChange={setOpenLessonId}
                closeLessonSignal={closeLessonSignal}
                onPracticeSkill={handlePracticeSkill}
                sustainActive={sustainActive}
                onSustainToggle={handleSustainChange}
                onTriggerNoteOn={handleNoteOn}
                onTriggerNoteOff={handleNoteOff}
                registerPracticeNoteHandler={registerPracticeNoteHandler}
                registerActiveNoteInput={registerActiveNoteInput}
                onSessionComplete={handleSessionComplete}
                onCompleteLesson={handleCompleteLesson}
                onKnowledgeCheckPassed={handleKnowledgeCheckPassed}
                onActivityCompleted={handleActivityCompleted}
                onSaveReflection={handleSaveLessonReflection}
                onDrillAccuracyRecorded={handleLessonDrillAccuracy}
                onOpenLesson={handleOpenLesson}
                onOpenPieceInStudio={handleOpenPieceById}
                onOpenLibrary={() => navigateToView('library')}
                onSaveCreativeArtifact={handleSaveCreativeArtifact}
              />
            )}

            {view === 'review' && (
              <ReviewQueueView
                learningState={learningState}
                completedLessonIds={completedLessons}
                onPracticeSkill={handlePracticeSkill}
                onPostponeSkill={handlePostponeReview}
                onOpenAdaptivePractice={() => {
                  setPracticeModeTab('adaptive');
                  navigateToView('practice');
                }}
              />
            )}

            {view === 'skills' && (
              <SkillMapView
                learningState={learningState}
                completedLessonIds={completedLessons}
                onPracticeSkill={handlePracticeSkill}
                onOpenLesson={handleOpenLesson}
                onResetLearning={handleResetLearningProgress}
              />
            )}

            {view === 'library' && (
              <RepertoireLibrary
                pieces={allPieces}
                activePieceId={activePiece.id}
                sessions={sessions}
                learningState={learningState}
                completedLessonIds={completedLessons}
                onSelectPiece={handleSelectPiece}
                onAddCustomPiece={handleAddCustomPiece}
                onDeleteCustomPiece={handleDeleteCustomPiece}
                onPracticePassage={handlePracticePassage}
                onPracticeSkill={handlePracticeSkill}
                onOpenLesson={handleOpenLesson}
                onOpenReview={() => navigateToView('review')}
              />
            )}

            {view === 'metrics' && (
              <MetricsDashboard
                sessions={sessions}
                attemptSummaries={learningState.attemptSummaries}
                creativePortfolio={creativePortfolio}
                onImportBackup={handleImportBackup}
                onClearHistory={handleClearHistory}
                onDeleteCreativeArtifact={handleDeleteCreativeArtifact}
              />
            )}

            {view === 'midi' && (
              <MidiSetupPanel
                status={midi.status}
                devices={midi.devices}
                selectedDeviceId={midi.selectedDeviceId}
                onSelectDevice={midi.setSelectedDeviceId}
                errorMessage={midi.errorMessage}
                sustainActive={sustainActive}
                sustainDiagnostics={midi.sustainDiagnostics}
                sustainThreshold={midi.sustainThreshold}
                sustainConsumerActive={sustainConsumerActive}
                sustainDeliveryCount={sustainDeliveryStats.deliveredCount}
                lastDeliveredSustainAtMs={sustainDeliveryStats.lastDeliveredAtMs}
                lastDeliveredSustainSource={sustainDeliveryStats.lastDeliveredSource}
                activeNoteCount={midi.activeNoteCount}
                activeNotesDetail={midi.activeNotesDetail}
                recentNormalizedEvents={midi.recentNormalizedEvents}
                onChangeSustainThreshold={handleChangeSustainThreshold}
                onReleaseStuckPedal={midi.releaseStuckPedal}
                onClearDiagnostics={midi.clearDiagnosticEvents}
                onBuildDiagnosticSnapshot={midi.buildDiagnosticSnapshot}
                onConnectMidi={midi.connectMidi}
              />
            )}
          </Suspense>
        </ErrorBoundary>

        <footer className="mt-10 pt-4 border-t border-[#E4E7EC]/70 dark:border-[#222938]/70 text-xs text-slate-500 dark:text-slate-400">
          <details>
            <summary className="cursor-pointer select-none font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded w-fit">
              Credits &amp; licenses
            </summary>
            <p className="mt-2 leading-relaxed">
              Salamander Grand Piano V3 (Yamaha C5), recorded and authored by Alexander Holm, licensed{' '}
              <a
                href="https://creativecommons.org/licenses/by/3.0/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-slate-800 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
              >
                CC BY 3.0
              </a>
              , plus the Tone.js audio examples distribution as stated in{' '}
              <code className="font-mono text-[11px]">public/samples/piano/LICENSE.txt</code>.
            </p>
          </details>
        </footer>
      </main>

      {/* Mobile Bottom Navigation Bar (44px+ touch targets, <= 15% mobile height combined with header) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#E4E7EC] dark:border-[#222938] bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {[
            { id: 'practice' as AppView, label: 'Practice', Icon: Music },
            { id: 'lessons' as AppView, label: 'Academy', Icon: GraduationCap },
            { id: 'review' as AppView, label: 'Review', Icon: CalendarClock },
            { id: 'skills' as AppView, label: 'Skills', Icon: Layers },
            { id: 'library' as AppView, label: 'Library', Icon: BookOpen },
          ].map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateToView(id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] font-medium leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
