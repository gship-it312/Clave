import type { ExerciseAttemptSummary } from '../learning/skillTracker';
import type { PracticeSessionRecord } from '../types/music';
import {
  ML_DATASET_SCHEMA_VERSION,
  ML_FEATURE_SCHEMA_VERSION,
  type MlAttemptRecord,
  type MlDatasetEnvelope,
  type MlErrorLabel,
  type MlHumanAnnotation,
  type MlInterRaterAgreement,
  type MlTrainTestSplit,
} from './types';

function mapSkillErrorCategoryToMlLabel(raw: string): MlErrorLabel {
  const lower = raw.toLowerCase();
  if (lower.includes('pitch') || lower.includes('wrong-note') || lower.includes('accidental')) return 'pitch';
  if (lower.includes('miss') || lower.includes('omit')) return 'missed-note';
  if (lower.includes('extra')) return 'extra-note';
  if (lower.includes('duration') || lower.includes('hold')) return 'duration';
  if (lower.includes('sequence') || lower.includes('order')) return 'sequence';
  if (lower.includes('hand') || lower.includes('coord') || lower.includes('two-hand')) return 'coordination';
  if (lower.includes('rhythm') || lower.includes('tempo') || lower.includes('pulse')) return 'rhythm';
  if (lower.includes('time') || lower.includes('early') || lower.includes('late')) return 'timing';
  return 'uncertain';
}

export function mapAttemptErrorLabels(attempt: ExerciseAttemptSummary): MlErrorLabel[] {
  if (attempt.correct && (!attempt.errorCategories || attempt.errorCategories.length === 0)) {
    return ['none'];
  }
  const labels = new Set<MlErrorLabel>();
  for (const cat of attempt.errorCategories ?? []) {
    labels.add(mapSkillErrorCategoryToMlLabel(String(cat)));
  }
  if (labels.size === 0) {
    labels.add(attempt.correct ? 'none' : 'uncertain');
  }
  return Array.from(labels);
}

