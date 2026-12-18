import type {
  DifficultyLevel,
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  PieceCategory,
  PracticeHandFilter,
} from '../../types/music';
import type { PlayabilityValidationResult } from '../../learning/playabilityValidator';
import type { ExerciseAttemptSummary } from '../../learning/skillTracker';

export const ANALYZER_VERSION = '1.0.0';
export const ANALYSIS_SCHEMA_VERSION = 1;

export type EvidenceConfidence = 'low' | 'medium' | 'high';
export type EvidenceStatus = 'measured' | 'inferred' | 'unknown';
export type EvidenceSource =
  | 'midi'
  | 'musicxml'
  | 'abc'
  | 'clave-score'
  | 'inferred'
  | 'unknown';

export type PieceSourceKind =
  | 'midi'
  | 'musicxml'
  | 'abc'
  | 'clave-score'
  | 'csv'
  | 'json'
  | 'sequence'
  | 'unknown';

export type DuplicateReviewChoice = 'keep-all' | 'deduped' | 'unreviewed';
export type RequirementImportance = 'essential' | 'useful' | 'incidental';

export interface FeatureEvidence {
  featureId: string;
  value: number | string | boolean;
  unit?: string;
  epistemicStatus: EvidenceStatus;
  source: EvidenceSource;
  confidence: EvidenceConfidence;
  explanation: string;
  measureRange?: [number, number];
  limitations?: string[];
}

export interface LimitationNotice {
  code: string;
  area:
    | 'source'
    | 'hand-assignment'
    | 'notation-layout'
    | 'pedal'
    | 'fingering'
    | 'dynamics'
    | 'articulation'
    | 'tempo'
    | 'measure-boundaries'
    | 'playability'
    | 'duplicates';
  message: string;
}

export interface AnalysisSourceMetadata {
  explicitMeasureBoundaries?: boolean;
  hasClefLayout?: boolean;
  hasExplicitPedalData?: boolean;
  pedalEventCount?: number;
  hasExplicitArticulationData?: boolean;
  hasExplicitDynamicsData?: boolean;
  hasExplicitTupletData?: boolean;
  tempoChangeCount?: number;
  tempoSource?: 'event' | 'default';
}

export interface AnalysisOptions {
  sourceKind?: PieceSourceKind;
  duplicateReviewChoice?: DuplicateReviewChoice;
  sourceMetadata?: AnalysisSourceMetadata;
}

export interface NormalizedNote {
  id: string;
  originalIndex: number;
  midi: number;
  pitchClass: number;
  octave: number;
  isBlackKey: boolean;
  startBeat: number;
  endBeat: number;
  durationBeats: number;
  hand: HandPart;
  measureIndex: number; // 0-indexed estimated measure
  measureNumber: number; // 1-indexed estimated measure
  beatInMeasure: number;
  finger?: number;
  velocity?: number;
  preferFlats?: boolean;
  sourceTrackIndex?: number;
  sourceTrackName?: string;
  handAssignmentSource?: HandAssignmentSource;
  handAssignmentConfidence?: HandAssignmentConfidence;
}

export interface OnsetCluster {
  index: number;
  startBeat: number;
  measureNumber: number;
  notes: readonly NormalizedNote[];
  rightNotes: readonly NormalizedNote[];
  leftNotes: readonly NormalizedNote[];
}

export interface MeasureSlice {
  measureIndex: number; // 0-indexed
  measureNumber: number; // 1-indexed
  startBeat: number;
  endBeat: number;
  durationBeats: number;
  notes: readonly NormalizedNote[];
  clusters: readonly OnsetCluster[];
}

export interface HandProvenanceSummary {
  totalNotes: number;
  rightHandNotes: number;
  leftHandNotes: number;
  trackLabelCount: number;
  trackAverageCount: number;
  clefVoiceCount: number;
  explicitCount: number;
  pitchFallbackCount: number;
  userOverrideCount: number;
  legacyUnspecifiedCount: number;
  hasProvisionalAssignments: boolean;
  provisionalNoteCount: number;
  provisionalRatio: number;
  needsReview: boolean;
  effectiveConfidence: EvidenceConfidence;
}

export interface DuplicateProvenanceSummary {
  duplicateClusterCount: number;
  duplicateInvolvedNoteCount: number;
  reviewChoice: DuplicateReviewChoice;
  preservesAllOriginalNotes: boolean;
}

