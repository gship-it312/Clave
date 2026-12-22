export type SignalQualityStatus =
  | 'good'
  | 'weak'
  | 'noisy'
  | 'polyphonic-suspect'
  | 'silence';

export type UnreliableReason = 'noise' | 'weak-input' | 'polyphony' | 'silence';

export interface UnreliableRegion {
  startMs: number;
  endMs: number;
  reason: UnreliableReason;
}

export interface NoiseCalibrationProfile {
  sampleRate: number;
  noiseFloorRms: number;
  noiseFloorDb: number;
  recommendedGateRms: number;
  minReliableSnrDb: number;
  calibratedAtIso: string;
}

export interface PitchEstimate {
  frequencyHz: number | null;
  midiNote: number | null;
  noteName: string | null;
  centsDeviation: number | null;
  clarity: number; // 0..1 harmonicity / YIN confidence
  rms: number;
  snrDb: number;
  quality: SignalQualityStatus;
  reliable: boolean;
  reason: string | null;
}

export interface OnsetDetectionResult {
  onsetTimesMs: number[];
  interOnsetIntervalsMs: number[];
  estimatedBpm: number | null;
  pulseStability: number; // 0..1
  confidence: number; // 0..1
  unreliableRegions: UnreliableRegion[];
}

export interface DtwAlignmentStep {
  expectedIndex: number;
  actualIndex: number;
  offsetMs: number;
}

export interface DtwAlignmentResult {
  cost: number;
  normalizedDistanceMs: number;
  path: DtwAlignmentStep[];
  matchedOffsetsMs: number[];
  alignedFraction: number;
  confidence: number; // 0..1
}

export interface ConfidenceBreakdown {
  pitch: number; // 0..1
  rhythm: number; // 0..1
  phrasing: number; // 0..1
  overallStability: number; // 0..1
}

export interface AudioPerformanceSummary {
  frameCount: number;
  reliablePitchRatio: number;
  detectedOnsetCount: number;
  estimatedBpm: number | null;
  pulseStability: number;
  dynamicsRangeDb: number;
  evennessScore: number; // 0..1
  durationSpreadMs: number;
  confidence: ConfidenceBreakdown;
  unreliableRegions: UnreliableRegion[];
  limitationsNote: string;
}

export type EarTrainingKind =
  | 'interval'
  | 'chord'
  | 'mode'
  | 'cadence'
  | 'rhythm-dictation'
  | 'melodic-dictation';

export interface EarTrainingChallenge {
  id: string;
  kind: EarTrainingKind;
  skillId: string;
  prompt: string;
  rootMidi: number;
  /** MIDI notes to play sequentially or harmonically (for rhythm, all same pitch). */
  notesMidi: number[];
  /** Relative onset times in ms. */
  onsetsMs: number[];
  /** Expected answer identifier. */
  correctAnswerId: string;
  options: Array<{ id: string; label: string }>;
  difficulty: number; // 1..10
  isMonophonicMicFriendly: boolean;
}

export interface EarTrainingEvaluation {
  correct: boolean;
  confidence: number;
  feedback: string;
  centsError?: number | null;
}
