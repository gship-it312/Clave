import {
  DifficultyLevel,
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  NoteEvent,
  Piece,
  PieceCategory,
  PracticeHandFilter,
  PracticeMode,
  PracticeSessionRecord,
  PracticeSustainTransition,
} from '../../types/music';
import type {
  PerformanceAssessmentReport,
  PerformanceProgressionLevel,
  SeparatedPerformanceErrorMetrics,
} from '../../learning/performanceAssessment';
import type { DimensionAvailability, DimensionEvaluationResult } from '../../learning/skillTypes';
import {
  MAX_CUSTOM_PIECES,
  MAX_DETAILED_RECENT_SESSIONS,
  MAX_SESSIONS,
  MAX_SESSIONS_SERIALIZED_BYTES,
  MAX_SESSION_SUSTAIN_TRANSITIONS,
  clampInt,
  isRecord,
} from '../storageKeys';
import { wrapVersioned } from '../storageHealth';

const VALID_CATEGORIES: ReadonlySet<PieceCategory> = new Set([
  'scale',
  'etude',
  'composition',
  'custom',
]);
const VALID_DIFFICULTIES: ReadonlySet<DifficultyLevel> = new Set([
  'Foundational',
  'Intermediate',
  'Advanced',
]);
const VALID_MODES: ReadonlySet<PracticeMode> = new Set(['wait', 'flow']);
const VALID_HAND_FILTERS: ReadonlySet<PracticeHandFilter> = new Set(['both', 'right', 'left']);
const VALID_HAND_PARTS: ReadonlySet<HandPart> = new Set(['right', 'left']);
const VALID_HAND_SOURCES: ReadonlySet<HandAssignmentSource> = new Set([
  'track-label',
  'track-average',
  'clef-voice',
  'pitch-fallback',
  'explicit',
  'user-override',
]);
const VALID_HAND_CONFIDENCES: ReadonlySet<HandAssignmentConfidence> = new Set([
  'high',
  'medium',
  'low',
  'user',
]);
const VALID_TIME_DENOMINATORS: ReadonlySet<number> = new Set([1, 2, 4, 8, 16, 32]);

const VALID_INPUT_SOURCES: ReadonlySet<'midi' | 'qwerty' | 'touch' | 'mouse'> = new Set([
  'midi',
  'qwerty',
  'touch',
  'mouse',
]);
const VALID_PROGRESSION_LEVELS: ReadonlySet<PerformanceProgressionLevel> = new Set([
  'P1',
  'P2',
  'P3',
  'P4',
  'P5',
]);
const VALID_AVAILABILITIES: ReadonlySet<DimensionAvailability> = new Set([
  'directly-measurable',
  'estimated',
  'unavailable',
]);

const MAX_REPORT_DIMENSIONS = 12;
const MAX_REPORT_OBSERVATIONS = 4;
const MAX_REPORT_TEXT_LENGTH = 200;

function validateWeakNotes(raw: unknown): Record<number, number> {
  if (!isRecord(raw)) return {};
  const result: Record<number, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const midi = Number(k);
    const count = typeof v === 'number' ? v : Number(v);
    if (
      Number.isInteger(midi) &&
      midi >= 21 &&
      midi <= 108 &&
      Number.isFinite(count) &&
      count > 0
    ) {
      result[midi] = Math.round(count);
    }
  }
  return result;
}

function truncateBoundedText(value: unknown, maxLen = MAX_REPORT_TEXT_LENGTH): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function normalizeSustainTransitions(raw: unknown): PracticeSustainTransition[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const normalized: PracticeSustainTransition[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const timestampMs = Number(item.timestampMs);
    const value = Number(item.value);
    if (
      typeof item.active === 'boolean' &&
      Number.isFinite(timestampMs) &&
      timestampMs >= 0 &&
      Number.isFinite(value)
    ) {
      normalized.push({
        active: item.active,
        timestampMs: Math.round(timestampMs),
        source: truncateBoundedText(item.source, 32) ?? 'midi',
        value: clampInt(value, 0, 127),
      });
    }
  }
  if (normalized.length === 0) return undefined;
  return normalized.slice(-MAX_SESSION_SUSTAIN_TRANSITIONS);
}

function normalizeBoundedStringList(raw: unknown, maxItems = MAX_REPORT_DIMENSIONS): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    const text = truncateBoundedText(item, 80);
    if (text && !result.includes(text)) {
      result.push(text);
      if (result.length >= maxItems) break;
    }
  }
  return result;
}

