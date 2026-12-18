import { PREPARATION_PLAN_KEY } from '../../storage/storageKeys';
import type { Piece } from '../../types/music';
import { computePieceContentFingerprint } from '../normalize/pieceFingerprint';
import {
  PREPARATION_PLAN_SCHEMA_VERSION,
  type PreparationPlan,
  type PreparationPlanIntensity,
  type PreparationPlanStatus,
  type PreparationPlanStep,
} from '../types';
import type { StorageLike } from './analysisStore';

export const MAX_SAVED_PREPARATION_PLANS = 50;

interface PersistedPreparationPlanEnvelope {
  schemaVersion: number;
  plans: Record<string, PreparationPlan>;
}

const VALID_KINDS = new Set([
  'skill-drill',
  'lesson',
  'passage-loop',
  'review',
  'full-piece',
  'custom-note',
]);
const VALID_STATUSES = new Set(['pending', 'done', 'skipped', 'paused']);
const VALID_INTENSITIES = new Set<PreparationPlanIntensity>(['light', 'balanced', 'focused']);
const VALID_PLAN_STATUSES = new Set<PreparationPlanStatus>(['active', 'paused', 'dismissed']);

function getSafePlanStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

function isValidStep(raw: unknown): raw is PreparationPlanStep {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== 'string' || !s.id.trim()) return false;
  if (typeof s.kind !== 'string' || !VALID_KINDS.has(s.kind)) return false;
  if (typeof s.title !== 'string' || !s.title.trim()) return false;
  if (typeof s.reason !== 'string') return false;
  if (
    s.estimatedMinutes !== undefined &&
    (typeof s.estimatedMinutes !== 'number' || !Number.isFinite(s.estimatedMinutes) || s.estimatedMinutes <= 0)
  ) {
    return false;
  }
  if (s.generatorType !== undefined && typeof s.generatorType !== 'string') {
    return false;
  }
  if (typeof s.status !== 'string' || !VALID_STATUSES.has(s.status)) return false;
  return true;
}

function normalizeStepForV2(step: PreparationPlanStep, fromV1: boolean): PreparationPlanStep {
  if (!fromV1) return step;
  // Strip legacy invented 3/4-minute durations from non-custom v1 steps on migration.
  if (!step.isCustom && step.estimatedMinutes !== undefined) {
    const rest = { ...step };
    delete rest.estimatedMinutes;
    return rest;
  }
  return step;
}

export function migratePreparationPlanRecord(raw: unknown): PreparationPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (p.schemaVersion !== 1 && p.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION) {
    return null;
  }
  if (typeof p.pieceId !== 'string' || !p.pieceId.trim()) return null;
  if (typeof p.pieceFingerprint !== 'string' || !p.pieceFingerprint.trim()) return null;
  if (typeof p.pieceTitle !== 'string') return null;
  if (typeof p.updatedAt !== 'string' || !Number.isFinite(Date.parse(p.updatedAt))) return null;
  if (!Array.isArray(p.steps) || !p.steps.every(isValidStep)) return null;

  const fromV1 = p.schemaVersion === 1;
  const intensity: PreparationPlanIntensity =
    typeof p.intensity === 'string' && VALID_INTENSITIES.has(p.intensity as PreparationPlanIntensity)
      ? (p.intensity as PreparationPlanIntensity)
      : 'balanced';
  const status: PreparationPlanStatus =
    typeof p.status === 'string' && VALID_PLAN_STATUSES.has(p.status as PreparationPlanStatus)
      ? (p.status as PreparationPlanStatus)
      : 'active';
  const createdAt = typeof p.createdAt === 'string' ? p.createdAt : p.updatedAt;

  return {
    schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
    pieceId: p.pieceId,
    pieceFingerprint: p.pieceFingerprint,
    pieceTitle: p.pieceTitle,
    intensity,
    status,
    createdAt,
    updatedAt: p.updatedAt,
    steps: p.steps.map((step) => normalizeStepForV2(step, fromV1)),
  };
}

