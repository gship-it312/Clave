import type { NoteEvent, PracticeHandFilter, PracticeMode } from '../types/music';
import type { ExerciseType, SkillStatus } from './skillTypes';
import type { StructuredRhythmEvent } from './exercise/musicalContracts';

export type CurriculumDomainId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface CurriculumDomainInfo {
  id: CurriculumDomainId;
  code: string;
  title: string;
  summary: string;
}

export const CURRICULUM_DOMAINS: Readonly<Record<CurriculumDomainId, CurriculumDomainInfo>> = {
  A: {
    id: 'A',
    code: 'Domain A',
    title: 'Music Literacy',
    summary:
      'Keyboard geography, pitch names, clefs, grand staff reading, rhythmic notation, accidentals, dynamics, and sight-reading.',
  },
  B: {
    id: 'B',
    code: 'Domain B',
    title: 'Piano Technique & Motor Development',
    summary:
      'Ergonomic pacing, finger independence, two-hand coordination, crossovers, scales, arpeggios, articulation, and pedal control.',
  },
  C: {
    id: 'C',
    code: 'Domain C',
    title: 'Music Theory',
    summary:
      'Half/whole steps, intervals, scales, key signatures, triads, inversions, seventh chords, harmonic functions, progressions, and form.',
  },
  D: {
    id: 'D',
    code: 'Domain D',
    title: 'Aural Skills & Musicianship',
    summary:
      'Pitch direction, interval and chord listening, rhythmic imitation, melodic memory, audiation, cadence hearing, and musical form.',
  },
  E: {
    id: 'E',
    code: 'Domain E',
    title: 'Creativity & Musical Independence',
    summary:
      'Question-and-answer phrasing, scale and chord-tone improvisation, accompaniment arranging, motif variation, composition, and self-directed study.',
  },
};

export type CurriculumLevelId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export interface CurriculumLevelInfo {
  id: CurriculumLevelId;
  title: string;
  outcome: string;
  primaryDomains: CurriculumDomainId[];
}

export const CURRICULUM_LEVELS: ReadonlyArray<CurriculumLevelInfo> = [
  {
    id: 1,
    title: 'Keyboard & Sound Foundations',
    outcome:
      'Orientate on the keyboard; establish pulse; play comfortable five-finger patterns; hear high/low and same/different.',
    primaryDomains: ['A', 'B', 'D'],
  },
  {
    id: 2,
    title: 'First Notation & Rhythm',
    outcome:
      'Read a limited treble/bass vocabulary and connect notation to keys; understand basic durations and rests.',
    primaryDomains: ['A', 'B', 'D'],
  },
  {
    id: 3,
    title: 'Grand Staff & Two-Hand Foundations',
    outcome:
      'Read across both staves and coordinate hands in simple patterns; understand measures and subdivisions.',
    primaryDomains: ['A', 'B', 'D'],
  },
  {
    id: 4,
    title: 'Intervals, Accidentals & Tonal Patterns',
    outcome:
      'Understand melodic/harmonic intervals and chromatic alteration; recognize stepwise and skip patterns.',
    primaryDomains: ['A', 'B', 'C', 'D'],
  },
  {
    id: 5,
    title: 'Major Scales, Keys & Reading Fluency',
    outcome:
      'Build major scales, understand key signatures and scale degrees; improve reading in familiar keys.',
    primaryDomains: ['A', 'B', 'C', 'D'],
  },
  {
    id: 6,
    title: 'Triads, Inversions & Basic Harmony',
    outcome:
      'Build major/minor/diminished/augmented triads; use inversions and simple harmonic functions.',
    primaryDomains: ['B', 'C', 'D'],
  },
  {
    id: 7,
    title: 'Rhythm, Coordination & Accompaniment',
    outcome:
      'Coordinate melody and accompaniment; develop rhythmic independence, patterns and expressive control.',
    primaryDomains: ['A', 'B', 'C', 'D', 'E'],
  },
  {
    id: 8,
    title: 'Minor Tonality & Expressive Technique',
    outcome:
      'Understand minor scales and modes; develop arpeggios, legato/staccato, voicing and phrasing.',
    primaryDomains: ['A', 'B', 'C', 'D'],
  },
  {
    id: 9,
    title: 'Sight-Reading, Ear & Repertoire Transfer',
    outcome:
      'Read unfamiliar music with continuity; audiate, imitate and analyze short phrases; transfer skills to repertoire.',
    primaryDomains: ['A', 'B', 'C', 'D', 'E'],
  },
  {
    id: 10,
    title: 'Extended Harmony & Styles',
    outcome:
      'Use seventh chords, ii–V–I, blues language and stylistic rhythmic patterns; accompany fluently.',
    primaryDomains: ['B', 'C', 'D', 'E'],
  },
  {
    id: 11,
    title: 'Improvisation, Arranging & Composition',
    outcome:
      'Create coherent melodies and accompaniments from constraints; develop motifs, sections and harmonic plans.',
    primaryDomains: ['B', 'C', 'D', 'E'],
  },
  {
    id: 12,
    title: 'Independent Musicianship & Capstone',
    outcome:
      'Integrate reading, technique, theory, listening and creativity in self-directed repertoire and original work.',
    primaryDomains: ['A', 'B', 'C', 'D', 'E'],
  },
];

