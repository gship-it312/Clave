import { Piece, PracticeHandFilter, PracticeMode } from '../types/music';
import { LEGACY_LESSONS_PART_1 } from './legacyLessonsPart1';
import { LEGACY_LESSONS_PART_2 } from './legacyLessonsPart2';
import type { ExerciseType } from '../learning/skillTypes';
import type {
  CurriculumDomainId,
  CurriculumLevelId,
  LessonAssessmentPolicy,
  LessonDisciplineStyle,
  LessonPedagogicalMetadata,
  LessonRepertoireLink,
  LessonSection,
} from '../learning/curriculumTypes';
import { CURRICULUM_MANIFEST } from './curriculumManifest';
import { LESSON_PEDAGOGICAL_EXTENSIONS } from './lessonExtensions';
import { PHASE11_NEW_LESSONS } from './phase11NewLessons';
import { REDESIGN_NEW_LESSONS } from './redesignNewLessons';

export type LessonTrackId =
  | 'foundations'
  | 'reading'
  | 'harmony'
  | 'technique'
  | 'expression'
  | 'fluency';

export interface LessonConceptCard {
  heading: string;
  body: string;
  cue: string;
  demoNotes?: number[]; // MIDI notes played sequentially or as chord when user clicks "Hear Example"
  demoAsChord?: boolean;
  demoPreferFlats?: boolean;
  demoNoteNames?: string[];
}

export interface Lesson {
  id: string;
  trackId: LessonTrackId;
  trackLabel: string;
  order: number;
  title: string;
  subtitle: string;
  durationMin: number;
  recommendedMode: PracticeMode;
  recommendedHand: PracticeHandFilter;
  concepts: LessonConceptCard[];
  drillGoal: string;
  drillPiece: Piece;
  followUpPieceId?: string;
  followUpSkillId?: string;
  followUpExerciseType?: ExerciseType;
  // Optional Phase 11 pedagogical metadata (backfilled by getNormalizedLesson adapter)
  primaryDomain?: CurriculumDomainId;
  domains?: CurriculumDomainId[];
  levelId?: CurriculumLevelId;
  difficultyBand?: [number, number];
  disciplineStyle?: LessonDisciplineStyle;
  learningObjectives?: string[];
  pedagogicalRationale?: string;
  sections?: LessonSection[];
  assessmentPolicy?: LessonAssessmentPolicy;
  repertoireLinks?: LessonRepertoireLink[];
  outcomeTags?: string[];
  independentTransferNote?: string;
}

export type NormalizedLesson = Lesson & LessonPedagogicalMetadata;

export const LESSON_TRACKS: Array<{
  id: LessonTrackId;
  number: string;
  title: string;
  summary: string;
}> = [
  {
    id: 'foundations',
    number: '01',
    title: 'Keyboard Orientation & First Notes',
    summary: 'Locate Middle C, align finger numbers 1–5, and coordinate both hands comfortably.',
  },
  {
    id: 'reading',
    number: '02',
    title: 'Reading the Grand Staff & Rhythm',
    summary: 'Recognize Treble and Bass clef landmarks on sight and lock in quarter, half, and whole-note pulse.',
  },
  {
    id: 'harmony',
    number: '03',
    title: 'Chords, Progressions & Accompaniment',
    summary: 'Construct major and minor triads, voice the I–V–vi–IV progression, and play flowing Alberti bass.',
  },
  {
    id: 'technique',
    number: '04',
    title: 'Scale Technique & Repertoire Prep',
    summary: 'Master thumb-under crossovers, black-key accidentals, and expressive melody-over-chords balance.',
  },
  {
    id: 'expression',
    number: '05',
    title: 'Inversions, Rhythm & Expression',
    summary: 'Smooth chord inversions, 3/4 waltz pulse, syncopated phrasing, and clean damper pedaling.',
  },
  {
    id: 'fluency',
    number: '06',
    title: 'Minor Modes, Jazz & Counterpoint',
    summary: 'Explore harmonic minor leading tones, 7th-chord shell voicings, blues comping, and Baroque two-part voices.',
  },
];

const LEGACY_LESSONS_CURRICULUM: Lesson[] = [
  ...LEGACY_LESSONS_PART_1,
  ...LEGACY_LESSONS_PART_2,
];

const PEDAGOGICAL_LESSON_ORDER: readonly string[] = CURRICULUM_MANIFEST.map(
  (slot) => slot.lessonId
);

const ALL_LESSONS_BY_ID = new Map<string, Lesson>(
  [...LEGACY_LESSONS_CURRICULUM, ...PHASE11_NEW_LESSONS, ...REDESIGN_NEW_LESSONS].map(
    (lesson) => [lesson.id, lesson]
  )
);

