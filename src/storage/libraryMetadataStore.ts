import { LIBRARY_METADATA_KEY, isRecord } from './storageKeys';
import { getSafeStorage, reportBlockedWrite, reportWriteResult } from './storageHealth';

export const LIBRARY_METADATA_SCHEMA_VERSION = 1;
export const MAX_RECENT_PIECES = 30;
export const MAX_LIBRARY_COLLECTIONS = 40;
export const MAX_TAGS_PER_PIECE = 8;
export const MAX_TAG_LENGTH = 28;
export const MAX_COLLECTION_NAME_LENGTH = 48;

export interface LibraryCollection {
  id: string;
  name: string;
  pieceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LibraryMetadata {
  schemaVersion: number;
  favorites: string[];
  recentPieceIds: string[];
  tagsByPieceId: Record<string, string[]>;
  collections: LibraryCollection[];
}

export function createEmptyLibraryMetadata(): LibraryMetadata {
  return {
    schemaVersion: LIBRARY_METADATA_SCHEMA_VERSION,
    favorites: [],
    recentPieceIds: [],
    tagsByPieceId: {},
    collections: [],
  };
}

export function normalizeTag(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '-').slice(0, MAX_TAG_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
}

function normalizeUniqueIds(raw: unknown, maxItems?: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (maxItems !== undefined && out.length >= maxItems) break;
  }
  return out;
}

function normalizeCollection(raw: unknown): LibraryCollection | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof raw.createdAt === 'string' && Number.isFinite(Date.parse(raw.createdAt))
      ? raw.createdAt
      : nowIso;
  const updatedAt =
    typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt))
      ? raw.updatedAt
      : createdAt;
  return {
    id: raw.id.trim(),
    name: raw.name.trim().slice(0, MAX_COLLECTION_NAME_LENGTH),
    pieceIds: normalizeUniqueIds(raw.pieceIds),
    createdAt,
    updatedAt,
  };
}

export function normalizeLibraryMetadata(raw: unknown): LibraryMetadata {
  if (!isRecord(raw)) return createEmptyLibraryMetadata();

  const favorites = normalizeUniqueIds(raw.favorites);
  const recentPieceIds = normalizeUniqueIds(raw.recentPieceIds, MAX_RECENT_PIECES);

  const tagsByPieceId: Record<string, string[]> = {};
  if (isRecord(raw.tagsByPieceId)) {
    for (const [pieceId, rawTags] of Object.entries(raw.tagsByPieceId)) {
      const cleanId = pieceId.trim();
      if (!cleanId || !Array.isArray(rawTags)) continue;
      const seen = new Set<string>();
      const tags: string[] = [];
      for (const t of rawTags) {
        if (typeof t !== 'string') continue;
        const norm = normalizeTag(t);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        tags.push(norm);
        if (tags.length >= MAX_TAGS_PER_PIECE) break;
      }
      if (tags.length > 0) {
        tagsByPieceId[cleanId] = tags;
      }
    }
  }

  const collections: LibraryCollection[] = [];
  const seenColIds = new Set<string>();
  if (Array.isArray(raw.collections)) {
    for (const entry of raw.collections) {
      const col = normalizeCollection(entry);
      if (!col || seenColIds.has(col.id)) continue;
      seenColIds.add(col.id);
      collections.push(col);
      if (collections.length >= MAX_LIBRARY_COLLECTIONS) break;
    }
  }

  return {
    schemaVersion: LIBRARY_METADATA_SCHEMA_VERSION,
    favorites,
    recentPieceIds,
    tagsByPieceId,
    collections,
  };
}

export function mergeLibraryMetadata(
  existing: LibraryMetadata,
  incoming: LibraryMetadata
): LibraryMetadata {
  const favorites = normalizeUniqueIds([...incoming.favorites, ...existing.favorites]);
  const recentPieceIds = normalizeUniqueIds(
    [...incoming.recentPieceIds, ...existing.recentPieceIds],
    MAX_RECENT_PIECES
  );

  const tagsByPieceId: Record<string, string[]> = {};
  const allPieceIds = new Set([
    ...Object.keys(existing.tagsByPieceId),
    ...Object.keys(incoming.tagsByPieceId),
  ]);
  for (const pieceId of allPieceIds) {
    const combined = normalizeUniqueIds(
      [...(incoming.tagsByPieceId[pieceId] ?? []), ...(existing.tagsByPieceId[pieceId] ?? [])],
      MAX_TAGS_PER_PIECE
    );
    if (combined.length > 0) {
      tagsByPieceId[pieceId] = combined;
    }
  }

  const byColId = new Map<string, LibraryCollection>();
  for (const col of existing.collections) {
    byColId.set(col.id, col);
  }
  for (const col of incoming.collections) {
    const prev = byColId.get(col.id);
    if (!prev) {
      byColId.set(col.id, col);
    } else {
      const useIncomingMeta = Date.parse(col.updatedAt) >= Date.parse(prev.updatedAt);
      byColId.set(col.id, {
        id: col.id,
        name: useIncomingMeta ? col.name : prev.name,
        pieceIds: normalizeUniqueIds([...col.pieceIds, ...prev.pieceIds]),
        createdAt:
          Date.parse(prev.createdAt) <= Date.parse(col.createdAt) ? prev.createdAt : col.createdAt,
        updatedAt: useIncomingMeta ? col.updatedAt : prev.updatedAt,
      });
    }
  }

  return {
    schemaVersion: LIBRARY_METADATA_SCHEMA_VERSION,
    favorites,
    recentPieceIds,
    tagsByPieceId,
    collections: Array.from(byColId.values()).slice(0, MAX_LIBRARY_COLLECTIONS),
  };
}

