export type SkillDomain =
  | 'keyboard-geography'
  | 'note-names-octaves'
  | 'finger-numbers-posture'
  | 'treble-reading'
  | 'bass-reading'
  | 'grand-staff-reading'
  | 'rhythm-pulse'
  | 'note-durations-rests'
  | 'time-signatures-measures'
  | 'two-hand-coordination'
  | 'accidentals'
  | 'major-minor-scales'
  | 'triads-inversions'
  | 'chord-progressions'
  | 'arpeggios-accompaniment'
  | 'pedaling'
  | 'sight-reading'
  | 'musical-memory';

export type SkillStatus =
  | 'not-introduced'
  | 'introduced'
  | 'learning'
  | 'needs-review'
  | 'developing'
  | 'consistent'
  | 'fluent';

export type SkillConfidence = 'low' | 'medium' | 'high';

export type ExerciseType =
  | 'staff-note-identification'
  | 'keyboard-note-finding'
  | 'note-to-sound'
  | 'sound-to-note'
  | 'note-sequence-performance'
  | 'rhythm-clap-or-tap'
  | 'rhythm-performance'
  | 'simple-sight-reading'
  | 'melody-imitation'
  | 'hand-coordination'
  | 'interval-identification'
  | 'chord-identification'
  | 'scale-practice';

export type SkillErrorCategory =
  | 'wrong-pitch'
  | 'wrong-octave'
  | 'missed-note'
  | 'extra-note'
  | 'wrong-order'
  | 'early-onset'
  | 'late-onset'
  | 'short-duration'
  | 'long-duration'
  | 'incomplete-chord'
  | 'wrong-hand'
  | 'rhythm-mismatch'
  | 'timeout'
  | 'unsupported-input';

export interface SkillDefinition {
  id: string;
  title: string;
  domain: SkillDomain;
  description: string;
  prerequisites: string[];
  supportedExerciseTypes: ExerciseType[];
  difficultyRange: [number, number];
  /** True when the skill is active for current learning & generation phases. */
  availableAtLaunch: boolean;
}

export interface EvidenceDimensions {
  accuracy: number;
  timing: number | null;
  diversity: number;
  sessionIndependence: number;
  delayedRetention: number;
  transfer: number;
  evidenceConfidence: number;
}

export type DimensionAvailability = 'directly-measurable' | 'estimated' | 'unavailable';

export interface DimensionEvaluationResult {
  dimension: string;
  label?: string;
  passed: boolean;
  score?: number; // 0..1 when available; undefined when unavailable
  detail?: string;
  evidenceSummary?: string;
  availability?: DimensionAvailability;
  required?: boolean;
}

export interface TransferEvidence {
  /** True when the task was deliberately framed as a transfer challenge */
  isTransferAttempt: boolean;
  /** True when the task requires applying the skill in an unfamiliar musical context */
  unfamiliarContext: boolean;
  /** Distinguishes unfamiliar generated pattern practice from unrehearsed repertoire or creative transfer */
  transferKind?: 'unfamiliar-pattern' | 'unrehearsed-repertoire' | 'creative-ear';
  /** Distinguishes synthetic generated excerpts from genuine unrehearsed or practiced repertoire */
  stimulusSourceCategory?: 'unfamiliar-generated' | 'unfamiliar-repertoire' | 'practiced-repertoire';
  /** Stable identifier for the unfamiliar context (e.g. stage + key + dimension) */
  contextId?: string;
  /** Human-readable description of the transfer context */
  contextLabel?: string;
  /** True only after meaningful evaluation confirms completion without skip/abandon/missing-input */
  verified: boolean;
  /** Optional explicit list of skill IDs this transfer attempt counts toward */
  eligibleSkillIds?: string[];
}

export type EvidenceCategory = 'acquisition' | 'retention' | 'transfer' | 'independence';
export type AssistanceLevel = 'none' | 'hint' | 'demonstration' | 'guided';
export type EvidenceSourceCategory = 'lesson' | 'synthetic' | 'curatedRepertoire' | 'userImport';
export type ExposureStatus = 'new' | 'seen' | 'rehearsed' | 'unknown';

export interface SkillEvidence {
  skillId: string;
  attempts: number;
  correctAttempts: number;
  recentAccuracy: number | null;
  timingStability: number | null;
  medianResponseMs: number | null;
  hintRate: number | null;
  lastPracticedAt: number | null;
  lastSuccessfulDelayedReviewAt: number | null;
  exerciseVarietyCount: number;
  errorCounts: Partial<Record<SkillErrorCategory, number>>;
  estimatedStatus: SkillStatus;
  confidence: SkillConfidence;
  evidenceDimensions?: EvidenceDimensions;
  transferCount?: number;
  unfamiliarContextCount?: number;
  /** Preserves pre-17.1 diversity-inferred transfer counts separately from verified transfer evidence */
  legacyInferredTransferCount?: number;
  /** Schema version distinguishing pre-17.1 inferred transfer (undefined/1) from explicit verified transfer (2) */
  transferSchemaVersion?: number;
  quarantinedEvidenceCount?: number;
  quarantineReasons?: string[];
  /** Task modes verified for this skill (e.g. Stage D chord-quality & bass-motion) */
  completedTaskModes?: string[];
  /** Per-dimension running statistics so strong scores do not mask weak dimensions */
  dimensionAccuracy?: Record<string, { attempts: number; passed: number; averageScore: number }>;
  /** Phase 20 WP-20E: compact counts per evidence category without creating a parallel store */
  evidenceCategoryCounts?: Partial<Record<EvidenceCategory, number>>;
  /** Phase 20 WP-20E: unassisted correct attempt count (assistanceLevel === 'none' and !usedHint) */
  independentCorrectCount?: number;
  /** Phase 20 WP-20E: attempts completed with hints, demonstration, or guided scaffolding */
  assistedAttemptCount?: number;
  /** Phase 20 WP-20E: distinct stimulus/item count so identical item retries cannot inflate variety */
  distinctItemCount?: number;
}

export interface ReviewState {
  skillId: string;
  dueAt: number;
  intervalDays: number;
  successfulReviews: number;
  recentFailures: number;
  lastReviewedAt: number | null;
  lastOutcome: 'again' | 'hard' | 'good' | 'easy' | null;
}

export interface LessonSkillMapping {
  lessonId: string;
  primarySkillIds: string[];
  supportingSkillIds: string[];
}

export interface SkillCatalogValidationResult {
  valid: boolean;
  errors: string[];
}
