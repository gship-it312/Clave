import { reportWriteResult } from '../../storage/storageHealth';
import { COMPOSITION_ANALYSIS_KEY } from '../../storage/storageKeys';
import type { Piece } from '../../types/music';
import { analyzeComposition } from '../index';
import { computePieceContentFingerprint } from '../normalize/pieceFingerprint';
import {
  ANALYSIS_SCHEMA_VERSION,
  ANALYZER_VERSION,
  DIFFICULTY_MODEL_VERSION,
  SKILL_MAPPING_VERSION,
  type AnalysisOptions,
  type CompositionAnalysis,
  type DuplicateReviewChoice,
  type FeatureEvidence,
  type PieceSourceKind,
} from '../types';
import { validateCompositionAnalysis } from '../validation/validateAnalysis';

export const MAX_CACHED_ANALYSES = 50;
export const MAX_ANALYSIS_CACHE_BYTES = 400 * 1024;

export type CachedSourceKind = PieceSourceKind | 'unspecified';

export interface PersistedCompositionAnalysisEntry {
  pieceId: string;
  pieceFingerprint: string;
  sourceKind?: CachedSourceKind;
  schemaVersion: number;
  analyzerVersion: string;
  mappingVersion: string;
  difficultyModelVersion: string;
  duplicateReviewChoice: DuplicateReviewChoice;
  updatedAt: string;
  analysis: CompositionAnalysis;
}

