import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import {
  LIBRARY_METADATA_KEY,
  MANAGED_STORAGE_KEYS,
  exportProgressJson,
  importProgressJson,
} from '../src/storage/progressStore';
import {
  LIBRARY_METADATA_SCHEMA_VERSION,
  MAX_RECENT_PIECES,
  MAX_TAGS_PER_PIECE,
  addPieceTag,
  createEmptyLibraryMetadata,
  createLibraryCollection,
  deleteLibraryCollection,
  loadLibraryMetadata,
  normalizeLibraryMetadata,
  recordRecentPiece,
  removePieceTag,
  saveLibraryMetadata,
  toggleFavoritePiece,
  togglePieceInCollection,
} from '../src/storage/libraryMetadataStore';
import {
  collectAllLibraryTags,
  detectLibraryDuplicates,
  filterAndSortLibraryPieces,
} from '../src/utils/repertoireLibraryHelpers';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

describe('Phase 3: Library Collections, Tags, Favorites, Recents & Duplicate Detection', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('registers LIBRARY_METADATA_KEY in MANAGED_STORAGE_KEYS', () => {
    assert.equal(
      (MANAGED_STORAGE_KEYS as readonly string[]).includes(LIBRARY_METADATA_KEY),
      true
    );
  });

  it('persists favorites, recents, normalized tags, and collections safely with bounds', () => {
    let meta = createEmptyLibraryMetadata();
    meta = toggleFavoritePiece(meta, 'p1');
    meta = toggleFavoritePiece(meta, 'p2');
    meta = toggleFavoritePiece(meta, 'p1'); // remove p1
    assert.deepEqual(meta.favorites, ['p2']);

    for (let i = 0; i < MAX_RECENT_PIECES + 5; i++) {
      meta = recordRecentPiece(meta, `recent-${i}`);
    }
    assert.equal(meta.recentPieceIds.length, MAX_RECENT_PIECES);
    assert.equal(meta.recentPieceIds[0], `recent-${MAX_RECENT_PIECES + 4}`);

    meta = addPieceTag(meta, 'p2', ' Warm Up ');
    meta = addPieceTag(meta, 'p2', 'warm-up'); // deduped
    for (let i = 0; i < MAX_TAGS_PER_PIECE + 3; i++) {
      meta = addPieceTag(meta, 'p2', `tag-${i}`);
    }
    assert.equal(meta.tagsByPieceId.p2.length, MAX_TAGS_PER_PIECE);
    assert.equal(meta.tagsByPieceId.p2[0], 'warm-up');

    meta = removePieceTag(meta, 'p2', 'warm-up');
    assert.equal(meta.tagsByPieceId.p2.includes('warm-up'), false);

    meta = createLibraryCollection(meta, 'Morning Routine', ['p2']);
    assert.equal(meta.collections.length, 1);
    const colId = meta.collections[0].id;
    meta = togglePieceInCollection(meta, colId, 'p3');
    assert.deepEqual(meta.collections[0].pieceIds, ['p2', 'p3']);
    meta = togglePieceInCollection(meta, colId, 'p2');
    assert.deepEqual(meta.collections[0].pieceIds, ['p3']);

    assert.equal(saveLibraryMetadata(meta), true);
    assert.deepEqual(loadLibraryMetadata(), meta);

    meta = deleteLibraryCollection(meta, colId);
    assert.equal(meta.collections.length, 0);

    // Future schema must block overwrite
    globalThis.localStorage.setItem(
      LIBRARY_METADATA_KEY,
      JSON.stringify({ schemaVersion: LIBRARY_METADATA_SCHEMA_VERSION + 5, favorites: ['x'] })
    );
    assert.equal(saveLibraryMetadata(createEmptyLibraryMetadata()), false);
    assert.equal(
      normalizeLibraryMetadata({ schemaVersion: 1, favorites: ['a', '', 'a', 42] }).favorites.length,
      1
    );
  });

  it('round-trips libraryMetadata through backup export and merge/replace import', () => {
    let meta = createEmptyLibraryMetadata();
    meta = toggleFavoritePiece(meta, BUILTIN_REPERTOIRE[0].id);
    meta = addPieceTag(meta, BUILTIN_REPERTOIRE[0].id, 'scales');
    meta = createLibraryCollection(meta, 'Daily Warmups', [BUILTIN_REPERTOIRE[0].id]);
    saveLibraryMetadata(meta);

    const backupJson = exportProgressJson();
    const parsedBackup = JSON.parse(backupJson) as { libraryMetadata?: unknown };
    assert.ok(parsedBackup.libraryMetadata);

    // Clear storage and replace-import
    globalThis.localStorage.clear();
    importProgressJson(backupJson, { mode: 'replace' });
    const restored = loadLibraryMetadata();
    assert.deepEqual(restored.favorites, [BUILTIN_REPERTOIRE[0].id]);
    assert.deepEqual(restored.tagsByPieceId[BUILTIN_REPERTOIRE[0].id], ['scales']);
    assert.equal(restored.collections[0].name, 'Daily Warmups');

    // Merge with an additional favorite & tag
    let extra = createEmptyLibraryMetadata();
    extra = toggleFavoritePiece(extra, BUILTIN_REPERTOIRE[1].id);
    extra = addPieceTag(extra, BUILTIN_REPERTOIRE[0].id, 'technique');
    saveLibraryMetadata(extra);
    importProgressJson(backupJson, { mode: 'merge' });
    const merged = loadLibraryMetadata();
    assert.ok(merged.favorites.includes(BUILTIN_REPERTOIRE[0].id));
    assert.ok(merged.favorites.includes(BUILTIN_REPERTOIRE[1].id));
    assert.ok(merged.tagsByPieceId[BUILTIN_REPERTOIRE[0].id].includes('scales'));
    assert.ok(merged.tagsByPieceId[BUILTIN_REPERTOIRE[0].id].includes('technique'));
  });

  it('filters and sorts library pieces by favorites, collection, tag, and recent order', () => {
    const pieces = BUILTIN_REPERTOIRE.slice(0, 4);
    let meta = createEmptyLibraryMetadata();
    meta = toggleFavoritePiece(meta, pieces[1].id);
    meta = toggleFavoritePiece(meta, pieces[3].id);
    meta = addPieceTag(meta, pieces[2].id, 'arpeggio');
    meta = addPieceTag(meta, pieces[3].id, 'arpeggio');
    meta = recordRecentPiece(meta, pieces[0].id);
    meta = recordRecentPiece(meta, pieces[2].id);
    meta = createLibraryCollection(meta, 'Focus', [pieces[1].id, pieces[2].id]);
    const colId = meta.collections[0].id;

    assert.deepEqual(
      collectAllLibraryTags(meta, new Set(pieces.map((p) => p.id))),
      ['arpeggio']
    );

    const favs = filterAndSortLibraryPieces(pieces, {
      category: 'all',
      query: '',
      caseSensitive: false,
      onlyFavorites: true,
      metadata: meta,
    });
    assert.deepEqual(favs.map((p) => p.id), [pieces[1].id, pieces[3].id]);

    const inCol = filterAndSortLibraryPieces(pieces, {
      category: 'all',
      query: '',
      caseSensitive: false,
      collectionId: colId,
      metadata: meta,
    });
    assert.deepEqual(inCol.map((p) => p.id), [pieces[1].id, pieces[2].id]);

    const tagged = filterAndSortLibraryPieces(pieces, {
      category: 'all',
      query: '',
      caseSensitive: false,
      tag: 'arpeggio',
      metadata: meta,
    });
    assert.deepEqual(tagged.map((p) => p.id), [pieces[2].id, pieces[3].id]);

    const recent = filterAndSortLibraryPieces(pieces, {
      category: 'all',
      query: '',
      caseSensitive: false,
      sortBy: 'recent',
      metadata: meta,
    });
    assert.equal(recent[0].id, pieces[2].id);
    assert.equal(recent[1].id, pieces[0].id);
  });

  it('detects duplicate repertoire pieces sharing identical semantic content fingerprints', () => {
    const original = BUILTIN_REPERTOIRE[0];
    const clone = { ...original, id: `${original.id}-copy` };
    const other = BUILTIN_REPERTOIRE[1];

    const dups = detectLibraryDuplicates([original, clone, other]);
    assert.equal(dups.has(original.id), true);
    assert.equal(dups.has(clone.id), true);
    assert.equal(dups.has(other.id), false);
    assert.deepEqual(dups.get(original.id)?.otherPieceIds, [clone.id]);
  });
});
