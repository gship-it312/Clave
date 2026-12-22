import {
  DifficultyLevel,
  HandPart,
  NoteEvent,
  Piece,
  PracticeHandFilter,
  PracticeMode,
  PracticeStep,
} from '../../types/music';
import { ExerciseType, TransferEvidence } from '../skillTypes';
import type { StructuredRhythmEvent } from './musicalContracts';

export type ClefKind = 'treble' | 'bass' | 'grand';

export interface ExerciseConstraints {
  clef?: ClefKind;
  minMidi: number;
  maxMidi: number;
  allowAccidentals: boolean;
  allowLedgerLines: boolean;
  tempoBpm: number;
  timeSignature: [number, number];
  bars: number;
  hand: PracticeHandFilter;
  maxIntervalSemitones?: number;
  hintAvailable: boolean;
  timed?: boolean;
  /** Optional number of choices for multiple-choice recognition exercises */
  choiceCount?: number;
  /** Optional explicit key signature offset (-7..+7) */
  sharpsOrFlats?: number;
  /** Optional explicit key signature ID (e.g. 'c-major', 'g-major') */
  scaleKeyId?: string;
  /** Optional explicit scale direction for scale exercises */
  scaleDirection?: 'ascending' | 'descending' | 'ascending-descending';
  /** Optional explicit octave count for scale exercises */
  scaleOctaves?: number;
  /** Optional explicit scale exercise mode override */
  scaleExerciseMode?: ScaleExerciseMode;
  /** Optional rhythmic vocabulary gates */
  allowDotted?: boolean;
  allowSixteenths?: boolean;
  /** Optional rhythm identification variant override */
  rhythmIdentifyVariant?: RhythmIdentifyVariant;
  /** Whether a grand-staff exercise requires both treble and bass staves */
  requireBothStaves?: boolean;
  /** Optional grand-staff exercise mode override */
  grandStaffMode?: GrandStaffExerciseMode;
  /** Optional clef when explicitly running preparatory single-staff mode */
  preparatoryClef?: 'treble' | 'bass';
  /** Allowed interval sizes in semitones for interval exercises */
  allowedIntervals?: number[];
  /** Optional interval exercise mode override */
  intervalMode?: IntervalExerciseMode;
  /** Optional interval presentation override */
  intervalPresentation?: 'melodic' | 'harmonic';
  /** Allowed chord qualities for chord exercises */
  chordQualities?: Array<'major' | 'minor' | 'diminished' | 'augmented'>;
  /** Optional chord exercise mode override */
  chordMode?: ChordExerciseMode;
  /** Whether triad inversions (1st/2nd) may be generated for chord exercises */
  allowInversions?: boolean;
  /** Whether eighth-note subdivisions are allowed in sight-reading excerpts */
  allowEighths?: boolean;
  /** Whether small hand-position shifts are allowed in sight-reading excerpts */
  allowPositionShifts?: boolean;
  /** Optional explicit focus dimension for sight-reading progression */
  sightReadingDimension?: SightReadingDimensionFocus;
  /** Optional explicit Stage 1..6 for sight-reading progression (WP-H) */
  sightReadingStage?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Optional pause threshold in ms for continuity/fluency scoring (WP-H) */
  pauseThresholdMs?: number;
  /** Optional explicit cumulative aural stage A..G (WP-I) */
  auralStage?: AuralStageId;
  /** Optional explicit aural evidence channel (WP-I) */
  evidenceChannel?: AuralEvidenceChannel;
  /** Whether auditory pitch-class tasks accept enharmonic spellings (WP-I) */
  acceptEnharmonicPitchClass?: boolean;
  /** Optional explicit pattern focus for two-hand coordination progression */
  twoHandPattern?: TwoHandTexturePattern;
  /** Optional require exact voicing vs allowing alternative valid chord voicings */
  requireExactVoicing?: boolean;
  /** Optional blues scale keyId ('c-blues' | 'a-blues' | 'g-blues') */
  bluesKeyId?: string;
  /** Optional configurable swing ratio acceptance window [min, max] */
  swingRatioWindow?: [number, number];
  /** Optional explicit pedagogical stage (e.g. Sight-Reading 1..6 or Aural A..G) independent of generic difficulty */
  pedagogicalStage?: string | number;
  /** Optional explicit Clave 19 aural task mode */
  auralTaskMode?: AuralTaskMode;
  /** Optional Stage D/E response interaction format */
  auralResponseFormat?: 'multiple-choice' | 'keyboard-construct' | 'dictation-entry' | 'creative-response';
  /** Optional Stage E remediation focus */
  dictationFocus?: 'pitch-only' | 'rhythm-only' | 'full';
  /** Previously attempted stimulus IDs or fingerprints for novelty verification */
  seenStimulusIds?: readonly string[];
  /** User-supplied repertoire pieces eligible for Stage 6 excerpt extraction */
  customRepertoirePieces?: readonly Piece[];
  /** Force Stage 6 fallback to generated unfamiliar pattern (testing or when pool exhausted) */
  forceGeneratedFallback?: boolean;
  /** Recent exercise fingerprints to avoid immediate duplicates */
  recentFingerprints?: readonly string[];
  /** Phase 20 WP-20D: persisted repertoire exposure records for novelty verification */
  repertoireExposureRecords?: ReadonlyArray<{
    stimulusId: string;
    excerptFingerprint?: string;
    status: 'new' | 'seen' | 'rehearsed' | 'unknown';
  }>;
  /** Phase 20 WP-20D: piece IDs rehearsed in Repertoire Studio */
  rehearsedPieceIds?: readonly string[];
  /** Phase 20 WP-20C: optional explicit creative independence stage C1..C7 */
  creativeStage?: CreativeStageId;
}

