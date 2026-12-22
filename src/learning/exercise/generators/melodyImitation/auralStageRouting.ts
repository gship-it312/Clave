import type {
  AuralStageId,
  AuralTaskMode,
  ExerciseGeneratorConfig,
} from '../../exerciseTypes';

export const STAGE_LABELS: Readonly<Record<number, string>> = {
  1: 'Stage 1: 2–3 Note Core Recall',
  2: 'Stage 2: 5-Finger Pitch Set',
  3: 'Stage 3: Extended Phrase & Recall Pause',
  4: 'Stage 4: Rhythmic Contour Recall',
  5: 'Stage 5: Musical Phrase & Memory Delay',
};

export const AURAL_STAGE_LABELS: Readonly<Record<AuralStageId, string>> = {
  A: 'Stage A: Pitch, Register & Melodic Contour',
  B: 'Stage B: Echo & Short-Term Memory',
  C: 'Stage C: Intervals & Tonal Center',
  D: 'Stage D: Chord Quality & Bass Movement',
  E: 'Stage E: Melodic & Harmonic Dictation',
  F: 'Stage F: Pick Out Unfamiliar Music',
  G: 'Stage G: Harmonize & Improvise by Ear',
};

export function parseAuralStage(val?: string | number): AuralStageId | undefined {
  if (val === undefined || val === null) return undefined;
  const s = String(val).trim().toUpperCase();
  if (s === 'A' || s === 'B' || s === 'C' || s === 'D' || s === 'E' || s === 'F' || s === 'G') {
    return s as AuralStageId;
  }
  return undefined;
}

export function resolveAuralStage(
  difficulty: number,
  exerciseType: string,
  explicit?: AuralStageId
): AuralStageId {
  if (explicit) return explicit;
  if (difficulty <= 1) return exerciseType === 'sound-to-note' ? 'A' : 'B';
  if (difficulty === 2) return 'B';
  if (difficulty === 3) return exerciseType === 'sound-to-note' ? 'C' : 'B';
  if (difficulty === 4) return exerciseType === 'sound-to-note' ? 'D' : 'E';
  if (difficulty === 5) return exerciseType === 'sound-to-note' ? 'E' : 'F';
  if (difficulty === 6) return 'F';
  return 'G';
}

export function resolveInternalStageForAural(auralStage: AuralStageId): number {
  switch (auralStage) {
    case 'A':
      return 1;
    case 'B':
      return 2;
    case 'C':
    case 'D':
      return 3;
    case 'E':
      return 4;
    case 'F':
    case 'G':
      return 5;
  }
}

export function resolveAuralTaskMode(
  auralStage: AuralStageId,
  config: ExerciseGeneratorConfig
): AuralTaskMode {
  const requested = config.constraints.auralTaskMode;
  switch (auralStage) {
    case 'A':
      return 'pitch-register-contour';
    case 'B':
      return 'echo-memory';
    case 'C':
      return 'interval-tonal-center';
    case 'D':
      if (requested === 'chord-quality-recognition' || requested === 'bass-motion-recognition') {
        return requested;
      }
      return config.seed % 2 === 0 ? 'chord-quality-recognition' : 'bass-motion-recognition';
    case 'E':
      if (requested === 'melodic-dictation' || requested === 'harmonic-dictation') {
        return requested;
      }
      if (config.exerciseType === 'melody-imitation') {
        return 'melodic-dictation';
      }
      return config.seed % 2 === 0 ? 'melodic-dictation' : 'harmonic-dictation';
    case 'F':
      return 'unfamiliar-ear-pickup';
    case 'G':
      if (requested === 'harmonize-by-ear' || requested === 'improvise-by-ear') {
        return requested;
      }
      // Keep default melody-imitation Stage G backwards-compatible with improvisational continuation tests
      if (config.exerciseType === 'melody-imitation') {
        return 'improvise-by-ear';
      }
      return config.seed % 2 === 0 ? 'improvise-by-ear' : 'harmonize-by-ear';
  }
}
