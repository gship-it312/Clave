import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ActiveLocaleCode, getCatalog } from '../i18n';
import {
  type AdaptiveExerciseHistoryEntry,
  appendExerciseHistoryEntry,
  buildCustomExercisePlanItem,
  collectSeenStimulusIds,
  resolveCreativeStageTarget,
  resolveCustomExerciseDifficulty,
  resolveCustomExerciseType,
  selectNextActionablePlanItem,
  selectSkipReplacementPlanItem,
} from '../learning/adaptivePracticeHelpers';
import { ExerciseEvaluationOutcome } from '../learning/exercise/exerciseEvaluator';
import { defaultExerciseRegistry } from '../learning/exercise/exerciseRegistry';
import {
  AuralTaskMode,
  CreativeStageId,
  GeneratedExercise,
} from '../learning/exercise/exerciseTypes';
import {
  CREATIVE_STAGE_CATALOG,
  createDefaultGeneratorConfig,
} from '../learning/exercise/generators';
import {
  AdaptivePracticeItem,
  buildAdaptivePracticePlan,
  buildPracticeBlockSummary,
} from '../learning/learningRecommendations';
import {
  PracticeBlockSessionState,
  createInitialPracticeBlockState,
  markPracticeBlockEnded,
  resolveBlockStateForExerciseStart,
} from '../learning/practiceBlock';
import { getSkillDefinition } from '../learning/skillCatalog';
import {
  getEnabledExerciseTypesForSkill,
  getEnabledSkills,
  isSkillEnabledForLearning,
} from '../learning/skillCapabilityMatrix';
import {
  ExerciseAttemptSummary,
  PersistedLearningState,
  resolveMidiNavigationMapping,
  resolvePracticeLayoutMode,
  resolvePracticeShortcuts,
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
import {
  MidiNavigationMapping,
  PracticeCommandAction,
  PracticeKeyboardShortcuts,
  PracticeLayoutMode,
  PracticeTransportState,
  isContinuousPracticeFeatureEnabled,
} from '../learning/practiceNavigation';
import {
  AuralProgressionStageId,
  STAGE_REQUIRED_TASK_FAMILIES,
  getStageCatalogForSkill,
  selectAdaptiveStageForSkill,
} from '../learning/stageProgression';
import { ExerciseType } from '../learning/skillTypes';
import type { SustainChangeEvent } from '../midi/midiEventNormalizer';
import {
  CreativePortfolioArtifact,
  RepertoireExposureRecord,
  getSeenStimulusIdsFromExposure,
} from '../storage/progressStore';
import { Piece, PracticeSessionRecord } from '../types/music';
import type { PracticeLoopRequest } from '../hooks/usePracticeSession';
import { AdaptivePracticePlanOverview } from './AdaptivePracticePlanOverview';
import { AdaptivePracticeSummaryCard } from './AdaptivePracticeSummaryCard';
import { ContinuousPracticeDock } from './ContinuousPracticeDock';
import { ExerciseRunner } from './ExerciseRunner';
import { PracticeNavigationSettingsModal } from './PracticeNavigationSettingsModal';
import { PracticeToolbar } from './PracticeToolbar';
import { PracticeWorkspace } from './PracticeWorkspace';

interface AdaptivePracticeViewProps {
  learningState: PersistedLearningState;
  completedLessonIds: string[];
  activePiece: Piece;
  customPieces?: Piece[];
  repertoireExposure?: RepertoireExposureRecord[];
  rehearsedPieceIds?: string[];
  onExcerptExposed?: (exercise: GeneratedExercise) => void;
  practiceModeTab: 'adaptive' | 'repertoire';
  onChangePracticeModeTab: (tab: 'adaptive' | 'repertoire') => void;
  preferredSkillId: string | null;
  onClearPreferredSkill: () => void;
  initialLoopRequest?: PracticeLoopRequest | null;
  onPracticeSkill?: (skillId: string) => void;
  activeMidiNotes?: Set<number>;
  sustainActive: boolean;
  onSustainToggle: (next: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onTriggerNoteOff: (midi: number) => void;
  registerPracticeNoteHandler: (
    fn: (
      midi: number,
      velocity: number,
      source: 'mouse' | 'touch' | 'midi' | 'qwerty',
      eventTimeMs?: number
    ) => void
  ) => void;
  onAttemptRecorded: (summary: ExerciseAttemptSummary) => void;
  onSessionComplete: (record: PracticeSessionRecord) => void;
  onOpenLibrary: () => void;
  onUpdatePreferences: (prefs: {
    dailyGoalMinutes?: number;
    hintsEnabledByDefault?: boolean;
    showInstructionalKeyHighlights?: boolean;
    practiceLayoutMode?: PracticeLayoutMode;
    practiceShortcuts?: PracticeKeyboardShortcuts;
    midiNavigationMapping?: MidiNavigationMapping;
    flowCountInMode?: 'off' | '3s' | '1-measure';
    flowStartOnFirstCorrectNote?: boolean;
  }) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenAcademy?: () => void;
  onOpenReview?: () => void;
  registerSustainConsumer?: (handler: (ev: SustainChangeEvent) => void) => () => void;
  onReleaseSessionPedalAndNotes?: (reason: 'session-end' | 'source-switch') => void;
  midiDeviceConnected?: boolean;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  onRegisterPracticeCommandHandler?: (
    handler: ((action: PracticeCommandAction) => void) | null
  ) => void;
  onMobileContinuousDockActiveChange?: (active: boolean) => void;
  locale?: ActiveLocaleCode;
}

export const AdaptivePracticeView: React.FC<AdaptivePracticeViewProps> = ({
  learningState,
  completedLessonIds,
  activePiece,
  customPieces = [],
  repertoireExposure = [],
  rehearsedPieceIds = [],
  onExcerptExposed,
  practiceModeTab,
  onChangePracticeModeTab,
  preferredSkillId,
  onClearPreferredSkill,
  initialLoopRequest = null,
  onPracticeSkill,
  activeMidiNotes,
  sustainActive,
  onSustainToggle,
  onTriggerNoteOn,
  onTriggerNoteOff,
  registerPracticeNoteHandler,
  onAttemptRecorded,
  onSessionComplete,
  onOpenLibrary,
  onUpdatePreferences,
  onOpenLesson,
  onOpenAcademy,
  onOpenReview,
  registerSustainConsumer,
  onReleaseSessionPedalAndNotes,
  midiDeviceConnected = false,
  onSaveCreativeArtifact,
  onRegisterPracticeCommandHandler,
  onMobileContinuousDockActiveChange,
  locale = 'en',
}) => {
  const practiceCatalog = getCatalog(locale).practice;
  const [sessionMinutes, setSessionMinutes] = useState<number>(
    learningState.preferences.dailyGoalMinutes || 10
  );
  const [hintsEnabledByDefault, setHintsEnabledByDefault] = useState<boolean>(
    learningState.preferences.hintsEnabledByDefault
  );
  const [showInstructionalKeyHighlights, setShowInstructionalKeyHighlights] = useState<boolean>(
    () => resolveShowInstructionalKeyHighlights(learningState.preferences)
  );
  const [practiceLayoutMode, setPracticeLayoutMode] = useState<PracticeLayoutMode>(() =>
    resolvePracticeLayoutMode(learningState.preferences)
  );
  const [practiceShortcuts, setPracticeShortcuts] = useState<PracticeKeyboardShortcuts>(() =>
    resolvePracticeShortcuts(learningState.preferences)
  );
  const [midiNavigationMapping, setMidiNavigationMapping] = useState<MidiNavigationMapping>(() =>
    resolveMidiNavigationMapping(learningState.preferences)
  );
  useEffect(() => {
    setHintsEnabledByDefault(learningState.preferences.hintsEnabledByDefault);
    setShowInstructionalKeyHighlights(
      resolveShowInstructionalKeyHighlights(learningState.preferences)
    );
    setPracticeLayoutMode(resolvePracticeLayoutMode(learningState.preferences));
    setPracticeShortcuts(resolvePracticeShortcuts(learningState.preferences));
    setMidiNavigationMapping(resolveMidiNavigationMapping(learningState.preferences));
  }, [learningState.preferences]);
  const isSightReadingChallenge = !showInstructionalKeyHighlights && !hintsEnabledByDefault;
  const continuousFeatureEnabled = isContinuousPracticeFeatureEnabled();
  const effectiveLayoutMode: PracticeLayoutMode = continuousFeatureEnabled
    ? practiceLayoutMode
    : 'classic';
  const [navSettingsOpen, setNavSettingsOpen] = useState<boolean>(false);
  const [skippedSkillIds, setSkippedSkillIds] = useState<string[]>([]);
  const [customSkillId, setCustomSkillId] = useState<string>(
    preferredSkillId && isSkillEnabledForLearning(preferredSkillId)
      ? preferredSkillId
      : 'treble-clef-lines-spaces'
  );
  useEffect(() => {
    if (preferredSkillId && isSkillEnabledForLearning(preferredSkillId)) {
      setCustomSkillId(preferredSkillId);
    }
  }, [preferredSkillId]);
  const [customExerciseType, setCustomExerciseType] = useState<ExerciseType | 'auto'>('auto');
  const [customStageOverride, setCustomStageOverride] = useState<string>('auto');
  const [customAuralTaskMode, setCustomAuralTaskMode] = useState<AuralTaskMode | 'auto'>('auto');
  const [seedNonce, setSeedNonce] = useState<number>(0);
  const seedNonceRef = useRef<number>(seedNonce);
  seedNonceRef.current = seedNonce;

  // Active adaptive session state with continuous exercise history
  const [exerciseHistory, setExerciseHistory] = useState<AdaptiveExerciseHistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const exerciseHistoryRef = useRef<AdaptiveExerciseHistoryEntry[]>(exerciseHistory);
  exerciseHistoryRef.current = exerciseHistory;
  const historyIndexRef = useRef<number>(historyIndex);
  historyIndexRef.current = historyIndex;
  const entryCounterRef = useRef<number>(0);

  const currentHistoryEntry =
    historyIndex >= 0 && historyIndex < exerciseHistory.length
      ? exerciseHistory[historyIndex]
      : null;
  const activeExercise = currentHistoryEntry?.exercise ?? null;
  const activePlanItem = currentHistoryEntry?.planItem ?? null;

  const [activeTransport, setActiveTransport] = useState<PracticeTransportState | null>(null);
  const [repertoireTransport, setRepertoireTransport] = useState<PracticeTransportState | null>(null);
  const activeTransportRef = useRef<PracticeTransportState | null>(activeTransport);
  activeTransportRef.current = activeTransport;
  const repertoireTransportRef = useRef<PracticeTransportState | null>(repertoireTransport);
  repertoireTransportRef.current = repertoireTransport;
  const runnerActionsRef = useRef<{ repeat: () => void } | null>(null);
  const handleRegisterRunnerActions = useCallback((actions: { repeat: () => void } | null) => {
    runnerActionsRef.current = actions;
  }, []);

  const [sessionAttempts, setSessionAttempts] = useState<ExerciseAttemptSummary[]>([]);
  const [blockState, setBlockState] = useState<PracticeBlockSessionState>(() =>
    createInitialPracticeBlockState()
  );
  const blockStateRef = useRef<PracticeBlockSessionState>(blockState);
  blockStateRef.current = blockState;
  const sessionBlockId = blockState.blockId;
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const ensureActivePracticeBlock = useCallback(() => {
    const { nextState, startedNewBlock } = resolveBlockStateForExerciseStart(blockStateRef.current);
    if (startedNewBlock) {
      blockStateRef.current = nextState;
      setBlockState(nextState);
      setSessionAttempts([]);
      setExerciseHistory([]);
      setHistoryIndex(-1);
      exerciseHistoryRef.current = [];
      historyIndexRef.current = -1;
    }
  }, []);

  const pushExerciseToHistory = useCallback(
    (planItem: AdaptivePracticeItem, exercise: GeneratedExercise) => {
      ensureActivePracticeBlock();
      entryCounterRef.current += 1;
      const entryKey = `${exercise.id}-${entryCounterRef.current}`;
      const { nextHistory, nextIndex } = appendExerciseHistoryEntry({
        history: exerciseHistoryRef.current,
        currentIndex: historyIndexRef.current,
        entry: {
          key: entryKey,
          planItem,
          exercise,
          outcome: null,
          attemptRecorded: false,
        },
      });
      exerciseHistoryRef.current = nextHistory;
      historyIndexRef.current = nextIndex;
      setExerciseHistory(nextHistory);
      setHistoryIndex(nextIndex);
      setShowSummary(false);
    },
    [ensureActivePracticeBlock]
  );

  const endActivePracticeBlock = useCallback(() => {
    onReleaseSessionPedalAndNotes?.('session-end');
    const ended = markPracticeBlockEnded(blockStateRef.current);
    blockStateRef.current = ended;
    setBlockState(ended);
    historyIndexRef.current = -1;
    setHistoryIndex(-1);
    setShowSummary(true);
  }, [onReleaseSessionPedalAndNotes]);

  const supportedSkills = useMemo(() => {
    return getEnabledSkills();
  }, []);

  const customSkillSupportedTypes = useMemo(() => {
    return getEnabledExerciseTypesForSkill(customSkillId);
  }, [customSkillId]);

  const customStageCatalog = useMemo(() => {
    return getStageCatalogForSkill(customSkillId);
  }, [customSkillId]);

  const customStageSelection = useMemo(() => {
    if (customStageCatalog.length === 0) return null;
    return selectAdaptiveStageForSkill({
      skillId: customSkillId,
      evidence: learningState.skillEvidence[customSkillId],
      reviewState: learningState.reviewStates[customSkillId] ?? null,
      attemptSummaries: learningState.attemptSummaries,
      evidenceMap: learningState.skillEvidence,
      explicitStageOverride: customStageOverride !== 'auto' ? customStageOverride : undefined,
    });
  }, [customStageCatalog, customSkillId, customStageOverride, learningState]);

  const seenStimulusIds = useMemo(
    () =>
      collectSeenStimulusIds(
        getSeenStimulusIdsFromExposure(repertoireExposure),
        learningState.attemptSummaries
      ),
    [learningState.attemptSummaries, repertoireExposure]
  );

  const customStageTaskModes = useMemo(() => {
    if (customSkillId !== 'melody-imitation-memory' || !customStageSelection) return [];
    const req = STAGE_REQUIRED_TASK_FAMILIES[customStageSelection.selectedStage as AuralProgressionStageId];
    return req ? [...req] : [];
  }, [customSkillId, customStageSelection]);

  const plan = useMemo(() => {
    return buildAdaptivePracticePlan(learningState, {
      sessionMinutes,
      completedLessonIds,
      activePiece: { id: activePiece.id, title: activePiece.title },
      customPieces,
      repertoireExposureRecords: repertoireExposure,
      rehearsedPieceIds,
      skippedSkillIds,
      preferredSkillId: preferredSkillId ?? undefined,
      seed: seedNonce > 0 ? seedNonce * 977 + 13 : undefined,
    });
  }, [learningState, sessionMinutes, completedLessonIds, activePiece, customPieces, repertoireExposure, rehearsedPieceIds, skippedSkillIds, preferredSkillId, seedNonce]);

  const launchPlanItem = useCallback(
    (item: AdaptivePracticeItem, customSeedOffset = 0) => {
      setErrorNotice(null);
      if (item.role === 'repertoire-optional' || !item.generatorConfig) {
        onChangePracticeModeTab('repertoire');
        return;
      }

      const config =
        customSeedOffset === 0
          ? item.generatorConfig
          : {
              ...item.generatorConfig,
              seed: item.generatorConfig.seed + customSeedOffset,
              constraints: {
                ...item.generatorConfig.constraints,
                recentFingerprints: learningState.recentFingerprints,
                seenStimulusIds,
                repertoireExposureRecords: repertoireExposure,
                rehearsedPieceIds,
                customRepertoirePieces: customPieces,
              },
            };

      const res = defaultExerciseRegistry.generate(config);
      if (!res.ok) {
        setErrorNotice(`Could not generate exercise: ${res.errors.join(' ')}`);
        return;
      }

      pushExerciseToHistory(item, res.exercise);
    },
    [learningState.recentFingerprints, seenStimulusIds, repertoireExposure, rehearsedPieceIds, customPieces, onChangePracticeModeTab, pushExerciseToHistory]
  );

  const launchCustomExercise = () => {
    setErrorNotice(null);
    const chosenType = resolveCustomExerciseType({
      customExerciseType,
      supportedTypes: customSkillSupportedTypes,
      stageSelection: customStageSelection,
    });

    if (!chosenType) {
      const def = getSkillDefinition(customSkillId);
      setErrorNotice(
        `${def?.title ?? customSkillId} does not have an interactive generator in this release yet. Choose another skill below or explore its Academy lesson.`
      );
      return;
    }

    const ev = learningState.skillEvidence[customSkillId];
    const def = getSkillDefinition(customSkillId);
    const targetDifficulty = resolveCustomExerciseDifficulty(def?.difficultyRange, ev);

    const config = createDefaultGeneratorConfig({
      skillId: customSkillId,
      exerciseType: chosenType,
      seed: Date.now() + seedNonce * 31,
      difficulty: targetDifficulty,
      pedagogicalStage: customStageSelection?.selectedStage,
      auralTaskMode:
        customSkillId === 'melody-imitation-memory'
          ? (customAuralTaskMode !== 'auto'
              ? customAuralTaskMode
              : customStageSelection?.recommendedTaskMode)
          : undefined,
      seenStimulusIds,
      repertoireExposureRecords: repertoireExposure,
      rehearsedPieceIds,
      customRepertoirePieces: customPieces,
      recentFingerprints: learningState.recentFingerprints,
    });

    if (!config) {
      setErrorNotice('Could not create generator settings for that skill.');
      return;
    }

    const res = defaultExerciseRegistry.generate(config);
    if (!res.ok) {
      setErrorNotice(`Generator error: ${res.errors.join(' ')}`);
      return;
    }

    pushExerciseToHistory(
      buildCustomExercisePlanItem({
        skillId: customSkillId,
        skillTitle: def?.title ?? customSkillId,
        exerciseType: chosenType,
        evidence: ev,
        config,
        stageSelection: customStageSelection,
      }),
      res.exercise
    );
  };

  const launchCreativeStage = useCallback(
    (stageId: CreativeStageId) => {
      setErrorNotice(null);
      const { targetSkillId, chosenType } = resolveCreativeStageTarget(stageId);
      const config = createDefaultGeneratorConfig({
        skillId: targetSkillId,
        exerciseType: chosenType,
        seed: Date.now() + seedNonce * 37,
        pedagogicalStage: stageId,
        seenStimulusIds,
        customRepertoirePieces: customPieces,
        recentFingerprints: learningState.recentFingerprints,
      });
      if (!config) {
        setErrorNotice(`Could not configure Creative Independence Stage ${stageId}.`);
        return;
      }
      const res = defaultExerciseRegistry.generate(config);
      if (!res.ok) {
        setErrorNotice(`Creative stage error: ${res.errors.join(' ')}`);
        return;
      }
      const stageMeta = CREATIVE_STAGE_CATALOG.find((s) => s.stageId === stageId);
      pushExerciseToHistory(
        {
          id: `creative-${stageId}`,
          role: 'learner-choice',
          skillId: targetSkillId,
          skillTitle: stageMeta?.label ?? `Creative Stage ${stageId}`,
          exerciseType: chosenType,
          estimatedMinutes: 4,
          priorityScore: 100,
          reason: stageMeta?.description ?? 'Independent creative decision-making over explicit musical constraints.',
          evidenceSummary: `Stage ${stageId} creative brief · multi-solution constraint evaluator`,
          generatorConfig: config,
          pedagogicalStage: stageId,
          pedagogicalStageLabel: stageMeta?.label,
          optional: false,
        },
        res.exercise
      );
    },
    [seedNonce, seenStimulusIds, customPieces, learningState.recentFingerprints, pushExerciseToHistory]
  );

  const handleAttemptRecorded = useCallback(
    (summary: ExerciseAttemptSummary, outcome: ExerciseEvaluationOutcome) => {
      onAttemptRecorded(summary);
      setSessionAttempts((prev) => [...prev, summary]);
      const idx = historyIndexRef.current;
      if (idx >= 0) {
        setExerciseHistory((prev) =>
          prev.map((entry, entryIdx) =>
            entryIdx === idx
              ? { ...entry, outcome, attemptRecorded: true }
              : entry
          )
        );
      }
    },
    [onAttemptRecorded]
  );

  const handlePreviousExercise = useCallback(() => {
    const idx = historyIndexRef.current;
    if (idx <= 0) return;
    onReleaseSessionPedalAndNotes?.('session-end');
    const nextIdx = idx - 1;
    historyIndexRef.current = nextIdx;
    setHistoryIndex(nextIdx);
  }, [onReleaseSessionPedalAndNotes]);

  const handleAdvanceNext = useCallback(() => {
    onReleaseSessionPedalAndNotes?.('session-end');
    const idx = historyIndexRef.current;
    const hist = exerciseHistoryRef.current;
    if (idx >= 0 && idx < hist.length - 1) {
      const nextIdx = idx + 1;
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
      return;
    }

    const currentEntry = idx >= 0 ? hist[idx] : null;
    const nextItem = selectNextActionablePlanItem(plan.items, currentEntry?.planItem.id);
    if (nextItem) {
      const nextSeed = seedNonceRef.current + 1;
      seedNonceRef.current = nextSeed;
      setSeedNonce(nextSeed);
      launchPlanItem(nextItem, nextSeed * 19);
    } else if (activePlanItem?.generatorConfig) {
      const nextSeed = seedNonceRef.current + 1;
      seedNonceRef.current = nextSeed;
      setSeedNonce(nextSeed);
      launchPlanItem(activePlanItem, nextSeed * 19);
    } else {
      endActivePracticeBlock();
    }
  }, [plan.items, activePlanItem, launchPlanItem, endActivePracticeBlock, onReleaseSessionPedalAndNotes]);

  const handleSkipCurrent = useCallback(() => {
    onReleaseSessionPedalAndNotes?.('session-end');
    if (activePlanItem?.skillId) {
      setSkippedSkillIds((prev) =>
        prev.includes(activePlanItem.skillId!) ? prev : [...prev, activePlanItem.skillId!]
      );
    }
    if (preferredSkillId && activePlanItem?.skillId === preferredSkillId) {
      onClearPreferredSkill();
    }
    const otherItem = selectSkipReplacementPlanItem(plan.items, activePlanItem?.id);
    if (otherItem) {
      const nextSeed = seedNonceRef.current + 1;
      seedNonceRef.current = nextSeed;
      setSeedNonce(nextSeed);
      launchPlanItem(otherItem, nextSeed * 23);
    } else {
      historyIndexRef.current = -1;
      setHistoryIndex(-1);
    }
  }, [activePlanItem, preferredSkillId, onClearPreferredSkill, plan.items, launchPlanItem, onReleaseSessionPedalAndNotes]);

  const handleBackToPlan = useCallback(() => {
    onReleaseSessionPedalAndNotes?.('session-end');
    historyIndexRef.current = -1;
    setHistoryIndex(-1);
  }, [onReleaseSessionPedalAndNotes]);

  const mobileContinuousDockActive =
    effectiveLayoutMode === 'continuous' &&
    ((practiceModeTab === 'adaptive' && activeExercise !== null) ||
      practiceModeTab === 'repertoire');

  useEffect(() => {
    onMobileContinuousDockActiveChange?.(mobileContinuousDockActive);
    return () => {
      onMobileContinuousDockActiveChange?.(false);
    };
  }, [mobileContinuousDockActive, onMobileContinuousDockActiveChange]);

  useEffect(() => {
    if (!onRegisterPracticeCommandHandler) return;
    const handler = (action: PracticeCommandAction) => {
      if (practiceModeTab === 'adaptive' && historyIndexRef.current >= 0) {
        if (action === 'previous') {
          handlePreviousExercise();
        } else if (action === 'next') {
          handleAdvanceNext();
        } else if (action === 'repeat') {
          runnerActionsRef.current?.repeat();
        } else if (action === 'pauseResume') {
          const t = activeTransportRef.current;
          if (t?.hasPlayPause && t.togglePlayPause) {
            t.togglePlayPause();
          }
        }
      } else if (practiceModeTab === 'repertoire') {
        if (action === 'repeat') {
          repertoireTransportRef.current?.repeat?.();
        } else if (action === 'pauseResume') {
          const t = repertoireTransportRef.current;
          if (t?.hasPlayPause && t.togglePlayPause) {
            t.togglePlayPause();
          }
        }
      }
    };
    onRegisterPracticeCommandHandler(handler);
    return () => {
      onRegisterPracticeCommandHandler(null);
    };
  }, [
    onRegisterPracticeCommandHandler,
    practiceModeTab,
    handlePreviousExercise,
    handleAdvanceNext,
  ]);

  const blockSummary = useMemo(() => {
    if (!showSummary) return null;
    return buildPracticeBlockSummary({
      sessionAttempts,
      updatedState: learningState,
      completedLessonIds,
    });
  }, [showSummary, sessionAttempts, learningState, completedLessonIds]);

  return (
    <div className="space-y-5">
      {/* Workspace Mode Bar: Adaptive Practice vs Repertoire Studio */}
      <PracticeToolbar
        practiceModeTab={practiceModeTab}
        onChangePracticeModeTab={onChangePracticeModeTab}
        sessionMinutes={sessionMinutes}
        onChangeSessionMinutes={(val) => {
          setSessionMinutes(val);
          onUpdatePreferences({ dailyGoalMinutes: val });
        }}
        hintsEnabledByDefault={hintsEnabledByDefault}
        onToggleHints={() => {
          const next = !hintsEnabledByDefault;
          setHintsEnabledByDefault(next);
          onUpdatePreferences({ hintsEnabledByDefault: next });
        }}
        showInstructionalKeyHighlights={showInstructionalKeyHighlights}
        onToggleKeyHighlights={() => {
          const next = !showInstructionalKeyHighlights;
          setShowInstructionalKeyHighlights(next);
          onUpdatePreferences({ showInstructionalKeyHighlights: next });
        }}
        isSightReadingChallenge={isSightReadingChallenge}
        onToggleSightReadingChallenge={() => {
          const nextChallenge = !isSightReadingChallenge;
          const nextValue = !nextChallenge;
          setShowInstructionalKeyHighlights(nextValue);
          setHintsEnabledByDefault(nextValue);
          onUpdatePreferences({
            showInstructionalKeyHighlights: nextValue,
            hintsEnabledByDefault: nextValue,
          });
        }}
        continuousFeatureEnabled={continuousFeatureEnabled}
        effectiveLayoutMode={effectiveLayoutMode}
        onChangeLayoutMode={(mode) => {
          setPracticeLayoutMode(mode);
          onUpdatePreferences({ practiceLayoutMode: mode });
        }}
        midiNavigationEnabled={midiNavigationMapping.enabled}
        onOpenNavigationSettings={() => setNavSettingsOpen(true)}
        locale={locale}
      />

      {/* MODE B: EXISTING REPERTOIRE STUDIO */}
      {practiceModeTab === 'repertoire' && (
        <PracticeWorkspace
          piece={activePiece}
          initialLoopRequest={initialLoopRequest}
          activeMidiNotes={activeMidiNotes}
          sustainActive={sustainActive}
          onSustainToggle={onSustainToggle}
          onTriggerNoteOn={onTriggerNoteOn}
          onTriggerNoteOff={onTriggerNoteOff}
          registerPracticeNoteHandler={registerPracticeNoteHandler}
          registerSustainConsumer={registerSustainConsumer}
          onReleaseSessionPedalAndNotes={onReleaseSessionPedalAndNotes}
          onSessionComplete={onSessionComplete}
          onPieceSkillEvidenceRecorded={onAttemptRecorded}
          onOpenLibrary={onOpenLibrary}
          onPracticeSkill={onPracticeSkill}
          onOpenLesson={onOpenLesson}
          onOpenReview={onOpenReview}
          learningState={learningState}
          completedLessonIds={completedLessonIds}
          showInstructionalKeyHighlights={showInstructionalKeyHighlights}
          onUpdateFlowStartPreferences={onUpdatePreferences}
          onTransportStateChange={setRepertoireTransport}
          showMobileContinuousDock={effectiveLayoutMode === 'continuous'}
          onBackToPlan={() => onChangePracticeModeTab('adaptive')}
          onOpenNavigationSettings={() => setNavSettingsOpen(true)}
        />
      )}

      {/* MODE A: ADAPTIVE PRACTICE */}
      {practiceModeTab === 'adaptive' && (
        <div className="space-y-6">
          {errorNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs font-medium text-amber-900 dark:text-amber-200"
            >
              {errorNotice}
            </div>
          )}

          {plan.unavailableOverrideReason && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
            >
              <span>{plan.unavailableOverrideReason}</span>
              <button
                type="button"
                onClick={onClearPreferredSkill}
                className="font-medium underline whitespace-nowrap shrink-0"
              >
                {practiceCatalog.dismiss}
              </button>
            </div>
          )}

          {plan.curriculumNotice && !plan.unavailableOverrideReason && (
            <div
              role="status"
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300"
            >
              <span>{plan.curriculumNotice}</span>
              {onOpenAcademy && (
                <button
                  type="button"
                  onClick={onOpenAcademy}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  {practiceCatalog.openAcademy}
                </button>
              )}
            </div>
          )}

          {/* Active Exercise Runner */}
          {activeExercise && currentHistoryEntry && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {activePlanItem
                    ? (
                        {
                          'due-review': practiceCatalog.roleDueReview,
                          'weak-focus': practiceCatalog.roleWeakFocus,
                          reinforcement: practiceCatalog.roleReinforcement,
                          transfer: practiceCatalog.roleTransfer,
                          'learner-choice': practiceCatalog.roleLearnerChoice,
                          'repertoire-optional': practiceCatalog.roleRepertoireOptional,
                        } as const
                      )[activePlanItem.role]
                    : practiceCatalog.adaptiveTab}
                  {exerciseHistory.length > 0 &&
                    ` · ${practiceCatalog.exerciseProgress
                      .replace('{current}', String(historyIndex + 1))
                      .replace('{total}', String(exerciseHistory.length))}`}
                  {sessionAttempts.length > 0 &&
                    ` · ${practiceCatalog.completedProgress.replace('{count}', String(sessionAttempts.length))}`}
                </span>
                <button
                  type="button"
                  onClick={handleBackToPlan}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {practiceCatalog.backToPlan}
                </button>
              </div>

              <ExerciseRunner
                key={currentHistoryEntry.key}
                exercise={activeExercise}
                sessionId={sessionBlockId}
                recommendationReason={activePlanItem?.reason}
                targetSkillTitle={activePlanItem?.skillTitle}
                activeMidiNotes={activeMidiNotes}
                sustainActive={sustainActive}
                onSustainToggle={onSustainToggle}
                registerSustainConsumer={registerSustainConsumer}
                midiDeviceConnected={midiDeviceConnected}
                onTriggerNoteOn={onTriggerNoteOn}
                onTriggerNoteOff={onTriggerNoteOff}
                registerPracticeNoteHandler={registerPracticeNoteHandler}
                onAttemptRecorded={handleAttemptRecorded}
                onSessionComplete={onSessionComplete}
                onOpenLibrary={onOpenLibrary}
                onNextExercise={handleAdvanceNext}
                canGoPrevious={historyIndex > 0}
                onPreviousExercise={handlePreviousExercise}
                compactMobileLayout={effectiveLayoutMode === 'continuous'}
                initialCompletedOutcome={currentHistoryEntry.outcome}
                initialAttemptRecorded={currentHistoryEntry.attemptRecorded}
                onTransportStateChange={setActiveTransport}
                onRegisterRunnerActions={handleRegisterRunnerActions}
                onRegenerateVariation={() => {
                  if (activePlanItem) {
                    const nextSeed = seedNonceRef.current + 1;
                    seedNonceRef.current = nextSeed;
                    setSeedNonce(nextSeed);
                    launchPlanItem(activePlanItem, nextSeed * 17);
                  }
                }}
                onSkipExercise={handleSkipCurrent}
                onEndBlock={endActivePracticeBlock}
                hintsDefaultOn={hintsEnabledByDefault}
                keyHighlightsDefaultOn={showInstructionalKeyHighlights}
                onSaveCreativeArtifact={onSaveCreativeArtifact}
                onExcerptExposed={onExcerptExposed}
              />

              {effectiveLayoutMode === 'continuous' && (
                <ContinuousPracticeDock
                  mode="exercise"
                  canGoPrevious={historyIndex > 0}
                  onPrevious={handlePreviousExercise}
                  onRepeat={() => runnerActionsRef.current?.repeat()}
                  transport={activeTransport}
                  isCompleted={Boolean(currentHistoryEntry.outcome?.completed)}
                  onNext={handleAdvanceNext}
                  onBackToPlan={handleBackToPlan}
                  onOpenControls={() => setNavSettingsOpen(true)}
                  exercisePositionLabel={`${historyIndex + 1}/${exerciseHistory.length}`}
                />
              )}
            </div>
          )}

          {/* End-of-Session Multi-Aspect Summary */}
          {!activeExercise && showSummary && blockSummary && (
            <AdaptivePracticeSummaryCard
              blockSummary={blockSummary}
              onClose={() => setShowSummary(false)}
              onPracticeNext={launchPlanItem}
            />
          )}

          {/* Plan Overview & Custom Skill Launcher */}
          {!activeExercise && (
            <AdaptivePracticePlanOverview
              plan={plan}
              skippedSkillIds={skippedSkillIds}
              onSkipSkill={(skillId) =>
                setSkippedSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]))
              }
              onRestoreSkipped={() => setSkippedSkillIds([])}
              onLaunchPlanItem={launchPlanItem}
              onOpenLesson={onOpenLesson}
              onOpenAcademy={onOpenAcademy}
              supportedSkills={supportedSkills}
              customSkillId={customSkillId}
              onChangeCustomSkillId={(skillId) => {
                setCustomSkillId(skillId);
                setCustomExerciseType('auto');
                setCustomStageOverride('auto');
                setCustomAuralTaskMode('auto');
              }}
              customExerciseType={customExerciseType}
              onChangeCustomExerciseType={setCustomExerciseType}
              customSkillSupportedTypes={customSkillSupportedTypes}
              customStageCatalog={customStageCatalog}
              customStageOverride={customStageOverride}
              onChangeCustomStageOverride={(stageId) => {
                setCustomStageOverride(stageId);
                setCustomAuralTaskMode('auto');
              }}
              customStageSelection={customStageSelection}
              customStageTaskModes={customStageTaskModes}
              customAuralTaskMode={customAuralTaskMode}
              onChangeCustomAuralTaskMode={setCustomAuralTaskMode}
              onLaunchCustomExercise={launchCustomExercise}
              onRefreshRecommendations={() => setSeedNonce((n) => n + 1)}
              onLaunchCreativeStage={launchCreativeStage}
              locale={locale}
            />
          )}
        </div>
      )}

      <PracticeNavigationSettingsModal
        open={navSettingsOpen}
        onClose={() => setNavSettingsOpen(false)}
        layoutMode={effectiveLayoutMode}
        onChangeLayoutMode={(mode) => {
          setPracticeLayoutMode(mode);
          onUpdatePreferences({ practiceLayoutMode: mode });
        }}
        shortcuts={practiceShortcuts}
        onChangeShortcuts={(next) => {
          setPracticeShortcuts(next);
          onUpdatePreferences({ practiceShortcuts: next });
        }}
        midiMapping={midiNavigationMapping}
        onChangeMidiMapping={(next) => {
          setMidiNavigationMapping(next);
          onUpdatePreferences({ midiNavigationMapping: next });
        }}
      />
    </div>
  );
};