export interface NormalizedPieceContext {
  pieceId: string;
  pieceTitle: string;
  composer: string;
  category: PieceCategory;
  declaredDifficulty: DifficultyLevel;
  keySignature: string;
  sharpsOrFlats: number;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  defaultTempo: number;
  defaultHand?: PracticeHandFilter;
  totalBeats: number;
  totalMeasures: number;
  measureBoundariesEstimated: boolean;
  sourceKind: PieceSourceKind;
  evidenceSource: EvidenceSource;
  pieceFingerprint: string;
  notes: readonly NormalizedNote[];
  rightNotes: readonly NormalizedNote[];
  leftNotes: readonly NormalizedNote[];
  onsetClusters: readonly OnsetCluster[];
  measures: readonly MeasureSlice[];
  handProvenance: HandProvenanceSummary;
  duplicateProvenance: DuplicateProvenanceSummary;
  sourceMetadata: AnalysisSourceMetadata;
}

export interface HandPitchRange {
  noteCount: number;
  minMidi: number | null;
  maxMidi: number | null;
  spanSemitones: number;
  medianMidi: number | null;
  registerShiftCount: number;
  maxRegisterShiftSemitones: number;
}

export interface MelodicIntervalDistribution {
  unison: number;
  step: number; // 1-2 semitones
  skip: number; // 3-4 semitones
  mediumLeap: number; // 5-7 semitones
  largeLeap: number; // 8-11 semitones
  octaveOrWider: number; // >= 12 semitones
  maxIntervalSemitones: number;
}

export interface PitchReadingFeatures {
  overallRange: HandPitchRange;
  rightHandRange: HandPitchRange;
  leftHandRange: HandPitchRange;
  blackKeyNoteCount: number;
  blackKeyNoteRatio: number;
  diatonicPitchClasses: readonly number[];
  nonDiatonicNoteCount: number;
  nonDiatonicNoteRatio: number;
  enharmonicSpellingStatus: EvidenceStatus;
  ledgerLineReadingStatus: EvidenceStatus;
  intervals: MelodicIntervalDistribution;
  evidence: FeatureEvidence[];
}

export type MeterFamily = 'duple' | 'triple' | 'compound' | 'irregular';

export interface DurationDistribution {
  wholeOrLonger: number; // >= 4 beats
  half: number; // >= 2 && < 4
  quarter: number; // >= 1 && < 2
  eighth: number; // >= 0.5 && < 1
  sixteenthOrFaster: number; // < 0.5
}

export interface RhythmMeterFeatures {
  timeSignature: [number, number];
  beatsPerMeasure: number;
  meterFamily: MeterFamily;
  durations: DurationDistribution;
  dottedLikeCount: number;
  dottedLikeRatio: number;
  estimatedRestBeatRatio: number;
  offBeatOnsetCount: number;
  offBeatOnsetRatio: number;
  syncopationHeuristicCount: number;
  tupletStatus: EvidenceStatus;
  meanNotesPerBeat: number;
  peakNotesPerBeat: number;
  meanNotesPerMeasure: number;
  peakNotesPerMeasure: number;
  evidence: FeatureEvidence[];
}

export type CandidateChordQuality =
  | 'dyad'
  | 'major'
  | 'minor'
  | 'diminished'
  | 'augmented'
  | 'dom7'
  | 'maj7'
  | 'm7'
  | 'm7b5'
  | 'other';

export interface CandidateChordObservation {
  measureNumber: number;
  startBeat: number;
  rootPitchClass: number;
  quality: CandidateChordQuality;
  bassPitchClass: number;
  inverted: boolean;
  pitchClasses: readonly number[];
}

export interface HarmonyFeatures {
  verticalityCount: number;
  classifiedChordCount: number;
  chordQualityCounts: Record<CandidateChordQuality, number>;
  invertedChordCount: number;
  invertedChordRatio: number;
  distinctRootCount: number;
  rootTransitionCount: number;
  harmonicChangeDensityPerMeasure: number;
  sampleChords: readonly CandidateChordObservation[];
  evidence: FeatureEvidence[];
}

export type AccompanimentPatternHint =
  | 'single-hand-line'
  | 'block-chords'
  | 'alberti-or-broken-chord'
  | 'alternating-bass-chord'
  | 'parallel-motion'
  | 'independent-counterpoint'
  | 'melody-plus-accompaniment';

export interface TextureCoordinationFeatures {
  activeHandsCount: number;
  simultaneousTwoHandClusterCount: number;
  simultaneousTwoHandClusterRatio: number;
  activeTwoHandBeatOverlapRatio: number;
  independentOnsetCount: number;
  independentOnsetRatio: number;
  rhythmicIndependenceScore: number; // 0..1
  handCrossingCount: number;
  accompanimentPatterns: readonly AccompanimentPatternHint[];
  handSpecificConfidence: EvidenceConfidence;
  evidence: FeatureEvidence[];
}

