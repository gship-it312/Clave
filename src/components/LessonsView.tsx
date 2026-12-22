import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LESSONS_CURRICULUM,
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
  CurriculumDomainId,
  CurriculumLevelId,
  CurriculumPathwayId,
  PersistedLessonProgressMap,
} from '../learning/curriculumTypes';
import {
  getCurriculumOverviewStats,
  getLessonGraphContext,
  getRecommendedNextLessons,
} from '../learning/curriculumGraph';
import { evaluateLessonCompletionEligibility } from '../learning/lessonCompletion';
import {
  PersistedLearningState,
  refreshAllSkillStatuses,
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
import {
  FULL_CATALOG_PROGRESS_THRESHOLD,
  LessonBrowseMode,
  filterCurriculumLessons,
  pickDefaultInputSectionId,
  selectKeyboardAcceptingSections,
  selectNextRecommendedLesson,
} from '../learning/lessonsCatalogHelpers';
import { PracticeSessionRecord } from '../types/music';
import { pianoSynth } from '../audio/pianoSynth';
import type { CreativePortfolioArtifact } from '../storage/progressStore';
import { LessonsCatalogBrowser } from './LessonsCatalogBrowser';
import { LessonStageHeader } from './lessonsView/LessonStageHeader';
import { LessonStageOneConcept } from './lessonsView/LessonStageOneConcept';
import { LessonStageTwoDrill } from './lessonsView/LessonStageTwoDrill';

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
    flowCountInMode?: 'off' | '3s' | '1-measure';
    flowStartOnFirstCorrectNote?: boolean;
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
  const [browseMode, setBrowseMode] = useState<LessonBrowseMode>('levels');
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
    const keyboardSections = selectKeyboardAcceptingSections(activeLessonNormalized.sections);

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

    const chosenId = pickDefaultInputSectionId(keyboardSections, entry);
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

  const nextRecommendedLesson = useMemo(
    () => selectNextRecommendedLesson(LESSONS_CURRICULUM, recommendedNextLessons, completedSet),
    [recommendedNextLessons, completedSet]
  );

  const filteredLessons = useMemo(
    () =>
      filterCurriculumLessons(LESSONS_CURRICULUM, {
        browseMode,
        selectedLevel,
        selectedDomain,
        selectedPathway,
        selectedTrack,
        lessonQuery,
        caseSensitive,
      }),
    [
      browseMode,
      selectedTrack,
      selectedLevel,
      selectedDomain,
      selectedPathway,
      lessonQuery,
      caseSensitive,
    ]
  );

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
        <LessonStageHeader
          activeLesson={activeLesson}
          totalLessons={LESSONS_CURRICULUM.length}
          isCompleted={isCompleted}
          lessonStage={lessonStage}
          showInstructionalKeyHighlights={showInstructionalKeyHighlights}
          onBackToAllLessons={() => {
            clearDemoTimers();
            setActiveLessonId(null);
            onActiveLessonChange?.(null);
            onClearInitialLesson?.();
          }}
          onToggleKeyHighlights={() => {
            const next = !showInstructionalKeyHighlights;
            setShowInstructionalKeyHighlights(next);
            onUpdatePreferences?.({ showInstructionalKeyHighlights: next });
          }}
          onSelectConcept={() => setLessonStage('concept')}
          onSelectDrill={() => {
            clearDemoTimers();
            setLessonStage('drill');
          }}
        />

        {/* STAGE 1: CONCEPT, INTERACTIVE ACTIVITIES & PEDAGOGICAL FLOW */}
        {lessonStage === 'concept' && (
          <LessonStageOneConcept
            activeLesson={activeLesson}
            completedLessonIds={completedLessonIds}
            lessonProgress={lessonProgress}
            evidenceMap={evidenceMap}
            isActiveLessonBlocked={isActiveLessonBlocked}
            activeMidiNotes={activeMidiNotes}
            playingDemoIdx={playingDemoIdx}
            playingAudioId={playingAudioId}
            activeInputSectionId={activeInputSectionId}
            showInstructionalKeyHighlights={showInstructionalKeyHighlights}
            onOpenLessonById={openLessonById}
            onPracticeSkill={onPracticeSkill}
            onPlayConceptExample={playConceptExample}
            onPlayAudio={playAudioSequence}
            onTriggerNoteOn={onTriggerNoteOn}
            onTriggerPreviewNoteOn={handlePreviewNoteOn}
            onTriggerNoteOff={onTriggerNoteOff}
            onSelectInputSection={handleSelectInputSection}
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
            onOpenPieceInStudio={onOpenPieceInStudio}
            onStartDrill={() => {
              clearDemoTimers();
              setLessonStage('drill');
            }}
          />
        )}

        {/* STAGE 2: LIVE EMBEDDED DRILL (GATED IF REQUIRED PREREQUISITES ARE UNMET) */}
        {lessonStage === 'drill' && (
          <LessonStageTwoDrill
            activeLesson={activeLesson}
            isCompleted={isCompleted}
            isActiveLessonBlocked={isActiveLessonBlocked}
            activeLessonGraphCtx={activeLessonGraphCtx}
            lessonProgress={lessonProgress}
            justPassedSession={justPassedSession}
            drillNeedsRetry={drillNeedsRetry}
            drillCompletionBlockers={drillCompletionBlockers}
            nextLessonAfterActive={nextLessonAfterActive}
            activeMidiNotes={activeMidiNotes}
            sustainActive={sustainActive}
            onSustainToggle={onSustainToggle}
            onTriggerNoteOn={onTriggerNoteOn}
            onTriggerNoteOff={onTriggerNoteOff}
            registerPracticeNoteHandler={registerPracticeNoteHandler}
            onDrillComplete={handleDrillComplete}
            onOpenLibrary={onOpenLibrary}
            learningState={learningState}
            showInstructionalKeyHighlights={showInstructionalKeyHighlights}
            onToggleInstructionalKeyHighlights={(next) => {
              setShowInstructionalKeyHighlights(next);
              onUpdatePreferences?.({ showInstructionalKeyHighlights: next });
            }}
            onUpdateFlowStartPreferences={onUpdatePreferences}
            onOpenLessonById={openLessonById}
            onOpenLesson={openLesson}
            onReturnToConcept={() => setLessonStage('concept')}
            onPracticeSkill={onPracticeSkill}
            onOpenPieceInStudio={onOpenPieceInStudio}
          />
        )}
      </div>
    );
  }

  // CURRICULUM HUB VIEW
  return (
    <LessonsCatalogBrowser
      lessons={LESSONS_CURRICULUM}
      filteredLessons={filteredLessons}
      completedLessonIds={completedLessonIds}
      completedSet={completedSet}
      lessonProgress={lessonProgress}
      evidenceMap={evidenceMap}
      curriculumOverview={curriculumOverview}
      recommendedNextLessons={recommendedNextLessons}
      nextRecommendedLesson={nextRecommendedLesson}
      hasMeaningfulProgress={hasMeaningfulProgress}
      catalogExpanded={catalogExpanded}
      onToggleCatalogExpanded={() => setCatalogExpanded((v) => !v)}
      browseMode={browseMode}
      onBrowseModeChange={setBrowseMode}
      selectedLevel={selectedLevel}
      onSelectLevel={setSelectedLevel}
      selectedDomain={selectedDomain}
      onSelectDomain={setSelectedDomain}
      selectedPathway={selectedPathway}
      onSelectPathway={setSelectedPathway}
      selectedTrack={selectedTrack}
      onSelectTrack={setSelectedTrack}
      lessonQuery={lessonQuery}
      onLessonQueryChange={setLessonQuery}
      caseSensitive={caseSensitive}
      onToggleCaseSensitive={() => setCaseSensitive((v) => !v)}
      onDisableCaseSensitive={() => setCaseSensitive(false)}
      onResetFilters={() => {
        setSelectedLevel('all');
        setSelectedDomain('all');
        setSelectedPathway('all');
        setSelectedTrack('all');
        setLessonQuery('');
      }}
      onOpenLesson={openLesson}
    />
  );
};