function normalizeDimensionResult(raw: unknown): DimensionEvaluationResult | null {
  if (!isRecord(raw) || typeof raw.dimension !== 'string' || !raw.dimension.trim()) return null;
  if (typeof raw.passed !== 'boolean') return null;
  const label = truncateBoundedText(raw.label, 80);
  const detail = truncateBoundedText(raw.detail, MAX_REPORT_TEXT_LENGTH);
  const evidenceSummary = truncateBoundedText(raw.evidenceSummary, MAX_REPORT_TEXT_LENGTH);
  const rawScore = raw.score !== undefined ? Number(raw.score) : NaN;
  const availability = VALID_AVAILABILITIES.has(raw.availability as DimensionAvailability)
    ? (raw.availability as DimensionAvailability)
    : undefined;
  return {
    dimension: raw.dimension.trim().slice(0, 64),
    ...(label ? { label } : {}),
    passed: raw.passed,
    ...(Number.isFinite(rawScore) ? { score: Math.max(0, Math.min(1, Math.round(rawScore * 1000) / 1000)) } : {}),
    ...(detail ? { detail } : {}),
    ...(evidenceSummary ? { evidenceSummary } : {}),
    ...(availability ? { availability } : {}),
    ...(typeof raw.required === 'boolean' ? { required: raw.required } : {}),
  };
}

function normalizeErrorMetrics(raw: unknown): SeparatedPerformanceErrorMetrics {
  const src = isRecord(raw) ? raw : {};
  const count = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };
  const signed = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? Math.round(n) : 0;
  };
  return {
    correctPitchCount: count(src.correctPitchCount),
    wrongPitchCount: count(src.wrongPitchCount),
    wrongOctaveCount: count(src.wrongOctaveCount),
    omissionCount: count(src.omissionCount),
    extraNoteCount: count(src.extraNoteCount),
    perfectTimingCount: count(src.perfectTimingCount),
    earlyCount: count(src.earlyCount),
    lateCount: count(src.lateCount),
    missedTimingCount: count(src.missedTimingCount),
    meanSignedOffsetMs: signed(src.meanSignedOffsetMs),
    meanAbsOffsetMs: count(src.meanAbsOffsetMs),
    pauseCount: count(src.pauseCount),
    maxPauseMs: count(src.maxPauseMs),
    recoveredAfterErrorCount: count(src.recoveredAfterErrorCount),
  };
}

function normalizePerformanceReport(raw: unknown): PerformanceAssessmentReport | undefined {
  if (!isRecord(raw)) return undefined;
  const overallScoreRaw = Number(raw.overallScore);
  if (!Number.isFinite(overallScoreRaw)) return undefined;

  const progressionLevel: PerformanceProgressionLevel = VALID_PROGRESSION_LEVELS.has(
    raw.progressionLevel as PerformanceProgressionLevel
  )
    ? (raw.progressionLevel as PerformanceProgressionLevel)
    : 'P1';
  const tolerancesRaw = isRecord(raw.tolerances) ? raw.tolerances : {};
  const numOr = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
  };
  const capsRaw = isRecord(raw.inputCapabilities) ? raw.inputCapabilities : {};
  const dimensions = Array.isArray(raw.dimensions)
    ? raw.dimensions
        .map(normalizeDimensionResult)
        .filter((d): d is DimensionEvaluationResult => d !== null)
        .slice(0, MAX_REPORT_DIMENSIONS)
    : [];
  const summaryObservations = Array.isArray(raw.summaryObservations)
    ? raw.summaryObservations
        .map((obs) => truncateBoundedText(obs, MAX_REPORT_TEXT_LENGTH))
        .filter((obs): obs is string => Boolean(obs))
        .slice(0, MAX_REPORT_OBSERVATIONS)
    : [];

  return {
    evaluatorVersion: truncateBoundedText(raw.evaluatorVersion, 32) ?? '20.1.0',
    progressionLevel,
    progressionLabel: truncateBoundedText(raw.progressionLabel, 80) ?? progressionLevel,
    tolerances: {
      perfectWindowMs: numOr(tolerancesRaw.perfectWindowMs, 65),
      hitWindowMs: numOr(tolerancesRaw.hitWindowMs, 320),
      pauseThresholdMs: numOr(tolerancesRaw.pauseThresholdMs, 1500),
    },
    inputCapabilities: {
      velocityReliable: Boolean(capsRaw.velocityReliable),
      sustainSupported: Boolean(capsRaw.sustainSupported),
      handAssignmentReliable: Boolean(capsRaw.handAssignmentReliable),
    },
    errorMetrics: normalizeErrorMetrics(raw.errorMetrics),
    dimensions,
    measuredDimensionIds: normalizeBoundedStringList(raw.measuredDimensionIds),
    estimatedDimensionIds: normalizeBoundedStringList(raw.estimatedDimensionIds),
    unavailableDimensionIds: normalizeBoundedStringList(raw.unavailableDimensionIds),
    summaryObservations,
    overallScore: Math.max(0, Math.min(1, Math.round(overallScoreRaw * 1000) / 1000)),
  };
}

