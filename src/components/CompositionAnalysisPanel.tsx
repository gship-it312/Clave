import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Play,
  Repeat,
  X,
} from 'lucide-react';
import type {
  CompositionAnalysis,
  EvidenceConfidence,
  LearnerReadinessReport,
  RequirementImportance,
  SkillReadinessBucket,
  SkillReadinessComparisonItem,
} from '../compositionIntelligence/types';
import { isSkillEnabledForLearning } from '../learning/skillCapabilityMatrix';
import { SKILL_STATUS_LABELS, getSkillDefinition } from '../learning/skillCatalog';
import type { PersistedLearningState } from '../learning/skillTracker';
import type { Piece } from '../types/music';
import { PreparationPlanSection } from './PreparationPlanSection';

interface CompositionAnalysisPanelProps {
  piece: Piece;
  analysis: CompositionAnalysis;
  learnerReadiness?: LearnerReadinessReport | null;
  learningState?: PersistedLearningState | null;
  fromCache?: boolean;
  showPlayNow?: boolean;
  canSavePlan?: boolean;
  onClose: () => void;
  onPlayNow?: (piece: Piece) => void;
  onPracticePassage?: (piece: Piece, startMeasure: number, endMeasure: number) => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenReview?: () => void;
}

const CONFIDENCE_LABELS: Readonly<Record<EvidenceConfidence, string>> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
};

const IMPORTANCE_LABELS: Readonly<Record<RequirementImportance, string>> = {
  essential: 'Essential',
  useful: 'Useful',
  incidental: 'Incidental',
};

const READINESS_BUCKET_LABELS: Readonly<Record<SkillReadinessBucket, string>> = {
  ready: 'Likely adequate',
  building: 'Building',
  weakness: 'Needs strengthening',
  'due-for-review': 'Due for review',
  'not-introduced': 'Not yet introduced',
  'insufficient-evidence': 'We’re still learning about your playing.',
};

