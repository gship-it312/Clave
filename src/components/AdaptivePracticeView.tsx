import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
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
  RecommendationRole,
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
  resolveShowInstructionalKeyHighlights,
} from '../learning/skillTracker';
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
import { ExerciseRunner } from './ExerciseRunner';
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
}

const ROLE_LABELS: Readonly<Record<RecommendationRole, string>> = {
  'due-review': 'Due Review',
  'weak-focus': 'Focused Practice',
  reinforcement: 'Skill Reinforcement',
  transfer: 'Transfer Practice',
  'learner-choice': 'Your Choice',
  'repertoire-optional': 'Optional Repertoire',
};

const EXERCISE_TYPE_LABELS: Readonly<Record<ExerciseType, string>> = {
  'staff-note-identification': 'Staff Note Reading',
  'keyboard-note-finding': 'Keyboard Finding',
  'interval-identification': 'Interval Identification',
  'note-sequence-performance': 'Note Sequence Playing',
  'rhythm-clap-or-tap': 'Rhythm Pattern Recognition',
  'rhythm-performance': 'Rhythm Tapping',
  'hand-coordination': 'Hand Coordination',
  'chord-identification': 'Chord Identification',
  'scale-practice': 'Scale Practice',
  'simple-sight-reading': 'Sight-Reading',
  'melody-imitation': 'Melody Imitation',
  'sound-to-note': 'Ear to Note',
  'note-to-sound': 'Note to Sound',
};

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
}) => {
  const [sessionMinutes, setSessionMinutes] = useState<number>(
    learningState.preferences.dailyGoalMinutes || 10
  );
  const [hintsEnabledByDefault, setHintsEnabledByDefault] = useState<boolean>(
    learningState.preferences.hintsEnabledByDefault
  );
  const [showInstructionalKeyHighlights, setShowInstructionalKeyHighlights] = useState<boolean>(
    () => resolveShowInstructionalKeyHighlights(learningState.preferences)
  );
  useEffect(() => {
    setHintsEnabledByDefault(learningState.preferences.hintsEnabledByDefault);
    setShowInstructionalKeyHighlights(
      resolveShowInstructionalKeyHighlights(learningState.preferences)
    );
  }, [learningState.preferences]);
  const isSightReadingChallenge = !showInstructionalKeyHighlights && !hintsEnabledByDefault;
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

  // Active adaptive session state
  const [activeExercise, setActiveExercise] = useState<GeneratedExercise | null>(null);
  const [activePlanItem, setActivePlanItem] = useState<AdaptivePracticeItem | null>(null);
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
    }
  }, []);

  const endActivePracticeBlock = useCallback(() => {
    const ended = markPracticeBlockEnded(blockStateRef.current);
    blockStateRef.current = ended;
    setBlockState(ended);
    setActiveExercise(null);
    setShowSummary(true);
  }, []);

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

  const seenStimulusIds = useMemo(() => {
    const ids = new Set<string>(getSeenStimulusIdsFromExposure(repertoireExposure));
    for (const a of learningState.attemptSummaries) {
      if (a.stimulusId) ids.add(a.stimulusId);
      if (a.fingerprint) ids.add(a.fingerprint);
    }
    return Array.from(ids);
  }, [learningState.attemptSummaries, repertoireExposure]);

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

      ensureActivePracticeBlock();
      setActivePlanItem(item);
      setActiveExercise(res.exercise);
      setShowSummary(false);
    },
    [learningState.recentFingerprints, seenStimulusIds, repertoireExposure, rehearsedPieceIds, customPieces, onChangePracticeModeTab, ensureActivePracticeBlock]
  );

  const launchCustomExercise = () => {
    setErrorNotice(null);
    const adaptiveStageType =
      customStageSelection &&
      customSkillSupportedTypes.includes(customStageSelection.recommendedExerciseType)
        ? customStageSelection.recommendedExerciseType
        : undefined;
    const chosenType =
      customExerciseType !== 'auto' && customSkillSupportedTypes.includes(customExerciseType)
        ? customExerciseType
        : adaptiveStageType ?? customSkillSupportedTypes[0];

    if (!chosenType) {
      const def = getSkillDefinition(customSkillId);
      setErrorNotice(
        `${def?.title ?? customSkillId} does not have an interactive generator in this release yet. Choose another skill below or explore its Academy lesson.`
      );
      return;
    }

    const ev = learningState.skillEvidence[customSkillId];
    const def = getSkillDefinition(customSkillId);
    const targetDifficulty =
      def && ev && ev.recentAccuracy !== null && ev.recentAccuracy >= 0.85 && ev.attempts >= 3
        ? Math.min(def.difficultyRange[1], def.difficultyRange[0] + 1)
        : def?.difficultyRange[0] ?? 1;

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

    ensureActivePracticeBlock();
    setActivePlanItem({
      id: `custom-${customSkillId}-${chosenType}`,
      role: 'learner-choice',
      skillId: customSkillId,
      skillTitle: def?.title ?? customSkillId,
      exerciseType: chosenType,
      estimatedMinutes: 3,
      priorityScore: 100,
      reason: `Selected manually to practice ${def?.title ?? customSkillId}.`,
      evidenceSummary:
        ev && ev.attempts > 0
          ? `${ev.attempts} prior attempts · status: ${ev.estimatedStatus}`
          : 'Starting independent practice.',
      generatorConfig: config,
      ...(customStageSelection
        ? {
            pedagogicalStage: customStageSelection.selectedStage,
            pedagogicalStageLabel: customStageSelection.selectedStageLabel,
            stageStatus: customStageSelection.status,
          }
        : {}),
      optional: false,
    });
    setActiveExercise(res.exercise);
    setShowSummary(false);
  };

  const launchCreativeStage = useCallback(
    (stageId: CreativeStageId) => {
      setErrorNotice(null);
      const isHarmonicStage = stageId === 'C3';
      const targetSkillId = isHarmonicStage
        ? 'chord-progressions-diatonic'
        : 'melody-imitation-memory';
      const chosenType: ExerciseType = isHarmonicStage ? 'hand-coordination' : 'melody-imitation';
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
      ensureActivePracticeBlock();
      setActivePlanItem({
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
      });
      setActiveExercise(res.exercise);
      setShowSummary(false);
    },
    [seedNonce, seenStimulusIds, customPieces, learningState.recentFingerprints, ensureActivePracticeBlock]
  );

  const handleAttemptRecorded = useCallback(
    (summary: ExerciseAttemptSummary, _outcome: ExerciseEvaluationOutcome) => {
      onAttemptRecorded(summary);
      setSessionAttempts((prev) => [...prev, summary]);
    },
    [onAttemptRecorded]
  );

  const handleAdvanceNext = useCallback(() => {
    const nextItem = plan.items.find(
      (i) => i.id !== activePlanItem?.id && i.generatorConfig !== null
    );
    if (nextItem) {
      launchPlanItem(nextItem, seedNonce + 1);
      setSeedNonce((n) => n + 1);
    } else {
      endActivePracticeBlock();
    }
  }, [plan.items, activePlanItem, launchPlanItem, seedNonce, endActivePracticeBlock]);

  const handleSkipCurrent = useCallback(() => {
    if (activePlanItem?.skillId) {
      setSkippedSkillIds((prev) =>
        prev.includes(activePlanItem.skillId!) ? prev : [...prev, activePlanItem.skillId!]
      );
    }
    if (preferredSkillId && activePlanItem?.skillId === preferredSkillId) {
      onClearPreferredSkill();
    }
    const nextItem = plan.items.find(
      (i) => i.id !== activePlanItem?.id && i.generatorConfig !== null
    );
    if (nextItem) {
      launchPlanItem(nextItem, 1);
    } else {
      setActiveExercise(null);
    }
  }, [activePlanItem, preferredSkillId, onClearPreferredSkill, plan.items, launchPlanItem]);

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E7EC] dark:border-[#222938]">
        <div
          role="tablist"
          aria-label="Practice workspace mode"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={practiceModeTab === 'adaptive'}
            onClick={() => onChangePracticeModeTab('adaptive')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[38px] ${
              practiceModeTab === 'adaptive'
                ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Adaptive Practice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={practiceModeTab === 'repertoire'}
            onClick={() => onChangePracticeModeTab('repertoire')}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap min-h-[38px] ${
              practiceModeTab === 'repertoire'
                ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Repertoire Studio
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {practiceModeTab === 'adaptive' && (
            <>
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span>Session goal</span>
                <select
                  value={sessionMinutes}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSessionMinutes(val);
                    onUpdatePreferences({ dailyGoalMinutes: val });
                  }}
                  aria-label="Practice session duration minutes"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[36px]"
                >
                  {[5, 10, 15, 20].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                aria-pressed={hintsEnabledByDefault}
                onClick={() => {
                  const next = !hintsEnabledByDefault;
                  setHintsEnabledByDefault(next);
                  onUpdatePreferences({ hintsEnabledByDefault: next });
                }}
                className={`rounded-lg border px-3 py-1.5 font-medium whitespace-nowrap min-h-[36px] ${
                  hintsEnabledByDefault
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
                }`}
              >
                Hints {hintsEnabledByDefault ? 'On' : 'Off'}
              </button>
            </>
          )}

          <button
            type="button"
            aria-pressed={showInstructionalKeyHighlights}
            onClick={() => {
              const next = !showInstructionalKeyHighlights;
              setShowInstructionalKeyHighlights(next);
              onUpdatePreferences({ showInstructionalKeyHighlights: next });
            }}
            className={`rounded-lg border px-3 py-1.5 font-medium whitespace-nowrap min-h-[36px] ${
              showInstructionalKeyHighlights
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
            }`}
          >
            Key Highlights {showInstructionalKeyHighlights ? 'On' : 'Off'}
          </button>

          {practiceModeTab === 'adaptive' && (
            <button
              type="button"
              aria-pressed={isSightReadingChallenge}
              onClick={() => {
                const nextChallenge = !isSightReadingChallenge;
                const nextValue = !nextChallenge;
                setShowInstructionalKeyHighlights(nextValue);
                setHintsEnabledByDefault(nextValue);
                onUpdatePreferences({
                  showInstructionalKeyHighlights: nextValue,
                  hintsEnabledByDefault: nextValue,
                });
              }}
              className={`rounded-lg border px-3 py-1.5 font-medium whitespace-nowrap min-h-[36px] ${
                isSightReadingChallenge
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-400'
              }`}
            >
              Sight-Reading Challenge
            </button>
          )}
        </div>
      </div>

      {/* MODE B: EXISTING REPERTOIRE STUDIO (100% PRESERVED) */}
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
                Dismiss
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
                  Open Academy
                </button>
              )}
            </div>
          )}

          {/* Active Exercise Runner */}
          {activeExercise && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {activePlanItem ? ROLE_LABELS[activePlanItem.role] : 'Practice Exercise'}
                  {sessionAttempts.length > 0 && ` · ${sessionAttempts.length} completed this session`}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveExercise(null)}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  Back to Today's Plan
                </button>
              </div>

              <ExerciseRunner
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
                onRegenerateVariation={() => {
                  if (activePlanItem) {
                    const nextSeed = seedNonce + 1;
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
            </div>
          )}

          {/* End-of-Session Multi-Aspect Summary */}
          {!activeExercise && showSummary && blockSummary && (
            <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
                      Practice Session Summary
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {blockSummary.exercisesCompleted} exercises completed
                      {blockSummary.skillsPracticed.length > 0 &&
                        ` · Skills: ${blockSummary.skillsPracticed.join(', ')}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSummary(false)}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline self-start sm:self-auto"
                >
                  Close Summary
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    What went well
                  </h3>
                  {blockSummary.wentWell.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Complete an exercise to highlight steady areas.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      {blockSummary.wentWell.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    What needs more practice
                  </h3>
                  {blockSummary.needsMorePractice.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No trouble spots flagged in this block.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      {blockSummary.needsMorePractice.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {blockSummary.suggestedNext && (
                <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Suggested next: {blockSummary.suggestedNext.skillTitle}
                    </div>
                    <p className="mt-0.5">{blockSummary.suggestedNext.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchPlanItem(blockSummary.suggestedNext!)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    Practice Next
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Plan Overview & Custom Skill Launcher */}
          {!activeExercise && (
            <>
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    Your practice for today
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                    Short, balanced activities built locally from your practice history. Skip, reorder, or choose any skill anytime.
                  </p>
                </div>

                {plan.items.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => launchPlanItem(plan.items[0])}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[44px]"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Start Recommended ({plan.items[0].estimatedMinutes} min)
                    </button>
                  </div>
                )}
              </div>

              {/* Recommended Practice Queue */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {plan.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          0{idx + 1}. {ROLE_LABELS[item.role]}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {item.estimatedMinutes} min
                        </span>
                      </div>

                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                        {item.skillTitle}
                      </h2>

                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.reason}
                      </p>

                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.exerciseType ? EXERCISE_TYPE_LABELS[item.exerciseType] : 'Repertoire Study'}
                        {item.pedagogicalStageLabel && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {item.pedagogicalStageLabel}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true"> · </span>
                        {item.evidenceSummary}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-wrap items-center justify-between gap-2">
                      {item.skillId && !item.optional ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSkippedSkillIds((prev) =>
                              prev.includes(item.skillId!) ? prev : [...prev, item.skillId!]
                            )
                          }
                          className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-2 min-h-[38px]"
                        >
                          Skip for now
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Optional</span>
                      )}

                      <button
                        type="button"
                        onClick={() => launchPlanItem(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap min-h-[40px]"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        {item.role === 'repertoire-optional' ? 'Open in Studio' : 'Practice Now'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {skippedSkillIds.length > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                  <span className="tabular-nums">
                    {skippedSkillIds.length} skill{skippedSkillIds.length === 1 ? '' : 's'} skipped for this session.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkippedSkillIds([])}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Restore skipped
                  </button>
                </div>
              )}

              {plan.recommendedLessonNextSteps && plan.recommendedLessonNextSteps.length > 0 && (
                <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Next in Academy · Lesson {plan.recommendedLessonNextSteps[0].order} · Level {plan.recommendedLessonNextSteps[0].levelId}
                    </div>
                    <div className="mt-0.5 text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {plan.recommendedLessonNextSteps[0].title}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {plan.recommendedLessonNextSteps[0].reason}
                    </p>
                  </div>
                  {(onOpenLesson || onOpenAcademy) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenLesson) {
                          onOpenLesson(plan.recommendedLessonNextSteps![0].lessonId);
                        } else {
                          onOpenAcademy?.();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Open Lesson
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {/* Custom Exercise Generator Panel */}
              <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                      Generate a Custom Exercise
                    </h2>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Choose any supported skill and exercise family directly
                  </span>
                </div>

                <div className={`grid grid-cols-1 ${customStageCatalog.length > 0 ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-3 items-end`}>
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Skill</span>
                    <select
                      value={customSkillId}
                      onChange={(e) => {
                        setCustomSkillId(e.target.value);
                        setCustomExerciseType('auto');
                        setCustomStageOverride('auto');
                        setCustomAuralTaskMode('auto');
                      }}
                      aria-label="Choose skill to practice"
                      className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
                    >
                      {supportedSkills.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Exercise Type</span>
                    <select
                      value={customExerciseType}
                      onChange={(e) => setCustomExerciseType(e.target.value as ExerciseType | 'auto')}
                      aria-label="Choose exercise type"
                      className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
                    >
                      <option value="auto">Recommended for Skill</option>
                      {customSkillSupportedTypes.map((t) => (
                        <option key={t} value={t}>
                          {EXERCISE_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </label>

                  {customStageCatalog.length > 0 && (
                    <label className="block space-y-1.5 text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Stage</span>
                      <select
                        value={customStageOverride}
                        onChange={(e) => {
                          setCustomStageOverride(e.target.value);
                          setCustomAuralTaskMode('auto');
                        }}
                        aria-label="Choose pedagogical stage"
                        className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
                      >
                        <option value="auto">
                          Adaptive ({customStageSelection?.selectedStageLabel ?? 'Recommended'})
                        </option>
                        {customStageCatalog.map((stage) => (
                          <option key={String(stage.stageId)} value={String(stage.stageId)}>
                            {stage.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {customStageTaskModes.length > 0 && (
                    <label className="block space-y-1.5 text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Task Family</span>
                      <select
                        value={customAuralTaskMode}
                        onChange={(e) =>
                          setCustomAuralTaskMode(e.target.value as AuralTaskMode | 'auto')
                        }
                        aria-label="Choose aural task family"
                        className="w-full rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
                      >
                        <option value="auto">
                          Next Needed ({customStageSelection?.recommendedTaskMode?.replace(/-/g, ' ') ?? 'Auto'})
                        </option>
                        {customStageTaskModes.map((mode) => (
                          <option key={mode} value={mode}>
                            {mode.replace(/-/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={launchCustomExercise}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap min-h-[44px]"
                    >
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      Generate Exercise
                    </button>
                    <button
                      type="button"
                      onClick={() => setSeedNonce((n) => n + 1)}
                      aria-label="Refresh recommendations"
                      className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] p-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center"
                    >
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Creative Independence Tasks (C1–C7) */}
              <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                      Creative Independence Briefs (C1–C7)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Guided-to-independent composition and improvisation with deterministic constraint checks, non-diatonic permission, and versioned portfolio saving.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {CREATIVE_STAGE_CATALOG.map((stage) => (
                    <button
                      key={stage.stageId}
                      type="button"
                      onClick={() => launchCreativeStage(stage.stageId)}
                      className="text-left rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 hover:border-blue-600 transition-colors min-h-[44px]"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {stage.label}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                        {stage.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