export function normalizeSessionRecord(raw: unknown): PracticeSessionRecord | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.pieceId !== 'string' || !raw.pieceId.trim()) return null;
  if (typeof raw.pieceTitle !== 'string' || !raw.pieceTitle.trim()) return null;

  const mode = raw.mode as PracticeMode;
  const handFilter = raw.handFilter as PracticeHandFilter;
  if (!VALID_MODES.has(mode) || !VALID_HAND_FILTERS.has(handFilter)) return null;

  const category: PieceCategory = VALID_CATEGORIES.has(raw.category as PieceCategory)
    ? (raw.category as PieceCategory)
    : 'custom';

  const tempoBpm = Number(raw.tempoBpm);
  const accuracyPct = Number(raw.accuracyPct);
  const perfectCount = Number(raw.perfectCount ?? 0);
  const earlyCount = Number(raw.earlyCount ?? 0);
  const lateCount = Number(raw.lateCount ?? 0);
  const missCount = Number(raw.missCount ?? 0);
  const avgTimingOffsetMs = Number(raw.avgTimingOffsetMs ?? 0);
  const maxStreak = Number(raw.maxStreak ?? 0);
  const durationSec = Number(raw.durationSec ?? 0);

  if (
    !Number.isFinite(tempoBpm) ||
    tempoBpm <= 0 ||
    !Number.isFinite(accuracyPct) ||
    !Number.isFinite(perfectCount) ||
    !Number.isFinite(earlyCount) ||
    !Number.isFinite(lateCount) ||
    !Number.isFinite(missCount) ||
    !Number.isFinite(avgTimingOffsetMs) ||
    !Number.isFinite(maxStreak) ||
    !Number.isFinite(durationSec)
  ) {
    return null;
  }

  if (typeof raw.completedAt !== 'string' || !raw.completedAt.trim()) return null;
  const completedMs = Date.parse(raw.completedAt);
  if (!Number.isFinite(completedMs)) return null;

  const inputSources = Array.isArray(raw.inputSources)
    ? Array.from(
        new Set(
          raw.inputSources.filter(
            (s): s is 'midi' | 'qwerty' | 'touch' | 'mouse' =>
              typeof s === 'string' &&
              VALID_INPUT_SOURCES.has(s as 'midi' | 'qwerty' | 'touch' | 'mouse')
          )
        )
      ).slice(0, 4)
    : undefined;
  const rawSustainCount = raw.sustainEventCount !== undefined ? Number(raw.sustainEventCount) : NaN;
  const sustainEventCount =
    Number.isFinite(rawSustainCount) && rawSustainCount >= 0
      ? Math.round(rawSustainCount)
      : undefined;
  const sustainTransitions = normalizeSustainTransitions(raw.sustainTransitions);
  const performanceReport = normalizePerformanceReport(raw.performanceReport);

  return {
    id: raw.id.trim(),
    pieceId: raw.pieceId.trim(),
    pieceTitle: raw.pieceTitle.trim(),
    category,
    mode,
    handFilter,
    tempoBpm: clampInt(tempoBpm, 20, 300),
    accuracyPct: clampInt(accuracyPct, 0, 100),
    perfectCount: Math.max(0, Math.round(perfectCount)),
    earlyCount: Math.max(0, Math.round(earlyCount)),
    lateCount: Math.max(0, Math.round(lateCount)),
    missCount: Math.max(0, Math.round(missCount)),
    avgTimingOffsetMs: Math.round(avgTimingOffsetMs),
    maxStreak: Math.max(0, Math.round(maxStreak)),
    durationSec: Math.max(0, Math.round(durationSec)),
    completedAt: new Date(completedMs).toISOString(),
    weakNotes: validateWeakNotes(raw.weakNotes),
    ...(inputSources && inputSources.length > 0 ? { inputSources } : {}),
    ...(sustainEventCount !== undefined ? { sustainEventCount } : {}),
    ...(sustainTransitions ? { sustainTransitions } : {}),
    ...(performanceReport ? { performanceReport } : {}),
  };
}