export const CompositionAnalysisPanel: React.FC<CompositionAnalysisPanelProps> = ({
  piece,
  analysis,
  learnerReadiness = null,
  learningState = null,
  fromCache = false,
  showPlayNow = false,
  canSavePlan = true,
  onClose,
  onPlayNow,
  onPracticePassage,
  onPracticeSkill,
  onOpenLesson,
  onOpenReview,
}) => {
  const [showAllLimitations, setShowAllLimitations] = useState<boolean>(false);
  const [showAllSkills, setShowAllSkills] = useState<boolean>(false);

  const visibleSkills = showAllSkills
    ? analysis.skillRequirements
    : analysis.skillRequirements.slice(0, 6);
  const hiddenSkillCount = Math.max(0, analysis.skillRequirements.length - visibleSkills.length);

  const readinessBySkillId = new Map<string, SkillReadinessComparisonItem>();
  if (learnerReadiness) {
    for (const item of learnerReadiness.skills) {
      readinessBySkillId.set(item.skillId, item);
    }
  }
  const focusSkills = learnerReadiness
    ? learnerReadiness.recommendedFocusSkillIds
        .map((id) => readinessBySkillId.get(id))
        .filter((item): item is SkillReadinessComparisonItem => Boolean(item))
    : [];

  return (
    <section
      aria-label={`Difficulty and skill estimate for ${piece.title}`}
      className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 sm:p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#E4E7EC] dark:border-[#222938]">
        <div className="min-w-0">
          <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Difficulty &amp; Skill Estimate
          </div>
          <h2 className="mt-0.5 text-lg sm:text-xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {piece.title}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {piece.composer} · {piece.keySignature} · Heuristic estimate, not validated against teachers or learners — you can play this piece at any time.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showPlayNow && onPlayNow && (
            <button
              type="button"
              onClick={() => onPlayNow(piece)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Try piece now
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close difficulty and skill estimate for ${piece.title}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Close
          </button>
        </div>
      </div>

      {/* Primary Summary Metrics Strip (Unboxed, Tabular Numerals, Zero Pills) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4">
        <div>
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Estimated difficulty
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {analysis.overallDifficulty}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analysis.overallDifficultyScore.toFixed(1)}/6.0
            </span>
          </div>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Typical measure
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {analysis.typicalDifficulty}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analysis.typicalDifficultyScore.toFixed(1)}/6.0
            </span>
          </div>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Local peak
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              {analysis.peakDifficulty}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analysis.peakDifficultyScore.toFixed(1)}/6.0
            </span>
          </div>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Evidence confidence
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 capitalize">
              {analysis.confidence}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {fromCache ? 'Cached' : 'Analyzed now'}
            </span>
          </div>
        </div>
      </div>

      {/* Phase 4: Optional Non-Gating Learner Skill Readiness Comparison */}
      {learnerReadiness && (
        <div
          aria-label="Your skill readiness comparison"
          className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Your skill readiness
              </div>
              <h3 className="mt-0.5 text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                {learnerReadiness.headline}
              </h3>
            </div>
            {learnerReadiness.counts.totalMappedSkills > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                <span>{learnerReadiness.counts.readyCount} adequate</span>
                <span aria-hidden="true">·</span>
                <span>{learnerReadiness.counts.buildingCount} building</span>
                {learnerReadiness.counts.weaknessCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{learnerReadiness.counts.weaknessCount} weakness</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{learnerReadiness.counts.dueForReviewCount} due</span>
                <span aria-hidden="true">·</span>
                <span>
                  {learnerReadiness.counts.notIntroducedCount +
                    learnerReadiness.counts.insufficientEvidenceCount}{' '}
                  unassessed
                </span>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {learnerReadiness.summary}
          </p>

          {focusSkills.length > 0 && (
            <div className="pt-2 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Helpful skills to sharpen first
              </div>
              <div className="divide-y divide-[#E4E7EC] dark:divide-[#222938] rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]">
                {focusSkills.map((item) => (
                  <div
                    key={item.skillId}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.skillTitle}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-slate-700 dark:text-slate-200">
                          {READINESS_BUCKET_LABELS[item.readinessBucket]}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          Demand {item.estimatedDemand.toFixed(1)}/6
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.summary}
                      </p>
                    </div>

                    {item.supportsAdaptiveDrill && onPracticeSkill ? (
                      <button
                        type="button"
                        onClick={() => onPracticeSkill(item.skillId)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        Practice this skill
                      </button>
                    ) : item.suggestedLessonId && onOpenLesson ? (
                      <button
                        type="button"
                        onClick={() => onOpenLesson(item.suggestedLessonId!)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        Open lesson
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {learnerReadiness.nonGatingNotice}
          </p>
        </div>
      )}

      {/* Phase 5: Optional Editable Preparation Plan */}
      <PreparationPlanSection
        piece={piece}
        analysis={analysis}
        learnerReadiness={learnerReadiness}
        learningState={learningState}
        canSavePlan={canSavePlan}
        onPlayNow={onPlayNow}
        onPracticePassage={onPracticePassage}
        onPracticeSkill={onPracticeSkill}
        onOpenLesson={onOpenLesson}
        onOpenReview={onOpenReview}
      />

      {/* Provisional Hand Split or Duplicate Notice */}
      {(analysis.handProvenance.hasProvisionalAssignments ||
        analysis.duplicateProvenance.duplicateClusterCount > 0) && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-950 dark:text-amber-200 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Score provenance note</span>
          </div>
          {analysis.handProvenance.hasProvisionalAssignments && (
            <p className="tabular-nums">
              {analysis.handProvenance.provisionalNoteCount} of {analysis.handProvenance.totalNotes} notes use a provisional pitch-60 MIDI split; hand-specific coordination estimates remain low-confidence until reviewed.
            </p>
          )}
          {analysis.duplicateProvenance.duplicateClusterCount > 0 && (
            <p className="tabular-nums">
              {analysis.duplicateProvenance.duplicateClusterCount} suspected duplicate pitch cluster(s) detected (review choice: {analysis.duplicateProvenance.reviewChoice}). Original notes are preserved without forced removal.
            </p>
          )}
        </div>
      )}

      {/* Demanding Passages (One-Click Loop Practice) */}
      {analysis.demandingPassages.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Demanding passages
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Jump directly into a measure loop
            </span>
          </div>

          <div className="divide-y divide-[#E4E7EC] dark:divide-[#222938] rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14]">
            {analysis.demandingPassages.map((passage, idx) => (
              <div
                key={`${passage.startMeasure}-${passage.endMeasure}-${idx}`}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      mm. {passage.startMeasure}–{passage.endMeasure}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {passage.difficultyBand}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {passage.difficultyLevel.toFixed(1)}/6.0
                    </span>
                    {passage.measureBoundariesEstimated && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          estimated barlines
                        </span>
                      </>
                    )}
                  </div>
                  {passage.reasons.length > 0 && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {passage.reasons.join(' · ')}
                    </p>
                  )}
                </div>

                {onPracticePassage && (
                  <button
                    type="button"
                    onClick={() =>
                      onPracticePassage(piece, passage.startMeasure, passage.endMeasure)
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                  >
                    <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                    Practice mm. {passage.startMeasure}–{passage.endMeasure}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7 Musical Difficulty Dimensions */}
      <div className="space-y-2.5">
        <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
          Musical dimensions
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {analysis.dimensions.map((dim) => (
            <div
              key={dim.id}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-3.5 space-y-1.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {dim.label}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0 text-right">
                  {dim.band}
                  {dim.provisional ? ' · Estimate pending hand review' : ''} · {dim.level.toFixed(1)}/6
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {dim.explanation}
              </p>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {CONFIDENCE_LABELS[dim.confidence]}
                {dim.limitations && dim.limitations.length > 0 ? ` · ${dim.limitations[0]}` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Skills This Piece Draws On */}
      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Skills this piece draws on
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {analysis.skillRequirements.length} mapped{' '}
            {analysis.skillRequirements.length === 1 ? 'skill' : 'skills'}
          </span>
        </div>

        {analysis.skillRequirements.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No specific mapped curriculum skills stood out above baseline thresholds for this short or sparse score.
          </p>
        ) : (
          <div className="divide-y divide-[#E4E7EC] dark:divide-[#222938] rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14]">
            {visibleSkills.map((req) => {
              const skillDef = getSkillDefinition(req.skillId);
              const readinessItem = readinessBySkillId.get(req.skillId);
              const canPracticeInAdaptive = Boolean(
                onPracticeSkill && isSkillEnabledForLearning(req.skillId)
              );
              return (
                <div
                  key={`${req.ruleId}-${req.skillId}`}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {skillDef?.title ?? req.skillId}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="text-slate-700 dark:text-slate-200">
                        {IMPORTANCE_LABELS[req.importance]}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Demand {req.estimatedDemand.toFixed(1)}/6
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {CONFIDENCE_LABELS[req.confidence]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {req.explanation}
                    </p>
                    {readinessItem && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Your progress:{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {readinessItem.readinessBucket === 'not-introduced' ||
                          readinessItem.readinessBucket === 'insufficient-evidence'
                            ? READINESS_BUCKET_LABELS[readinessItem.readinessBucket]
                            : SKILL_STATUS_LABELS[readinessItem.learnerStatus]}
                        </span>
                        {readinessItem.isOverdueReview ? ' (review due)' : ''}
                        {readinessItem.learnerAttempts > 0
                          ? ` · ${readinessItem.learnerAttempts} attempts${
                              readinessItem.learnerAccuracy !== null
                                ? ` · ${Math.round(readinessItem.learnerAccuracy * 100)}% accuracy`
                                : ''
                            }`
                          : ''}
                      </div>
                    )}
                  </div>

                  {canPracticeInAdaptive ? (
                    <button
                      type="button"
                      onClick={() => onPracticeSkill?.(req.skillId)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Practice skill
                    </button>
                  ) : readinessItem?.suggestedLessonId && onOpenLesson ? (
                    <button
                      type="button"
                      onClick={() => onOpenLesson(readinessItem.suggestedLessonId!)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Open lesson
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      Build through piece practice
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {analysis.skillRequirements.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAllSkills((v) => !v)}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[32px]"
          >
            {showAllSkills
              ? 'Show fewer skills'
              : `Show ${hiddenSkillCount} more mapped ${hiddenSkillCount === 1 ? 'skill' : 'skills'}`}
          </button>
        )}

        {analysis.catalogGaps.length > 0 && (
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Additional demands beyond current skill drills
            </div>
            {analysis.catalogGaps.map((gap) => (
              <p key={gap.id}>
                <span className="font-medium text-slate-800 dark:text-slate-200">{gap.label}:</span>{' '}
                {gap.reason}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Honest Score & Evidence Limitations */}
      {analysis.limitations.length > 0 && (
        <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938]">
          <button
            type="button"
            aria-expanded={showAllLimitations}
            onClick={() => setShowAllLimitations((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 min-h-[32px]"
          >
            <Info className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Score &amp; evidence limitations ({analysis.limitations.length})
            </span>
            {showAllLimitations ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showAllLimitations && (
            <ul className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400 list-disc pl-5">
              {analysis.limitations.map((msg, idx) => (
                <li key={idx} className="leading-relaxed">
                  {msg}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
