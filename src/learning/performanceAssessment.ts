import type {
  NoteAttempt,
  NoteEvent,
  Piece,
  PracticeMode,
  PracticeSustainTransition,
} from '../types/music';
import type { SustainChangeEvent } from '../midi/midiEventNormalizer';
import { getBeatsPerMeasure, midiToNoteName } from '../utils/musicTheory';
import type { DimensionAvailability, DimensionEvaluationResult } from './skillTypes';

export const PERFORMANCE_EVALUATOR_VERSION = '20.1.0';

export type PerformanceProgressionLevel = 'P1' | 'P2' | 'P3' | 'P4' | 'P5';

export type PerformanceDimensionId =
  | 'pitch-accuracy'
  | 'rhythm-accuracy'
  | 'continuity'
  | 'bimanual-coordination'
  | 'tempo-stability'
  | 'dynamics'
  | 'pedal-behavior'
  | 'slip-recovery';

export interface DynamicTargetSpec {
  minVelocity?: number;
  maxVelocity?: number;
  targetContrastRatio?: number;
  label: string;
}

export interface SustainExpectedRegion {
  measureIndex: number;
  attackBeat: number;
  releaseWindowStartBeat: number;
  releaseWindowEndBeat: number;
  catchWindowStartBeat: number;
  catchWindowEndBeat: number;
}

export interface TimingToleranceProfile {
  perfectWindowMs: number;
  hitWindowMs: number;
  pauseThresholdMs: number;
}

export interface PerformanceAssessmentInput {
  evaluatorVersion?: string;
  expectedNotes: readonly NoteEvent[];
  attempts: readonly NoteAttempt[];
  tempoBpm: number;
  timeSignature: [number, number];
  practiceMode: PracticeMode;
  piece?: Piece;
  preferFlats?: boolean;
  tolerances?: Partial<TimingToleranceProfile>;
  inputSources?: ReadonlyArray<'midi' | 'qwerty' | 'touch' | 'mouse'>;
  dynamicObjective?: DynamicTargetSpec;
  sustainWindows?: readonly SustainExpectedRegion[];
  sustainEvents?: readonly (SustainChangeEvent | PracticeSustainTransition)[];
  pedalingSummary?: {
    cleanTransitionCount: number;
    blurCount: number;
    dryGapCount: number;
    missedChangeCount: number;
    disconnectedMidExercise?: boolean;
    missingInput?: boolean;
  };
  isUnfamiliarTransfer?: boolean;
  progressionLevel?: PerformanceProgressionLevel;
  handAssignmentReliable?: boolean;
}

export interface SeparatedPerformanceErrorMetrics {
  correctPitchCount: number;
  wrongPitchCount: number;
  wrongOctaveCount: number;
  omissionCount: number;
  extraNoteCount: number;
  perfectTimingCount: number;
  earlyCount: number;
  lateCount: number;
  missedTimingCount: number;
  meanSignedOffsetMs: number;
  meanAbsOffsetMs: number;
  pauseCount: number;
  maxPauseMs: number;
  recoveredAfterErrorCount: number;
}

export interface PerformanceAssessmentReport {
  evaluatorVersion: string;
  progressionLevel: PerformanceProgressionLevel;
  progressionLabel: string;
  tolerances: TimingToleranceProfile;
  inputCapabilities: {
    velocityReliable: boolean;
    sustainSupported: boolean;
    handAssignmentReliable: boolean;
  };
  errorMetrics: SeparatedPerformanceErrorMetrics;
  dimensions: DimensionEvaluationResult[];
  measuredDimensionIds: string[];
  estimatedDimensionIds: string[];
  unavailableDimensionIds: string[];
  summaryObservations: string[];
  overallScore: number; // 0..1 across applicable measured/estimated dimensions only
}

const PROGRESSION_LABELS: Readonly<Record<PerformanceProgressionLevel, string>> = {
  P1: 'P1 — Controlled Pattern',
  P2: 'P2 — Phrase Continuity',
  P3: 'P3 — Musical Texture & Two-Hand',
  P4: 'P4 — Expressive Control',
  P5: 'P5 — Independent Performance',
};

export interface PerformanceDimensionPolicyEntry {
  dimension: PerformanceDimensionId;
  label: string;
  inputSignals: string;
  normalization: string;
  weight: number;
  missingDataPolicy: string;
}

/**
 * Audited dimension-level scoring, weighting, and missing-data contract (Phase 21 WP-21.6).
 * Overall aggregation averages only dimensions whose availability !== 'unavailable',
 * using weighted sum divided by sum of available weights so missing velocity, pedal,
 * or provisional hand splits never silently depress scores.
 */
