import { MANIFEST_BY_LESSON_ID } from '../data/curriculumManifest';
import { Lesson, LessonTrackId, getNormalizedLesson } from '../data/lessons';
import { matchesSearchFields } from '../utils/musicTheory';
import {
  CURRICULUM_DOMAINS,
  CurriculumDomainId,
  CurriculumLevelId,
  CurriculumPathwayId,
  LessonGraphContext,
  LessonProgressEntry,
  LessonSection,
} from './curriculumTypes';
import { CurriculumLessonRecommendation, getPathwaysForLesson } from './curriculumGraph';

export type LessonBrowseMode = 'levels' | 'domains' | 'pathways' | 'tracks';

export const ASSESSMENT_BASIS_LABELS: Readonly<
  Record<'objective' | 'partially-measurable' | 'formative-only', string>
> = {
  objective: 'Objective pitch/timing check',
  'partially-measurable': 'MIDI pitch/timing + self-observed technique/ear',
  'formative-only': 'Formative self-assessment only',
};

export const FULL_CATALOG_PROGRESS_THRESHOLD = 3;

export interface LessonCatalogFilterState {
  browseMode: LessonBrowseMode;
  selectedLevel: 'all' | CurriculumLevelId;
  selectedDomain: 'all' | CurriculumDomainId;
  selectedPathway: 'all' | CurriculumPathwayId;
  selectedTrack: 'all' | LessonTrackId;
  lessonQuery: string;
  caseSensitive: boolean;
}

export function filterCurriculumLessons(
  lessons: readonly Lesson[],
  filters: LessonCatalogFilterState
): Lesson[] {
  const {
    browseMode,
    selectedLevel,
    selectedDomain,
    selectedPathway,
    selectedTrack,
    lessonQuery,
    caseSensitive,
  } = filters;

  return lessons.filter((l) => {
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
}

export function selectNextRecommendedLesson(
  lessons: readonly Lesson[],
  recommendedNextLessons: readonly CurriculumLessonRecommendation[],
  completedSet: ReadonlySet<string>
): Lesson {
  const topRec = recommendedNextLessons[0];
  if (topRec) {
    const matched = lessons.find((l) => l.id === topRec.lessonId);
    if (matched) return matched;
  }
  return lessons.find((l) => !completedSet.has(l.id)) || lessons[0];
}

export function selectKeyboardAcceptingSections(
  sections: readonly LessonSection[]
): LessonSection[] {
  return sections.filter((section) => {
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
}

export function pickDefaultInputSectionId(
  keyboardSections: readonly LessonSection[],
  progressEntry?: LessonProgressEntry
): string | null {
  if (keyboardSections.length === 0) return null;

  const firstUncompleted = keyboardSections.find((section) => {
    if (section.kind === 'knowledge-check') {
      return !(progressEntry?.completedKnowledgeCheckIds.includes(section.check.id) ?? false);
    }
    if (section.kind === 'activity') {
      return !(progressEntry?.completedActivityIds.includes(section.activity.id) ?? false);
    }
    return false;
  });

  return (firstUncompleted ?? keyboardSections[0]).id;
}

export interface LessonCardContextHint {
  contextHint: string | null;
  isBlocked: boolean;
  isRecommendedPrep: boolean;
}

export function deriveLessonCardContextHint(params: {
  done: boolean;
  graphCtx: LessonGraphContext;
  repertoireLinks: ReadonlyArray<{ title: string }>;
}): LessonCardContextHint {
  const { done, graphCtx, repertoireLinks } = params;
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
  } else if (repertoireLinks.length > 0) {
    contextHint = `Applies to: ${repertoireLinks[0].title}`;
  }

  return {
    contextHint,
    isBlocked,
    isRecommendedPrep,
  };
}

export function deriveBeginnerStartCardCopy(
  completedCount: number,
  nextRecommendedLesson: Pick<Lesson, 'order' | 'title'>
): { heading: string; cta: string; statusText: string } {
  return {
    heading:
      completedCount === 0
        ? `Start here → Lesson 1: ${nextRecommendedLesson.title}`
        : `Continue Lesson ${nextRecommendedLesson.order}: ${nextRecommendedLesson.title}`,
    cta:
      completedCount === 0
        ? 'Start Lesson 1'
        : `Continue Lesson ${nextRecommendedLesson.order}`,
    statusText: completedCount === 0 ? 'First step' : `${completedCount} completed`,
  };
}
