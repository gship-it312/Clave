import type {
  LessonAssessmentPolicy,
  LessonProgressEntry,
  LessonSection,
} from './curriculumTypes';

export interface LessonCompletionPolicyInput {
  id: string;
  sections: ReadonlyArray<LessonSection>;
  assessmentPolicy: LessonAssessmentPolicy;
}

export interface RequiredSectionItem {
  id: string;
  sectionId: string;
  kind: 'knowledge-check' | 'activity';
  label: string;
}

export interface LessonCompletionEvaluation {
  eligible: boolean;
  prerequisitesBlocked: boolean;
  requiredChecks: RequiredSectionItem[];
  requiredActivities: RequiredSectionItem[];
  optionalActivityIds: string[];
  missingCheckIds: string[];
  missingActivityIds: string[];
  missingItems: RequiredSectionItem[];
  bestAccuracyPct: number | null;
  minimumDrillAccuracyPct: number;
  drillPassed: boolean;
  blockers: string[];
}

export function getRequiredKnowledgeChecks(
  lesson: LessonCompletionPolicyInput
): RequiredSectionItem[] {
  const explicitIds = lesson.assessmentPolicy.requiredKnowledgeCheckIds;
  const items: RequiredSectionItem[] = [];

  for (const section of lesson.sections) {
    if (section.kind !== 'knowledge-check') continue;
    const check = section.check;
    if (explicitIds !== undefined) {
      if (explicitIds.includes(check.id)) {
        items.push({
          id: check.id,
          sectionId: section.id,
          kind: 'knowledge-check',
          label: section.title || check.prompt,
        });
      }
      continue;
    }

    if (check.requiredForCompletion !== false && check.isOptional !== true) {
      items.push({
        id: check.id,
        sectionId: section.id,
        kind: 'knowledge-check',
        label: section.title || check.prompt,
      });
    }
  }

  return items;
}

export function getRequiredActivities(
  lesson: LessonCompletionPolicyInput
): RequiredSectionItem[] {
  const explicitIds = lesson.assessmentPolicy.requiredActivityIds;
  const items: RequiredSectionItem[] = [];

  for (const section of lesson.sections) {
    if (section.kind !== 'activity') continue;
    const act = section.activity;
    if (explicitIds !== undefined) {
      if (explicitIds.includes(act.id)) {
        items.push({
          id: act.id,
          sectionId: section.id,
          kind: 'activity',
          label: act.title,
        });
      }
      continue;
    }

    if (act.requiredForCompletion !== false && act.isOptional !== true) {
      items.push({
        id: act.id,
        sectionId: section.id,
        kind: 'activity',
        label: act.title,
      });
    }
  }

  return items;
}

export function getOptionalActivityIds(
  lesson: LessonCompletionPolicyInput
): string[] {
  const requiredSet = new Set(getRequiredActivities(lesson).map((a) => a.id));
  const optionalIds: string[] = [];
  for (const section of lesson.sections) {
    if (section.kind === 'activity' && !requiredSet.has(section.activity.id)) {
      optionalIds.push(section.activity.id);
    }
  }
  return optionalIds;
}

export function evaluateLessonCompletionEligibility(params: {
  lesson: LessonCompletionPolicyInput;
  progressEntry?: LessonProgressEntry;
  prerequisitesBlocked?: boolean;
  sessionAccuracyPct?: number;
}): LessonCompletionEvaluation {
  const {
    lesson,
    progressEntry,
    prerequisitesBlocked = false,
    sessionAccuracyPct,
  } = params;

  const requiredChecks = getRequiredKnowledgeChecks(lesson);
  const requiredActivities = getRequiredActivities(lesson);
  const optionalActivityIds = getOptionalActivityIds(lesson);

  const completedChecks = new Set(progressEntry?.completedKnowledgeCheckIds ?? []);
  const completedActivities = new Set(progressEntry?.completedActivityIds ?? []);

  const missingChecks = requiredChecks.filter((c) => !completedChecks.has(c.id));
  const missingActs = requiredActivities.filter((a) => !completedActivities.has(a.id));
  const missingItems = [...missingChecks, ...missingActs];

  const minimumDrillAccuracyPct = lesson.assessmentPolicy.minimumDrillAccuracyPct;
  const storedBest = progressEntry?.bestDrillAccuracyPct ?? null;
  const bestAccuracyPct =
    sessionAccuracyPct !== undefined
      ? storedBest !== null
        ? Math.max(storedBest, sessionAccuracyPct)
        : sessionAccuracyPct
      : storedBest;

  const drillPassed =
    bestAccuracyPct !== null && bestAccuracyPct >= minimumDrillAccuracyPct;

  const blockers: string[] = [];
  if (prerequisitesBlocked) {
    blockers.push('Complete required prerequisite lessons first.');
  }
  if (missingChecks.length > 0) {
    blockers.push(
      `Complete required knowledge check(s): ${missingChecks.map((c) => c.label).join(', ')}`
    );
  }
  if (missingActs.length > 0) {
    blockers.push(
      `Complete required guided activity(ies): ${missingActs.map((a) => a.label).join(', ')}`
    );
  }
  if (!drillPassed) {
    blockers.push(
      `Achieve at least ${minimumDrillAccuracyPct}% accuracy on the Guided Drill.`
    );
  }

  return {
    eligible:
      !prerequisitesBlocked &&
      missingChecks.length === 0 &&
      missingActs.length === 0 &&
      drillPassed,
    prerequisitesBlocked,
    requiredChecks,
    requiredActivities,
    optionalActivityIds,
    missingCheckIds: missingChecks.map((c) => c.id),
    missingActivityIds: missingActs.map((a) => a.id),
    missingItems,
    bestAccuracyPct,
    minimumDrillAccuracyPct,
    drillPassed,
    blockers,
  };
}