export const PERFORMANCE_ASSESSMENT_POLICY: readonly PerformanceDimensionPolicyEntry[] = [
  {
    dimension: 'pitch-accuracy',
    label: 'Pitch Accuracy',
    inputSignals: 'expectedNotes vs NoteAttempt playedMidi/expectedMidi/omission/extra-note counts',
    normalization: '(correct + 0.25 * wrongOctave) / max(expectedCount, totalTalliedEvents) clamped to [0, 1]',
    weight: 1,
    missingDataPolicy:
      'Marked unavailable (excluded from overallScore) for pedaling-only/non-note exercises with zero note attempts.',
  },
  {
    dimension: 'rhythm-accuracy',
    label: 'Rhythm & Onset Timing',
    inputSignals: 'Flow-mode NoteAttempt finite timingOffsetMs vs perfectWindowMs and hitWindowMs',
    normalization: '(perfect + 0.72 * (early + late)) / timingTotal clamped to [0, 1]',
    weight: 1,
    missingDataPolicy: 'Unavailable in Wait Mode or when no timing observations exist; excluded from overallScore.',
  },
  {
    dimension: 'continuity',
    label: 'Phrase Continuity',
    inputSignals: 'Chronological NoteAttempt timestamp deltas vs expected beat spacing and held durations',
    normalization: '1 - pauseCount * 0.22 - omissionCount * 0.14 - extraNoteCount * 0.08 clamped to [0, 1]',
    weight: 1,
    missingDataPolicy: 'Unavailable when zero attempts were recorded; excluded from overallScore.',
  },
  {
    dimension: 'bimanual-coordination',
    label: 'Bimanual Coordination',
    inputSignals: 'Right/left NoteEvent groups matched per beat across simultaneous two-hand entries',
    normalization: '1 - (0.7 * simultaneousMissRatio + 0.3 * handBalanceErrorRatio) clamped to [0, 1]',
    weight: 1,
    missingDataPolicy:
      'Unavailable for single-hand excerpts or provisional pitch-60 MIDI splits pending review; never acts as 0.',
  },
  {
    dimension: 'tempo-stability',
    label: 'Tempo Stability',
    inputSignals: 'Population stdDev of finite Flow-mode timingOffsetMs (>= 2 timed notes)',
    normalization: '1 - min(1, stdDevMs / max(40, hitWindowMs * 0.65)) clamped to [0, 1]',
    weight: 1,
    missingDataPolicy: 'Unavailable outside Flow Mode or with fewer than 2 timed events; excluded from overallScore.',
  },
  {
    dimension: 'dynamics',
    label: 'Dynamic Control',
    inputSignals: 'MIDI note-on velocity (1..127) vs declared dynamicObjective minVelocity/maxVelocity',
    normalization: 'inTargetCount / midiVelocityAttemptCount clamped to [0, 1]',
    weight: 1,
    missingDataPolicy:
      'Unavailable when no dynamic objective exists or input uses fixed-velocity QWERTY/touch/mouse; never converted to 0.',
  },
  {
    dimension: 'pedal-behavior',
    label: 'Pedal Behavior (CC64)',
    inputSignals: 'pedalingSummary counts or CC64 SustainChangeEvent transitions vs sustainWindows',
    normalization: '(clean + 0.5 * dryGap + 0.4 * blur) / totalTransitions clamped to [0, 1]',
    weight: 1,
    missingDataPolicy:
      'Unavailable when no pedal expectation exists, pedal input is absent, or hardware disconnected mid-exercise.',
  },
  {
    dimension: 'slip-recovery',
    label: 'Recovery After Slips',
    inputSignals: 'Chronological re-entry within 1-2 events following pitch/timing slips',
    normalization: '1 when 0 slips, else recoveredCount / slipCount clamped to [0, 1]',
    weight: 1,
    missingDataPolicy: 'Unavailable when zero attempts were recorded; never claims technique or posture quality.',
  },
];

const POLICY_WEIGHT_MAP: ReadonlyMap<PerformanceDimensionId, number> = new Map(
  PERFORMANCE_ASSESSMENT_POLICY.map((entry) => [entry.dimension, entry.weight])
);

export function inferPerformanceProgressionLevel(
  input: Pick<
    PerformanceAssessmentInput,
    'progressionLevel' | 'expectedNotes' | 'dynamicObjective' | 'sustainWindows' | 'isUnfamiliarTransfer'
  >
): PerformanceProgressionLevel {
  if (input.progressionLevel) return input.progressionLevel;
  if (input.isUnfamiliarTransfer) return 'P5';
  if (input.dynamicObjective || (input.sustainWindows && input.sustainWindows.length > 0)) {
    return 'P4';
  }
  const hasRh = input.expectedNotes.some((n) => n.hand === 'right');
  const hasLh = input.expectedNotes.some((n) => n.hand === 'left');
  if (hasRh && hasLh) return 'P3';
  if (input.expectedNotes.length >= 6) return 'P2';
  return 'P1';
}