export interface TechniqueMovementFeatures {
  playabilitySummary: PlayabilityValidationResult;
  maxRightHandSpanSemitones: number;
  maxLeftHandSpanSemitones: number;
  typicalRightHandSpanSemitones: number;
  typicalLeftHandSpanSemitones: number;
  maxRightChordSize: number;
  maxLeftChordSize: number;
  largeLeapCount: number;
  extremeLeapCount: number;
  consecutiveLargeLeapCount: number;
  repeatedNoteCount: number;
  repeatedNoteRate: number;
  fastSequenceRunCount: number;
  estimatedPositionShiftCount: number;
  fingeringCoverageStatus: EvidenceStatus;
  fingeringTaggedNoteCount: number;
  fingeringCoverageRatio: number;
  evidence: FeatureEvidence[];
}

export interface SectionDensityBucket {
  sectionIndex: number;
  startMeasure: number;
  endMeasure: number;
  noteCount: number;
  notesPerMeasure: number;
}

export interface StructureFeatures {
  totalBeats: number;
  estimatedMeasureCount: number;
  measureBoundariesEstimated: boolean;
  sectionBuckets: readonly SectionDensityBucket[];
  meanSectionDensity: number;
  peakSectionDensity: number;
  densityContrastRatio: number;
  recurringMotifCount: number;
  motifRepetitionRatio: number;
  evidence: FeatureEvidence[];
}

export interface PerformanceMetadataFeatures {
  defaultTempoBpm: number;
  tempoSource?: 'event' | 'default';
  tempoChangeCount: number;
  tempoChangesStatus: EvidenceStatus;
  velocityPresentCount: number;
  velocityCoverageRatio: number;
  velocityMin: number | null;
  velocityMax: number | null;
  velocityStdDev: number | null;
  velocityUniformOrSynthetic: boolean;
  velocityDynamicsStatus: EvidenceStatus;
  sustainPedalStatus: EvidenceStatus;
  articulationStatus: EvidenceStatus;
  scoreDynamicsStatus: EvidenceStatus;
  evidence: FeatureEvidence[];
}

export interface MeasureFeatureSummary {
  measureNumber: number;
  startBeat: number;
  endBeat: number;
  noteCount: number;
  rightHandNoteCount: number;
  leftHandNoteCount: number;
  notesPerBeat: number;
  rightMinMidi: number | null;
  rightMaxMidi: number | null;
  leftMinMidi: number | null;
  leftMaxMidi: number | null;
  maxChordSpanSemitones: number;
  maxLeapSemitones: number;
  offBeatOnsetCount: number;
  simultaneousTwoHandCount: number;
  nonDiatonicCount: number;
  localDemandIndex: number; // 0..1 normalized local metric composite
}

export interface PassageHotspotCandidate {
  startMeasure: number;
  endMeasure: number;
  peakLocalDemandIndex: number;
  meanLocalDemandIndex: number;
  measureBoundariesEstimated: boolean;
  reasons: readonly string[];
  evidenceIds: readonly string[];
}

export interface PassageAnalysisFeatures {
  measureSummaries: readonly MeasureFeatureSummary[];
  hotspots: readonly PassageHotspotCandidate[];
  measureBoundariesEstimated: boolean;
  evidence: FeatureEvidence[];
}

export interface CompositionFeatureExtractionResult {
  schemaVersion: number;
  analyzerVersion: string;
  context: NormalizedPieceContext;
  pitchReading: PitchReadingFeatures;
  rhythmMeter: RhythmMeterFeatures;
  harmony: HarmonyFeatures;
  textureCoordination: TextureCoordinationFeatures;
  techniqueMovement: TechniqueMovementFeatures;
  structure: StructureFeatures;
  performanceMetadata: PerformanceMetadataFeatures;
  passages: PassageAnalysisFeatures;
  allEvidence: readonly FeatureEvidence[];
  limitations: readonly LimitationNotice[];
  overallConfidence: EvidenceConfidence;
}

export const DIFFICULTY_MODEL_VERSION = '1.0.0';
export const SKILL_MAPPING_VERSION = '1.0.0';

export type DifficultyBand =
  | 'Foundational'
  | 'Beginner'
  | 'Early Intermediate'
  | 'Intermediate'
  | 'Upper Intermediate'
  | 'Advanced';

export type DifficultyDimensionId =
  | 'reading'
  | 'rhythm'
  | 'technique'
  | 'coordination'
  | 'harmony'
  | 'structure'
  | 'tempo-performance';

export interface SkillRequirement {
  ruleId: string;
  skillId: string;
  importance: RequirementImportance;
  estimatedDemand: number; // 1.0 - 6.0
  confidence: EvidenceConfidence;
  evidenceIds: string[];
  explanation: string;
}

export interface CatalogCoverageGap {
  id: string;
  label: string;
  reason: string;
  suggestedDomain: string;
}

