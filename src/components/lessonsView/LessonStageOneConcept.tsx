import React from 'react';
import { ArrowRight, Lock, Play, Volume2 } from 'lucide-react';
import {
  LESSONS_CURRICULUM,
  Lesson,
  getNormalizedLesson,
} from '../../data/lessons';
import { MANIFEST_BY_LESSON_ID } from '../../data/curriculumManifest';
import {
  ActiveNoteInputHandler,
  NoteInputDispatchOptions,
  NoteInputSource,
} from '../../learning/activeNoteInput';
import {
  CURRICULUM_DOMAINS,
  CURRICULUM_LEVELS,
  PersistedLessonProgressMap,
} from '../../learning/curriculumTypes';
import {
  getLessonGraphContext,
  getPathwaysForLesson,
} from '../../learning/curriculumGraph';
import {
  evaluateLessonCompletionEligibility,
  getOptionalActivityIds,
  getRequiredActivities,
  getRequiredKnowledgeChecks,
} from '../../learning/lessonCompletion';
import { ASSESSMENT_BASIS_LABELS } from '../../learning/lessonsCatalogHelpers';
import { isSkillEnabledForLearning } from '../../learning/skillCapabilityMatrix';
import {
  SKILL_STATUS_LABELS,
  getLessonSkillMapping,
  getSkillDefinition,
} from '../../learning/skillCatalog';
import type { SkillEvidence } from '../../learning/skillTypes';
import type { CreativePortfolioArtifact } from '../../storage/progressStore';
import { midiToNoteName } from '../../utils/musicTheory';
import { LessonSectionRenderer } from '../LessonSectionRenderer';

export interface LessonStageOneConceptProps {
  activeLesson: Lesson;
  completedLessonIds: string[];
  lessonProgress: PersistedLessonProgressMap;
  evidenceMap: Record<string, SkillEvidence>;
  isActiveLessonBlocked: boolean;
  activeMidiNotes?: Set<number>;
  playingDemoIdx: number | null;
  playingAudioId: string | null;
  activeInputSectionId: string | null;
  showInstructionalKeyHighlights: boolean;
  onOpenLessonById: (lessonId: string) => void;
  onPracticeSkill?: (skillId: string) => void;
  onPlayConceptExample: (cardIdx: number, notes: number[], asChord?: boolean) => void;
  onPlayAudio: (audioId: string | number, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (
    midi: number,
    velocity?: number,
    source?: NoteInputSource,
    options?: NoteInputDispatchOptions
  ) => void;
  onTriggerPreviewNoteOn: (
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => void;
  onTriggerNoteOff: (midi: number) => void;
  onSelectInputSection: (sectionId: string) => void;
  onRegisterSectionInputHandler: (
    sectionId: string,
    handler: ActiveNoteInputHandler
  ) => () => void;
  onCardKeyboardNoteOn: (
    sectionId: string,
    midi: number,
    velocity?: number,
    source?: NoteInputSource
  ) => void;
  onKnowledgeCheckPassed: (checkId: string) => void;
  onActivityCompleted: (activityId: string, isCreative?: boolean) => void;
  onSaveReflection: (sectionId: string, text: string) => void;
  onSaveCreativeArtifact?: (
    artifact: Omit<CreativePortfolioArtifact, 'createdAt' | 'updatedAt'>
  ) => void;
  onOpenPieceInStudio: (pieceId: string) => void;
  onStartDrill: () => void;
}

export const LessonStageOneConcept: React.FC<LessonStageOneConceptProps> = ({
  activeLesson,
  completedLessonIds,
  lessonProgress,
  evidenceMap,
  isActiveLessonBlocked,
  activeMidiNotes,
  playingDemoIdx,
  playingAudioId,
  activeInputSectionId,
  showInstructionalKeyHighlights,
  onOpenLessonById,
  onPracticeSkill,
  onPlayConceptExample,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerPreviewNoteOn,
  onTriggerNoteOff,
  onSelectInputSection,
  onRegisterSectionInputHandler,
  onCardKeyboardNoteOn,
  onKnowledgeCheckPassed,
  onActivityCompleted,
  onSaveReflection,
  onSaveCreativeArtifact,
  onOpenPieceInStudio,
  onStartDrill,
}) => {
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
                        onClick={() => onOpenLessonById(p.nodeId)}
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
                  onClick={() => p.nodeKind === 'lesson' && onOpenLessonById(p.nodeId)}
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
                  onClick={() => p.nodeKind === 'lesson' && onOpenLessonById(p.nodeId)}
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
                  onClick={() => c.nodeKind === 'lesson' && onOpenLessonById(c.nodeId)}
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
                    onPlayConceptExample(idx, card.demoNotes!, card.demoAsChord)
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
            onPlayAudio={onPlayAudio}
            onTriggerNoteOn={onTriggerNoteOn}
            onTriggerPreviewNoteOn={onTriggerPreviewNoteOn}
            onTriggerNoteOff={onTriggerNoteOff}
            isPrerequisiteBlocked={isActiveLessonBlocked}
            isRequiredForCompletion={isRequiredSection}
            isInputListening={activeInputSectionId === section.id}
            onSelectAsInputTarget={onSelectInputSection}
            onRegisterSectionInputHandler={onRegisterSectionInputHandler}
            onCardKeyboardNoteOn={onCardKeyboardNoteOn}
            onKnowledgeCheckPassed={onKnowledgeCheckPassed}
            onActivityCompleted={onActivityCompleted}
            onSaveReflection={onSaveReflection}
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
            onClick={onStartDrill}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            Start Guided Drill
          </button>
        )}
      </div>
    </div>
  );
};
