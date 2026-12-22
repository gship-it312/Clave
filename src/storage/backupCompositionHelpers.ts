import {
  ANALYSIS_SCHEMA_VERSION,
  PREPARATION_PLAN_SCHEMA_VERSION,
  type CompositionAnalysis,
  type PreparationPlan,
  type PreparationPlanStep,
} from '../compositionIntelligence/types';
import { validateCompositionAnalysis } from '../compositionIntelligence/validation/validateAnalysis';
import type { PersistedCompositionAnalysisEntry } from '../compositionIntelligence/storage/analysisStore';
import {
  MAX_ANALYSIS_CACHE_BYTES,
  MAX_CACHED_ANALYSES,
  measureUtf8Bytes,
} from '../compositionIntelligence/storage/analysisStore';
import {
  MAX_SAVED_PREPARATION_PLANS,
  migratePreparationPlanRecord,
} from '../compositionIntelligence/storage/preparationPlanStore';
import {
  COMPOSITION_ANALYSIS_KEY,
  PREPARATION_PLAN_KEY,
  isRecord,
} from './storageKeys';

const VALID_STEP_KINDS = new Set([
  'skill-drill',
  'lesson',
  'passage-loop',
  'review',
  'full-piece',
  'custom-note',
]);
const VALID_STEP_STATUSES = new Set(['pending', 'done', 'skipped', 'paused']);
const VALID_DUPLICATE_CHOICES = new Set(['unreviewed', 'keep-all', 'deduped']);

const VALID_CACHED_SOURCE_KINDS = new Set([
  'midi',
  'musicxml',
  'abc',
  'clave-score',
  'csv',
  'json',
  'sequence',
  'unknown',
  'unspecified',
]);

function isValidPlanStep(raw: unknown): raw is PreparationPlanStep {
  if (!isRecord(raw)) return false;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return false;
  if (typeof raw.kind !== 'string' || !VALID_STEP_KINDS.has(raw.kind)) return false;
  if (typeof raw.title !== 'string' || !raw.title.trim()) return false;
  if (typeof raw.reason !== 'string') return false;
  if (
    raw.estimatedMinutes !== undefined &&
    (typeof raw.estimatedMinutes !== 'number' ||
      !Number.isFinite(raw.estimatedMinutes) ||
      raw.estimatedMinutes <= 0)
  ) {
    return false;
  }
  if (typeof raw.status !== 'string' || !VALID_STEP_STATUSES.has(raw.status)) return false;
  return true;
}

export function normalizeBackupPlanRecord(raw: unknown): PreparationPlan | null {
  const migrated = migratePreparationPlanRecord(raw);
  if (!migrated) return null;
  return migrated.steps.every(isValidPlanStep) ? migrated : null;
}

export function isValidAnalysisEntry(raw: unknown): raw is PersistedCompositionAnalysisEntry {
  if (!isRecord(raw)) return false;
  if (typeof raw.pieceId !== 'string' || !raw.pieceId.trim()) return false;
  if (typeof raw.pieceFingerprint !== 'string' || !raw.pieceFingerprint.trim()) return false;
  if (
    raw.sourceKind !== undefined &&
    (typeof raw.sourceKind !== 'string' || !VALID_CACHED_SOURCE_KINDS.has(raw.sourceKind))
  ) {
    return false;
  }
  if (raw.schemaVersion !== ANALYSIS_SCHEMA_VERSION) return false;
  if (typeof raw.analyzerVersion !== 'string' || !raw.analyzerVersion.trim()) return false;
  if (typeof raw.mappingVersion !== 'string' || !raw.mappingVersion.trim()) return false;
  if (typeof raw.difficultyModelVersion !== 'string' || !raw.difficultyModelVersion.trim()) {
    return false;
  }
  if (
    typeof raw.duplicateReviewChoice !== 'string' ||
    !VALID_DUPLICATE_CHOICES.has(raw.duplicateReviewChoice)
  ) {
    return false;
  }
  if (typeof raw.updatedAt !== 'string' || !Number.isFinite(Date.parse(raw.updatedAt))) {
    return false;
  }
  if (!isRecord(raw.analysis)) return false;
  const analysis = raw.analysis as unknown as CompositionAnalysis;
  if (analysis.pieceId !== raw.pieceId || analysis.pieceFingerprint !== raw.pieceFingerprint) {
    return false;
  }
  return validateCompositionAnalysis(analysis).valid;
}