export interface ExerciseGeneratorConfig {
  generatorId: string;
  exerciseType: ExerciseType;
  targetSkillIds: string[];
  supportingSkillIds?: string[];
  difficulty: number; // 1..10
  seed: number;
  practiceMode?: PracticeMode;
  constraints: ExerciseConstraints;
}

export type NoteRecognitionVariant = 'staff-to-name' | 'staff-to-key' | 'key-to-name';

export interface NoteRecognitionAnswerPayload {
  kind: 'note-recognition';
  variant?: NoteRecognitionVariant;
  promptMidi: number;
  clef: 'treble' | 'bass';
  expectedNoteName: string; // e.g. "C4"
  expectedLetter: string; // e.g. "C"
  acceptAnyOctave: boolean;
  preferFlats?: boolean;
  choices: string[];
}

export type KeyboardFindingVariant =
  | 'find-named-note'
  | 'find-octave-note'
  | 'find-all-occurrences'
  | 'black-key-group';

export interface KeyboardFindingAnswerPayload {
  kind: 'keyboard-finding';
  variant?: KeyboardFindingVariant;
  targetNoteName: string;
  targetPitchClass?: number;
  expectedMidis: number[];
  requireExactOctave: boolean;
  requireAllOccurrences?: boolean;
  hintBlackKeyGroup?: 'two' | 'three';
}

export interface SequencePerformanceAnswerPayload {
  kind: 'sequence-performance';
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  handFilter: PracticeHandFilter;
}

export type RhythmSymbolKind =
  | 'whole'
  | 'dotted-half'
  | 'half'
  | 'dotted-quarter'
  | 'quarter'
  | 'dotted-eighth'
  | 'eighth'
  | 'sixteenth'
  | 'whole-rest'
  | 'half-rest'
  | 'quarter-rest'
  | 'eighth-rest'
  | 'sixteenth-rest';

export type RhythmIdentifyVariant =
  | 'match-pattern'
  | 'identify-symbol'
  | 'count-beats'
  | 'complete-measure';

export interface RhythmChoiceOption {
  id: string;
  label: string;
  detail?: string;
  symbol?: RhythmSymbolKind;
  events?: StructuredRhythmEvent[];
}

export interface RhythmAnswerPayload {
  kind: 'rhythm';
  mode: 'tap' | 'identify';
  identifyVariant?: RhythmIdentifyVariant;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  totalBeats: number;
  countInBeats?: number;
  tempoBpm?: number;
  metronomeEnabled?: boolean;
  onsetBeats: number[];
  durationsBeats: number[];
  isRestAt: boolean[];
  tiedFromPrevious?: boolean[];
  symbols?: RhythmSymbolKind[];
  events?: StructuredRhythmEvent[];
  highlightedEventIndex?: number;
  missingEventIndex?: number;
  notationText?: string;
  expectedChoiceId?: string;
  choices?: RhythmChoiceOption[];
}

export type ScaleExerciseMode =
  | 'next-note'
  | 'select-fingering'
  | 'identify-crossing'
  | 'play-scale';

export interface ScaleNoteItem {
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  clef: 'treble' | 'bass';
  staffStepFromBottomLine: number;
  ledgerLines: number;
  hand: HandPart;
  finger: 1 | 2 | 3 | 4 | 5;
  fingerTransition: 'anchor' | 'step' | 'thumb-under' | 'finger-over' | 'stretch';
  scaleDegree: number;
  startBeat: number;
  durationBeats: number;
}

