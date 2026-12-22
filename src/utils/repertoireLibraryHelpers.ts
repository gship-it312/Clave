import { Piece, PieceCategory, PracticeSessionRecord } from '../types/music';
import { computePieceContentFingerprint } from '../compositionIntelligence/normalize/pieceFingerprint';
import type { DuplicateReviewChoice } from '../compositionIntelligence/types';
import type { LibraryMetadata } from '../storage/libraryMetadataStore';
import { matchesSearchFields } from './musicTheory';
import type { ImportFormat } from './scoreImporters';

export const REPERTOIRE_CATEGORIES: Array<{ id: 'all' | PieceCategory; label: string }> = [
  { id: 'all', label: 'All Studies' },
  { id: 'scale', label: 'Scales' },
  { id: 'etude', label: 'Etudes' },
  { id: 'composition', label: 'Compositions' },
  { id: 'custom', label: 'Community & Custom' },
];

export const IMPORT_FORMAT_LABELS: Record<Exclude<ImportFormat, 'midi'>, string> = {
  auto: 'Auto-Detect',
  csv: 'CSV / TSV Beat Sheet',
  abc: 'ABC Notation',
  musicxml: 'MusicXML',
  json: 'Clave JSON',
  sequence: 'Note Sequence',
};

export interface PieceBestStats {
  bestAccuracy: number;
  count: number;
}

export function toSafeFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'clave-sheet'
  );
}

export function computeBestStatsByPiece(
  sessions: readonly PracticeSessionRecord[]
): Map<string, PieceBestStats> {
  const map = new Map<string, PieceBestStats>();
  for (const s of sessions) {
    const prev = map.get(s.pieceId);
    if (!prev) {
      map.set(s.pieceId, { bestAccuracy: s.accuracyPct, count: 1 });
    } else {
      map.set(s.pieceId, {
        bestAccuracy: Math.max(prev.bestAccuracy, s.accuracyPct),
        count: prev.count + 1,
      });
    }
  }
  return map;
}

export function filterRepertoirePieces(
  pieces: readonly Piece[],
  filter: 'all' | PieceCategory,
  query: string,
  caseSensitive: boolean
): Piece[] {
  return pieces.filter((p) => {
    if (filter !== 'all' && p.category !== filter) return false;
    return matchesSearchFields([p.title, p.composer, p.keySignature], query, caseSensitive);
  });
}

export function patchImportedBinaryPieceMetadata(
  piece: Piece,
  customTitle: string,
  customComposer: string,
  customTempo: string
): Piece {
  const tempoVal = parseInt(customTempo, 10);
  return {
    ...piece,
    title: customTitle.trim() || piece.title,
    composer: customComposer.trim() || piece.composer,
    defaultTempo:
      Number.isFinite(tempoVal) && tempoVal >= 36 && tempoVal <= 220
        ? tempoVal
        : piece.defaultTempo,
  };
}

export function resolveDuplicateReviewChoice(
  hasBinaryPiece: boolean,
  duplicateChoiceHandled: 'kept' | 'deduped' | null
): DuplicateReviewChoice | undefined {
  if (!hasBinaryPiece) return undefined;
  if (duplicateChoiceHandled === 'kept') return 'keep-all';
  if (duplicateChoiceHandled === 'deduped') return 'deduped';
  return 'unreviewed';
}

export function formatHandAssignmentSources(sources: readonly string[]): string {
  return sources
    .map((s) =>
      s === 'track-label'
        ? 'Track Label'
        : s === 'track-average'
          ? 'Register Average'
          : s === 'pitch-fallback'
            ? 'Provisional Pitch-60 Fallback'
            : s === 'user-override'
              ? 'User Confirmed'
              : s
    )
    .join(', ');
}

export type LibrarySortMode = 'default' | 'recent' | 'title' | 'difficulty';

const DIFFICULTY_RANK: Readonly<Record<Piece['difficulty'], number>> = {
  Foundational: 1,
  Intermediate: 2,
  Advanced: 3,
};

export interface LibraryFilterOptions {
  category: 'all' | PieceCategory;
  query: string;
  caseSensitive: boolean;
  onlyFavorites?: boolean;
  collectionId?: string | null;
  tag?: string | null;
  sortBy?: LibrarySortMode;
  metadata?: LibraryMetadata;
}

export function filterAndSortLibraryPieces(
  pieces: readonly Piece[],
  options: LibraryFilterOptions
): Piece[] {
  const {
    category,
    query,
    caseSensitive,
    onlyFavorites = false,
    collectionId = null,
    tag = null,
    sortBy = 'default',
    metadata,
  } = options;

  const favoriteSet = new Set(metadata?.favorites ?? []);
  const activeCollection =
    collectionId && metadata
      ? metadata.collections.find((c) => c.id === collectionId) ?? null
      : null;
  const collectionSet = activeCollection ? new Set(activeCollection.pieceIds) : null;

  const filtered = pieces.filter((p) => {
    if (category !== 'all' && p.category !== category) return false;
    if (onlyFavorites && !favoriteSet.has(p.id)) return false;
    if (collectionSet && !collectionSet.has(p.id)) return false;
    if (tag) {
      const pieceTags = metadata?.tagsByPieceId[p.id] ?? [];
      if (!pieceTags.includes(tag)) return false;
    }
    const pieceTags = metadata?.tagsByPieceId[p.id] ?? [];
    return matchesSearchFields(
      [p.title, p.composer, p.keySignature, ...pieceTags],
      query,
      caseSensitive
    );
  });

  if (sortBy === 'title') {
    return [...filtered].sort((a, b) => a.title.localeCompare(b.title));
  }
  if (sortBy === 'difficulty') {
    return [...filtered].sort(
      (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty] || a.title.localeCompare(b.title)
    );
  }
  if (sortBy === 'recent') {
    const recentOrder = new Map<string, number>();
    (metadata?.recentPieceIds ?? []).forEach((id, idx) => recentOrder.set(id, idx));
    return [...filtered].sort((a, b) => {
      const ra = recentOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = recentOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return 0;
    });
  }

  return filtered;
}

export function collectAllLibraryTags(
  metadata: LibraryMetadata,
  validPieceIds?: ReadonlySet<string>
): string[] {
  const seen = new Set<string>();
  for (const [pieceId, tags] of Object.entries(metadata.tagsByPieceId)) {
    if (validPieceIds && !validPieceIds.has(pieceId)) continue;
    for (const t of tags) {
      seen.add(t);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export interface LibraryDuplicateInfo {
  fingerprint: string;
  otherPieceIds: string[];
  otherTitles: string[];
}

/**
 * Groups library pieces sharing an identical semantic content fingerprint
 * without deleting or modifying any piece.
 */
export function detectLibraryDuplicates(
  pieces: readonly Piece[]
): Map<string, LibraryDuplicateInfo> {
  const byFp = new Map<string, Piece[]>();
  for (const piece of pieces) {
    const fp = computePieceContentFingerprint(piece);
    const list = byFp.get(fp) ?? [];
    list.push(piece);
    byFp.set(fp, list);
  }

  const duplicates = new Map<string, LibraryDuplicateInfo>();
  for (const [fingerprint, group] of byFp.entries()) {
    if (group.length < 2) continue;
    for (const piece of group) {
      const others = group.filter((other) => other.id !== piece.id);
      duplicates.set(piece.id, {
        fingerprint,
        otherPieceIds: others.map((o) => o.id),
        otherTitles: others.map((o) => o.title),
      });
    }
  }
  return duplicates;
}

