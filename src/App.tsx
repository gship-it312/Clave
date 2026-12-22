import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  Moon,
  Music,
  Sun,
} from 'lucide-react';
import { Piece } from './types/music';
import { clearActiveNotes } from './midi/activeNotesStore';
import './learning/exercise/generators';
import { resolveBootNavigationFlags } from './storage/appStateHelpers';
import { hasDismissedOnboarding, markOnboardingDismissed } from './storage/progressStore';
import { useAppInputRouting } from './hooks/useAppInputRouting';
import { useAppPersistence } from './hooks/useAppPersistence';
import { AdaptivePracticeView } from './components/AdaptivePracticeView';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { PracticeLoopRequest } from './hooks/usePracticeSession';
import { HelpGuidePanel } from './components/HelpGuidePanel';
import { DisplaySettingsPopover } from './components/DisplaySettingsPopover';
import { NocturneSidebar } from './components/NocturneSidebar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingFlow } from './components/OnboardingFlow';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StorageStatusBanner } from './components/StorageStatusBanner';
import { getCatalog, getLocaleDirection } from './i18n';
import {
  loadUiAccessibilityPrefs,
  saveUiAccessibilityPrefs,
  type UiAccessibilityPreferences,
} from './storage/uiPreferencesStore';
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

const VIEW_FALLBACK = (
  <div
    role="status"
    aria-live="polite"
    className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-8 text-center text-sm text-slate-500 dark:text-slate-400"
  >
    Loading…
  </div>
);