export type CurriculumPathwayId =
  | 'reading'
  | 'harmony'
  | 'rhythm'
  | 'technique'
  | 'aural'
  | 'creativity';

export interface CurriculumPathwayDefinition {
  id: CurriculumPathwayId;
  title: string;
  progressionSummary: string;
  lessonIds: readonly string[];
}

export interface CurriculumLessonSlot {
  slotCode: string;
  lessonId: string;
  levelId: CurriculumLevelId;
  title: string;
  outcome: string;
  primaryDomain: CurriculumDomainId;
  domains: readonly CurriculumDomainId[];
  primarySkillIds: readonly string[];
  supportingSkillIds: readonly string[];
  compatibleExerciseTypes: readonly ExerciseType[];
  pathwayIds: readonly CurriculumPathwayId[];
  repertoirePieceIds: readonly string[];
  reusedLegacyId: boolean;
}

export type CurriculumEdgeType =
  | 'required-prerequisite'
  | 'recommended-prerequisite'
  | 'co-requisite'
  | 'supports'
  | 'application-transfer';

export type CurriculumNodeKind = 'lesson' | 'skill' | 'repertoire';

export interface CurriculumEdge {
  id: string;
  from: string;
  fromKind: CurriculumNodeKind;
  to: string;
  toKind: CurriculumNodeKind;
  type: CurriculumEdgeType;
  reason: string;
  pathwayId?: CurriculumPathwayId;
}

export interface CurriculumGraphValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export type LessonDisciplineStyle =
  | 'literacy'
  | 'technique'
  | 'theory'
  | 'aural'
  | 'creativity'
  | 'repertoire-integration';

export type LessonActivityType =
  | 'read-and-understand'
  | 'listen-and-compare'
  | 'identify'
  | 'construct'
  | 'play'
  | 'imitate'
  | 'transcribe'
  | 'analyze'
  | 'create'
  | 'reflect';

export interface LessonVisualSpec {
  kind: 'staff' | 'keyboard' | 'rhythm' | 'staff-and-keyboard';
  clef?: 'treble' | 'bass' | 'grand';
  notes?: NoteEvent[];
  sharpsOrFlats?: number;
  highlightMidis?: number[];
  highlightMode?: 'required' | 'optional' | 'challenge-suppressed';
  startMidi?: number;
  endMidi?: number;
  timeSignature?: [number, number];
  rhythmEvents?: StructuredRhythmEvent[];
  caption?: string;
}

export interface LessonAudioComparison {
  labelA: string;
  notesA: number[];
  asChordA?: boolean;
  labelB: string;
  notesB: number[];
  asChordB?: boolean;
  prompt?: string;
}

export interface CreativeConstraintSpec {
  id: string;
  prompt: string;
  allowedPitchClasses: number[]; // 0..11 pitch classes
  minNotes: number;
  maxNotes: number;
  minMidi?: number;
  maxMidi?: number;
  mustIncludePitchClasses?: number[];
  suggestedEndingPitchClasses?: number[];
  minDistinctPitchClasses?: number;
  scaleLabel: string;
}

export interface TimedCreativeNoteEvent {
  midi: number;
  onsetMs: number;
  durationMs: number;
  source?: 'mouse' | 'touch' | 'midi' | 'qwerty';
}

export interface CreativeTimingConstraints {
  minPhraseDurationMs?: number;
  maxPhraseDurationMs?: number;
  minNoteDurationMs?: number;
  maxNoteDurationMs?: number;
  minRestCount?: number;
  minRestGapMs?: number;
  minDurationContrastRatio?: number;
  contourDirection?: 'ascending' | 'descending' | 'arch' | 'varied';
  maxStepOrLeapSemitones?: number;
  requireMotifRepetition?: boolean;
}

export interface TimedCreativeConstraintSpec extends CreativeConstraintSpec {
  timingConstraints?: CreativeTimingConstraints;
}

export interface CreativeEvaluationResult {
  passed: boolean;
  feedback: string;
  satisfiedConstraints: string[];
  unmetConstraints: string[];
  distinctPitchClasses: number;
}

export interface LessonKnowledgeCheck {
  id: string;
  kind: 'multiple-choice' | 'keyboard-pick' | 'listen-choice';
  prompt: string;
  isFormativeOnly: true;
  requiredForCompletion?: boolean;
  isOptional?: boolean;
  audioNotes?: number[];
  audioAsChord?: boolean;
  options?: Array<{
    id: string;
    label: string;
  }>;
  correctOptionId?: string;
  targetMidi?: number;
  acceptAnyOctave?: boolean;
  startMidi?: number;
  endMidi?: number;
  explanation: string;
}

