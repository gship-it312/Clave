export type HandPart = 'right' | 'left';
export type PracticeHandFilter = 'both' | 'right' | 'left';
export type PracticeMode = 'wait' | 'flow';
export type SessionLifecycleState = 'idle' | 'ready' | 'playing' | 'completed';
export type VisualMode = 'roll' | 'staff' | 'split' | 'sheet';
export type PieceCategory = 'scale' | 'etude' | 'composition' | 'custom';
export type DifficultyLevel = 'Foundational' | 'Intermediate' | 'Advanced';
import type { PerformanceAssessmentReport } from '../learning/performanceAssessment';

export type HandAssignmentSource =
  | 'track-label'
  | 'track-average'
  | 'clef-voice'
  | 'pitch-fallback'
  | 'explicit'
  | 'user-override';

export type HandAssignmentConfidence = 'high' | 'medium' | 'low' | 'user';

export interface NoteEvent {
  id: string;
  midi: number;
  startBeat: number; // 0-indexed beat from start of piece
  durationBeats: number;
  hand: HandPart;
  finger?: number; // 1-5
  velocity?: number;
  preferFlats?: boolean; // Optional per-note spelling override for mixed-accidental studies
  sourceTrackIndex?: number;
  sourceTrackName?: string;
  handAssignmentSource?: HandAssignmentSource;
  handAssignmentConfidence?: HandAssignmentConfidence;
}

export interface Piece {
  id: string;
  title: string;
  composer: string;
  category: PieceCategory;
  difficulty: DifficultyLevel;
  keySignature: string; // e.g., 'C Major', 'G Major', 'E Minor'
  sharpsOrFlats: number; // +1..+7 for sharps, -1..-7 for flats
  timeSignature: [number, number]; // e.g., [4, 4], [3, 4], [3, 8]
  defaultTempo: number; // BPM
  tempoSource?: 'event' | 'default';
  defaultHand?: PracticeHandFilter;
  totalBeats: number;
  notes: NoteEvent[];
  description: string;
}

export interface PracticeStep {
  index: number;
  startBeat: number;
  measure: number;
  notes: NoteEvent[];
}

export type NoteJudgment = 'pending' | 'perfect' | 'early' | 'late' | 'miss';

export interface NoteAttempt {
  noteId: string;
  expectedMidi: number;
  playedMidi: number | null;
  judgment: NoteJudgment;
  timingOffsetMs: number; // negative = early, positive = late
  timestamp: number;
  velocity?: number;
  inputSource?: 'midi' | 'qwerty' | 'touch' | 'mouse';
}

export interface PracticeSustainTransition {
  active: boolean;
  timestampMs: number;
  source: string;
  value: number;
}

export interface PracticeSessionRecord {
  id: string;
  pieceId: string;
  pieceTitle: string;
  category: PieceCategory;
  mode: PracticeMode;
  handFilter: PracticeHandFilter;
  tempoBpm: number;
  accuracyPct: number;
  perfectCount: number;
  earlyCount: number;
  lateCount: number;
  missCount: number;
  avgTimingOffsetMs: number;
  maxStreak: number;
  durationSec: number;
  completedAt: string; // ISO string
  weakNotes: Record<number, number>; // midi -> miss count
  inputSources?: Array<'midi' | 'qwerty' | 'touch' | 'mouse'>;
  sustainEventCount?: number;
  sustainTransitions?: PracticeSustainTransition[];
  performanceReport?: PerformanceAssessmentReport;
}

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface LastMidiMessage {
  noteName: string;
  midi: number;
  velocity: number;
  type: 'noteon' | 'noteoff' | 'cc';
  timestamp: number;
}