export interface DifficultyDimension {
  id: DifficultyDimensionId;
  label: string;
  level: number; // 1.0 - 6.0
  band: DifficultyBand;
  confidence: EvidenceConfidence;
  provisional: boolean;
  evidenceIds: string[];
  explanation: string;
  limitations?: string[];
}

export interface DemandingPassageSummary {
  startMeasure: number;
  endMeasure: number;
  difficultyLevel: number; // 1.0 - 6.0
  difficultyBand: DifficultyBand;
  reasons: string[];
  evidenceIds: string[];
  measureBoundariesEstimated: boolean;
}

export interface CompositionAnalysis {
  schemaVersion: number;
  pieceId: string;
  pieceFingerprint: string;
  analyzerVersion: string;
  mappingVersion: string;
  difficultyModelVersion: string;
  overallDifficulty: DifficultyBand;
  overallDifficultyScore: number;
  typicalDifficulty: DifficultyBand;
  typicalDifficultyScore: number;
  peakDifficulty: DifficultyBand;
  peakDifficultyScore: number;
  dimensions: DifficultyDimension[];
  skillRequirements: SkillRequirement[];
  catalogGaps: CatalogCoverageGap[];
  featureEvidence: FeatureEvidence[];
  demandingPassages: DemandingPassageSummary[];
  limitations: string[];
  confidence: EvidenceConfidence;
  handProvenance: HandProvenanceSummary;
  duplicateProvenance: DuplicateProvenanceSummary;
}

export type SkillReadinessBucket =
  | 'ready'
  | 'building'
  | 'weakness'
  | 'due-for-review'
  | 'not-introduced'
  | 'insufficient-evidence';

export type OverallReadinessBand =
  | 'ready-now'
  | 'good-stretch'
  | 'suggested-prep'
  | 'unassessed-profile';

export interface SkillReadinessComparisonItem {
  skillId: string;
  skillTitle: string;
  importance: 'essential' | 'useful' | 'incidental';
  estimatedDemand: number; // 1.0 - 6.0
  requirementConfidence: EvidenceConfidence;
  learnerStatus:
    | 'not-introduced'
    | 'introduced'
    | 'learning'
    | 'needs-review'
    | 'developing'
    | 'consistent'
    | 'fluent';
  learnerConfidence: 'low' | 'medium' | 'high';
  learnerAttempts: number;
  learnerAccuracy: number | null;
  readinessBucket: SkillReadinessBucket;
  isOverdueReview: boolean;
  supportsAdaptiveDrill: boolean;
  suggestedLessonId: string | null;
  summary: string;
}

export interface LearnerReadinessReport {
  pieceId: string;
  overallBand: OverallReadinessBand;
  headline: string;
  summary: string;
  counts: {
    totalMappedSkills: number;
    readyCount: number;
    buildingCount: number;
    weaknessCount: number;
    dueForReviewCount: number;
    notIntroducedCount: number;
    insufficientEvidenceCount: number;
    essentialReadyCount: number;
    essentialTotalCount: number;
  };
  skills: SkillReadinessComparisonItem[];
  recommendedFocusSkillIds: string[];
  nonGatingNotice: string;
}

export const PREPARATION_PLAN_SCHEMA_VERSION = 2;

export type PreparationPlanIntensity = 'light' | 'balanced' | 'focused';
export type PreparationPlanStatus = 'active' | 'paused' | 'dismissed';

export type PreparationStepKind =
  | 'skill-drill'
  | 'lesson'
  | 'passage-loop'
  | 'review'
  | 'full-piece'
  | 'custom-note';

export type PreparationStepStatus = 'pending' | 'done' | 'skipped' | 'paused';

export interface PreparationPlanStep {
  id: string;
  kind: PreparationStepKind;
  title: string;
  reason: string;
  estimatedMinutes?: number;
  status: PreparationStepStatus;
  skillId?: string;
  generatorType?: string;
  lessonId?: string;
  startMeasure?: number;
  endMeasure?: number;
  isCustom?: boolean;
}

export interface PreparationPlan {
  schemaVersion: number;
  pieceId: string;
  pieceFingerprint: string;
  pieceTitle: string;
  intensity: PreparationPlanIntensity;
  status: PreparationPlanStatus;
  createdAt: string;
  updatedAt: string;
  steps: PreparationPlanStep[];
}

export interface PieceSkillFeedbackDecision {
  skillId: string;
  skillTitle: string;
  accepted: boolean;
  reason: string;
  assistanceMode?: 'guided' | 'standard';
}

export interface PiecePracticeSkillFeedbackReport {
  pieceId: string;
  pieceTitle: string;
  evaluatedNoteCount: number;
  scopeLabel: string;
  updatedSkillIds: string[];
  decisions: PieceSkillFeedbackDecision[];
  attemptSummary: ExerciseAttemptSummary | null;
  overallNote: string;
}
