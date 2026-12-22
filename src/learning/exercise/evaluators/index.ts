export type { ExerciseEvaluationOutcome } from './evaluatorMetadata';
export { resolveOutcomeTransferEvidence } from './evaluatorMetadata';

export { evaluateNoteRecognitionAnswer } from './noteRecognitionEvaluator';
export { evaluateKeyboardFindingInput } from './keyboardFindingEvaluator';
export { summarizeSequencePerformanceExercise } from './noteSequenceEvaluator';

export type {
  RhythmOnsetEvaluation,
  RhythmEvaluationOutcome,
  RhythmPerformanceInput,
} from './rhythmEvaluator';
export {
  extractExpectedRhythmOnsets,
  matchExpectedRhythmOnsets,
  evaluateRhythmPerformance,
  evaluateRhythmIdentification,
} from './rhythmEvaluator';

export { evaluateScaleAnswer } from './scaleEvaluator';
export { evaluateIntervalAnswer } from './intervalEvaluator';
export { evaluateChordAnswer } from './chordEvaluator';
export { evaluateGrandStaffAnswer } from './grandStaffEvaluator';

export type { SightReadingEvaluationOutcome } from './sightReadingEvaluator';
export { evaluateSightReadingPerformance } from './sightReadingEvaluator';

export type { TwoHandEvaluationOutcome } from './twoHandEvaluator';
export { evaluateTwoHandPerformance } from './twoHandEvaluator';

export type {
  MelodyImitationEvaluationOutcome,
  MelodyImitationAnswerInput,
} from './melodyImitationEvaluator';
export {
  evaluateMelodyImitationAnswer,
  evaluateMelodyImitationPitchMatch,
  evaluateMelodyImitationRhythmMatch,
  evaluateMelodyImitationChoiceAnswer,
} from './melodyImitationEvaluator';

export type {
  PedalingTransitionResult,
  PedalingEvaluationOutcome,
} from './pedalingEvaluator';
export { evaluatePedalingPerformance } from './pedalingEvaluator';

export type { ChordProgressionEvaluationOutcome } from './chordProgressionEvaluator';
export { evaluateChordProgressionAnswer } from './chordProgressionEvaluator';

export type { ArpeggioPatternEvaluationOutcome } from './arpeggioPatternEvaluator';
export { evaluateArpeggioPatternPerformance } from './arpeggioPatternEvaluator';

export type { SeventhChordEvaluationOutcome } from './seventhChordEvaluator';
export { evaluateSeventhChordAnswer } from './seventhChordEvaluator';

export type { BluesGrooveEvaluationOutcome } from './bluesGrooveEvaluator';
export { evaluateBluesGroovePerformance } from './bluesGrooveEvaluator';

export type { PolyphonicCounterpointEvaluationOutcome } from './polyphonicCounterpointEvaluator';
export { evaluatePolyphonicCounterpointPerformance } from './polyphonicCounterpointEvaluator';

export type { CreativeTaskEvaluationOutcome } from './creativeTaskEvaluator';
export { evaluateCreativeTaskAnswer } from './creativeTaskEvaluator';
