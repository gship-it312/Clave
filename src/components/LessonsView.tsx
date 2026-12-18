import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Lock,
  Play,
  Search,
  Volume2,
} from 'lucide-react';
import {
  LESSONS_CURRICULUM,
  LESSON_TRACKS,
  Lesson,
  LessonTrackId,
  getNormalizedLesson,
} from '../data/lessons';
import {
  ActiveNoteInputHandler,
  NoteInputDispatchOptions,
  NoteInputSource,
} from '../learning/activeNoteInput';
import {
  CURRICULUM_DOMAINS,
  CURRICULUM_LEVELS,
  CurriculumDomainId,
  CurriculumLevelId,
  CurriculumPathwayId,
  PersistedLessonProgressMap,
} from '../learning/curriculumTypes';
import {
  CURRICULUM_PATHWAYS,
  filterLessonsByPathway,
  getCurriculumOverviewStats,
  getLessonGraphContext,
  getPathwaysForLesson,
  getRecommendedNextLessons,
} from '../learning/curriculumGraph';
import {
  evaluateLessonCompletionEligibility,
  getOptionalActivityIds,
  getRequiredActivities,
  getRequiredKnowledgeChecks,
} from '../learning/lessonCompletion';
import { MANIFEST_BY_LESSON_ID } from '../data/curriculumManifest';
import { isSkillEnabledForLearning } from '../learning/skillCapabilityMatrix';
import {
  SKILL_STATUS_LABELS,
  getLessonSkillMapping,
  getSkillDefinition,
} from '../learning/skillCatalog';
import {
  PersistedLearningState,
  refreshAllSkillStatuses,
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
import { PracticeSessionRecord } from '../types/music';
import { matchesSearchFields, midiToNoteName } from '../utils/musicTheory';
import { pianoSynth } from '../audio/pianoSynth';
import type { CreativePortfolioArtifact } from '../storage/progressStore';
import { PracticeWorkspace } from './PracticeWorkspace';
import { LessonSectionRenderer } from './LessonSectionRenderer';

const ASSESSMENT_BASIS_LABELS: Readonly<
  Record<'objective' | 'partially-measurable' | 'formative-only', string>
> = {
  objective: 'Objective pitch/timing check',
  'partially-measurable': 'MIDI pitch/timing + self-observed technique/ear',
  'formative-only': 'Formative self-assessment only',
};

const FULL_CATALOG_PROGRESS_THRESHOLD = 3;

interface LessonsViewProps {
  completedLessonIds: string[];
  lessonProgress?: PersistedLessonProgressMap;
  learningState?: PersistedLearningState;
  initialLessonId?: string | null;
  onClearInitialLesson?: () => void;
  onActiveLessonChange?: (lessonId: string | null) => void;
  closeLessonSignal?: number;
  onPracticeSkill?: (skillId: string) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (
    midi: number,
    velocity?: number,
    source?: NoteInputSource,
    options?: NoteInputDispatchOptions
  ) => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (fn: ActiveNoteInputHandler) => void;
  registerActiveNoteInput?: (handler: ActiveNoteInputHandler) => () => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onCompleteLesson: (lessonId: string) => void;
  onKnowledgeCheckPassed?: (lessonId: string, checkId: string) => void;
  onActivityCompleted?: (lessonId: string, activityId: string, isCreative?: boolean) => void;
  onSaveReflection?: (lessonId: string, sectionId: string, text: string) => void;
  onDrillAccuracyRecorded?: (lessonId: string, accuracyPct: number) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenPieceInStudio: (pieceId: string) => void;
  onOpenLibrary: () => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  onUpdatePreferences?: (patch: {
    dailyGoalMinutes?: number;
    hintsEnabledByDefault?: boolean;
    showInstructionalKeyHighlights?: boolean;
  }) => void;
}

export const LessonsView: React.FC<LessonsViewProps> = ({
  completedLessonIds,
  lessonProgress = {},
  learningState,
  initialLessonId,
  onClearInitialLesson,
  onActiveLessonChange,
  closeLessonSignal,
  onPracticeSkill,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  registerActiveNoteInput,
  onSessionComplete,
  onCompleteLesson,
  onKnowledgeCheckPassed,
  onActivityCompleted,
  onSaveReflection,
  onDrillAccuracyRecorded,
  onOpenLesson,
  onOpenPieceInStudio,
  onOpenLibrary,
  onSaveCreativeArtifact,
  onUpdatePreferences,
}) => {
  const [browseMode, setBrowseMode] = useState<'levels' | 'domains' | 'pathways' | 'tracks'>(
    'levels'
  );
  const [selectedLevel, setSelectedLevel] = useState<'all' | CurriculumLevelId>('all');
  const [selectedDomain, setSelectedDomain] = useState<'all' | CurriculumDomainId>('all');
  const [selectedPathway, setSelectedPathway] = useState<'all' | CurriculumPathwayId>('all');
  const [selectedTrack, setSelectedTrack] = useState<'all' | LessonTrackId>('all');
  const [lessonQuery, setLessonQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(initialLessonId ?? null);
  const [lessonStage, setLessonStage] = useState<'concept' | 'drill'>('concept');
  const [justPassedSession, setJustPassedSession] = useState<PracticeSessionRecord | null>(null);
  const [drillNeedsRetry, setDrillNeedsRetry] = useState<PracticeSessionRecord | null>(null);
  const [drillCompletionBlockers, setDrillCompletionBlockers] = useState<string[]>([]);
  const [playingDemoIdx, setPlayingDemoIdx] = useState<number | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const demoTimersRef = useRef<number[]>([]);
  const demoVersionRef = useRef<number>(0);

  const [showInstructionalKeyHighlights, setShowInstructionalKeyHighlights] = useState<boolean>(() =>
    resolveShowInstructionalKeyHighlights(learningState?.preferences)
  );
  useEffect(() => {
    setShowInstructionalKeyHighlights(resolveShowInstructionalKeyHighlights(learningState?.preferences));
  }, [learningState?.preferences]);

  const hasMeaningfulProgress = completedLessonIds.length >= FULL_CATALOG_PROGRESS_THRESHOLD;
  const [catalogExpanded, setCatalogExpanded] = useState<boolean>(
    () => completedLessonIds.length >= FULL_CATALOG_PROGRESS_THRESHOLD
  );
  const prevMeaningfulRef = useRef<boolean>(hasMeaningfulProgress);

  useEffect(() => {
    if (!prevMeaningfulRef.current && hasMeaningfulProgress) {
      setCatalogExpanded(true);
    }
    prevMeaningfulRef.current = hasMeaningfulProgress;
  }, [hasMeaningfulProgress]);

  // Unified Stage 1 interactive keyboard ownership (single active consumer)
  const sectionHandlersRef = useRef<Map<string, ActiveNoteInputHandler>>(new Map());
  const activeInputSectionIdRef = useRef<string | null>(null);
  const userSelectedInputSectionRef = useRef<boolean>(false);
  const [activeInputSectionId, setActiveInputSectionId] = useState<string | null>(null);

  const prevCloseSignalRef = useRef<number>(closeLessonSignal ?? 0);
  useEffect(() => {
    const nextSig = closeLessonSignal ?? 0;
    if (nextSig !== prevCloseSignalRef.current) {
      prevCloseSignalRef.current = nextSig;
      clearDemoTimers();
      userSelectedInputSectionRef.current = false;
      setActiveLessonId(null);
      setJustPassedSession(null);
      setDrillNeedsRetry(null);
      setDrillCompletionBlockers([]);
      onClearInitialLesson?.();
    }
  }, [closeLessonSignal, onClearInitialLesson]);

  useEffect(() => {
    if (initialLessonId) {
      userSelectedInputSectionRef.current = false;
      setActiveLessonId(initialLessonId);
      setLessonStage('concept');
      setJustPassedSession(null);
      setDrillNeedsRetry(null);
      setDrillCompletionBlockers([]);
    }
  }, [initialLessonId]);

  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);
  const evidenceMap = useMemo(
    () => (learningState ? refreshAllSkillStatuses(learningState, completedLessonIds) : {}),
    [learningState, completedLessonIds]
  );

  const curriculumOverview = useMemo(
    () =>
      getCurriculumOverviewStats({
        lessons: LESSONS_CURRICULUM,
        completedLessonIds,
        evidenceMap,
      }),
    [completedLessonIds, evidenceMap]
  );

  const recommendedNextLessons = useMemo(
    () =>
      getRecommendedNextLessons({
        lessons: LESSONS_CURRICULUM,
        completedLessonIds,
        evidenceMap,
        limit: 2,
      }),
    [completedLessonIds, evidenceMap]
  );

  const activeLesson = useMemo(
    () => LESSONS_CURRICULUM.find((l) => l.id === activeLessonId) || null,
    [activeLessonId]
  );

  const activeLessonNormalized = useMemo(
    () => (activeLesson ? getNormalizedLesson(activeLesson) : null),
    [activeLesson]
  );

  const activeLessonGraphCtx = useMemo(() => {
    if (!activeLesson) return null;
    return getLessonGraphContext({
      lessonId: activeLesson.id,
      lessons: LESSONS_CURRICULUM,
      completedLessonIds,
      evidenceMap,
    });
  }, [activeLesson, completedLessonIds, evidenceMap]);

  const isActiveLessonBlocked = activeLessonGraphCtx?.readiness === 'prerequisites-missing';

  // Reset manual section focus when switching lessons or stages
  useEffect(() => {
    userSelectedInputSectionRef.current = false;
    sectionHandlersRef.current.clear();
  }, [activeLessonId, lessonStage]);

  // Pick the active Stage 1 keyboard-accepting section cleanly
  useEffect(() => {
    if (!activeLesson || !activeLessonNormalized || lessonStage !== 'concept' || isActiveLessonBlocked) {
      activeInputSectionIdRef.current = null;
      setActiveInputSectionId(null);
      return;
    }

    const entry = lessonProgress[activeLesson.id];
    const keyboardSections = activeLessonNormalized.sections.filter((section) => {
      if (section.kind === 'knowledge-check') {
        return section.check.kind === 'keyboard-pick';
      }
      if (section.kind === 'activity') {
        return (
          section.activity.type === 'identify' ||
          section.activity.type === 'construct' ||
          section.activity.type === 'create'
        );
      }
      return false;
    });

    if (keyboardSections.length === 0) {
      activeInputSectionIdRef.current = null;
      setActiveInputSectionId(null);
      return;
    }

    const currentStillValid =
      userSelectedInputSectionRef.current &&
      activeInputSectionIdRef.current &&
      keyboardSections.some((s) => s.id === activeInputSectionIdRef.current);

    if (currentStillValid) {
      return;
    }

    const firstUncompleted = keyboardSections.find((section) => {
      if (section.kind === 'knowledge-check') {
        return !(entry?.completedKnowledgeCheckIds.includes(section.check.id) ?? false);
      }
      if (section.kind === 'activity') {
        return !(entry?.completedActivityIds.includes(section.activity.id) ?? false);
      }
      return false;
    });

    const chosenId = (firstUncompleted ?? keyboardSections[0]).id;
    activeInputSectionIdRef.current = chosenId;
    setActiveInputSectionId(chosenId);
  }, [activeLesson, activeLessonNormalized, lessonStage, isActiveLessonBlocked, lessonProgress]);

  // Bind single active note-input slot at App boundary for physical MIDI + QWERTY + virtual keyboard
  useEffect(() => {
    if (
      !registerActiveNoteInput ||
      !activeLesson ||
      lessonStage !== 'concept' ||
      isActiveLessonBlocked ||
      !activeInputSectionId
    ) {
      return;
    }
    const unregister = registerActiveNoteInput((midi, velocity, source) => {
      const targetId = activeInputSectionIdRef.current;
      if (!targetId) return;
      const handler = sectionHandlersRef.current.get(targetId);
      handler?.(midi, velocity, source);
    });
    return unregister;
  }, [
    registerActiveNoteInput,
    activeLesson,
    lessonStage,
    isActiveLessonBlocked,
    activeInputSectionId,
  ]);

  const handleRegisterSectionInputHandler = useCallback(
    (sectionId: string, handler: ActiveNoteInputHandler) => {
      sectionHandlersRef.current.set(sectionId, handler);
      return () => {
        if (sectionHandlersRef.current.get(sectionId) === handler) {
          sectionHandlersRef.current.delete(sectionId);
        }
      };
    },
    []
  );

  const handleSelectInputSection = useCallback((sectionId: string) => {
    userSelectedInputSectionRef.current = true;
    activeInputSectionIdRef.current = sectionId;
    setActiveInputSectionId(sectionId);
  }, []);

  const handleCardKeyboardNoteOn = useCallback(
    (
      sectionId: string,
      midi: number,
      velocity = 90,
      source: NoteInputSource = 'mouse'
    ) => {
      userSelectedInputSectionRef.current = true;
      activeInputSectionIdRef.current = sectionId;
      setActiveInputSectionId(sectionId);
      if (registerActiveNoteInput) {
        // Unified single-dispatch through App -> registerActiveNoteInput -> active section handler
        onTriggerNoteOn(midi, velocity, source);
      } else {
        onTriggerNoteOn(midi, velocity, source, { dispatchToActiveConsumer: false });
        sectionHandlersRef.current.get(sectionId)?.(midi, velocity, source);
      }
    },
    [registerActiveNoteInput, onTriggerNoteOn]
  );

  const handlePreviewNoteOn = useCallback(
    (midi: number, velocity = 90, source: NoteInputSource = 'mouse') => {
      onTriggerNoteOn(midi, velocity, source, { dispatchToActiveConsumer: false });
    },
    [onTriggerNoteOn]
  );

  const nextRecommendedLesson = useMemo(() => {
    const topRec = recommendedNextLessons[0];
    if (topRec) {
      const matched = LESSONS_CURRICULUM.find((l) => l.id === topRec.lessonId);
      if (matched) return matched;
    }
    return LESSONS_CURRICULUM.find((l) => !completedSet.has(l.id)) || LESSONS_CURRICULUM[0];
  }, [recommendedNextLessons, completedSet]);

  const filteredLessons = useMemo(() => {
    return LESSONS_CURRICULUM.filter((l) => {
      const norm = getNormalizedLesson(l);
      const slot = MANIFEST_BY_LESSON_ID.get(l.id);
      if (browseMode === 'tracks' && selectedTrack !== 'all' && l.trackId !== selectedTrack) {
        return false;
      }
      if (browseMode === 'levels' && selectedLevel !== 'all' && norm.levelId !== selectedLevel) {
        return false;
      }
      if (
        browseMode === 'domains' &&
        selectedDomain !== 'all' &&
        norm.primaryDomain !== selectedDomain &&
        !norm.domains.includes(selectedDomain)
      ) {
        return false;
      }
      if (
        browseMode === 'pathways' &&
        selectedPathway !== 'all' &&
        !getPathwaysForLesson(l.id).some((p) => p.id === selectedPathway)
      ) {
        return false;
      }
      return matchesSearchFields(
        [
          slot?.slotCode ?? '',
          l.title,
          l.subtitle,
          l.drillGoal,
          l.trackLabel,
          l.drillPiece.keySignature,
          CURRICULUM_DOMAINS[norm.primaryDomain].title,
          norm.outcomeTags.join(' '),
        ],
        lessonQuery,
        caseSensitive
      );
    });
  }, [
    browseMode,
    selectedTrack,
    selectedLevel,
    selectedDomain,
    selectedPathway,
    lessonQuery,
    caseSensitive,
  ]);

  const clearDemoTimers = () => {
    demoVersionRef.current += 1;
    demoTimersRef.current.forEach((id) => window.clearTimeout(id));
    demoTimersRef.current = [];
    pianoSynth.stopAll();
    setPlayingDemoIdx(null);
    setPlayingAudioId(null);
  };

  useEffect(() => {
    return () => {
      demoVersionRef.current += 1;
      demoTimersRef.current.forEach((id) => window.clearTimeout(id));
      demoTimersRef.current = [];
      pianoSynth.stopAll();
    };
  }, [activeLessonId, lessonStage]);

  const playAudioSequence = (
    audioId: string | number,
    notes: number[],
    asChord = false
  ) => {
    clearDemoTimers();
    const capturedVersion = demoVersionRef.current;
    pianoSynth.unlock();
    if (typeof audioId === 'number') {
      setPlayingDemoIdx(audioId);
    } else {
      setPlayingAudioId(audioId);
    }

    if (asChord) {
      notes.forEach((m) => pianoSynth.noteOn(m, 84));
      const t = window.setTimeout(() => {
        if (demoVersionRef.current !== capturedVersion) return;
        notes.forEach((m) => pianoSynth.noteOff(m));
        setPlayingDemoIdx(null);
        setPlayingAudioId(null);
      }, 1100);
      demoTimersRef.current.push(t);
    } else {
      notes.forEach((m, i) => {
        const startT = window.setTimeout(() => {
          if (demoVersionRef.current !== capturedVersion) return;
          pianoSynth.noteOn(m, 86);
        }, i * 360);
        const stopT = window.setTimeout(() => {
          if (demoVersionRef.current !== capturedVersion) return;
          pianoSynth.noteOff(m);
        }, i * 360 + 310);
        demoTimersRef.current.push(startT, stopT);
      });
      const endT = window.setTimeout(() => {
        if (demoVersionRef.current !== capturedVersion) return;
        setPlayingDemoIdx(null);
        setPlayingAudioId(null);
      }, notes.length * 360 + 150);
      demoTimersRef.current.push(endT);
    }
  };

  const playConceptExample = (cardIdx: number, notes: number[], asChord = false) => {
    playAudioSequence(cardIdx, notes, asChord);
  };

  const openLesson = (lesson: Lesson, startStage: 'concept' | 'drill' = 'concept') => {
    clearDemoTimers();
    userSelectedInputSectionRef.current = false;
    const ctx = getLessonGraphContext({
      lessonId: lesson.id,
      lessons: LESSONS_CURRICULUM,
      completedLessonIds,
      evidenceMap,
    });
    const safeStage =
      startStage === 'drill' && ctx.readiness === 'prerequisites-missing' ? 'concept' : startStage;
    setActiveLessonId(lesson.id);
    onActiveLessonChange?.(lesson.id);
    setLessonStage(safeStage);
    setJustPassedSession(null);
    setDrillNeedsRetry(null);
    setDrillCompletionBlockers([]);
  };

  const openLessonById = (lessonId: string) => {
    const found = LESSONS_CURRICULUM.find((l) => l.id === lessonId);
    if (found) {
      openLesson(found, 'concept');
    } else {
      onOpenLesson?.(lessonId);
    }
  };

  const handleDrillComplete = (record: PracticeSessionRecord) => {
    onSessionComplete(record);
    if (activeLesson) {
      if (isActiveLessonBlocked) {
        return;
      }
      const normalized = getNormalizedLesson(activeLesson);
      onDrillAccuracyRecorded?.(activeLesson.id, record.accuracyPct);
      const eligibility = evaluateLessonCompletionEligibility({
        lesson: normalized,
        progressEntry: lessonProgress[activeLesson.id],
        prerequisitesBlocked: isActiveLessonBlocked,
        sessionAccuracyPct: record.accuracyPct,
      });
      if (eligibility.eligible) {
        onCompleteLesson(activeLesson.id);
        setJustPassedSession(record);
        setDrillNeedsRetry(null);
        setDrillCompletionBlockers([]);
      } else {
        setJustPassedSession(null);
        setDrillNeedsRetry(record);
        setDrillCompletionBlockers(eligibility.blockers);
      }
    }
  };

  const nextLessonAfterActive = useMemo(() => {
    if (!activeLesson) return null;
    const idx = LESSONS_CURRICULUM.findIndex((l) => l.id === activeLesson.id);
    if (idx === -1 || idx + 1 >= LESSONS_CURRICULUM.length) return null;
    return LESSONS_CURRICULUM[idx + 1];
  }, [activeLesson]);

  // GUIDED LESSON WORKSPACE (CONCEPT OR EMBEDDED DRILL)
  if (activeLesson) {
    const isCompleted = completedSet.has(activeLesson.id);

    return (
      <div className="space-y-5">
        {/* Top Breadcrumb & Stage Stepper */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                clearDemoTimers();
                setActiveLessonId(null);
                onActiveLessonChange?.(null);
                onClearInitialLesson?.();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              All Lessons
            </button>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              <span>{activeLesson.trackLabel}</span>
              <span aria-hidden="true"> · </span>
              <span>Lesson {activeLesson.order} of {LESSONS_CURRICULUM.length}</span>
              {isCompleted && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Completed</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              aria-pressed={showInstructionalKeyHighlights}
              onClick={() => {
                const next = !showInstructionalKeyHighlights;
                setShowInstructionalKeyHighlights(next);
                onUpdatePreferences?.({ showInstructionalKeyHighlights: next });
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap min-h-[36px] transition-colors ${
                showInstructionalKeyHighlights
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
              }`}
            >
              Key Highlights {showInstructionalKeyHighlights ? 'On' : 'Off'}
            </button>

            {/* 2-Stage Lesson Switcher */}
            <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938]">
              <button
                type="button"
                onClick={() => setLessonStage('concept')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  lessonStage === 'concept'
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                1. Concept & Listen
              </button>
              <button
                type="button"
                onClick={() => {
                  clearDemoTimers();
                  setLessonStage('drill');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                  lessonStage === 'drill'
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                2. Guided Drill
              </button>
            </div>
          </div>
        </div>

        {/* STAGE 1: CONCEPT, INTERACTIVE ACTIVITIES & PEDAGOGICAL FLOW */}
        {lessonStage === 'concept' && (() => {
          const normalized = getNormalizedLesson(activeLesson);
          const slot = MANIFEST_BY_LESSON_ID.get(activeLesson.id);
          const pathwaysForLesson = getPathwaysForLesson(activeLesson.id);
          const domainInfo = CURRICULUM_DOMAINS[normalized.primaryDomain];
          const levelInfo = CURRICULUM_LEVELS.find((lvl) => lvl.id === normalized.levelId);
          const graphCtx = getLessonGraphContext({
            lessonId: activeLesson.id,
            lessons: LESSONS_CURRICULUM,
            completedLessonIds,
            evidenceMap,
          });
          const entry = lessonProgress[activeLesson.id];

          const requiredChecks = getRequiredKnowledgeChecks(normalized);
          const requiredActivities = getRequiredActivities(normalized);
          const optionalActivityIds = getOptionalActivityIds(normalized);
          const requiredCheckIdSet = new Set(requiredChecks.map((c) => c.id));
          const requiredActivityIdSet = new Set(requiredActivities.map((a) => a.id));
          const stage1Eligibility = evaluateLessonCompletionEligibility({
            lesson: normalized,
            progressEntry: entry,
            prerequisitesBlocked: isActiveLessonBlocked,
          });
          const checksDoneCount =
            requiredChecks.length - stage1Eligibility.missingCheckIds.length;
          const activitiesDoneCount =
            requiredActivities.length - stage1Eligibility.missingActivityIds.length;
          const basisLabel = normalized.assessmentPolicy.assessmentBasis
            ? ASSESSMENT_BASIS_LABELS[normalized.assessmentPolicy.assessmentBasis]
            : normalized.assessmentPolicy.measurableViaMidi
              ? ASSESSMENT_BASIS_LABELS.objective
              : ASSESSMENT_BASIS_LABELS['formative-only'];

          const mapping = getLessonSkillMapping(activeLesson.id);
          const primarySkills = (mapping?.primarySkillIds ?? [])
            .map((sid) => getSkillDefinition(sid))
            .filter((s): s is NonNullable<typeof s> => Boolean(s));
          const followUpSkill =
            normalized.followUpSkillId && isSkillEnabledForLearning(normalized.followUpSkillId)
              ? getSkillDefinition(normalized.followUpSkillId)
              : undefined;
          const actionableSkill =
            followUpSkill ?? primarySkills.find((s) => isSkillEnabledForLearning(s.id));

          return (
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {slot && (
                    <>
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                        {slot.slotCode}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="font-mono font-medium text-blue-700 dark:text-blue-300">
                    {domainInfo.code}: {domainInfo.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Level {normalized.levelId}
                    {levelInfo ? `: ${levelInfo.title}` : ''}
                  </span>
                  {pathwaysForLesson.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {pathwaysForLesson.map((p) => p.title).join(' · ')}
                      </span>
                    </>
                  )}
                </div>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {activeLesson.order}. {activeLesson.title}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                  {activeLesson.subtitle}
                </p>
              </div>

              {/* Learning Objectives, Rationale & Skill Separation */}
              <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2 text-xs max-w-3xl">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                      Learning Objectives &amp; Prerequisite Context
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {normalized.pedagogicalRationale}
                    </p>
                    <ul className="space-y-1 text-slate-700 dark:text-slate-200 list-disc pl-4">
                      {normalized.learningObjectives.map((obj, idx) => (
                        <li key={idx}>{obj}</li>
                      ))}
                    </ul>
                  </div>

                  {actionableSkill && onPracticeSkill && (
                    <button
                      type="button"
                      onClick={() => onPracticeSkill(actionableSkill.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Practice Independent Drills
                    </button>
                  )}
                </div>

                {/* Curriculum Graph Prerequisites & Parallel Co-requisites */}
                {(graphCtx.requiredPrerequisites.length > 0 ||
                  graphCtx.recommendedPrerequisites.length > 0 ||
                  graphCtx.coRequisites.length > 0) && (
                  <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2.5 text-xs">
                    {graphCtx.readiness === 'prerequisites-missing' && (
                      <div className="rounded-xl border border-rose-300 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/25 px-3.5 py-3 text-rose-950 dark:text-rose-200 space-y-2">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Not ready — Required prerequisites missing
                        </div>
                        <p className="leading-relaxed">
                          Preview mode: you can read all explanations, visual demos, and worked examples below. Assessed knowledge checks, activities, and the Guided Drill unlock once you complete:{' '}
                          <span className="font-semibold">
                            {graphCtx.requiredPrerequisites
                              .filter((p) => !p.satisfied)
                              .map((p) => p.title)
                              .join(', ')}
                          </span>
                          .
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {graphCtx.requiredPrerequisites
                            .filter((p) => !p.satisfied && p.nodeKind === 'lesson')
                            .map((p) => (
                              <button
                                key={`missing-req-${p.nodeId}`}
                                type="button"
                                onClick={() => openLessonById(p.nodeId)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 dark:bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800 dark:hover:bg-rose-500 transition-colors"
                              >
                                Complete {p.title}
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {graphCtx.readiness === 'recommended-review' && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5 text-amber-900 dark:text-amber-200">
                        Helpful prep (non-blocking): you can start and complete this lesson right away, or review suggested background first.
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {graphCtx.requiredPrerequisites.map((p) => (
                        <button
                          key={`req-${p.nodeId}`}
                          type="button"
                          onClick={() => p.nodeKind === 'lesson' && openLessonById(p.nodeId)}
                          className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                            p.satisfied
                              ? 'border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20'
                              : 'border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-100/60'
                          }`}
                        >
                          {p.satisfied ? '✓ ' : 'Required: '}
                          {p.title}
                        </button>
                      ))}
                      {graphCtx.recommendedPrerequisites.map((p) => (
                        <button
                          key={`rec-${p.nodeId}`}
                          type="button"
                          onClick={() => p.nodeKind === 'lesson' && openLessonById(p.nodeId)}
                          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {p.satisfied ? '✓ ' : 'Helpful prep: '}
                          {p.title}
                        </button>
                      ))}
                      {graphCtx.coRequisites.map((c) => (
                        <button
                          key={`co-${c.nodeId}`}
                          type="button"
                          onClick={() => c.nodeKind === 'lesson' && openLessonById(c.nodeId)}
                          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Practice alongside: {c.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    {primarySkills.length > 0 ? (
                      <div>
                        Linked Skill Tracker:{' '}
                        {primarySkills
                          .map((s) => {
                            const st = evidenceMap[s.id]?.estimatedStatus ?? 'not-introduced';
                            return `${s.title} (${SKILL_STATUS_LABELS[st]})`;
                          })
                          .join(' · ')}
                      </div>
                    ) : (
                      <div />
                    )}
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      {normalized.assessmentPolicy.completionRule}
                    </div>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Assessment Basis ({basisLabel}):
                    </span>{' '}
                    {normalized.assessmentPolicy.honestMeasurementBounds ||
                      normalized.assessmentPolicy.measurementNote}
                  </div>
                  {normalized.independentTransferNote && (
                    <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Independent Practice &amp; Transfer:
                      </span>{' '}
                      {normalized.independentTransferNote}
                    </div>
                  )}
                </div>
              </div>

              {/* Core Concept Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeLesson.concepts.map((card, idx) => (
                  <div
                    key={card.heading}
                    className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs font-mono text-slate-400 dark:text-slate-500">
                        0{idx + 1}. Concept
                      </div>
                      <h2 className="mt-1.5 text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                        {card.heading}
                      </h2>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {card.body}
                      </p>
                      <p className="mt-3 text-xs font-medium text-blue-700 dark:text-blue-300">
                        Tip: {card.cue}
                      </p>
                    </div>

                    {card.demoNotes && card.demoNotes.length > 0 && (
                      <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-3">
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {card.demoNoteNames && card.demoNoteNames.length > 0
                            ? card.demoNoteNames.join(' · ')
                            : card.demoNotes
                                .map((m) => midiToNoteName(m, Boolean(card.demoPreferFlats)))
                                .join(' · ')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            playConceptExample(idx, card.demoNotes!, card.demoAsChord)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                            playingDemoIdx === idx
                              ? 'bg-blue-600 text-white'
                              : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {playingDemoIdx === idx ? 'Playing...' : 'Hear Example'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Discipline-Specific Interactive Sections */}
              {normalized.sections.map((section) => {
                const isRequiredSection =
                  section.kind === 'knowledge-check'
                    ? requiredCheckIdSet.has(section.check.id)
                    : section.kind === 'activity'
                      ? requiredActivityIdSet.has(section.activity.id)
                      : undefined;
                return (
                  <LessonSectionRenderer
                    key={`${activeLesson.id}-${section.id}`}
                    lessonId={activeLesson.id}
                    section={section}
                    progressEntry={entry}
                    activeMidiNotes={activeMidiNotes}
                    playingAudioId={playingAudioId}
                    onPlayAudio={playAudioSequence}
                    onTriggerNoteOn={onTriggerNoteOn}
                    onTriggerPreviewNoteOn={handlePreviewNoteOn}
                    onTriggerNoteOff={onTriggerNoteOff}
                    isPrerequisiteBlocked={isActiveLessonBlocked}
                    isRequiredForCompletion={isRequiredSection}
                    isInputListening={activeInputSectionId === section.id}
                    onSelectAsInputTarget={handleSelectInputSection}
                    onRegisterSectionInputHandler={handleRegisterSectionInputHandler}
                    onCardKeyboardNoteOn={handleCardKeyboardNoteOn}
                    onKnowledgeCheckPassed={(checkId) =>
                      onKnowledgeCheckPassed?.(activeLesson.id, checkId)
                    }
                    onActivityCompleted={(activityId, isCreative) =>
                      onActivityCompleted?.(activeLesson.id, activityId, isCreative)
                    }
                    onSaveReflection={(sectionId, text) =>
                      onSaveReflection?.(activeLesson.id, sectionId, text)
                    }
                    onSaveCreativeArtifact={onSaveCreativeArtifact}
                    showInstructionalKeyHighlights={showInstructionalKeyHighlights}
                  />
                );
              })}

              {/* Repertoire Transfer & Study Context */}
              {normalized.repertoireLinks.length > 0 && (
                <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
                  <div className="text-xs font-mono text-slate-400 dark:text-slate-500">
                    REPERTOIRE &amp; MUSICAL TRANSFER
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {normalized.repertoireLinks.map((link) => (
                      <div
                        key={link.pieceId}
                        className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {link.title}
                          </div>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            {link.studyPrompt}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenPieceInStudio(link.pieceId)}
                          className="self-start inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                        >
                          Open in Repertoire Studio
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Drill Readiness Callout */}
              <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Guided Practice &amp; Transfer Drill
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {activeLesson.drillGoal}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Recommended setup: {activeLesson.recommendedMode === 'wait' ? 'Wait Mode' : 'Tempo Flow'} ·{' '}
                    {activeLesson.recommendedHand === 'both'
                      ? 'Both Hands'
                      : activeLesson.recommendedHand === 'right'
                        ? 'Right Hand'
                        : 'Left Hand'} · Target &ge; {normalized.assessmentPolicy.minimumDrillAccuracyPct}% accuracy
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Completion requirements: {checksDoneCount}/{requiredChecks.length} required check(s) ·{' '}
                    {activitiesDoneCount}/{requiredActivities.length} required activity(ies) ·{' '}
                    {stage1Eligibility.drillPassed ? 'Drill target met' : 'Drill pending'}
                    {optionalActivityIds.length > 0
                      ? ` · ${optionalActivityIds.length} optional extension(s)`
                      : ''}
                  </p>
                </div>

                {isActiveLessonBlocked ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 px-4 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200 whitespace-nowrap shrink-0 min-h-[44px] cursor-not-allowed"
                  >
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    Locked Until Prerequisites Completed
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      clearDemoTimers();
                      setLessonStage('drill');
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Start Guided Drill
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* STAGE 2: LIVE EMBEDDED DRILL (GATED IF REQUIRED PREREQUISITES ARE UNMET) */}
        {lessonStage === 'drill' && isActiveLessonBlocked && activeLessonGraphCtx && (
          <div className="rounded-2xl border border-rose-300 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-display font-semibold text-rose-950 dark:text-rose-200">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              Guided Drill Locked — Complete Required Prerequisites First
            </div>
            <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed max-w-2xl">
              To earn completion credit and unlock the assessed Guided Drill for {activeLesson.title}, complete the required foundation lesson(s) first:
            </p>
            <div className="flex flex-wrap gap-2">
              {activeLessonGraphCtx.requiredPrerequisites
                .filter((p) => !p.satisfied && p.nodeKind === 'lesson')
                .map((p) => (
                  <button
                    key={`drill-req-${p.nodeId}`}
                    type="button"
                    onClick={() => openLessonById(p.nodeId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 dark:bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-800 transition-colors min-h-[40px]"
                  >
                    Open {p.title}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setLessonStage('concept')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
              >
                Return to Lesson Preview
              </button>
            </div>
          </div>
        )}

        {lessonStage === 'drill' && !isActiveLessonBlocked && (() => {
          const normalizedDrillLesson = getNormalizedLesson(activeLesson);
          const stage2Eligibility = evaluateLessonCompletionEligibility({
            lesson: normalizedDrillLesson,
            progressEntry: lessonProgress[activeLesson.id],
            prerequisitesBlocked: false,
          });
          return (
          <div className="space-y-4">
            {/* Stage 1 Pending Required Check/Activity Notice */}
            {!isCompleted && !drillNeedsRetry && !justPassedSession && stage2Eligibility.missingItems.length > 0 && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-amber-950 dark:text-amber-200 space-y-1">
                  <div className="font-semibold">
                    Required Stage 1 items still needed for lesson completion credit:
                  </div>
                  <div>
                    {stage2Eligibility.missingItems.map((item) => item.label).join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLessonStage('concept')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-amber-50 dark:hover:bg-slate-800 shrink-0 min-h-[38px]"
                >
                  Return to Required Stage 1 Items
                </button>
              </div>
            )}

            {/* Drill Below Target or Missing Completion Gates Banner */}
            {drillNeedsRetry && !justPassedSession && (
              <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    Session Recorded ({drillNeedsRetry.accuracyPct}% Accuracy)
                  </h2>
                  {drillCompletionBlockers.length > 0 ? (
                    <ul className="text-xs text-slate-700 dark:text-slate-300 list-disc pl-4 space-y-0.5">
                      {drillCompletionBlockers.map((blocker, idx) => (
                        <li key={idx}>{blocker}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Aim for at least {normalizedDrillLesson.assessmentPolicy.minimumDrillAccuracyPct}% accuracy in a relaxed round to mark this lesson complete. Taking a short pause and slowing down helps accuracy stick.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setLessonStage('concept')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 min-h-[40px]"
                >
                  Review Concept &amp; Required Checks
                </button>
              </div>
            )}

            {/* Lesson Completion Banner */}
            {justPassedSession && (
              <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                      Lesson {activeLesson.order} Complete · {justPassedSession.accuracyPct}% Accuracy
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Topic marked completed &amp; skill introduced. Long-term fluency grows through varied independent drills and delayed spaced review.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {getNormalizedLesson(activeLesson).followUpSkillId &&
                    isSkillEnabledForLearning(getNormalizedLesson(activeLesson).followUpSkillId!) &&
                    onPracticeSkill && (
                      <button
                        type="button"
                        onClick={() =>
                          onPracticeSkill(getNormalizedLesson(activeLesson).followUpSkillId!)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                      >
                        Practice Follow-Up Drill
                      </button>
                    )}
                  {activeLesson.followUpPieceId && (
                    <button
                      type="button"
                      onClick={() => onOpenPieceInStudio(activeLesson.followUpPieceId!)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                    >
                      Open Related Piece
                    </button>
                  )}
                  {nextLessonAfterActive && (
                    <button
                      type="button"
                      onClick={() => openLesson(nextLessonAfterActive, 'concept')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 min-h-[40px]"
                    >
                      Next: Lesson {nextLessonAfterActive.order}
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <PracticeWorkspace
              key={activeLesson.id}
              piece={activeLesson.drillPiece}
              initialMode={activeLesson.recommendedMode}
              initialHandFilter={activeLesson.recommendedHand}
              hideLibraryLink
              activeMidiNotes={activeMidiNotes}
              sustainActive={sustainActive}
              onSustainToggle={onSustainToggle}
              onTriggerNoteOn={onTriggerNoteOn}
              onTriggerNoteOff={onTriggerNoteOff}
              registerPracticeNoteHandler={registerPracticeNoteHandler}
              onSessionComplete={handleDrillComplete}
              onOpenLibrary={onOpenLibrary}
              learningState={learningState}
              showInstructionalKeyHighlights={showInstructionalKeyHighlights}
              onToggleInstructionalKeyHighlights={(next) => {
                setShowInstructionalKeyHighlights(next);
                onUpdatePreferences?.({ showInstructionalKeyHighlights: next });
              }}
            />
          </div>
          );
        })()}
      </div>
    );
  }

  // CURRICULUM HUB VIEW
  const completedCount = curriculumOverview.completedLessons;
  const progressPct = curriculumOverview.completionPct;
  const currentLevelMeta = CURRICULUM_LEVELS.find(
    (lvl) => lvl.id === curriculumOverview.currentLevelId
  );

  const renderLessonCard = (lesson: Lesson) => {
    const done = completedSet.has(lesson.id);
    const isNext = nextRecommendedLesson.id === lesson.id && !done;
    const normalized = getNormalizedLesson(lesson);
    const domainInfo = CURRICULUM_DOMAINS[normalized.primaryDomain];
    const entry = lessonProgress[lesson.id];
    const checksDone = entry?.completedKnowledgeCheckIds.length ?? 0;
    const graphCtx = getLessonGraphContext({
      lessonId: lesson.id,
      lessons: LESSONS_CURRICULUM,
      completedLessonIds,
      evidenceMap,
    });
    const missingRequired = graphCtx.requiredPrerequisites.filter((p) => !p.satisfied);
    const missingRecommended = graphCtx.recommendedPrerequisites.filter((p) => !p.satisfied);
    const firstCoReq = graphCtx.coRequisites[0];
    const isBlocked = !done && graphCtx.readiness === 'prerequisites-missing';
    const isRecommendedPrep = !done && graphCtx.readiness === 'recommended-review';

    let contextHint: string | null = null;
    if (isBlocked && missingRequired.length > 0) {
      contextHint = `Requires: ${missingRequired.map((p) => p.title).join(', ')}`;
    } else if (isRecommendedPrep && missingRecommended.length > 0) {
      contextHint = `Helpful prep: ${missingRecommended[0].title}`;
    } else if (!done && firstCoReq) {
      contextHint = `Pairs with: ${firstCoReq.title}`;
    } else if (normalized.repertoireLinks.length > 0) {
      contextHint = `Applies to: ${normalized.repertoireLinks[0].title}`;
    }

    return (
      <div
        key={lesson.id}
        className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
          isNext
            ? 'border-blue-600 dark:border-blue-500 bg-blue-50/30 dark:bg-blue-950/15'
            : isBlocked
              ? 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#131822]/80'
              : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Lesson {lesson.order}
              {MANIFEST_BY_LESSON_ID.get(lesson.id)?.slotCode
                ? ` · ${MANIFEST_BY_LESSON_ID.get(lesson.id)?.slotCode}`
                : ''}{' '}
              · Level {normalized.levelId} · {domainInfo.code}
            </span>
            {done ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Completed
              </span>
            ) : isBlocked ? (
              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-medium">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Not ready
              </span>
            ) : checksDone > 0 ? (
              <span className="text-blue-600 dark:text-blue-400 font-medium">In progress</span>
            ) : (
              <span className="tabular-nums">{lesson.durationMin} min</span>
            )}
          </div>

          <h3 className="mt-2 text-base font-display font-semibold text-slate-900 dark:text-slate-100 leading-snug">
            {lesson.title}
          </h3>

          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {lesson.subtitle}
          </p>

          {contextHint && (
            <p
              className={`mt-2.5 text-xs ${
                isBlocked
                  ? 'text-rose-700 dark:text-rose-300 font-medium'
                  : isRecommendedPrep
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {contextHint}
            </p>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {lesson.recommendedMode === 'wait' ? 'Wait Mode' : 'Tempo Flow'} ·{' '}
            {lesson.recommendedHand === 'both'
              ? 'Both Hands'
              : lesson.recommendedHand === 'right'
                ? 'Right Hand'
                : 'Left Hand'}
          </span>

          <button
            type="button"
            onClick={() => openLesson(lesson, 'concept')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              done || isBlocked
                ? 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
            }`}
          >
            {done ? 'Review' : isBlocked ? 'Preview' : 'Start'}
          </button>
        </div>
      </div>
    );
  };

  const fullCatalogContent = (
    <>
      {/* Curriculum Map, 5-Domain Coverage & Recommended Next Steps */}
      <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-5">
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              <span>Curriculum Map</span>
              <span aria-hidden="true"> · </span>
              <span className="text-slate-600 dark:text-slate-300">
                Level {curriculumOverview.currentLevelId}
                {currentLevelMeta ? `: ${currentLevelMeta.title}` : ''}
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {completedCount} / {LESSONS_CURRICULUM.length} lessons ({progressPct}%)
            </span>
          </div>

          <div className="h-2 rounded-full bg-slate-100 dark:bg-[#0B0E14] overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lesson completion introduces concepts; independent skill mastery is measured separately in Adaptive Drills &amp; Review ({curriculumOverview.skillsMasteredCount} fluent or consistent · {curriculumOverview.skillsPracticedCount} practiced independently).
          </p>
        </div>

        {/* 5-Domain Coverage Strip */}
        <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {curriculumOverview.domains.map((domain) => {
            const isActiveDomain = browseMode === 'domains' && selectedDomain === domain.domainId;
            return (
              <button
                key={domain.domainId}
                type="button"
                onClick={() => {
                  setBrowseMode('domains');
                  setSelectedDomain(domain.domainId);
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors min-h-[44px] ${
                  isActiveDomain
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {domain.code}
                </div>
                <div className="mt-0.5 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {domain.title.split('&')[0].trim()}
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {domain.completedLessons}/{domain.totalLessons} lessons
                </div>
              </button>
            );
          })}
        </div>

        {/* Recommended Next Lessons from Curriculum Graph */}
        {recommendedNextLessons.length > 0 && (
          <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2.5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Suggested Next in Curriculum
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recommendedNextLessons.map((rec) => {
                const target = LESSONS_CURRICULUM.find((l) => l.id === rec.lessonId);
                if (!target) return null;
                return (
                  <div
                    key={rec.lessonId}
                    className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Lesson {rec.order} · Level {rec.levelId} · {CURRICULUM_DOMAINS[rec.primaryDomain].code}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rec.title}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {rec.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openLesson(target, 'concept')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Curriculum View Mode + Search Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] self-start overflow-x-auto"
            role="tablist"
            aria-label="Browse curriculum by"
          >
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'levels'}
              onClick={() => setBrowseMode('levels')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'levels'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Level (1–12)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'domains'}
              onClick={() => setBrowseMode('domains')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'domains'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Domain (A–E)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'pathways'}
              onClick={() => setBrowseMode('pathways')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'pathways'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Pathway (1–6)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={browseMode === 'tracks'}
              onClick={() => setBrowseMode('tracks')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                browseMode === 'tracks'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              By Track (01–06)
            </button>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-80 shrink-0">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={lessonQuery}
                onChange={(e) => setLessonQuery(e.target.value)}
                placeholder={caseSensitive ? 'Search lessons (Case Sensitive)...' : 'Search lessons...'}
                aria-label="Search lessons"
                className="w-full pl-10 pr-3 py-2.5 text-sm rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
              />
            </div>
            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              aria-pressed={caseSensitive}
              title={caseSensitive ? 'Case-sensitive search enabled' : 'Case-insensitive search enabled'}
              aria-label="Toggle case-sensitive lesson search"
              className={`px-3 py-2 text-xs font-mono font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                caseSensitive
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Aa
            </button>
          </div>
        </div>

        {/* Secondary Filter Tabs matching Browse Mode */}
        {browseMode === 'levels' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by level"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedLevel === 'all'}
              onClick={() => setSelectedLevel('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                selectedLevel === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 12 Levels
            </button>
            {CURRICULUM_LEVELS.map((lvl) => {
              const active = selectedLevel === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedLevel(lvl.id)}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Level {lvl.id}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'domains' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by domain"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDomain === 'all'}
              onClick={() => setSelectedDomain('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedDomain === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 5 Domains
            </button>
            {(Object.keys(CURRICULUM_DOMAINS) as CurriculumDomainId[]).map((domainId) => {
              const domain = CURRICULUM_DOMAINS[domainId];
              const active = selectedDomain === domainId;
              return (
                <button
                  key={domainId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedDomain(domainId)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {domain.code}: {domain.title.split('&')[0].trim()}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'pathways' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by vertical pathway"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedPathway === 'all'}
              onClick={() => setSelectedPathway('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedPathway === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All 6 Pathways
            </button>
            {CURRICULUM_PATHWAYS.map((pathway) => {
              const active = selectedPathway === pathway.id;
              return (
                <button
                  key={pathway.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedPathway(pathway.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {pathway.title}
                </button>
              );
            })}
          </div>
        )}

        {browseMode === 'tracks' && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
            role="tablist"
            aria-label="Filter lessons by track"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedTrack === 'all'}
              onClick={() => setSelectedTrack('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                selectedTrack === 'all'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Tracks
            </button>
            {LESSON_TRACKS.map((track) => {
              const active = selectedTrack === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedTrack(track.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {track.number}. {track.title.split('&')[0].split(',')[0].trim()}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Grouped Lesson Sections */}
      {filteredLessons.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No lessons match "{lessonQuery}"{caseSensitive ? ' (case-sensitive).' : '.'}
          </p>
          <div className="mt-3 flex items-center justify-center gap-3">
            {caseSensitive && (
              <button
                type="button"
                onClick={() => setCaseSensitive(false)}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline min-h-[40px] px-3"
              >
                Ignore case
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedLevel('all');
                setSelectedDomain('all');
                setSelectedPathway('all');
                setSelectedTrack('all');
                setLessonQuery('');
              }}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[40px] px-3"
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {browseMode === 'levels' &&
            CURRICULUM_LEVELS.filter((lvl) => selectedLevel === 'all' || lvl.id === selectedLevel).map(
              (lvl) => {
                const levelLessons = filteredLessons.filter(
                  (l) => getNormalizedLesson(l).levelId === lvl.id
                );
                if (levelLessons.length === 0) return null;
                return (
                  <section key={lvl.id} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        Level {lvl.id}. {lvl.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{lvl.outcome}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {levelLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              }
            )}

          {browseMode === 'domains' &&
            (Object.keys(CURRICULUM_DOMAINS) as CurriculumDomainId[])
              .filter((dId) => selectedDomain === 'all' || dId === selectedDomain)
              .map((domainId) => {
                const domain = CURRICULUM_DOMAINS[domainId];
                const domainLessons = filteredLessons.filter((l) => {
                  const norm = getNormalizedLesson(l);
                  return selectedDomain === 'all'
                    ? norm.primaryDomain === domainId
                    : norm.primaryDomain === domainId || norm.domains.includes(domainId);
                });
                if (domainLessons.length === 0) return null;
                return (
                  <section key={domainId} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {domain.code}. {domain.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{domain.summary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {domainLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              })}

          {browseMode === 'pathways' &&
            CURRICULUM_PATHWAYS.filter(
              (p) => selectedPathway === 'all' || p.id === selectedPathway
            ).map((pathway) => {
              const pathwayLessons = filterLessonsByPathway(filteredLessons, pathway.id);
              if (pathwayLessons.length === 0) return null;
              return (
                <section key={pathway.id} className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                      {pathway.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {pathway.progressionSummary}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {pathwayLessons.map(renderLessonCard)}
                  </div>
                </section>
              );
            })}

          {browseMode === 'tracks' &&
            LESSON_TRACKS.filter((t) => selectedTrack === 'all' || t.id === selectedTrack).map(
              (track) => {
                const trackLessons = filteredLessons.filter((l) => l.trackId === track.id);
                if (trackLessons.length === 0) return null;
                return (
                  <section key={track.id} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {track.number}. {track.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{track.summary}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {trackLessons.map(renderLessonCard)}
                    </div>
                  </section>
                );
              }
            )}
        </div>
      )}
    </>
  );

  if (!hasMeaningfulProgress) {
    const startCardHeading =
      completedCount === 0
        ? `Start here → Lesson 1: ${nextRecommendedLesson.title}`
        : `Continue Lesson ${nextRecommendedLesson.order}: ${nextRecommendedLesson.title}`;
    const startCardCta =
      completedCount === 0
        ? 'Start Lesson 1'
        : `Continue Lesson ${nextRecommendedLesson.order}`;

    return (
      <div className="space-y-6">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Academy: Guided Piano Curriculum
        </p>

        {/* Focused Single Starting Point Above the Fold for Beginners */}
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 sm:p-8 space-y-5">
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Lesson {nextRecommendedLesson.order} of {LESSONS_CURRICULUM.length} ·{' '}
            {nextRecommendedLesson.durationMin} min ·{' '}
            {completedCount === 0
              ? 'First step'
              : `${completedCount} completed`}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                {startCardHeading}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {nextRecommendedLesson.subtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={() => openLesson(nextRecommendedLesson, 'concept')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              {startCardCta}
            </button>
          </div>
        </div>

        {/* Collapsible 4-Axis Full Curriculum Browser */}
        <details
          open={catalogExpanded}
          className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]"
        >
          <summary
            onClick={(e) => {
              e.preventDefault();
              setCatalogExpanded((v) => !v);
            }}
            aria-expanded={catalogExpanded}
            className="cursor-pointer list-none px-5 py-4 flex items-center justify-between gap-4 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-2xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <div>
              <span>Browse all {LESSONS_CURRICULUM.length} lessons</span>
              <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                Levels, pathways, domains, and tracks
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                catalogExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </summary>

          <div className="px-5 pb-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] space-y-6">
            {fullCatalogContent}
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Continue Next CTA */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 max-w-2xl">
            Academy: Guided Piano Curriculum
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Twelve progression levels spanning music literacy, technique, harmony, aural musicianship, and creative composition.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openLesson(nextRecommendedLesson, 'concept')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          {completedCount === LESSONS_CURRICULUM.length
            ? 'Review Lesson 1'
            : `Continue Lesson ${nextRecommendedLesson.order}`}
        </button>
      </div>

      {fullCatalogContent}
    </div>
  );
};