export default function App() {
  const {
    sessions,
    completedLessons,
    customPieces,
    allPieces,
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
  } = useAppPersistence({
    onDismissOnboarding: () => setOnboardingMode('none'),
  });

  const hasStorageApi = typeof globalThis !== 'undefined' && 'localStorage' in globalThis;
  const bootFlags = resolveBootNavigationFlags({
    hasStorageApi,
    completedLessonsCount: completedLessons.length,
    sessionsCount: sessions.length,
    onboardingDismissed: hasDismissedOnboarding(),
    firstLessonId: FIRST_LESSON_ID,
  });
  const { isZeroProgressAtBoot } = bootFlags;

  const [view, setView] = useState<AppView>(() => bootFlags.initialView);
  const [viewStack, setViewStack] = useState<AppView[]>([]);
  const [practiceModeTab, setPracticeModeTab] = useState<'adaptive' | 'repertoire'>('adaptive');
  const [preferredSkillId, setPreferredSkillId] = useState<string | null>(null);
  const [practiceLoopRequest, setPracticeLoopRequest] = useState<PracticeLoopRequest | null>(null);
  const [initialLessonId, setInitialLessonId] = useState<string | null>(() => bootFlags.initialLessonId);
  const [openLessonId, setOpenLessonId] = useState<string | null>(() => bootFlags.initialOpenLessonId);
  const [closeLessonSignal, setCloseLessonSignal] = useState<number>(0);
  const [onboardingMode, setOnboardingMode] = useState<AppOnboardingMode>(
    () => bootFlags.initialOnboardingMode
  );
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [displaySettingsOpen, setDisplaySettingsOpen] = useState<boolean>(false);
  const [uiPrefs, setUiPrefs] = useState<UiAccessibilityPreferences>(() => loadUiAccessibilityPrefs());
  const [mobileContinuousDockActive, setMobileContinuousDockActive] = useState<boolean>(false);

  const catalog = getCatalog(uiPrefs.locale);

  useEffect(() => {
    saveUiAccessibilityPrefs(uiPrefs);
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.lang = uiPrefs.locale;
      root.dir = getLocaleDirection(uiPrefs.locale);
      root.dataset.highContrast = uiPrefs.highContrast ? 'true' : 'false';
      root.dataset.nonColorSymbols = uiPrefs.nonColorSymbols ? 'true' : 'false';
      root.dataset.uiStyle = uiPrefs.uiStyle === 'classic' ? 'classic' : 'nocturne';
      root.style.fontSize = `${uiPrefs.textScalePercent}%`;
    }
  }, [uiPrefs]);

  const {
    midi,
    sustainActive,
    sustainConsumerActive,
    sustainDeliveryStats,
    registerPracticeCommandHandler,
    registerPracticeNoteHandler,
    registerActiveNoteInput,
    registerSustainConsumer,
    handleNoteOn,
    handleNoteOff,
    handleSustainChange,
    handleChangeSustainThreshold,
  } = useAppInputRouting({
    view,
    practiceModeTab,
    helpOpen,
    onboardingMode,
    learningStateRef,
  });

  const mainRef = useRef<HTMLElement | null>(null);
  const isInitialViewRenderRef = useRef(true);

  useEffect(() => {
    if (isInitialViewRenderRef.current) {
      isInitialViewRenderRef.current = false;
      if (onboardingMode !== 'none') {
        document.title = 'Getting Started — Clave';
      } else {
        document.title = `${VIEW_LABELS[view]} — Clave`;
      }
      return;
    }
    document.title =
      onboardingMode !== 'none' ? 'Getting Started — Clave' : `${VIEW_LABELS[view]} — Clave`;
    mainRef.current?.focus();
    clearActiveNotes();
  }, [view, onboardingMode]);

  const handleSelectPiece = (piece: Piece) => {
    setPracticeLoopRequest(null);
    selectActivePieceId(piece.id);
    setPracticeModeTab('repertoire');
    setView('practice');
  };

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
        selectActivePieceId(found.id);
        setPracticeModeTab('repertoire');
        navigateToView('practice');
      }
    },
    [allPieces, selectActivePieceId, navigateToView]
  );

  const handlePracticePassage = useCallback(
    (piece: Piece, startMeasure: number, endMeasure: number) => {
      selectActivePieceId(piece.id);
      setPracticeLoopRequest({
        pieceId: piece.id,
        startMeasure,
        endMeasure,
        requestKey: Date.now(),
      });
      setPracticeModeTab('repertoire');
      navigateToView('practice');
    },
    [selectActivePieceId, navigateToView]
  );

  const navItems = useMemo<Array<{ id: AppView; label: string }>>(
    () => [
      { id: 'practice', label: catalog.nav.practice },
      { id: 'lessons', label: catalog.nav.lessons },
      { id: 'review', label: catalog.nav.review },
      { id: 'skills', label: catalog.nav.skills },
      { id: 'library', label: catalog.nav.library },
    ],
    [
      catalog.nav.practice,
      catalog.nav.lessons,
      catalog.nav.review,
      catalog.nav.skills,
      catalog.nav.library,
    ]
  );

  const midiCtaLabel =
    midi.status === 'connected'
      ? `MIDI (${midi.devices.length})`
      : catalog.nav.midiConnect;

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

  const handleOnboardingChooseOwnStart = useCallback(() => {
    markOnboardingDismissed();
    setOnboardingMode('none');
    setHelpOpen(false);
    setInitialLessonId(null);
    setOpenLessonId(null);
    navigateToView('lessons');
  }, [navigateToView]);

  const handleOnboardingPreviewNote = useCallback(
    (midiNote: number) => {
      handleNoteOn(midiNote, 88, 'mouse');
      window.setTimeout(() => handleNoteOff(midiNote, 'mouse'), 320);
    },
    [handleNoteOn, handleNoteOff]
  );

  const handleMidiCtaClick = useCallback(() => {
    if (midi.status !== 'connected') {
      void midi.connectMidi();
    }
    navigateToView('midi');
  }, [midi, navigateToView]);

  const handleOpenDisplaySettings = useCallback(() => {
    setDisplaySettingsOpen(true);
  }, []);

  const handleCloseDisplaySettings = useCallback(() => {
    setDisplaySettingsOpen(false);
  }, []);

  const handleToggleHelp = useCallback(() => {
    setHelpOpen((prev) => !prev);
  }, []);

  const handleCloseHelp = useCallback(() => {
    setHelpOpen(false);
  }, []);

  const handleReopenOnboarding = useCallback(() => {
    setOnboardingMode('reopened');
  }, []);

  const handleOpenMetrics = useCallback(() => {
    navigateToView('metrics');
  }, [navigateToView]);

  if (onboardingMode !== 'none') {
    return (
      <OnboardingFlow
        onStartLesson1={handleOnboardingStartLesson1}
        onSkip={handleOnboardingSkip}
        onChooseOwnStart={handleOnboardingChooseOwnStart}
        onPreviewNote={handleOnboardingPreviewNote}
        skipLabel={onboardingMode === 'reopened' ? catalog.display.close : undefined}
        locale={uiPrefs.locale}
      />
    );
  }

  const isNocturne = uiPrefs.uiStyle !== 'classic';

  return (
    <div
      className={
        isNocturne
          ? 'min-h-screen flex flex-col md:flex-row nocturne-shell'
          : 'min-h-screen flex flex-col bg-[#F8F9FA] text-[#111827] dark:bg-[#0B0E14] dark:text-[#F3F4F6]'
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white dark:focus:bg-[#131822] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 dark:focus:text-slate-100 focus:shadow-md focus:ring-2 focus:ring-blue-500"
      >
        {catalog.nav.skipToContent}
      </a>

      {isNocturne && (
        <NocturneSidebar
          activeView={view}
          catalog={catalog}
          midiConnected={midi.status === 'connected'}
          midiDeviceName={midi.devices[0]?.name ?? null}
          midiCtaLabel={midiCtaLabel}
          theme={theme}
          displaySettingsOpen={displaySettingsOpen}
          helpOpen={helpOpen}
          onNavigate={navigateToView}
          onConnectMidiClick={handleMidiCtaClick}
          onOpenDisplaySettings={handleOpenDisplaySettings}
          onToggleHelp={handleToggleHelp}
          onToggleTheme={toggleTheme}
        />
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {!isNocturne ? (
          <>
            {/* Classic Top Bar: Strict 3-Zone Contract on Desktop, Compact App Bar on Mobile */}
            <header
              className={`${
                view === 'practice' && mobileContinuousDockActive
                  ? 'static lg:sticky'
                  : 'sticky [@media(max-height:520px)]:static'
              } top-0 z-30 h-14 border-b border-[#E4E7EC] dark:border-[#222938] bg-white/90 dark:bg-[#0B0E14]/90 backdrop-blur-md`}
            >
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
                <nav className="hidden md:flex items-center gap-6" aria-label={catalog.nav.primaryNavLabel}>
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
                    onClick={handleMidiCtaClick}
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
                    ? `${catalog.nav.usbMidiPrefix} ${midi.devices[0].name}`
                    : catalog.nav.inputReady}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-expanded={displaySettingsOpen}
                    aria-label={catalog.display.dialogTitle}
                    onClick={() => setDisplaySettingsOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{catalog.display.buttonLabel}</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={helpOpen}
                    aria-controls="clave-help-panel"
                    aria-label={catalog.nav.helpAriaLabel}
                    onClick={() => setHelpOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      helpOpen
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{catalog.nav.help}</span>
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
                    <span>{catalog.nav.metrics}</span>
                  </button>
                  <PWAInstallButton />
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? catalog.nav.switchToLight : catalog.nav.switchToDark}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{catalog.nav.light}</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{catalog.nav.dark}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Nocturne Mobile Compact Top Bar */}
            <header
              className={`md:hidden ${
                view === 'practice' && mobileContinuousDockActive
                  ? 'static'
                  : 'sticky [@media(max-height:520px)]:static'
              } top-0 z-30 h-14 border-b nocturne-topbar px-3 flex items-center justify-between gap-1.5`}
            >
              <button
                type="button"
                onClick={() => navigateToView('practice')}
                className="font-display text-lg font-medium tracking-tight whitespace-nowrap shrink-0 text-[var(--studio-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
              >
                Clave
              </button>
              <div className="flex items-center gap-1 shrink-0 min-w-0">
                <button
                  type="button"
                  aria-current={view === 'metrics' ? 'page' : undefined}
                  aria-label={catalog.nav.metrics}
                  onClick={() => navigateToView('metrics')}
                  className={`p-2 rounded-lg border min-w-[36px] min-h-[36px] flex items-center justify-center ${
                    view === 'metrics'
                      ? 'border-[var(--studio-accent)] bg-[var(--studio-accent-soft)] text-[var(--studio-ink)]'
                      : 'border-[var(--studio-line)] text-[var(--studio-ink)]'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={catalog.display.dialogTitle}
                  onClick={() => setDisplaySettingsOpen(true)}
                  className="p-2 rounded-lg border border-[var(--studio-line)] text-[var(--studio-ink)] min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <Globe className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={catalog.nav.helpAriaLabel}
                  onClick={() => setHelpOpen((prev) => !prev)}
                  className="p-2 rounded-lg border border-[var(--studio-line)] text-[var(--studio-ink)] min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={theme === 'dark' ? catalog.nav.switchToLight : catalog.nav.switchToDark}
                  onClick={toggleTheme}
                  className="p-2 rounded-lg border border-[var(--studio-line)] text-[var(--studio-ink)] min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={handleMidiCtaClick}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 min-h-[36px] ${
                    midi.status === 'connected' ? 'bg-emerald-600 text-white' : 'nocturne-accent-btn'
                  }`}
                >
                  {midiCtaLabel}
                </button>
              </div>
            </header>

            <StorageStatusBanner onOpenMetrics={handleOpenMetrics} />
          </>
        )}

      <DisplaySettingsPopover
        open={displaySettingsOpen}
        prefs={uiPrefs}
        onChange={setUiPrefs}
        onClose={handleCloseDisplaySettings}
      />

      <HelpGuidePanel
        open={helpOpen}
        onClose={handleCloseHelp}
        onReopenOnboarding={handleReopenOnboarding}
      />

      {/* Main Content Container */}
      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className={`flex-1 mx-auto w-full ${
          isNocturne ? 'max-w-[1280px] px-4 sm:px-7 lg:px-9 py-5 sm:py-7' : 'max-w-7xl px-4 sm:px-6 py-5 sm:py-6'
        } ${
          view === 'practice' && mobileContinuousDockActive
            ? 'pb-24 lg:pb-8'
            : 'pb-24 md:pb-8'
        } focus:outline-none`}
      >
        <ErrorBoundary label={VIEW_LABELS[view]} resetKey={view}>
          <Suspense fallback={VIEW_FALLBACK}>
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
                onRegisterPracticeCommandHandler={registerPracticeCommandHandler}
                onMobileContinuousDockActiveChange={setMobileContinuousDockActive}
                locale={uiPrefs.locale}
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
                locale={uiPrefs.locale}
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
                locale={uiPrefs.locale}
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

      {/* Mobile Bottom Navigation Bar (44px+ touch targets, hidden while Continuous Practice dock takes the thumb slot) */}
      <nav
        aria-label={catalog.nav.mobileNavLabel}
        className={
          view === 'practice' && mobileContinuousDockActive
            ? 'hidden'
            : isNocturne
              ? 'md:hidden fixed bottom-0 left-0 right-0 z-40 border-t nocturne-topbar pb-safe'
              : 'md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#E4E7EC] dark:border-[#222938] bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md pb-safe'
        }
      >
        <div className="grid grid-cols-5 h-14">
          {[
            { id: 'practice' as AppView, label: catalog.nav.practice, Icon: Music },
            { id: 'lessons' as AppView, label: catalog.nav.lessons, Icon: GraduationCap },
            { id: 'review' as AppView, label: catalog.nav.review, Icon: CalendarClock },
            { id: 'skills' as AppView, label: catalog.nav.skills, Icon: Layers },
            { id: 'library' as AppView, label: catalog.nav.library, Icon: BookOpen },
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
    </div>
  );
}