interface PersistedAnalysisCacheEnvelope {
  schemaVersion: number;
  entries: Record<string, PersistedCompositionAnalysisEntry>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const utf8Encoder = new TextEncoder();

export function measureUtf8Bytes(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function resolveCacheSourceKind(sourceKind?: PieceSourceKind): CachedSourceKind {
  return sourceKind ?? 'unspecified';
}

export function buildAnalysisCacheKey(pieceId: string, sourceKind?: PieceSourceKind): string {
  const resolved = resolveCacheSourceKind(sourceKind);
  return resolved === 'unspecified' ? pieceId : `${pieceId}::${resolved}`;
}

function getSafeAnalysisStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

function compactText(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed || 'Measured feature';
  return `${trimmed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function compactAnalysisEntryForCache(
  entry: PersistedCompositionAnalysisEntry
): PersistedCompositionAnalysisEntry {
  const referencedIds = new Set<string>(['sustain-pedal-usage']);
  for (const dim of entry.analysis.dimensions) {
    for (const eid of dim.evidenceIds) referencedIds.add(eid);
  }
  for (const req of entry.analysis.skillRequirements) {
    for (const eid of req.evidenceIds) referencedIds.add(eid);
  }
  for (const passage of entry.analysis.demandingPassages) {
    for (const eid of passage.evidenceIds) referencedIds.add(eid);
  }

  const compactEvidence: FeatureEvidence[] = entry.analysis.featureEvidence
    .filter((ev) => referencedIds.has(ev.featureId))
    .map((ev) => ({
      featureId: ev.featureId,
      value: ev.value,
      ...(ev.unit ? { unit: ev.unit } : {}),
      epistemicStatus: ev.epistemicStatus,
      source: ev.source,
      confidence: ev.confidence,
      explanation: compactText(ev.explanation, 64),
    }));

  const compactedAnalysis: CompositionAnalysis = {
    ...entry.analysis,
    featureEvidence: compactEvidence,
    dimensions: entry.analysis.dimensions.map((d) => ({
      ...d,
      explanation: compactText(d.explanation, 120),
    })),
    skillRequirements: entry.analysis.skillRequirements.map((req) => ({
      ...req,
      explanation: compactText(req.explanation, 100),
    })),
  };

  return {
    ...entry,
    analysis: compactedAnalysis,
  };
}

function readCacheEnvelope(storage: StorageLike | null): PersistedAnalysisCacheEnvelope {
  const empty: PersistedAnalysisCacheEnvelope = {
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    entries: {},
  };
  if (!storage) return empty;
  try {
    const raw = storage.getItem(COMPOSITION_ANALYSIS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return empty;
    const record = parsed as Record<string, unknown>;
    if (record.schemaVersion !== ANALYSIS_SCHEMA_VERSION) {
      return empty;
    }
    if (!record.entries || typeof record.entries !== 'object' || Array.isArray(record.entries)) {
      return empty;
    }
    return {
      schemaVersion: ANALYSIS_SCHEMA_VERSION,
      entries: { ...(record.entries as Record<string, PersistedCompositionAnalysisEntry>) },
    };
  } catch {
    return empty;
  }
}

function serializeBoundedEnvelope(
  entries: Record<string, PersistedCompositionAnalysisEntry>,
  preferredNewestKey?: string
): {
  json: string;
  entries: Record<string, PersistedCompositionAnalysisEntry>;
} | null {
  const orderedEntries = Object.entries(entries)
    .sort((a, b) => {
      const timeA = Date.parse(a[1]?.updatedAt ?? '') || 0;
      const timeB = Date.parse(b[1]?.updatedAt ?? '') || 0;
      if (timeB !== timeA) return timeB - timeA;
      if (a[0] === preferredNewestKey && b[0] !== preferredNewestKey) return -1;
      if (b[0] === preferredNewestKey && a[0] !== preferredNewestKey) return 1;
      return a[0].localeCompare(b[0]);
    })
    .slice(0, MAX_CACHED_ANALYSES);

  const bounded: Record<string, PersistedCompositionAnalysisEntry> = {};

  for (let i = 0; i < orderedEntries.length; i++) {
    const [key, rawEntry] = orderedEntries[i];
    let candidateEntry = rawEntry;
    const testWithCandidate = {
      schemaVersion: ANALYSIS_SCHEMA_VERSION,
      entries: { ...bounded, [key]: candidateEntry },
    };
    let serialized = JSON.stringify(testWithCandidate);

    if (measureUtf8Bytes(serialized) > MAX_ANALYSIS_CACHE_BYTES) {
      if (i === 0) {
        candidateEntry = compactAnalysisEntryForCache(rawEntry);
        serialized = JSON.stringify({
          schemaVersion: ANALYSIS_SCHEMA_VERSION,
          entries: { ...bounded, [key]: candidateEntry },
        });
        if (measureUtf8Bytes(serialized) > MAX_ANALYSIS_CACHE_BYTES) {
          return null;
        }
      } else {
        // Evict remaining least-recently-used entries once byte budget is reached.
        break;
      }
    }

    bounded[key] = candidateEntry;
  }

  const finalJson = JSON.stringify({
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    entries: bounded,
  });

  if (measureUtf8Bytes(finalJson) > MAX_ANALYSIS_CACHE_BYTES) {
    return null;
  }

  return { json: finalJson, entries: bounded };
}

function writeCacheEnvelope(
  storage: StorageLike | null,
  envelope: PersistedAnalysisCacheEnvelope,
  preferredNewestKey?: string
): boolean {
  if (!storage) return false;
  const serializedResult = serializeBoundedEnvelope(envelope.entries, preferredNewestKey);
  if (!serializedResult) {
    reportWriteResult(
      COMPOSITION_ANALYSIS_KEY,
      false,
      'Composition analysis entry exceeded the 400 KB cache budget and was skipped without blocking playback.'
    );
    return false;
  }

  try {
    storage.setItem(COMPOSITION_ANALYSIS_KEY, serializedResult.json);
    reportWriteResult(COMPOSITION_ANALYSIS_KEY, true);
    return true;
  } catch (err) {
    const isQuota =
      err instanceof Error && /quota/i.test(`${err.name} ${err.message}`);
    reportWriteResult(
      COMPOSITION_ANALYSIS_KEY,
      false,
      isQuota
        ? 'Browser storage quota exceeded while caching composition analysis; pieces remain playable.'
        : 'Unable to save composition analysis cache; pieces remain playable.'
    );
    return false;
  }
}

function isEntryValidForPiece(
  entry: PersistedCompositionAnalysisEntry | undefined,
  piece: Piece,
  expectedFingerprint: string,
  expectedSourceKind: CachedSourceKind,
  expectedDuplicateChoice?: DuplicateReviewChoice
): entry is PersistedCompositionAnalysisEntry {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.schemaVersion !== ANALYSIS_SCHEMA_VERSION) return false;
  if (entry.analyzerVersion !== ANALYZER_VERSION) return false;
  if (entry.mappingVersion !== SKILL_MAPPING_VERSION) return false;
  if (entry.difficultyModelVersion !== DIFFICULTY_MODEL_VERSION) return false;
  if (entry.pieceId !== piece.id) return false;
  if (entry.pieceFingerprint !== expectedFingerprint) return false;
  if ((entry.sourceKind ?? 'unspecified') !== expectedSourceKind) return false;

  if (expectedDuplicateChoice && entry.duplicateReviewChoice !== expectedDuplicateChoice) {
    return false;
  }

  const analysis = entry.analysis;
  if (!analysis || typeof analysis !== 'object') return false;
  if (
    analysis.schemaVersion !== ANALYSIS_SCHEMA_VERSION ||
    analysis.analyzerVersion !== ANALYZER_VERSION ||
    analysis.mappingVersion !== SKILL_MAPPING_VERSION ||
    analysis.difficultyModelVersion !== DIFFICULTY_MODEL_VERSION ||
    analysis.pieceId !== piece.id ||
    analysis.pieceFingerprint !== expectedFingerprint
  ) {
    return false;
  }

  const validation = validateCompositionAnalysis(analysis);
  return validation.valid;
}

/**
 * Loads a cached `CompositionAnalysis` only if `pieceId`, `sourceKind`, content
 * fingerprint, duplicate review choice, schema version, and engine versions match.
 */
export function loadCachedCompositionAnalysis(
  piece: Piece,
  options: AnalysisOptions = {},
  storageOverride?: StorageLike | null
): CompositionAnalysis | null {
  const storage = getSafeAnalysisStorage(storageOverride);
  if (!storage) return null;

  const envelope = readCacheEnvelope(storage);
  const expectedSourceKind = resolveCacheSourceKind(options.sourceKind);
  const cacheKey = buildAnalysisCacheKey(piece.id, options.sourceKind);
  const entry = envelope.entries[cacheKey];
  const expectedFingerprint = computePieceContentFingerprint(piece);
  if (
    !isEntryValidForPiece(
      entry,
      piece,
      expectedFingerprint,
      expectedSourceKind,
      options.duplicateReviewChoice
    )
  ) {
    return null;
  }
  return entry.analysis;
}

/**
 * Persists a validated `CompositionAnalysis` to the separate versioned analysis cache.
 * Never modifies the `Piece` object itself.
 */
export function saveCachedCompositionAnalysis(
  analysis: CompositionAnalysis,
  storageOverride?: StorageLike | null,
  sourceKind?: PieceSourceKind
): boolean {
  const validation = validateCompositionAnalysis(analysis);
  if (!validation.valid) return false;

  const storage = getSafeAnalysisStorage(storageOverride);
  if (!storage) return false;

  const envelope = readCacheEnvelope(storage);
  const resolvedSourceKind = resolveCacheSourceKind(sourceKind);
  const cacheKey = buildAnalysisCacheKey(analysis.pieceId, sourceKind);
  envelope.entries[cacheKey] = {
    pieceId: analysis.pieceId,
    pieceFingerprint: analysis.pieceFingerprint,
    sourceKind: resolvedSourceKind,
    schemaVersion: analysis.schemaVersion,
    analyzerVersion: analysis.analyzerVersion,
    mappingVersion: analysis.mappingVersion,
    difficultyModelVersion: analysis.difficultyModelVersion,
    duplicateReviewChoice: analysis.duplicateProvenance.reviewChoice,
    updatedAt: new Date().toISOString(),
    analysis,
  };
  return writeCacheEnvelope(storage, envelope, cacheKey);
}

/**
 * Returns a valid cached analysis when `pieceId`, `sourceKind`, fingerprint, and
 * analyzer versions match, or computes a fresh deterministic analysis and caches it.
 */
export function getOrAnalyzeComposition(
  piece: Piece,
  options: AnalysisOptions & { forceRecompute?: boolean } = {},
  storageOverride?: StorageLike | null
): { analysis: CompositionAnalysis; fromCache: boolean } {
  const canUseCache = !options.forceRecompute && !options.sourceMetadata;
  if (canUseCache) {
    const cached = loadCachedCompositionAnalysis(piece, options, storageOverride);
    if (cached) {
      return { analysis: cached, fromCache: true };
    }
  }

  const analysis = analyzeComposition(piece, options);
  saveCachedCompositionAnalysis(analysis, storageOverride, options.sourceKind);
  return { analysis, fromCache: false };
}

export function clearCachedCompositionAnalysis(
  pieceId?: string,
  storageOverride?: StorageLike | null
): boolean {
  const storage = getSafeAnalysisStorage(storageOverride);
  if (!storage) return false;

  if (!pieceId) {
    try {
      storage.removeItem(COMPOSITION_ANALYSIS_KEY);
      return true;
    } catch {
      return false;
    }
  }

  const envelope = readCacheEnvelope(storage);
  const keysToDelete = Object.entries(envelope.entries)
    .filter(([key, entry]) => key === pieceId || entry?.pieceId === pieceId)
    .map(([key]) => key);
  if (keysToDelete.length === 0) return true;
  for (const key of keysToDelete) {
    delete envelope.entries[key];
  }
  return writeCacheEnvelope(storage, envelope);
}

export function listCachedAnalysisPieceIds(storageOverride?: StorageLike | null): string[] {
  const storage = getSafeAnalysisStorage(storageOverride);
  if (!storage) return [];
  const envelope = readCacheEnvelope(storage);
  const ids = new Set<string>();
  for (const [key, entry] of Object.entries(envelope.entries)) {
    ids.add(entry?.pieceId ?? key);
  }
  return Array.from(ids);
}