function normalizeNoteEvent(raw: unknown, fallbackIdx: number): NoteEvent | null {
  if (!isRecord(raw)) return null;
  const midi = Number(raw.midi);
  const startBeat = Number(raw.startBeat);
  const durationBeats = Number(raw.durationBeats);

  if (
    !Number.isFinite(midi) ||
    midi < 21 ||
    midi > 108 ||
    !Number.isFinite(startBeat) ||
    startBeat < 0 ||
    !Number.isFinite(durationBeats) ||
    durationBeats <= 0
  ) {
    return null;
  }

  const roundedMidi = Math.round(midi);
  const hand: HandPart = VALID_HAND_PARTS.has(raw.hand as HandPart)
    ? (raw.hand as HandPart)
    : roundedMidi >= 60
      ? 'right'
      : 'left';

  const rawFinger = raw.finger !== undefined ? Number(raw.finger) : NaN;
  const finger =
    Number.isFinite(rawFinger) && rawFinger >= 1 && rawFinger <= 5
      ? Math.round(rawFinger)
      : undefined;

  const rawVel = raw.velocity !== undefined ? Number(raw.velocity) : NaN;
  const velocity =
    Number.isFinite(rawVel) && rawVel >= 1 && rawVel <= 127
      ? Math.round(rawVel)
      : undefined;

  const handAssignmentSource = VALID_HAND_SOURCES.has(
    raw.handAssignmentSource as HandAssignmentSource
  )
    ? (raw.handAssignmentSource as HandAssignmentSource)
    : undefined;
  const handAssignmentConfidence = VALID_HAND_CONFIDENCES.has(
    raw.handAssignmentConfidence as HandAssignmentConfidence
  )
    ? (raw.handAssignmentConfidence as HandAssignmentConfidence)
    : undefined;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `note-${fallbackIdx}`,
    midi: roundedMidi,
    startBeat: Math.round(startBeat * 1000) / 1000,
    durationBeats: Math.max(0.0625, Math.round(durationBeats * 1000) / 1000),
    hand,
    finger,
    velocity,
    ...(typeof raw.preferFlats === 'boolean' ? { preferFlats: raw.preferFlats } : {}),
    ...(typeof raw.sourceTrackIndex === 'number' && Number.isInteger(raw.sourceTrackIndex) && raw.sourceTrackIndex >= 0
      ? { sourceTrackIndex: raw.sourceTrackIndex }
      : {}),
    ...(typeof raw.sourceTrackName === 'string' && raw.sourceTrackName.trim()
      ? { sourceTrackName: raw.sourceTrackName.trim() }
      : {}),
    ...(handAssignmentSource ? { handAssignmentSource } : {}),
    ...(handAssignmentConfidence ? { handAssignmentConfidence } : {}),
  };
}