function round2(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

function buildDimension(params: {
  dimension: PerformanceDimensionId;
  label: string;
  availability: DimensionAvailability;
  passed: boolean;
  score?: number;
  detail: string;
  evidenceSummary: string;
  required: boolean;
}): DimensionEvaluationResult {
  return {
    dimension: params.dimension,
    label: params.label,
    availability: params.availability,
    passed: params.availability === 'unavailable' ? true : params.passed,
    ...(params.availability === 'unavailable' ? {} : { score: params.score }),
    detail: params.detail,
    evidenceSummary: params.evidenceSummary,
    required: params.availability === 'unavailable' ? false : params.required,
  };
}

/**
 * Deterministic, repeatable, explainable performance evaluator (WP-20A).
 * Strictly preserves separation between pitch accuracy, timing/rhythm, continuity,
 * coordination, tempo stability, dynamics, pedal behavior, and recovery — and never
 * turns unavailable velocity or pedal data into a failing score.
 */
export function assessMusicalPerformance(
  input: PerformanceAssessmentInput
): PerformanceAssessmentReport {
  const evaluatorVersion = input.evaluatorVersion ?? PERFORMANCE_EVALUATOR_VERSION;
  const tempoBpm = Math.max(30, Math.round(input.tempoBpm || 72));
  const msPerBeat = 60000 / tempoBpm;
  const beatsPerMeasure = getBeatsPerMeasure(input.timeSignature);
  const perfectWindowMs = Math.max(10, Math.round(input.tolerances?.perfectWindowMs ?? 65));
  const hitWindowMs = Math.max(perfectWindowMs, Math.round(input.tolerances?.hitWindowMs ?? 320));
  const pauseThresholdMs = Math.max(
    900,
    Math.round(input.tolerances?.pauseThresholdMs ?? msPerBeat * 2.2)
  );
  const tolerances: TimingToleranceProfile = {
    perfectWindowMs,
    hitWindowMs,
    pauseThresholdMs,
  };

  const progressionLevel = inferPerformanceProgressionLevel(input);
  const expectedById = new Map<string, NoteEvent>(input.expectedNotes.map((n) => [n.id, n]));
  const preferFlats = Boolean(input.preferFlats ?? (input.piece ? input.piece.sharpsOrFlats < 0 : false));

  // Detect input capabilities honestly from the recorded attempts & task spec
  const recordedSources = new Set<'midi' | 'qwerty' | 'touch' | 'mouse'>(input.inputSources ?? []);
  for (const att of input.attempts) {
    if (att.inputSource) recordedSources.add(att.inputSource);
  }
  const midiAttemptsWithVelocity = input.attempts.filter(
    (a) =>
      a.playedMidi !== null &&
      typeof a.velocity === 'number' &&
      Number.isFinite(a.velocity) &&
      a.velocity > 0 &&
      (a.inputSource === 'midi' || (!a.inputSource && recordedSources.has('midi')))
  );
  const velocityReliable =
    midiAttemptsWithVelocity.length > 0 &&
    !recordedSources.has('qwerty') &&
    !recordedSources.has('touch') &&
    !recordedSources.has('mouse');

  const hasBothHandsExpected =
    input.expectedNotes.some((n) => n.hand === 'right') &&
    input.expectedNotes.some((n) => n.hand === 'left');
  const hasProvisionalHands = input.expectedNotes.some(
    (n) => n.handAssignmentSource === 'pitch-fallback' || n.handAssignmentConfidence === 'low'
  );
  const handAssignmentReliable =
    input.handAssignmentReliable ?? (hasBothHandsExpected && !hasProvisionalHands);

  const sustainSupported =
    Boolean(input.pedalingSummary && !input.pedalingSummary.missingInput && !input.pedalingSummary.disconnectedMidExercise) ||
    Boolean(input.sustainEvents && input.sustainEvents.length > 0);

  // Separate error tallies
  let correctPitchCount = 0;
  let wrongPitchCount = 0;
  let wrongOctaveCount = 0;
  let omissionCount = 0;
  let extraNoteCount = 0;

  let perfectTimingCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let missedTimingCount = 0;
  const timedOffsets: number[] = [];

  const matchedExpectedIds = new Set<string>();
  const observations: string[] = [];

  const locateMeasureBeat = (noteId: string): { bar: number; beat: number; startBeat: number } => {
    const baseId = noteId.split('-err-')[0];
    const exp = expectedById.get(baseId);
    if (!exp) return { bar: 1, beat: 1, startBeat: 0 };
    const bar = Math.floor(exp.startBeat / beatsPerMeasure) + 1;
    const beat = Math.floor(exp.startBeat % beatsPerMeasure) + 1;
    return { bar, beat, startBeat: exp.startBeat };
  };

  let firstPitchIssueObs: string | null = null;
  let firstTimingIssueObs: string | null = null;
  let firstOmissionObs: string | null = null;

  for (const att of input.attempts) {
    const isErrRecord = att.noteId.includes('-err-') || att.noteId.startsWith('flow-err-');
    const exp = expectedById.get(att.noteId.split('-err-')[0]);
    const loc = locateMeasureBeat(att.noteId);

    if (att.playedMidi === null) {
      omissionCount++;
      missedTimingCount++;
      if (!firstOmissionObs && input.expectedNotes.length > 0) {
        firstOmissionObs = `Bar ${loc.bar} beat ${loc.beat}: expected ${midiToNoteName(att.expectedMidi, preferFlats)} was missed.`;
      }
      continue;
    }

    if (isErrRecord && att.playedMidi !== null && !exp) {
      extraNoteCount++;
      continue;
    }

    const samePitch = att.playedMidi === att.expectedMidi;
    const samePitchClass =
      ((att.playedMidi % 12) + 12) % 12 === ((att.expectedMidi % 12) + 12) % 12;

    if (samePitch) {
      correctPitchCount++;
      if (exp) matchedExpectedIds.add(exp.id);
    } else if (samePitchClass) {
      wrongOctaveCount++;
      if (!firstPitchIssueObs) {
        firstPitchIssueObs = `Bar ${loc.bar} beat ${loc.beat}: played ${midiToNoteName(att.playedMidi, preferFlats)} instead of ${midiToNoteName(att.expectedMidi, preferFlats)} (wrong octave).`;
      }
    } else {
      wrongPitchCount++;
      if (!firstPitchIssueObs) {
        firstPitchIssueObs = `Bar ${loc.bar} beat ${loc.beat}: played ${midiToNoteName(att.playedMidi, preferFlats)} instead of ${midiToNoteName(att.expectedMidi, preferFlats)}.`;
      }
    }

    // Timing analysis strictly evaluated from finite timingOffsetMs & tolerance windows
    if (input.practiceMode === 'flow') {
      if (!Number.isFinite(att.timingOffsetMs)) {
        missedTimingCount++;
      } else {
        const absOffset = Math.abs(att.timingOffsetMs);
        if (att.judgment === 'miss' && absOffset > hitWindowMs) {
          missedTimingCount++;
        } else if (samePitch || att.judgment === 'perfect' || att.judgment === 'early' || att.judgment === 'late') {
          timedOffsets.push(att.timingOffsetMs);
          if (absOffset <= perfectWindowMs) {
            perfectTimingCount++;
          } else if (absOffset <= hitWindowMs) {
            if (att.timingOffsetMs < 0) {
              earlyCount++;
              if (!firstTimingIssueObs) {
                firstTimingIssueObs = `Bar ${loc.bar} beat ${loc.beat} landed ${Math.abs(att.timingOffsetMs)} ms early.`;
              }
            } else {
              lateCount++;
              if (!firstTimingIssueObs) {
                firstTimingIssueObs = `Bar ${loc.bar} beat ${loc.beat} landed ${att.timingOffsetMs} ms late.`;
              }
            }
          } else {
            missedTimingCount++;
            if (!firstTimingIssueObs) {
              firstTimingIssueObs = `Bar ${loc.bar} beat ${loc.beat} landed outside the ${hitWindowMs} ms pulse window (${att.timingOffsetMs >= 0 ? '+' : ''}${att.timingOffsetMs} ms).`;
            }
          }
        }
      }
    }
  }

  // Count expected notes never matched and never explicitly recorded as omissions
  if (input.expectedNotes.length > 0 && input.attempts.length > 0) {
    const recordedOmissionTargets = new Set(
      input.attempts
        .filter((a) => a.playedMidi === null)
        .map((a) => a.noteId.split('-err-')[0])
    );
    for (const exp of input.expectedNotes) {
      if (!matchedExpectedIds.has(exp.id) && !recordedOmissionTargets.has(exp.id)) {
        // Only treat missing expected notes as omissions if the note has no attempt at all
        const hasAnyAttemptForId = input.attempts.some((a) => a.noteId.split('-err-')[0] === exp.id);
        if (!hasAnyAttemptForId) {
          omissionCount++;
          missedTimingCount++;
        }
      }
    }
  }

  const expectedCount = Math.max(1, input.expectedNotes.length || input.attempts.length || 1);
  const pitchTotalDenominated = Math.max(
    expectedCount,
    correctPitchCount + wrongPitchCount + wrongOctaveCount + omissionCount + extraNoteCount
  );
  const pitchScore =
    input.attempts.length === 0
      ? 0
      : round2(
          (correctPitchCount + wrongOctaveCount * 0.25) /
            Math.max(1, pitchTotalDenominated)
        );

  const timingTotal = perfectTimingCount + earlyCount + lateCount + missedTimingCount;
  const rhythmScore =
    input.practiceMode === 'flow' && timingTotal > 0
      ? round2((perfectTimingCount + (earlyCount + lateCount) * 0.72) / timingTotal)
      : undefined;

  const meanSignedOffsetMs =
    timedOffsets.length > 0
      ? Math.round(timedOffsets.reduce((s, v) => s + v, 0) / timedOffsets.length)
      : 0;
  const meanAbsOffsetMs =
    timedOffsets.length > 0
      ? Math.round(timedOffsets.reduce((s, v) => s + Math.abs(v), 0) / timedOffsets.length)
      : 0;

  // Continuity & pause detection
  const chronological = [...input.attempts]
    .filter((a) => Number.isFinite(a.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);
  let pauseCount = 0;
  let maxPauseMs = 0;
  for (let i = 1; i < chronological.length; i++) {
    const prev = chronological[i - 1];
    const curr = chronological[i];
    const gapMs = Math.max(0, curr.timestamp - prev.timestamp);
    if (gapMs > maxPauseMs) maxPauseMs = Math.round(gapMs);
    const prevLoc = expectedById.get(prev.noteId.split('-err-')[0]);
    const currLoc = expectedById.get(curr.noteId.split('-err-')[0]);
    const heldBeatAllowance = prevLoc ? Math.max(0.5, prevLoc.durationBeats) : 1;
    const beatDelta =
      prevLoc && currLoc
        ? Math.max(0.5, currLoc.startBeat - prevLoc.startBeat, heldBeatAllowance)
        : heldBeatAllowance;
    const allowedGap = Math.max(pauseThresholdMs, Math.round(beatDelta * msPerBeat * 1.85));
    if (gapMs > allowedGap) {
      pauseCount++;
    }
  }

  // Slip recovery (separate from raw note accuracy)
  let errorEventsForRecovery = 0;
  let recoveredAfterErrorCount = 0;
  for (let i = 0; i < chronological.length; i++) {
    const att = chronological[i];
    if (att.judgment !== 'perfect' || (att.playedMidi !== null && att.playedMidi !== att.expectedMidi)) {
      errorEventsForRecovery++;
      const resumedCleanly = chronological
        .slice(i + 1, i + 3)
        .some((next) => next.judgment === 'perfect' && next.playedMidi === next.expectedMidi);
      if (resumedCleanly) {
        recoveredAfterErrorCount++;
      }
    }
  }
  const continuityScore =
    input.attempts.length === 0
      ? 0
      : round2(1 - pauseCount * 0.22 - omissionCount * 0.14 - extraNoteCount * 0.08);
  const recoveryScore =
    errorEventsForRecovery === 0 ? 1 : round2(recoveredAfterErrorCount / errorEventsForRecovery);

  // Tempo stability from inter-onset drift / variance in Flow mode
  let tempoStabilityScore: number | undefined;
  let tempoDriftObs: string | null = null;
  if (input.practiceMode === 'flow' && timedOffsets.length >= 2) {
    const mean = timedOffsets.reduce((s, v) => s + v, 0) / timedOffsets.length;
    const variance =
      timedOffsets.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / timedOffsets.length;
    const stdDevMs = Math.sqrt(variance);
    const driftRatio = stdDevMs / Math.max(40, hitWindowMs * 0.65);
    tempoStabilityScore = round2(1 - Math.min(1, driftRatio));
    if (stdDevMs > perfectWindowMs * 1.35) {
      tempoDriftObs = `Inter-onset timing drifted across phrases (±${Math.round(stdDevMs)} ms spread around ${tempoBpm} BPM).`;
    }
  }

  // Bimanual coordination (only when hand assignment is reliable)
  let bimanualScore: number | undefined;
  let bimanualDetail = hasProvisionalHands
    ? 'MIDI hand assignment is provisional (pitch-60 fallback) and requires review before grading bimanual coordination.'
    : 'Single-hand task or hand assignment cannot be reliably verified from this input.';
  if (handAssignmentReliable && input.attempts.length > 0) {
    const rhExp = input.expectedNotes.filter((n) => n.hand === 'right').length;
    const lhExp = input.expectedNotes.filter((n) => n.hand === 'left').length;
    let simultaneousMisses = 0;
    let handBalanceErrors = 0;
    const beatHandMap = new Map<number, { right: NoteEvent[]; left: NoteEvent[] }>();
    for (const n of input.expectedNotes) {
      const b = Math.round(n.startBeat * 1000) / 1000;
      const entry = beatHandMap.get(b) ?? { right: [], left: [] };
      entry[n.hand].push(n);
      beatHandMap.set(b, entry);
    }
    for (const entry of beatHandMap.values()) {
      if (entry.right.length > 0 && entry.left.length > 0) {
        const rhOk = entry.right.every((n) => matchedExpectedIds.has(n.id));
        const lhOk = entry.left.every((n) => matchedExpectedIds.has(n.id));
        if (!rhOk || !lhOk) {
          simultaneousMisses++;
        }
      }
    }
    for (const a of input.attempts) {
      if (a.judgment === 'miss' && a.playedMidi !== null) {
        handBalanceErrors++;
      }
    }
    const simTotal = Array.from(beatHandMap.values()).filter(
      (e) => e.right.length > 0 && e.left.length > 0
    ).length;
    const coordPenalty =
      simTotal > 0
        ? (simultaneousMisses / simTotal) * 0.7 + (handBalanceErrors / Math.max(1, rhExp + lhExp)) * 0.3
        : (wrongPitchCount + omissionCount) / expectedCount;
    bimanualScore = round2(1 - coordPenalty);
    bimanualDetail =
      simultaneousMisses === 0
        ? 'Right and left hand entries aligned cleanly across simultaneous beats.'
        : `${simultaneousMisses} simultaneous two-hand beat${simultaneousMisses === 1 ? '' : 's'} had alignment slips.`;
  }

  // Dynamics (ONLY when velocity reliable AND task defines a dynamic objective)
  const hasDynamicObjective = Boolean(input.dynamicObjective);
  let dynamicsAvailability: DimensionAvailability = 'unavailable';
  let dynamicsScore: number | undefined;
  let dynamicsDetail = 'No dynamic velocity objective declared for this task.';
  if (hasDynamicObjective && !velocityReliable) {
    dynamicsAvailability = 'unavailable';
    dynamicsDetail = recordedSources.has('midi')
      ? 'MIDI velocity data was insufficient; dynamics were not graded as a failure.'
      : 'Keyboard/touch input sends fixed velocity — dynamics unavailable (not scored as failure).';
  } else if (hasDynamicObjective && velocityReliable && input.dynamicObjective) {
    dynamicsAvailability = 'directly-measurable';
    const minVel = input.dynamicObjective.minVelocity ?? 20;
    const maxVel = input.dynamicObjective.maxVelocity ?? 115;
    const inTarget = midiAttemptsWithVelocity.filter(
      (a) => (a.velocity ?? 0) >= minVel && (a.velocity ?? 0) <= maxVel
    ).length;
    dynamicsScore = round2(inTarget / Math.max(1, midiAttemptsWithVelocity.length));
    dynamicsDetail = `${inTarget}/${midiAttemptsWithVelocity.length} MIDI note velocities fell inside ${input.dynamicObjective.label} (${minVel}–${maxVel}).`;
  }

  // Pedal behavior (ONLY when CC64 supported AND task defines pedal expectations)
  const hasPedalExpectation = Boolean(
    input.pedalingSummary || (input.sustainWindows && input.sustainWindows.length > 0)
  );
  let pedalAvailability: DimensionAvailability = 'unavailable';
  let pedalScore: number | undefined;
  let pedalDetail = 'No damper-pedal target declared for this task.';
  if (hasPedalExpectation && (!sustainSupported || input.pedalingSummary?.missingInput || input.pedalingSummary?.disconnectedMidExercise)) {
    pedalAvailability = 'unavailable';
    pedalDetail = input.pedalingSummary?.disconnectedMidExercise
      ? 'MIDI pedal disconnected mid-exercise; pedal behavior marked unavailable rather than failed.'
      : 'No CC64 pedal input detected — pedal behavior unavailable (not graded as failure).';
  } else if (hasPedalExpectation && input.pedalingSummary) {
    pedalAvailability = 'directly-measurable';
    const total = Math.max(
      1,
      input.pedalingSummary.cleanTransitionCount +
        input.pedalingSummary.blurCount +
        input.pedalingSummary.dryGapCount +
        input.pedalingSummary.missedChangeCount
    );
    pedalScore = round2(
      (input.pedalingSummary.cleanTransitionCount +
        input.pedalingSummary.dryGapCount * 0.5 +
        input.pedalingSummary.blurCount * 0.4) /
        total
    );
    pedalDetail = `${input.pedalingSummary.cleanTransitionCount}/${total} clean pedal changes (${input.pedalingSummary.blurCount} blur, ${input.pedalingSummary.dryGapCount} dry-gap).`;
  } else if (hasPedalExpectation && input.sustainEvents && input.sustainWindows) {
    pedalAvailability = 'estimated';
    const downEvents = input.sustainEvents.filter((e) => e.active).length;
    pedalScore = round2(Math.min(1, downEvents / Math.max(1, input.sustainWindows.length)));
    pedalDetail = `Recorded ${input.sustainEvents.length} CC64 transitions across ${input.sustainWindows.length} expected pedal regions.`;
  }

  // Build ordered list of the 8 Phase 20 dimensions
  const pitchUnavailableForNonNoteTask =
    input.attempts.length === 0 && (hasPedalExpectation || input.expectedNotes.length === 0);

  const dimensions: DimensionEvaluationResult[] = [
    buildDimension({
      dimension: 'pitch-accuracy',
      label: 'Pitch Accuracy',
      availability: pitchUnavailableForNonNoteTask ? 'unavailable' : 'directly-measurable',
      passed: pitchUnavailableForNonNoteTask ? true : pitchScore >= 0.8,
      score: pitchUnavailableForNonNoteTask ? undefined : pitchScore,
      detail: pitchUnavailableForNonNoteTask
        ? 'No note attempts were recorded for this pedaling or non-note task — pitch accuracy marked unavailable.'
        : `${correctPitchCount} exact pitch${correctPitchCount === 1 ? '' : 'es'}, ${wrongPitchCount} wrong pitch, ${wrongOctaveCount} octave, ${omissionCount} omitted, ${extraNoteCount} extra.`,
      evidenceSummary: pitchUnavailableForNonNoteTask
        ? 'Pitch accuracy was not evaluated for this pedaling/non-note input.'
        : firstPitchIssueObs ?? `${correctPitchCount}/${expectedCount} expected pitches played accurately.`,
      required: !pitchUnavailableForNonNoteTask,
    }),
    buildDimension({
      dimension: 'rhythm-accuracy',
      label: 'Rhythm & Onset Timing',
      availability:
        rhythmScore !== undefined
          ? 'directly-measurable'
          : 'unavailable',
      passed: rhythmScore !== undefined ? rhythmScore >= 0.75 : true,
      score: rhythmScore,
      detail:
        rhythmScore !== undefined
          ? `${perfectTimingCount} within ±${perfectWindowMs} ms, ${earlyCount} early, ${lateCount} late, ${missedTimingCount} missed (window ±${hitWindowMs} ms).`
          : 'Wait Mode prioritizes pitch accuracy without enforcing beat timing.',
      evidenceSummary:
        firstTimingIssueObs ??
        (rhythmScore !== undefined
          ? `Mean timing offset ${meanSignedOffsetMs >= 0 ? '+' : ''}${meanSignedOffsetMs} ms (±${meanAbsOffsetMs} ms avg spread).`
          : 'Tempo timing unavailable in self-paced Wait Mode.'),
      required: input.practiceMode === 'flow',
    }),
    buildDimension({
      dimension: 'continuity',
      label: 'Phrase Continuity',
      availability: input.attempts.length > 0 ? 'estimated' : 'unavailable',
      passed: continuityScore >= 0.7,
      score: continuityScore,
      detail: `${pauseCount} hesitation pause${pauseCount === 1 ? '' : 's'} (longest gap ${maxPauseMs} ms).`,
      evidenceSummary:
        pauseCount === 0
          ? 'Moved smoothly across barlines without long hesitations.'
          : `${pauseCount} pause${pauseCount === 1 ? '' : 's'} exceeded ${pauseThresholdMs} ms.`,
      required: progressionLevel === 'P2' || progressionLevel === 'P5',
    }),
    buildDimension({
      dimension: 'bimanual-coordination',
      label: 'Bimanual Coordination',
      availability:
        handAssignmentReliable && bimanualScore !== undefined
          ? 'directly-measurable'
          : 'unavailable',
      passed: bimanualScore !== undefined ? bimanualScore >= 0.75 : true,
      score: bimanualScore,
      detail: bimanualDetail,
      evidenceSummary: bimanualDetail,
      required: progressionLevel === 'P3' && handAssignmentReliable,
    }),
    buildDimension({
      dimension: 'tempo-stability',
      label: 'Tempo Stability',
      availability: tempoStabilityScore !== undefined ? 'directly-measurable' : 'unavailable',
      passed: tempoStabilityScore !== undefined ? tempoStabilityScore >= 0.7 : true,
      score: tempoStabilityScore,
      detail:
        tempoStabilityScore !== undefined
          ? `Steady pulse around ${tempoBpm} BPM (mean offset ${meanSignedOffsetMs >= 0 ? '+' : ''}${meanSignedOffsetMs} ms).`
          : 'Requires multi-note Flow Mode timing to measure inter-onset pulse drift.',
      evidenceSummary: tempoDriftObs ?? `Measured against ${tempoBpm} BPM reference pulse.`,
      required: input.practiceMode === 'flow' && timedOffsets.length >= 4,
    }),
    buildDimension({
      dimension: 'dynamics',
      label: 'Dynamic Control',
      availability: dynamicsAvailability,
      passed: dynamicsScore !== undefined ? dynamicsScore >= 0.75 : true,
      score: dynamicsScore,
      detail: dynamicsDetail,
      evidenceSummary: dynamicsDetail,
      required: dynamicsAvailability !== 'unavailable',
    }),
    buildDimension({
      dimension: 'pedal-behavior',
      label: 'Pedal Behavior (CC64)',
      availability: pedalAvailability,
      passed: pedalScore !== undefined ? pedalScore >= 0.8 : true,
      score: pedalScore,
      detail: pedalDetail,
      evidenceSummary: pedalDetail,
      required: pedalAvailability !== 'unavailable',
    }),
    buildDimension({
      dimension: 'slip-recovery',
      label: 'Recovery After Slips',
      availability:
        errorEventsForRecovery > 0
          ? 'estimated'
          : input.attempts.length > 0
            ? 'directly-measurable'
            : 'unavailable',
      passed: errorEventsForRecovery === 0 || recoveryScore >= 0.5,
      score: recoveryScore,
      detail:
        errorEventsForRecovery === 0
          ? 'No slips occurred; continuous execution.'
          : `Recovered cleanly within 1–2 notes after ${recoveredAfterErrorCount} of ${errorEventsForRecovery} slips.`,
      evidenceSummary:
        errorEventsForRecovery === 0
          ? 'Clean flow without slips.'
          : `${recoveredAfterErrorCount}/${errorEventsForRecovery} slips followed by immediate re-entry.`,
      required: false,
    }),
  ];

  const measuredDimensionIds = dimensions
    .filter((d) => d.availability === 'directly-measurable')
    .map((d) => d.dimension);
  const estimatedDimensionIds = dimensions
    .filter((d) => d.availability === 'estimated')
    .map((d) => d.dimension);
  const unavailableDimensionIds = dimensions
    .filter((d) => d.availability === 'unavailable')
    .map((d) => d.dimension);

  // Pick 1-2 high-impact concrete observations (Spec §8)
  if (firstPitchIssueObs) observations.push(firstPitchIssueObs);
  if (firstTimingIssueObs) observations.push(firstTimingIssueObs);
  if (observations.length < 2 && firstOmissionObs) observations.push(firstOmissionObs);
  if (observations.length < 2 && tempoDriftObs) observations.push(tempoDriftObs);
  if (observations.length === 0) {
    if (errorEventsForRecovery > 0 && recoveredAfterErrorCount > 0) {
      observations.push(
        `Recovered within 1–2 beats after ${recoveredAfterErrorCount} of ${errorEventsForRecovery} slip${errorEventsForRecovery === 1 ? '' : 's'}.`
      );
    } else if (correctPitchCount > 0) {
      observations.push(
        `All ${correctPitchCount} target note${correctPitchCount === 1 ? '' : 's'} matched cleanly at ${tempoBpm} BPM.`
      );
    }
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (const dim of dimensions) {
    if (
      dim.availability !== 'unavailable' &&
      typeof dim.score === 'number' &&
      Number.isFinite(dim.score)
    ) {
      const weight = POLICY_WEIGHT_MAP.get(dim.dimension as PerformanceDimensionId) ?? 1;
      weightedSum += dim.score * weight;
      weightTotal += weight;
    }
  }
  const overallScore = weightTotal > 0 ? round2(weightedSum / weightTotal) : 0;

  return {
    evaluatorVersion,
    progressionLevel,
    progressionLabel: PROGRESSION_LABELS[progressionLevel],
    tolerances,
    inputCapabilities: {
      velocityReliable,
      sustainSupported,
      handAssignmentReliable,
    },
    errorMetrics: {
      correctPitchCount,
      wrongPitchCount,
      wrongOctaveCount,
      omissionCount,
      extraNoteCount,
      perfectTimingCount,
      earlyCount,
      lateCount,
      missedTimingCount,
      meanSignedOffsetMs,
      meanAbsOffsetMs,
      pauseCount,
      maxPauseMs,
      recoveredAfterErrorCount,
    },
    dimensions,
    measuredDimensionIds,
    estimatedDimensionIds,
    unavailableDimensionIds,
    summaryObservations: observations.slice(0, 2),
    overallScore,
  };
}