export interface LessonInteractiveActivity {
  id: string;
  type: LessonActivityType;
  title: string;
  instructions: string;
  requiredForCompletion?: boolean;
  isOptional?: boolean;
  /** Optional A/B or listen prompt audio */
  audioPromptNotes?: number[];
  audioPromptAsChord?: boolean;
  audioComparison?: LessonAudioComparison;
  /** Optional construct/identify target (e.g. build a triad or find notes on keyboard) */
  targetMidis?: number[];
  requireExactOctave?: boolean;
  minMidi?: number;
  maxMidi?: number;
  /** Optional multiple-choice options for analyze / listen-and-compare / identify */
  choices?: Array<{ id: string; label: string }>;
  correctChoiceId?: string;
  /** Optional creative multi-solution constraints for 'create' activities */
  creativeConstraints?: CreativeConstraintSpec | TimedCreativeConstraintSpec;
  /** Optional reflection prompts for 'reflect' activities */
  reflectionPrompt?: string;
  feedbackOnSuccess: string;
}

export type LessonSection =
  | {
      id: string;
      kind: 'explanation';
      title: string;
      body: string[];
      keyTerms?: Array<{ term: string; definition: string }>;
    }
  | {
      id: string;
      kind: 'visual-audio-demo';
      title: string;
      description: string;
      visual?: LessonVisualSpec;
      audioNotes?: number[];
      audioAsChord?: boolean;
      audioLabel?: string;
      comparison?: LessonAudioComparison;
    }
  | {
      id: string;
      kind: 'guided-example';
      title: string;
      steps: Array<{ label: string; detail: string; demoNotes?: number[]; demoAsChord?: boolean }>;
    }
  | {
      id: string;
      kind: 'knowledge-check';
      title: string;
      check: LessonKnowledgeCheck;
    }
  | {
      id: string;
      kind: 'activity';
      activity: LessonInteractiveActivity;
    }
  | {
      id: string;
      kind: 'common-mistakes';
      title: string;
      items: Array<{ mistake: string; correction: string }>;
      motorSafetyNote?: string;
    }
  | {
      id: string;
      kind: 'summary-reflection';
      title: string;
      takeaways: string[];
      reflectionQuestion: string;
    };

export interface LessonRepertoireLink {
  pieceId: string;
  role: 'listen' | 'analyze' | 'transfer' | 'apply';
  title: string;
  studyPrompt: string;
  focusBars?: [number, number];
}

export interface LessonAssessmentPolicy {
  completionRule: string;
  minimumDrillAccuracyPct: number;
  separatesCompletionFromMastery: true;
  measurableViaMidi: boolean;
  measurementNote: string;
  requiredKnowledgeCheckIds?: string[];
  requiredActivityIds?: string[];
  assessmentBasis?: 'objective' | 'partially-measurable' | 'formative-only';
  honestMeasurementBounds?: string;
}

export interface LessonPedagogicalMetadata {
  primaryDomain: CurriculumDomainId;
  domains: CurriculumDomainId[];
  levelId: CurriculumLevelId;
  difficultyBand: [number, number];
  disciplineStyle: LessonDisciplineStyle;
  learningObjectives: string[];
  pedagogicalRationale: string;
  sections: LessonSection[];
  assessmentPolicy: LessonAssessmentPolicy;
  repertoireLinks: LessonRepertoireLink[];
  outcomeTags: string[];
  guidedPracticeLabel?: string;
  independentTransferNote?: string;
  recommendedPracticeMode?: PracticeMode;
  recommendedHandFilter?: PracticeHandFilter;
  preferredFollowUpSkillId?: string;
  preferredFollowUpExerciseType?: ExerciseType;
  overrideTitle?: string;
  overrideSubtitle?: string;
  overrideTrackId?: 'foundations' | 'reading' | 'harmony' | 'technique' | 'expression' | 'fluency';
  overrideTrackLabel?: string;
}

export interface LessonProgressEntry {
  lessonId: string;
  completedKnowledgeCheckIds: string[];
  completedActivityIds: string[];
  creativeCheckPassedIds: string[];
  reflections: Record<string, string>;
  bestDrillAccuracyPct: number | null;
  lastVisitedAt: number | null;
}

export type PersistedLessonProgressMap = Record<string, LessonProgressEntry>;

export interface LessonPrerequisiteStatusItem {
  nodeId: string;
  nodeKind: CurriculumNodeKind;
  title: string;
  edgeType: CurriculumEdgeType;
  reason: string;
  satisfied: boolean;
  skillStatus?: SkillStatus;
}

export interface LessonGraphContext {
  lessonId: string;
  readiness: 'ready' | 'recommended-review' | 'prerequisites-missing';
  requiredPrerequisites: LessonPrerequisiteStatusItem[];
  recommendedPrerequisites: LessonPrerequisiteStatusItem[];
  coRequisites: LessonPrerequisiteStatusItem[];
  supports: LessonPrerequisiteStatusItem[];
  applications: LessonPrerequisiteStatusItem[];
  suggestedNextLessonIds: string[];
}