export function readLibraryMetadataWithSafety(storage: Storage | null): {
  metadata: LibraryMetadata;
  safeToModify: boolean;
} {
  if (!storage) return { metadata: createEmptyLibraryMetadata(), safeToModify: true };
  let raw: string | null;
  try {
    raw = storage.getItem(LIBRARY_METADATA_KEY);
  } catch {
    return { metadata: createEmptyLibraryMetadata(), safeToModify: false };
  }
  if (!raw) return { metadata: createEmptyLibraryMetadata(), safeToModify: true };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return { metadata: createEmptyLibraryMetadata(), safeToModify: true };
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > LIBRARY_METADATA_SCHEMA_VERSION
    ) {
      return { metadata: createEmptyLibraryMetadata(), safeToModify: false };
    }
    return { metadata: normalizeLibraryMetadata(parsed), safeToModify: true };
  } catch {
    return { metadata: createEmptyLibraryMetadata(), safeToModify: true };
  }
}

export function loadLibraryMetadata(): LibraryMetadata {
  return readLibraryMetadataWithSafety(getSafeStorage()).metadata;
}

export function saveLibraryMetadata(metadata: LibraryMetadata): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  const safety = readLibraryMetadataWithSafety(storage);
  if (!safety.safeToModify) {
    reportBlockedWrite(LIBRARY_METADATA_KEY, 'future-schema');
    return false;
  }
  try {
    const normalized = normalizeLibraryMetadata(metadata);
    storage.setItem(LIBRARY_METADATA_KEY, JSON.stringify(normalized));
    reportWriteResult(LIBRARY_METADATA_KEY, true);
    return true;
  } catch (err) {
    reportWriteResult(LIBRARY_METADATA_KEY, false, err instanceof Error ? err.message : String(err));
    return false;
  }
}

export function toggleFavoritePiece(metadata: LibraryMetadata, pieceId: string): LibraryMetadata {
  const cleanId = pieceId.trim();
  if (!cleanId) return metadata;
  const exists = metadata.favorites.includes(cleanId);
  return {
    ...metadata,
    favorites: exists
      ? metadata.favorites.filter((id) => id !== cleanId)
      : [cleanId, ...metadata.favorites],
  };
}

export function recordRecentPiece(metadata: LibraryMetadata, pieceId: string): LibraryMetadata {
  const cleanId = pieceId.trim();
  if (!cleanId) return metadata;
  const next = [cleanId, ...metadata.recentPieceIds.filter((id) => id !== cleanId)].slice(
    0,
    MAX_RECENT_PIECES
  );
  return {
    ...metadata,
    recentPieceIds: next,
  };
}

export function addPieceTag(
  metadata: LibraryMetadata,
  pieceId: string,
  rawTag: string
): LibraryMetadata {
  const cleanId = pieceId.trim();
  const tag = normalizeTag(rawTag);
  if (!cleanId || !tag) return metadata;
  const existing = metadata.tagsByPieceId[cleanId] ?? [];
  if (existing.includes(tag) || existing.length >= MAX_TAGS_PER_PIECE) return metadata;
  return {
    ...metadata,
    tagsByPieceId: {
      ...metadata.tagsByPieceId,
      [cleanId]: [...existing, tag],
    },
  };
}

export function removePieceTag(
  metadata: LibraryMetadata,
  pieceId: string,
  rawTag: string
): LibraryMetadata {
  const cleanId = pieceId.trim();
  const tag = normalizeTag(rawTag);
  if (!cleanId || !tag) return metadata;
  const existing = metadata.tagsByPieceId[cleanId];
  if (!existing) return metadata;
  const next = existing.filter((t) => t !== tag);
  const nextMap = { ...metadata.tagsByPieceId };
  if (next.length > 0) {
    nextMap[cleanId] = next;
  } else {
    delete nextMap[cleanId];
  }
  return {
    ...metadata,
    tagsByPieceId: nextMap,
  };
}

export function createLibraryCollection(
  metadata: LibraryMetadata,
  name: string,
  initialPieceIds: readonly string[] = []
): LibraryMetadata {
  const cleanName = name.trim().slice(0, MAX_COLLECTION_NAME_LENGTH);
  if (!cleanName || metadata.collections.length >= MAX_LIBRARY_COLLECTIONS) return metadata;
  const nowIso = new Date().toISOString();
  const collection: LibraryCollection = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    pieceIds: normalizeUniqueIds([...initialPieceIds]),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    ...metadata,
    collections: [...metadata.collections, collection],
  };
}

export function deleteLibraryCollection(
  metadata: LibraryMetadata,
  collectionId: string
): LibraryMetadata {
  return {
    ...metadata,
    collections: metadata.collections.filter((c) => c.id !== collectionId),
  };
}

export function togglePieceInCollection(
  metadata: LibraryMetadata,
  collectionId: string,
  pieceId: string
): LibraryMetadata {
  const cleanId = pieceId.trim();
  if (!cleanId) return metadata;
  const nowIso = new Date().toISOString();
  return {
    ...metadata,
    collections: metadata.collections.map((c) => {
      if (c.id !== collectionId) return c;
      const has = c.pieceIds.includes(cleanId);
      return {
        ...c,
        pieceIds: has ? c.pieceIds.filter((id) => id !== cleanId) : [...c.pieceIds, cleanId],
        updatedAt: nowIso,
      };
    }),
  };
}