export interface ScaleAnswerPayload {
  kind: 'scale';
  mode: ScaleExerciseMode;
  keyId: string;
  keyLabel: string;
  scaleMode: 'major' | 'natural-minor' | 'harmonic-minor' | 'melodic-minor' | 'blues';
  hand: 'right' | 'left';
  direction: 'ascending' | 'descending' | 'ascending-descending';
  octaves: number;
  clef: 'treble' | 'bass';
  sharpsOrFlats: number;
  preferFlats: boolean;
  notes: ScaleNoteItem[];
  crossingIndices: number[];
  targetNoteIndex?: number;
  expectedMidi?: number;
  expectedFinger?: 1 | 2 | 3 | 4 | 5;
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
  expectedNotes: NoteEvent[];
  recommendedMode?: PracticeMode;
}

export type IntervalExerciseMode =
  | 'identify-notation'
  | 'identify-by-ear'
  | 'build-on-keyboard';

export interface IntervalNoteEndpoint {
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  diatonicFromC4: number;
  staffStepFromBottomLine: number;
  ledgerLines: number;
}

export interface IntervalAnswerPayload {
  kind: 'interval';
  mode: IntervalExerciseMode;
  presentation: 'melodic' | 'harmonic';
  direction: 'ascending' | 'descending' | 'unison';
  clef: 'treble' | 'bass';
  intervalId: string;
  intervalLabel: string;
  shortLabel: string;
  semitones: number;
  genericSize: number;
  stage: number;
  anchorNote: IntervalNoteEndpoint;
  targetNote: IntervalNoteEndpoint;
  preferFlats: boolean;
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
  expectedMidi: number;
}

export type ChordExerciseMode =
  | 'identify-quality'
  | 'identify-inversion'
  | 'build-triad';

export interface ChordNoteItem {
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  diatonicFromC4: number;
  staffStepFromBottomLine: number;
  ledgerLines: number;
  chordToneRole: 'root' | 'third' | 'fifth';
  finger: 1 | 2 | 3 | 4 | 5;
}

export interface ChordAnswerPayload {
  kind: 'chord';
  mode: ChordExerciseMode;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  rootLabel: string;
  quality: 'major' | 'minor' | 'diminished' | 'augmented';
  inversion: 0 | 1 | 2;
  inversionLabel: string;
  chordSymbol: string;
  chordDisplayName: string;
  preferFlats: boolean;
  notes: ChordNoteItem[];
  expectedMidis: number[];
  revealNotesOnPrompt: boolean;
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
}

export type GrandStaffExerciseMode =
  | 'middle-c-bridge'
  | 'identify-on-grand-staff'
  | 'cross-staff-sequence'
  | 'two-hand-reading'
  | 'preparatory-single-staff';

export interface GrandStaffNoteItem {
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  diatonicFromC4: number;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  staffStepFromBottomLine: number;
  ledgerLines: number;
  isMiddleC: boolean;
  isLedgerLineNote: boolean;
  startBeat: number;
  durationBeats: number;
  finger?: 1 | 2 | 3 | 4 | 5;
}

export interface GrandStaffAnswerPayload {
  kind: 'grand-staff';
  mode: GrandStaffExerciseMode;
  isPreparatorySingleStaff: boolean;
  stavesIncluded: Array<'treble' | 'bass'>;
  crossingsCount: number;
  includesMiddleCRegion: boolean;
  preferFlats: boolean;
  notes: GrandStaffNoteItem[];
  targetNoteIndex?: number;
  expectedMidi?: number;
  expectedNoteName?: string;
  expectedClef?: 'treble' | 'bass';
  expectedHand?: 'right' | 'left';
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
  expectedNotes: NoteEvent[];
  recommendedMode?: PracticeMode;
}

export type SightReadingDimensionFocus =
  | 'five-finger-stepwise'
  | 'bass-five-finger'
  | 'gentle-skips'
  | 'position-shift'
  | 'rhythmic-variety'
  | 'key-signature'
  | 'alternating-staves'
  | 'two-hand-simple'
  | 'two-hand-independent'
  | 'unfamiliar-continuity'
  | 'repertoire-transfer';

export interface SightReadingNoteItem {
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  diatonicFromC4: number;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  staffStepFromBottomLine: number;
  ledgerLines: number;
  finger: 1 | 2 | 3 | 4 | 5;
  startBeat: number;
  durationBeats: number;
  measureIndex: number;
  beatInMeasure: number;
  symbol: RhythmSymbolKind;
}