export function readStoredAnalysesMap(storage: Storage | null): {
  entries: Record<string, PersistedCompositionAnalysisEntry>;
  safeToModify: boolean;
} {
  if (!storage) return { entries: {}, safeToModify: true };
  let raw: string | null;
  try {
    raw = storage.getItem(COMPOSITION_ANALYSIS_KEY);
  } catch {
    return { entries: {}, safeToModify: false };
  }
  if (!raw) return { entries: {}, safeToModify: true };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return { entries: {}, safeToModify: true };
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > ANALYSIS_SCHEMA_VERSION
    ) {
      return { entries: {}, safeToModify: false };
    }
    if (parsed.schemaVersion !== ANALYSIS_SCHEMA_VERSION || !isRecord(parsed.entries)) {
      return { entries: {}, safeToModify: true };
    }
    const entries: Record<string, PersistedCompositionAnalysisEntry> = {};
    for (const [k, v] of Object.entries(parsed.entries)) {
      if (isValidAnalysisEntry(v)) {
        entries[k] = v;
      }
    }
    return { entries, safeToModify: true };
  } catch {
    return { entries: {}, safeToModify: true };
  }
}

export function readStoredPlansMap(storage: Storage | null): {
  plans: Record<string, PreparationPlan>;
  safeToModify: boolean;
} {
  if (!storage) return { plans: {}, safeToModify: true };
  let raw: string | null;
  try {
    raw = storage.getItem(PREPARATION_PLAN_KEY);
  } catch {
    return { plans: {}, safeToModify: false };
  }
  if (!raw) return { plans: {}, safeToModify: true };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return { plans: {}, safeToModify: true };
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > PREPARATION_PLAN_SCHEMA_VERSION
    ) {
      return { plans: {}, safeToModify: false };
    }
    if (
      (parsed.schemaVersion !== 1 && parsed.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION) ||
      !isRecord(parsed.plans)
    ) {
      return { plans: {}, safeToModify: true };
    }
    const plans: Record<string, PreparationPlan> = {};
    for (const [k, v] of Object.entries(parsed.plans)) {
      const normalized = normalizeBackupPlanRecord(v);
      if (normalized) {
        plans[k] = normalized;
      }
    }
    return { plans, safeToModify: true };
  } catch {
    return { plans: {}, safeToModify: true };
  }
}

export function boundAnalysisEntries(
  entries: Record<string, PersistedCompositionAnalysisEntry>
): Record<string, PersistedCompositionAnalysisEntry> {
  const sorted = Object.entries(entries).sort((a, b) => {
    const ta = Date.parse(a[1].updatedAt) || 0;
    const tb = Date.parse(b[1].updatedAt) || 0;
    return tb - ta;
  });
  const bounded: Record<string, PersistedCompositionAnalysisEntry> = {};
  for (const [k, v] of sorted.slice(0, MAX_CACHED_ANALYSES)) {
    const nextPayload = JSON.stringify({
      schemaVersion: ANALYSIS_SCHEMA_VERSION,
      entries: { ...bounded, [k]: v },
    });
    if (measureUtf8Bytes(nextPayload) > MAX_ANALYSIS_CACHE_BYTES) {
      break;
    }
    bounded[k] = v;
  }
  return bounded;
}

export function boundPreparationPlans(
  plans: Record<string, PreparationPlan>
): Record<string, PreparationPlan> {
  const sorted = Object.entries(plans).sort((a, b) => {
    const ta = Date.parse(a[1].updatedAt) || 0;
    const tb = Date.parse(b[1].updatedAt) || 0;
    return tb - ta;
  });
  const bounded: Record<string, PreparationPlan> = {};
  for (const [k, v] of sorted.slice(0, MAX_SAVED_PREPARATION_PLANS)) {
    bounded[k] = v;
  }
  return bounded;
}