function isValidPlan(raw: unknown): raw is PreparationPlan {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Record<string, unknown>;
  if (p.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION) return false;
  if (typeof p.pieceId !== 'string' || !p.pieceId.trim()) return false;
  if (typeof p.pieceFingerprint !== 'string' || !p.pieceFingerprint.trim()) return false;
  if (typeof p.pieceTitle !== 'string') return false;
  if (typeof p.intensity !== 'string' || !VALID_INTENSITIES.has(p.intensity as PreparationPlanIntensity)) {
    return false;
  }
  if (typeof p.status !== 'string' || !VALID_PLAN_STATUSES.has(p.status as PreparationPlanStatus)) {
    return false;
  }
  if (typeof p.updatedAt !== 'string') return false;
  if (!Array.isArray(p.steps)) return false;
  return p.steps.every(isValidStep);
}

function readPlanEnvelope(storage: StorageLike | null): PersistedPreparationPlanEnvelope {
  const empty: PersistedPreparationPlanEnvelope = {
    schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
    plans: {},
  };
  if (!storage) return empty;
  try {
    const raw = storage.getItem(PREPARATION_PLAN_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return empty;
    const record = parsed as Record<string, unknown>;
    if (record.schemaVersion !== 1 && record.schemaVersion !== PREPARATION_PLAN_SCHEMA_VERSION) {
      return empty;
    }
    if (!record.plans || typeof record.plans !== 'object' || Array.isArray(record.plans)) {
      return empty;
    }
    const plans: Record<string, PreparationPlan> = {};
    for (const [k, v] of Object.entries(record.plans as Record<string, unknown>)) {
      const migrated = migratePreparationPlanRecord(v);
      if (migrated) {
        plans[k] = migrated;
      }
    }
    return {
      schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
      plans,
    };
  } catch {
    return empty;
  }
}

function writePlanEnvelope(
  storage: StorageLike | null,
  envelope: PersistedPreparationPlanEnvelope
): boolean {
  if (!storage) return false;
  try {
    const sorted = Object.entries(envelope.plans).sort((a, b) => {
      const ta = Date.parse(a[1]?.updatedAt ?? '') || 0;
      const tb = Date.parse(b[1]?.updatedAt ?? '') || 0;
      return tb - ta;
    });
    const trimmed: Record<string, PreparationPlan> = {};
    for (const [k, v] of sorted.slice(0, MAX_SAVED_PREPARATION_PLANS)) {
      trimmed[k] = v;
    }
    storage.setItem(
      PREPARATION_PLAN_KEY,
      JSON.stringify({
        schemaVersion: PREPARATION_PLAN_SCHEMA_VERSION,
        plans: trimmed,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function loadPreparationPlan(
  piece: Piece,
  storageOverride?: StorageLike | null
): PreparationPlan | null {
  const storage = getSafePlanStorage(storageOverride);
  if (!storage) return null;
  const envelope = readPlanEnvelope(storage);
  const saved = envelope.plans[piece.id];
  if (!saved) return null;

  const expectedFingerprint = computePieceContentFingerprint(piece);
  if (saved.pieceFingerprint !== expectedFingerprint) {
    return null;
  }
  return saved;
}

export function savePreparationPlan(
  plan: PreparationPlan,
  storageOverride?: StorageLike | null
): boolean {
  if (!isValidPlan(plan)) return false;
  const storage = getSafePlanStorage(storageOverride);
  if (!storage) return false;
  const envelope = readPlanEnvelope(storage);
  envelope.plans[plan.pieceId] = plan;
  return writePlanEnvelope(storage, envelope);
}

export function deletePreparationPlan(
  pieceId?: string,
  storageOverride?: StorageLike | null
): boolean {
  const storage = getSafePlanStorage(storageOverride);
  if (!storage) return false;
  if (!pieceId) {
    try {
      storage.removeItem(PREPARATION_PLAN_KEY);
      return true;
    } catch {
      return false;
    }
  }
  const envelope = readPlanEnvelope(storage);
  if (!(pieceId in envelope.plans)) return true;
  delete envelope.plans[pieceId];
  return writePlanEnvelope(storage, envelope);
}

export function listSavedPreparationPlanPieceIds(
  storageOverride?: StorageLike | null
): string[] {
  const storage = getSafePlanStorage(storageOverride);
  if (!storage) return [];
  return Object.keys(readPlanEnvelope(storage).plans);
}