export interface SightReadingAnswerPayload {
  kind: 'sight-reading';
  clef: 'treble' | 'bass' | 'grand';
  hand: 'right' | 'left' | 'both';
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  totalBeats: number;
  bars: number;
  stage: number;
  curriculumStage?: 1 | 2 | 3 | 4 | 5 | 6;
  curriculumStageLabel?: string;
  dimensionFocus: SightReadingDimensionFocus;
  dimensionLabel: string;
  allowAccidentals: boolean;
  allowEighths: boolean;
  maxIntervalSemitones: number;
  positionShiftCount: number;
  minMidi: number;
  maxMidi: number;
  startingNoteName: string;
  startingFinger: 1 | 2 | 3 | 4 | 5;
  tempoBpm: number;
  notes: SightReadingNoteItem[];
  rhythmEvents: StructuredRhythmEvent[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  isUnfamiliarTransfer?: boolean;
  pauseThresholdMs?: number;
  stimulusId?: string;
  stimulusSource?: 'generated' | 'repertoire';
  stimulusSourceCategory?: SightReadingStimulusCategory;
  transferKind?: 'unfamiliar-pattern' | 'unrehearsed-repertoire';
  unfamiliarContextReason?: string;
  noveltyCheckPassed?: boolean;
  isFirstAttempt?: boolean;
  hiddenBeforeStart?: boolean;
  hintsDisabled?: boolean;
  repertoireSourceMeta?: UnrehearsedRepertoireMeta;
  assessmentConditions?: SightReadingAssessmentConditions;
  continuityWindowMs?: number;
  /** Phase 20 WP-20D: explicit exposure & unfamiliarity verification status */
  exposureStatus?: 'new' | 'seen' | 'rehearsed' | 'unknown';
  unfamiliarityStatus?: 'verified-unfamiliar' | 'unfamiliarity-not-verified' | 'synthetic-fallback';
}

export type SightReadingStimulusCategory =
  | 'unfamiliar-generated'
  | 'unfamiliar-repertoire'
  | 'practiced-repertoire';

export interface UnrehearsedRepertoireMeta {
  sourceId: string;
  sourceTitle: string;
  composer: string;
  sourceEditionNote: string;
  rightsStatus: 'verified-public-domain' | 'clave-original-study' | 'user-supplied';
  excerptRangeBars: [number, number];
  excerptFingerprint: string;
  version: number;
}

export interface SightReadingAssessmentConditions {
  preparationPreviewSec: number;
  tempoPolicy: 'fixed-metronome' | 'guided-tempo';
  playbackAllowed: boolean;
  continueAfterErrors: boolean;
  hintsDisabled: boolean;
  hiddenBeforeStart: boolean;
}

export type TwoHandTexturePattern =
  | 'alternating-hands'
  | 'simultaneous-anchors'
  | 'repeated-bass-accompaniment'
  | 'sustained-bass-melody'
  | 'patterned-bass-melody'
  | 'varied-two-hand';

export interface TwoHandPartNoteItem {
  id: string;
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  diatonicFromC4: number;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  finger: 1 | 2 | 3 | 4 | 5;
  role: 'melody' | 'accompaniment' | 'unison';
  startBeat: number;
  durationBeats: number;
  measureIndex: number;
  beatInMeasure: number;
  simultaneousWithOtherHand: boolean;
}

export interface TwoHandCoordinationAnswerPayload {
  kind: 'two-hand';
  stage: number;
  pattern: TwoHandTexturePattern;
  patternLabel: string;
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  totalBeats: number;
  bars: number;
  tempoBpm: number;
  rightHandNotes: TwoHandPartNoteItem[];
  leftHandNotes: TwoHandPartNoteItem[];
  simultaneousBeats: number[];
  notes: TwoHandPartNoteItem[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
}

export type MelodyImitationMode = 'reproduce' | 'identify-notation';

export type AuralStageId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type AuralEvidenceChannel =
  | 'listening'
  | 'recognition'
  | 'reproduction'
  | 'transcription'
  | 'creation';

export type AuralTaskMode =
  | 'pitch-register-contour'
  | 'echo-memory'
  | 'interval-tonal-center'
  | 'chord-quality-recognition'
  | 'bass-motion-recognition'
  | 'melodic-dictation'
  | 'harmonic-dictation'
  | 'unfamiliar-ear-pickup'
  | 'harmonize-by-ear'
  | 'improvise-by-ear';

export type ExpectedAuralResponseStructure =
  | 'choice-id'
  | 'midi-sequence'
  | 'dictation-events'
  | 'harmonic-events'
  | 'harmonization-progression'
  | 'improvisation-sequence';

export interface StageAContourTask {
  focus: 'register-comparison' | 'contour-direction';
  firstPitchMidi: number;
  secondPitchMidi: number;
  contourShape: 'higher' | 'lower' | 'step-up' | 'step-down' | 'arch';
  registerLabel: string;
}

export interface StageCIntervalTonalTask {
  intervalId: string;
  intervalLabel: string;
  semitones: number;
  direction: 'ascending' | 'descending';
  tonalCenterNoteName: string;
  tonalCenterPitchClass: number;
  contextMidis: number[];
  targetMidis: [number, number];
}

export type BassMotionKind =
  | 'same-root'
  | 'step-up'
  | 'step-down'
  | 'skip-up'
  | 'skip-down'
  | 'functional-cadence';

export interface StageDChordBassTask {
  subFamily: 'chord-quality' | 'bass-motion';
  responseFormat: 'multiple-choice' | 'keyboard-construct';
  rootLabel?: string;
  chordQuality?: 'major' | 'minor' | 'diminished' | 'augmented' | 'maj7' | 'dom7' | 'm7';
  inversion?: 0 | 1 | 2;
  inversionsTested: boolean;
  chordMidis?: number[];
  chordNoteNames?: string[];
  bassFromMidi?: number;
  bassToMidi?: number;
  bassSequenceMidis?: number[];
  bassMotionKind?: BassMotionKind;
  bassIntervalSemitones?: number;
  bassDirection?: 'same' | 'ascending' | 'descending';
  progressionRelationLabel?: string;
  options: Array<{
    id: string;
    label: string;
    detail?: string;
    chordQuality?: StageDChordBassTask['chordQuality'];
    inversion?: 0 | 1 | 2;
    bassMotionKind?: BassMotionKind;
  }>;
  expectedOptionId: string;
}

export interface StageEHarmonicEvent {
  eventIndex: number;
  startBeat: number;
  durationBeats: number;
  bassMidi: number;
  bassNoteName: string;
  rootLabel: string;
  quality: 'major' | 'minor' | 'diminished';
  romanNumeral: string;
  chordMidis: number[];
}

export interface StageEDictationTask {
  subFamily: 'melodic-dictation' | 'harmonic-dictation';
  remediationFocus: 'pitch-only' | 'rhythm-only' | 'full';
  revealBeforeSubmit: false;
  allowedDurationsBeats: number[];
  melodicEvents?: Array<{
    index: number;
    midi: number;
    noteName: string;
    durationBeats: number;
  }>;
  harmonicEvents?: StageEHarmonicEvent[];
  harmonicRequestedDimensions?: Array<'bass' | 'root' | 'quality' | 'romanNumeral'>;
  candidateRoots?: string[];
  candidateQualities?: Array<'major' | 'minor' | 'diminished'>;
  candidateRomanNumerals?: string[];
}

export interface StageGHarmonizationOption {
  id: string;
  label: string;
  romanNumerals: string[];
  chordSymbols: string[];
  chordPitchClassSets: number[][];
  isValid: boolean;
  rationale: string;
}

export interface StageGCreativeTask {
  subFamily: 'harmonize-by-ear' | 'improvise-by-ear';
  keyId: string;
  keyLabel: string;
  tonicPitchClass: number;
  allowedScalePitchClasses: number[];
  promptMelodyMidis: number[];
  promptMelodyBeats: number[];
  backingChords: Array<{
    measureIndex: number;
    romanNumeral: string;
    chordSymbol: string;
    bassMidi: number;
    chordMidis: number[];
    chordPitchClasses: number[];
    startBeat: number;
    durationBeats: number;
  }>;
  harmonizationOptions?: StageGHarmonizationOption[];
  validHarmonizationProgressionIds?: string[];
  improvisationConstraints?: {
    minNotes: number;
    maxNotes: number;
    minDistinctPitchClasses: number;
    minScaleMembershipRatio: number;
    minChordToneRatio: number;
    requiredEndPitchClasses: number[];
    maxConsecutiveLeapSemitones: number;
    optionalStylisticSuggestions: string[];
  };
}

export interface MelodyImitationNoteItem {
  index: number;
  midi: number;
  noteName: string;
  letter: string;
  accidental: '' | '#' | 'b' | '##' | 'bb';
  octave: number;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  finger: 1 | 2 | 3 | 4 | 5;
  startBeat: number;
  durationBeats: number;
  onsetMs: number;
  durationMs: number;
}

export interface MelodyImitationChoiceOption {
  id: string;
  label: string;
  contourSummary: string;
  midis: number[];
  distractorKind?: 'correct' | 'wrong-pitch' | 'wrong-order' | 'wrong-contour';
}

export interface MelodyImitationAnswerPayload {
  kind: 'melody-imitation';
  mode: MelodyImitationMode;
  stage: number;
  stageLabel: string;
  auralStage?: AuralStageId;
  auralStageLabel?: string;
  taskMode?: AuralTaskMode;
  targetSkillIds?: string[];
  assessedDimensions?: string[];
  expectedResponseStructure?: ExpectedAuralResponseStructure;
  evidenceChannel?: AuralEvidenceChannel;
  acceptEnharmonicPitchClass?: boolean;
  isTransferTask?: boolean;
  stimulusId?: string;
  stimulusSource?: 'generated' | 'repertoire';
  stimulusSourceCategory?: SightReadingStimulusCategory;
  unfamiliarContextReason?: string;
  revealBeforeSubmit?: boolean;
  clef: 'treble' | 'bass';
  hand: 'right' | 'left';
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  tempoBpm: number;
  timeSignature: [number, number];
  hasRhythmVariation: boolean;
  memoryDelayMs: number;
  anchorMidi: number;
  anchorNoteName: string;
  notes: MelodyImitationNoteItem[];
  expectedMidis: number[];
  expectedDurationsBeats: number[];
  expectedNotes: NoteEvent[];
  choices?: MelodyImitationChoiceOption[];
  expectedChoiceId?: string;
  stageATask?: StageAContourTask;
  stageCTask?: StageCIntervalTonalTask;
  stageDTask?: StageDChordBassTask;
  stageEDictation?: StageEDictationTask;
  stageGCreative?: StageGCreativeTask;
}

export interface PedalingTransitionWindow {
  measureIndex: number;
  chordSymbol: string;
  attackBeat: number;
  releaseWindowStartBeat: number;
  releaseWindowEndBeat: number;
  catchWindowStartBeat: number;
  catchWindowEndBeat: number;
}

export interface PedalingAnswerPayload {
  kind: 'pedaling';
  stage: number;
  tempoBpm: number;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  bars: number;
  totalBeats: number;
  progressionLabel: string;
  sustainWindows: PedalingTransitionWindow[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  cc64HardwareTested: true;
  measuresHalfPedalAndFootTechnique: false;
  hardwareBoundaryNote: string;
}

export interface ChordProgressionBarItem {
  measureIndex: number;
  romanNumeral: string;
  chordSymbol: string;
  rootLabel: string;
  quality: 'major' | 'minor' | 'diminished';
  inversion: 0 | 1 | 2;
  bassMidi: number;
  bassNoteName: string;
  rhMidis: number[];
  rhNoteNames: string[];
  chordPitchClasses: number[];
  commonTonesFromPrev: number;
  startBeat: number;
  durationBeats: number;
}

export interface ChordProgressionAnswerPayload {
  kind: 'chord-progression';
  mode: 'perform-progression' | 'identify-progression';
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  bars: number;
  totalBeats: number;
  tempoBpm: number;
  progressionFormula: string;
  requireExactVoicing: boolean;
  steps: ChordProgressionBarItem[];
  notes: NoteEvent[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
}

export type ArpeggioPatternType =
  | 'blocked-to-broken'
  | 'three-note-broken'
  | 'four-note-octave'
  | 'alberti-bass'
  | 'alberti-with-melody';

export interface ArpeggioPatternNoteItem {
  id: string;
  index: number;
  midi: number;
  noteName: string;
  hand: 'right' | 'left';
  clef: 'treble' | 'bass';
  finger: 1 | 2 | 3 | 4 | 5;
  chordSymbol: string;
  patternRole: 'low' | 'middle' | 'high' | 'octave' | 'melody' | 'blocked';
  startBeat: number;
  durationBeats: number;
  measureIndex: number;
}

export interface ArpeggioPatternAnswerPayload {
  kind: 'arpeggio-pattern';
  patternType: ArpeggioPatternType;
  patternLabel: string;
  stage: number;
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  bars: number;
  totalBeats: number;
  tempoBpm: number;
  hand: 'right' | 'left' | 'both';
  sequenceItems: ArpeggioPatternNoteItem[];
  expectedMidis: number[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  ergonomicDisclosure: string;
}

export type SeventhChordTaskFocus = 'recognition' | 'analysis' | 'construction' | 'performance';

export interface SeventhChordHarmonyStep {
  measureIndex: number;
  chordSymbol: string;
  rootLabel: string;
  rootPc: number;
  quality: 'maj7' | 'dom7' | 'm7' | 'm7b5';
  inversion: 0 | 1 | 2 | 3;
  isShellVoicing: boolean;
  bassMidi?: number;
  guideMidis: number[];
  allMidis: number[];
  noteNames: string[];
  roles: Array<'root' | 'third' | 'fifth' | 'seventh'>;
  startBeat: number;
  durationBeats: number;
}

export interface SeventhChordHarmonyAnswerPayload {
  kind: 'seventh-chord-harmony';
  mode: 'identify-seventh' | 'build-seventh' | 'build-shell' | 'perform-ii-v-i';
  taskFocus: SeventhChordTaskFocus;
  clef: 'treble' | 'bass' | 'grand';
  hand: 'right' | 'left' | 'both';
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  tempoBpm: number;
  timeSignature: [number, number];
  bars: number;
  totalBeats: number;
  chords: SeventhChordHarmonyStep[];
  expectedMidis: number[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
  choices?: Array<{ id: string; label: string; detail?: string }>;
  expectedChoiceId?: string;
}

export interface BluesGrooveAnswerPayload {
  kind: 'blues-groove';
  mode: 'blues-scale-run' | 'shuffle-groove';
  bluesKeyId: string;
  keyLabel: string;
  preferFlats: boolean;
  scalePitchClasses: number[];
  blueNotePitchClass: number;
  targetResolutionPitchClasses: number[];
  swingRatioTarget: number;
  swingRatioWindow: [number, number];
  allowCreativePhrasing: boolean;
  tempoBpm: number;
  timeSignature: [number, number];
  bars: number;
  totalBeats: number;
  hand: 'right' | 'left' | 'both';
  rightHandNotes: NoteEvent[];
  leftHandNotes: NoteEvent[];
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
}

export interface PolyphonicVoiceStream {
  voiceId: 'upper' | 'lower';
  hand: 'right' | 'left';
  clef: 'treble' | 'bass';
  entryBeat: number;
  notes: NoteEvent[];
}

export type CounterpointMotionType = 'contrary' | 'oblique' | 'imitative';

export interface PolyphonicCounterpointAnswerPayload {
  kind: 'polyphonic-counterpoint';
  stage: number;
  motionType: CounterpointMotionType;
  motionLabel: string;
  keyId: string;
  keyLabel: string;
  sharpsOrFlats: number;
  preferFlats: boolean;
  timeSignature: [number, number];
  beatsPerMeasure: number;
  bars: number;
  totalBeats: number;
  tempoBpm: number;
  voices: [PolyphonicVoiceStream, PolyphonicVoiceStream];
  independentOnsetCount: number;
  expectedNotes: NoteEvent[];
  recommendedMode: PracticeMode;
}

export type CreativeStageId = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7';

export interface CreativeHarmonicBar {
  measureIndex: number;
  section?: 'A' | 'B';
  romanNumeral: string;
  chordSymbol: string;
  bassMidi: number;
  chordMidis: number[];
  chordPitchClasses: number[];
  startBeat: number;
  durationBeats: number;
}

export interface CreativeConstraintRuleSet {
  minNotes: number;
  maxNotes: number;
  minDistinctPitchClasses: number;
  minMidi: number;
  maxMidi: number;
  minChordToneRatio?: number;
  maxNonDiatonicRatio?: number;
  requiredEndingPitchClasses?: number[];
  mustIncludePitchClasses?: number[];
  minPhraseSpanMs?: number;
  minRhythmicContrastRatio?: number;
  /** C2: motif preservation & transformation rules */
  motifSourceMidis?: number[];
  requireMotifPreservation?: boolean;
  requireVariationTransform?: boolean;
  /** C3: harmonic continuation / cadence constraints */
  minProgressionChords?: number;
  chordClustersExpected?: boolean;
  requiredCadenceChordPcs?: number[];
  /** C6: formal section structure */
  requiredFormSections?: Array<'A' | 'B'>;
  requireSectionContrast?: boolean;
  /** Constraint weights used strictly for deterministic progress summary (not artistic merit) */
  weights: Record<string, number>;
}

export interface CreativeTaskAnswerPayload {
  kind: 'creative-task';
  taskMode: 'creative';
  creativeStage: CreativeStageId;
  creativeStageLabel: string;
  briefSummary: string;
  tonalContext: {
    keyId: string;
    keyLabel: string;
    tonicPitchClass: number;
    mode: 'major' | 'minor' | 'blues';
    sharpsOrFlats: number;
    preferFlats: boolean;
  };
  meter: {
    timeSignature: [number, number];
    beatsPerMeasure: number;
    bars: number;
  };
  tempoRangeBpm: [number, number];
  defaultTempoBpm: number;
  allowedPitchClasses: number[];
  scaleLabel: string;
  allowNonDiatonic: boolean;
  allowIntentionalDissonance: boolean;
  requireExactVoicing: boolean;
  rhythmVocabulary: string[];
  harmonicContext: CreativeHarmonicBar[];
  requiredForm?: string;
  motifSeedMidis?: number[];
  seedPromptMidis?: number[];
  responseRepresentation: 'midi-events' | 'chord-progression-events' | 'aba-form-events';
  constraints: CreativeConstraintRuleSet;
  targetSkillIds: string[];
  evidenceChannels: string[];
  evaluatorVersion: string;
  reflectionPrompts: string[];
}

export type ExerciseAnswerPayload =
  | NoteRecognitionAnswerPayload
  | KeyboardFindingAnswerPayload
  | SequencePerformanceAnswerPayload
  | RhythmAnswerPayload
  | ScaleAnswerPayload
  | IntervalAnswerPayload
  | ChordAnswerPayload
  | GrandStaffAnswerPayload
  | SightReadingAnswerPayload
  | TwoHandCoordinationAnswerPayload
  | MelodyImitationAnswerPayload
  | PedalingAnswerPayload
  | ChordProgressionAnswerPayload
  | ArpeggioPatternAnswerPayload
  | SeventhChordHarmonyAnswerPayload
  | BluesGrooveAnswerPayload
  | PolyphonicCounterpointAnswerPayload
  | CreativeTaskAnswerPayload;

export interface GeneratedExercise {
  id: string;
  fingerprint: string;
  generatorId: string;
  generatorVersion: number;
  seed: number;
  exerciseType: ExerciseType;
  targetSkillIds: string[];
  supportingSkillIds: string[];
  difficulty: number;
  difficultyLabel: DifficultyLevel;
  title: string;
  instructions: string;
  hintText?: string;
  piece?: Piece;
  expectedNotes?: NoteEvent[];
  answerPayload: ExerciseAnswerPayload;
  evaluationProfile: string;
  practiceMode: PracticeMode;
  constraints: ExerciseConstraints;
  /** Explicit canonical transfer evidence attached by generator (verified: false until evaluated) */
  transferEvidence?: TransferEvidence;
  /** Explicit pedagogical stage delivered by this task */
  pedagogicalStage?: string | number;
  pedagogicalStageLabel?: string;
  /** Explicit Clave 19 task mode & dimension metadata */
  taskMode?: string;
  assessedDimensions?: string[];
  stimulusId?: string;
  stimulusSource?: 'generated' | 'repertoire';
  stimulusSourceCategory?: SightReadingStimulusCategory;
  unfamiliarContextReason?: string;
  createdAt: number;
}

export interface ExerciseValidationResult {
  valid: boolean;
  errors: string[];
  warnings?: string[];
}

export interface ExerciseGeneratorDefinition {
  generatorId: string;
  generatorVersion: number;
  supportedTypes: readonly ExerciseType[];
  defaultConstraints: ExerciseConstraints;
  validateConfig: (config: ExerciseGeneratorConfig) => ExerciseValidationResult;
  generate: (config: ExerciseGeneratorConfig, createdAt?: number) => GeneratedExercise;
}

export type ExerciseGenerationResult =
  | { ok: true; exercise: GeneratedExercise }
  | { ok: false; errors: string[] };

export interface PracticeEngineExerciseInput {
  piece: Piece;
  practiceMode: PracticeMode;
  handFilter: PracticeHandFilter;
  steps: PracticeStep[];
  targetSkillIds: string[];
  supportingSkillIds: string[];
  exerciseId: string;
  evaluationProfile: string;
}

export function difficultyNumberToLabel(difficulty: number): DifficultyLevel {
  if (difficulty <= 3) return 'Foundational';
  if (difficulty <= 6) return 'Intermediate';
  return 'Advanced';
}

export function handFilterToNoteHand(handFilter: PracticeHandFilter, midi: number): HandPart {
  if (handFilter === 'right') return 'right';
  if (handFilter === 'left') return 'left';
  return midi >= 60 ? 'right' : 'left';
}