export const LESSONS_CURRICULUM: Lesson[] = PEDAGOGICAL_LESSON_ORDER.map((id, idx) => {
  const found = ALL_LESSONS_BY_ID.get(id);
  if (!found) {
    throw new Error(`Missing curriculum lesson definition for "${id}"`);
  }
  const ext = LESSON_PEDAGOGICAL_EXTENSIONS[found.id];
  return {
    ...found,
    order: idx + 1,
    title: ext?.overrideTitle ?? found.title,
    subtitle: ext?.overrideSubtitle ?? found.subtitle,
    trackId: ext?.overrideTrackId ?? found.trackId,
    trackLabel: ext?.overrideTrackLabel ?? found.trackLabel,
  };
});

const TRACK_DEFAULT_DOMAIN: Readonly<Record<LessonTrackId, CurriculumDomainId>> = {
  foundations: 'A',
  reading: 'A',
  harmony: 'C',
  technique: 'B',
  expression: 'B',
  fluency: 'E',
};

const TRACK_DEFAULT_LEVEL: Readonly<Record<LessonTrackId, CurriculumLevelId>> = {
  foundations: 1,
  reading: 2,
  harmony: 6,
  technique: 5,
  expression: 7,
  fluency: 11,
};

/**
 * Backward-compatible adapter upgrading any legacy Lesson record into a complete
 * NormalizedLesson with Phase 11 domains, levels, objectives, sections, and assessment policy.
 */
export function getNormalizedLesson(lesson: Lesson): NormalizedLesson {
  const ext = LESSON_PEDAGOGICAL_EXTENSIONS[lesson.id];
  const fallbackDomain = TRACK_DEFAULT_DOMAIN[lesson.trackId] ?? 'A';
  const fallbackLevel = TRACK_DEFAULT_LEVEL[lesson.trackId] ?? 1;

  const primaryDomain = lesson.primaryDomain ?? ext?.primaryDomain ?? fallbackDomain;
  const domains = lesson.domains ?? ext?.domains ?? [primaryDomain];
  const levelId = lesson.levelId ?? ext?.levelId ?? fallbackLevel;
  const difficultyBand = lesson.difficultyBand ?? ext?.difficultyBand ?? [1, 3];
  const disciplineStyle = lesson.disciplineStyle ?? ext?.disciplineStyle ?? 'literacy';

  const learningObjectives = lesson.learningObjectives ??
    ext?.learningObjectives ?? [lesson.subtitle, lesson.drillGoal];
  const pedagogicalRationale =
    lesson.pedagogicalRationale ??
    ext?.pedagogicalRationale ??
    lesson.concepts.map((c) => c.body).join(' ');

  const sections: LessonSection[] =
    lesson.sections ??
    ext?.sections ?? [
      {
        id: `${lesson.id}-explanation`,
        kind: 'explanation',
        title: 'Core Concept',
        body: lesson.concepts.map((c) => `${c.heading}: ${c.body}`),
      },
      {
        id: `${lesson.id}-summary`,
        kind: 'summary-reflection',
        title: 'Summary',
        takeaways: lesson.concepts.map((c) => c.cue),
        reflectionQuestion: 'Practice slowly and notice where your hands and ear feel confident.',
      },
    ];

  const repertoireLinks =
    lesson.repertoireLinks ??
    ext?.repertoireLinks ??
    (lesson.followUpPieceId
      ? [
          {
            pieceId: lesson.followUpPieceId,
            role: 'apply',
            title: lesson.followUpPieceId,
            studyPrompt: `Apply ${lesson.title} inside this repertoire piece.`,
          },
        ]
      : []);

  const assessmentPolicy: LessonAssessmentPolicy = lesson.assessmentPolicy ??
    ext?.assessmentPolicy ?? {
      completionRule: 'Complete the guided drill to introduce this lesson topic.',
      minimumDrillAccuracyPct: 70,
      separatesCompletionFromMastery: true,
      measurableViaMidi: true,
      measurementNote: 'Lesson completion introduces the topic; independent mastery requires varied practice.',
    };

  return {
    ...lesson,
    title: ext?.overrideTitle ?? lesson.title,
    primaryDomain,
    domains,
    levelId,
    difficultyBand,
    disciplineStyle,
    learningObjectives,
    pedagogicalRationale,
    sections,
    repertoireLinks,
    assessmentPolicy,
    outcomeTags: lesson.outcomeTags ?? ext?.outcomeTags ?? [],
    independentTransferNote: lesson.independentTransferNote ?? ext?.independentTransferNote,
    followUpSkillId: lesson.followUpSkillId ?? ext?.preferredFollowUpSkillId,
    followUpExerciseType: lesson.followUpExerciseType ?? ext?.preferredFollowUpExerciseType,
  };
}