function parseSessionTimestampMs(session: PracticeSessionRecord): number {
  const parsed = Date.parse(session.completedAt);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Builds a chronologically ordered, strictly leakage-free attempt dataset (ML-001).
 *
 * - `features` contain ONLY pre-attempt inputs and historical statistics computed
 *   from attempts with `timestampMs < current.timestampMs` and sessions with
 *   `completedAt < current.timestampMs`.
 * - End-of-session aggregates (`perfectCount`, `earlyCount`, `lateCount`,
 *   `missCount`, `avgTimingOffsetMs`) and current-attempt `accuracy`/`responseMs`
 *   live ONLY inside `outcome`, never inside `features`.
 * - Changing future attempts or future sessions never alters any past record's `features`.
 */
export function buildAttemptDataset(
  attempts: readonly ExerciseAttemptSummary[],
  sessions: readonly PracticeSessionRecord[] = [],
  userId = 'local-user'
): MlDatasetEnvelope {
  const ordered = [...attempts].sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // Pre-sort valid completed sessions chronologically so we advance a pointer strictly before attempt.timestampMs
  const orderedSessions = sessions
    .map((s) => ({ session: s, completedMs: parseSessionTimestampMs(s) }))
    .filter((entry) => Number.isFinite(entry.completedMs))
    .sort((a, b) => a.completedMs - b.completedMs);

  let sessionPtr = 0;
  let priorCompletedSessionCount = 0;
  let priorAbsTimingSum = 0;
  let priorAbsTimingCount = 0;

  const priorCountBySkill = new Map<string, number>();
  const priorCorrectBySkill = new Map<string, number>();
  const priorErrorBySkill = new Map<string, number>();
  const priorResponseSumBySkill = new Map<string, number>();
  const priorResponseCountBySkill = new Map<string, number>();

  const records: MlAttemptRecord[] = [];
  // Handle identical timestamps strictly as a batch so same-timestamp attempts never leak into each other
  let idx = 0;
  while (idx < ordered.length) {
    const batchTs = ordered[idx].timestampMs;
    const batch: ExerciseAttemptSummary[] = [];
    while (idx < ordered.length && ordered[idx].timestampMs === batchTs) {
      batch.push(ordered[idx]);
      idx += 1;
    }

    // Advance completed sessions pointer strictly BEFORE batchTs
    while (sessionPtr < orderedSessions.length && orderedSessions[sessionPtr].completedMs < batchTs) {
      const s = orderedSessions[sessionPtr].session;
      priorCompletedSessionCount += 1;
      if (Number.isFinite(s.avgTimingOffsetMs)) {
        priorAbsTimingSum += Math.abs(s.avgTimingOffsetMs);
        priorAbsTimingCount += 1;
      }
      sessionPtr += 1;
    }

    for (const attempt of batch) {
      const skillId = attempt.targetSkillIds[0] ?? 'general-practice';
      const priorAttempts = priorCountBySkill.get(skillId) ?? 0;
      const priorCorrect = priorCorrectBySkill.get(skillId) ?? 0;
      const priorErrors = priorErrorBySkill.get(skillId) ?? 0;
      const priorRespSum = priorResponseSumBySkill.get(skillId) ?? 0;
      const priorRespCount = priorResponseCountBySkill.get(skillId) ?? 0;

      const priorAccuracy = priorAttempts > 0 ? priorCorrect / priorAttempts : 0.5;
      const priorErrorRate = priorAttempts > 0 ? priorErrors / priorAttempts : 0.5;
      const priorMeanResponseMs =
        priorRespCount > 0 ? Math.round((priorRespSum / priorRespCount) * 10) / 10 : null;

      const linkedSession = attempt.sessionId ? sessionById.get(attempt.sessionId) : undefined;
      const sessionNoteCount = linkedSession
        ? Math.max(
            0,
            linkedSession.perfectCount +
              linkedSession.earlyCount +
              linkedSession.lateCount +
              linkedSession.missCount
          )
        : null;
      const sessionMeasureCount =
        sessionNoteCount !== null ? Math.max(1, Math.round(sessionNoteCount / 4)) : null;
      const sessionAvgTimingOffsetMs =
        linkedSession && Number.isFinite(linkedSession.avgTimingOffsetMs)
          ? linkedSession.avgTimingOffsetMs
          : null;

      const errorLabels = mapAttemptErrorLabels(attempt);
      const diffNorm = Math.max(0, Math.min(1, Number.isFinite(attempt.difficulty) ? attempt.difficulty / 10 : 0.5));

      records.push({
        id: attempt.id,
        userId,
        sessionId: attempt.sessionId,
        skillId,
        timestampMs: attempt.timestampMs,
        correct: attempt.correct,
        errorLabels,
        features: {
          difficulty: diffNorm,
          usedHint: attempt.usedHint ? 1 : 0,
          isTransfer: attempt.isTransferAttempt ? 1 : 0,
          priorSkillAttempts: priorAttempts,
          priorSkillAccuracy: Math.round(priorAccuracy * 1000) / 1000,
          priorSkillErrorRate: Math.round(priorErrorRate * 1000) / 1000,
          priorMeanResponseMs,
          priorCompletedSessionCount,
          priorMeanAbsTimingOffsetMs:
            priorAbsTimingCount > 0
              ? Math.round((priorAbsTimingSum / priorAbsTimingCount) * 10) / 10
              : null,
        },
        outcome: {
          correct: attempt.correct,
          accuracy: Math.max(0, Math.min(1, Number.isFinite(attempt.accuracy) ? attempt.accuracy : 0)),
          responseMs:
            attempt.responseMs !== null && Number.isFinite(attempt.responseMs)
              ? attempt.responseMs
              : null,
          errorLabels,
          sessionNoteCount,
          sessionMeasureCount,
          sessionAvgTimingOffsetMs,
        },
        events: [],
      });
    }

    // Update running skill history AFTER the entire same-timestamp batch is featurized
    for (const attempt of batch) {
      const skillId = attempt.targetSkillIds[0] ?? 'general-practice';
      const errorLabels = mapAttemptErrorLabels(attempt);
      const hasError = errorLabels.some((l) => l !== 'none');
      priorCountBySkill.set(skillId, (priorCountBySkill.get(skillId) ?? 0) + 1);
      priorCorrectBySkill.set(skillId, (priorCorrectBySkill.get(skillId) ?? 0) + (attempt.correct ? 1 : 0));
      priorErrorBySkill.set(skillId, (priorErrorBySkill.get(skillId) ?? 0) + (hasError ? 1 : 0));
      if (attempt.responseMs !== null && Number.isFinite(attempt.responseMs) && attempt.responseMs >= 0) {
        priorResponseSumBySkill.set(skillId, (priorResponseSumBySkill.get(skillId) ?? 0) + attempt.responseMs);
        priorResponseCountBySkill.set(skillId, (priorResponseCountBySkill.get(skillId) ?? 0) + 1);
      }
    }
  }

  return {
    schemaVersion: ML_DATASET_SCHEMA_VERSION,
    featureSchemaVersion: ML_FEATURE_SCHEMA_VERSION,
    createdAtIso: new Date().toISOString(),
    localOnly: true,
    optInExported: false,
    recordCount: records.length,
    records,
  };
}

/**
 * Splits records into train/test sets strictly avoiding data leakage:
 * - Multi-user datasets hold out distinct users for testing.
 * - Single-user local datasets split strictly chronologically (oldest -> train, newest -> test).
 */
export function splitByTimeAndUser(
  records: readonly MlAttemptRecord[],
  testFraction = 0.25
): MlTrainTestSplit {
  const safeFrac = Math.max(0.1, Math.min(0.5, testFraction));
  const sorted = [...records].sort((a, b) => a.timestampMs - b.timestampMs || a.id.localeCompare(b.id));
  const uniqueUsers = Array.from(new Set(sorted.map((r) => r.userId)));

  if (uniqueUsers.length >= 2) {
    const testUserCount = Math.max(1, Math.round(uniqueUsers.length * safeFrac));
    const testUserSet = new Set(uniqueUsers.slice(-testUserCount));
    const train = sorted.filter((r) => !testUserSet.has(r.userId));
    const test = sorted.filter((r) => testUserSet.has(r.userId));
    const cutoff = test.length > 0 ? test[0].timestampMs : null;
    return {
      strategy: 'user-and-time',
      train,
      test,
      trainUsers: uniqueUsers.filter((u) => !testUserSet.has(u)),
      testUsers: Array.from(testUserSet),
      cutoffTimestampMs: cutoff,
    };
  }

  const splitIdx = Math.max(1, Math.floor(sorted.length * (1 - safeFrac)));
  const train = sorted.slice(0, splitIdx);
  const test = sorted.slice(splitIdx);
  return {
    strategy: 'user-and-time',
    train,
    test,
    trainUsers: uniqueUsers,
    testUsers: uniqueUsers,
    cutoffTimestampMs: test.length > 0 ? test[0].timestampMs : null,
  };
}

/**
 * Computes Cohen's kappa inter-rater agreement between two human annotators.
 */
export function computeCohenKappa(
  annotationsA: readonly MlHumanAnnotation[],
  annotationsB: readonly MlHumanAnnotation[]
): MlInterRaterAgreement {
  const mapB = new Map(annotationsB.map((a) => [a.recordId, a.label]));
  const pairs: Array<[MlErrorLabel, MlErrorLabel]> = [];
  for (const a of annotationsA) {
    const bLabel = mapB.get(a.recordId);
    if (bLabel !== undefined) pairs.push([a.label, bLabel]);
  }
  if (pairs.length === 0) {
    return {
      pairedCount: 0,
      observedAgreement: 0,
      expectedAgreement: 0,
      cohenKappa: 0,
      interpretation: 'insufficient-data',
    };
  }

  let agree = 0;
  const countsA = new Map<MlErrorLabel, number>();
  const countsB = new Map<MlErrorLabel, number>();
  for (const [la, lb] of pairs) {
    if (la === lb) agree += 1;
    countsA.set(la, (countsA.get(la) ?? 0) + 1);
    countsB.set(lb, (countsB.get(lb) ?? 0) + 1);
  }

  const n = pairs.length;
  const po = agree / n;
  const allLabels = new Set<MlErrorLabel>([...countsA.keys(), ...countsB.keys()]);
  let pe = 0;
  for (const label of allLabels) {
    pe += ((countsA.get(label) ?? 0) / n) * ((countsB.get(label) ?? 0) / n);
  }
  const kappa = pe >= 1 ? 1 : (po - pe) / (1 - pe);
  const rounded = Math.round(kappa * 1000) / 1000;

  let interpretation: MlInterRaterAgreement['interpretation'] = 'poor';
  if (rounded >= 0.81) interpretation = 'almost-perfect';
  else if (rounded >= 0.61) interpretation = 'substantial';
  else if (rounded >= 0.41) interpretation = 'moderate';
  else if (rounded >= 0.21) interpretation = 'fair';

  return {
    pairedCount: n,
    observedAgreement: Math.round(po * 1000) / 1000,
    expectedAgreement: Math.round(pe * 1000) / 1000,
    cohenKappa: rounded,
    interpretation,
  };
}

/**
 * Explicitly gates dataset serialization behind user opt-in.
 */
export function exportOptInDatasetJson(dataset: MlDatasetEnvelope, optInConfirmed: boolean): string {
  if (!optInConfirmed) {
    throw new Error('Explicit user opt-in is required before exporting local ML dataset snapshots.');
  }
  const exported: MlDatasetEnvelope = {
    ...dataset,
    optInExported: true,
    createdAtIso: new Date().toISOString(),
  };
  return JSON.stringify(exported, null, 2);
}