export function normalizePieceRecord(raw: unknown): Piece | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
  if (!Array.isArray(raw.notes) || raw.notes.length === 0) return null;

  const notes: NoteEvent[] = [];
  for (let i = 0; i < raw.notes.length; i++) {
    const normalized = normalizeNoteEvent(raw.notes[i], i);
    if (!normalized) return null;
    notes.push(normalized);
  }

  notes.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);

  let timeSignature: [number, number] = [4, 4];
  if (Array.isArray(raw.timeSignature) && raw.timeSignature.length === 2) {
    const num = Number(raw.timeSignature[0]);
    const den = Number(raw.timeSignature[1]);
    if (Number.isFinite(num) && num >= 1 && num <= 16 && VALID_TIME_DENOMINATORS.has(den)) {
      timeSignature = [Math.round(num), den];
    }
  }

  const rawTempo = Number(raw.defaultTempo ?? 84);
  const defaultTempo = Number.isFinite(rawTempo) && rawTempo > 0 ? clampInt(rawTempo, 36, 220) : 84;
  const tempoSource =
    raw.tempoSource === 'event' || raw.tempoSource === 'default'
      ? raw.tempoSource
      : undefined;

  const rawSf = Number(raw.sharpsOrFlats ?? 0);
  const sharpsOrFlats = Number.isFinite(rawSf) ? clampInt(rawSf, -7, 7) : 0;

  const maxEndBeat = Math.max(...notes.map((n) => n.startBeat + n.durationBeats));
  const rawTotalBeats = Number(raw.totalBeats);
  const totalBeats =
    Number.isFinite(rawTotalBeats) && rawTotalBeats > 0
      ? Math.max(maxEndBeat, rawTotalBeats)
      : Math.max(4, Math.ceil(maxEndBeat));

  const category: PieceCategory = VALID_CATEGORIES.has(raw.category as PieceCategory)
    ? (raw.category as PieceCategory)
    : 'custom';
  const difficulty: DifficultyLevel = VALID_DIFFICULTIES.has(raw.difficulty as DifficultyLevel)
    ? (raw.difficulty as DifficultyLevel)
    : 'Intermediate';
  const defaultHand: PracticeHandFilter | undefined = VALID_HAND_FILTERS.has(
    raw.defaultHand as PracticeHandFilter
  )
    ? (raw.defaultHand as PracticeHandFilter)
    : undefined;

  return {
    id: raw.id.trim(),
    title: raw.title.trim(),
    composer:
      typeof raw.composer === 'string' && raw.composer.trim()
        ? raw.composer.trim()
        : 'Community Contribution',
    category,
    difficulty,
    keySignature:
      typeof raw.keySignature === 'string' && raw.keySignature.trim()
        ? raw.keySignature.trim()
        : 'C Major',
    sharpsOrFlats,
    timeSignature,
    defaultTempo,
    ...(tempoSource ? { tempoSource } : {}),
    ...(defaultHand ? { defaultHand } : {}),
    totalBeats: Math.round(totalBeats * 1000) / 1000,
    notes,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim()
        : 'User-imported custom score.',
  };
}

export function normalizeCompletedLessons(rawItems: unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawItems) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

function compactSessionRecord(
  session: PracticeSessionRecord,
  stripReportDetails = false
): PracticeSessionRecord {
  const sustainEventCount =
    session.sustainEventCount ?? session.sustainTransitions?.length;
  const { sustainTransitions: _droppedTransitions, performanceReport, ...rest } = session;
  let compactedReport = performanceReport;
  if (performanceReport) {
    compactedReport = {
      ...performanceReport,
      dimensions: stripReportDetails
        ? []
        : performanceReport.dimensions.map(({ detail: _d, evidenceSummary: _e, ...dim }) => dim),
      summaryObservations: [],
    };
  }
  return {
    ...rest,
    ...(sustainEventCount !== undefined ? { sustainEventCount } : {}),
    ...(compactedReport ? { performanceReport: compactedReport } : {}),
  };
}

function measureSessionsEnvelopeBytes(items: PracticeSessionRecord[]): number {
  return JSON.stringify(wrapVersioned(items)).length;
}

export function applySessionStorageBounds(
  items: PracticeSessionRecord[],
  maxBytes = MAX_SESSIONS_SERIALIZED_BYTES
): PracticeSessionRecord[] {
  const sorted = dedupeAndSortSessions(items);
  let candidate = sorted.map((s, idx) =>
    idx >= MAX_DETAILED_RECENT_SESSIONS ? compactSessionRecord(s, false) : s
  );

  if (measureSessionsEnvelopeBytes(candidate) <= maxBytes) {
    return candidate;
  }

  candidate = candidate.map((s) => compactSessionRecord(s, false));
  if (measureSessionsEnvelopeBytes(candidate) <= maxBytes) {
    return candidate;
  }

  candidate = candidate.map((s) => compactSessionRecord(s, true));
  if (measureSessionsEnvelopeBytes(candidate) <= maxBytes) {
    return candidate;
  }

  const trimmed = [...candidate];
  while (trimmed.length > 1 && measureSessionsEnvelopeBytes(trimmed) > maxBytes) {
    trimmed.pop();
  }
  if (trimmed.length === 1 && measureSessionsEnvelopeBytes(trimmed) > maxBytes) {
    const { performanceReport: _p, sustainTransitions: _t, ...minimal } = trimmed[0];
    trimmed[0] = minimal;
  }
  return trimmed;
}

export function dedupeAndSortSessions(items: PracticeSessionRecord[]): PracticeSessionRecord[] {
  const byId = new Map<string, PracticeSessionRecord>();
  for (const item of items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
    .slice(0, MAX_SESSIONS);
}

export function dedupePieces(items: Piece[]): Piece[] {
  const byId = new Map<string, Piece>();
  for (const item of items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).slice(0, MAX_CUSTOM_PIECES);
}
