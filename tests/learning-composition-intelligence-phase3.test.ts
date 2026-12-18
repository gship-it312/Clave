import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  clearCachedCompositionAnalysis,
  getOrAnalyzeComposition,
  listCachedAnalysisPieceIds,
  loadCachedCompositionAnalysis,
  MAX_ANALYSIS_CACHE_BYTES,
  MAX_CACHED_ANALYSES,
  measureUtf8Bytes,
  saveCachedCompositionAnalysis,
  type StorageLike,
} from '../src/compositionIntelligence/storage/analysisStore.ts';
import {
  ANALYSIS_SCHEMA_VERSION,
  ANALYZER_VERSION,
  DIFFICULTY_MODEL_VERSION,
  SKILL_MAPPING_VERSION,
  analyzeComposition,
} from '../src/compositionIntelligence/index.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  COMPOSITION_ANALYSIS_KEY,
  MANAGED_STORAGE_KEYS,
  getLastStorageWriteResult,
  getStorageHealth,
} from '../src/storage/progressStore.ts';
import type { Piece } from '../src/types/music.ts';

function createMemoryStorage(options: { throwOnSet?: boolean } = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (options.throwOnSet) {
        throw new Error('QuotaExceededError');
      }
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

describe('Composition Intelligence Phase 3: Versioned Cache, Non-Gating UI & Passage Practice', () => {
  test('registers COMPOSITION_ANALYSIS_KEY as a separate managed storage key', () => {
    assert.equal(COMPOSITION_ANALYSIS_KEY, 'clave_composition_analyses_v1');
    assert.equal(
      (MANAGED_STORAGE_KEYS as readonly string[]).includes(COMPOSITION_ANALYSIS_KEY),
      true
    );
  });

  test('caches CompositionAnalysis by pieceId + fingerprint + versions without mutating Piece', () => {
    const storage = createMemoryStorage();
    const original = JSON.parse(JSON.stringify(BUILTIN_REPERTOIRE[0])) as Piece;
    deepFreeze(original);

    const first = getOrAnalyzeComposition(
      original,
      { sourceKind: 'clave-score' },
      storage
    );
    assert.equal(first.fromCache, false);
    assert.equal(listCachedAnalysisPieceIds(storage).includes(original.id), true);

    const second = getOrAnalyzeComposition(
      original,
      { sourceKind: 'clave-score' },
      storage
    );
    assert.equal(second.fromCache, true);
    assert.deepStrictEqual(
      second.analysis,
      JSON.parse(JSON.stringify(first.analysis))
    );

    // Editing notes or tempo changes pieceFingerprint -> automatic cache invalidation
    const editedPiece: Piece = {
      ...original,
      defaultTempo: original.defaultTempo + 24,
      notes: [
        ...original.notes,
        {
          id: 'extra-note',
          midi: 79,
          startBeat: original.totalBeats,
          durationBeats: 1,
          hand: 'right',
        },
      ],
      totalBeats: original.totalBeats + 1,
    };
    const third = getOrAnalyzeComposition(
      editedPiece,
      { sourceKind: 'clave-score' },
      storage
    );
    assert.equal(third.fromCache, false);
    assert.notEqual(third.analysis.pieceFingerprint, first.analysis.pieceFingerprint);
  });

  test('invalidates cached entries on analyzer/mapping/difficulty/schema version or duplicate choice mismatch', () => {
    const storage = createMemoryStorage();
    const piece = JSON.parse(JSON.stringify(BUILTIN_REPERTOIRE[1])) as Piece;

    const initial = analyzeComposition(piece, {
      sourceKind: 'midi',
      duplicateReviewChoice: 'keep-all',
    });
    assert.equal(saveCachedCompositionAnalysis(initial, storage), true);

    // Same choice -> cache hit
    const hit = loadCachedCompositionAnalysis(
      piece,
      { duplicateReviewChoice: 'keep-all' },
      storage
    );
    assert.ok(hit);
    assert.equal(hit.duplicateProvenance.reviewChoice, 'keep-all');

    // Different duplicate review choice -> cache miss
    const choiceMiss = loadCachedCompositionAnalysis(
      piece,
      { duplicateReviewChoice: 'deduped' },
      storage
    );
    assert.equal(choiceMiss, null);

    // Corrupt version fields -> cache miss
    const versionFields: Array<
      ['schemaVersion' | 'analyzerVersion' | 'mappingVersion' | 'difficultyModelVersion', unknown]
    > = [
      ['schemaVersion', ANALYSIS_SCHEMA_VERSION + 99],
      ['analyzerVersion', `${ANALYZER_VERSION}-old`],
      ['mappingVersion', `${SKILL_MAPPING_VERSION}-old`],
      ['difficultyModelVersion', `${DIFFICULTY_MODEL_VERSION}-old`],
    ];

    for (const [field, staleVal] of versionFields) {
      saveCachedCompositionAnalysis(initial, storage);
      const raw = JSON.parse(storage.getItem(COMPOSITION_ANALYSIS_KEY)!) as {
        schemaVersion: number;
        entries: Record<string, Record<string, unknown>>;
      };
      raw.entries[piece.id][field] = staleVal;
      storage.setItem(COMPOSITION_ANALYSIS_KEY, JSON.stringify(raw));

      const afterVersionBump = loadCachedCompositionAnalysis(piece, {}, storage);
      assert.equal(
        afterVersionBump,
        null,
        `Expected cache invalidation when ${field} changed`
      );
    }
  });

  test('handles corrupt JSON, quota write errors, eviction cap, and clear cleanly', () => {
    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem(COMPOSITION_ANALYSIS_KEY, '{not-valid-json');
    const piece = BUILTIN_REPERTOIRE[0];
    assert.equal(loadCachedCompositionAnalysis(piece, {}, corruptStorage), null);

    // Quota failure still returns fresh computed analysis without throwing
    const fullStorage = createMemoryStorage({ throwOnSet: true });
    const result = getOrAnalyzeComposition(piece, { sourceKind: 'clave-score' }, fullStorage);
    assert.equal(result.fromCache, false);
    assert.equal(result.analysis.pieceId, piece.id);

    // Bounded cache size (byte budget + MAX_CACHED_ANALYSES entry cap) & clear helpers
    const boundedStorage = createMemoryStorage();
    for (let i = 0; i < MAX_CACHED_ANALYSES + 5; i++) {
      const cloned: Piece = { ...piece, id: `synthetic-${i}`, notes: piece.notes.slice(0, 6) };
      getOrAnalyzeComposition(cloned, { sourceKind: 'clave-score' }, boundedStorage);
    }
    const rawBounded = boundedStorage.getItem(COMPOSITION_ANALYSIS_KEY)!;
    assert.ok(measureUtf8Bytes(rawBounded) <= MAX_ANALYSIS_CACHE_BYTES);
    assert.ok(listCachedAnalysisPieceIds(boundedStorage).length <= MAX_CACHED_ANALYSES);

    // Explicitly verify the MAX_CACHED_ANALYSES = 50 cap with compact entries (<7 KB each)
    const countCapStorage = createMemoryStorage();
    const compactSample = getOrAnalyzeComposition(
      { ...piece, id: 'compact-base', notes: piece.notes.slice(0, 1) },
      { sourceKind: 'clave-score' },
      createMemoryStorage()
    ).analysis;
    const refIds = new Set<string>();
    compactSample.dimensions.forEach((d) => d.evidenceIds.forEach((id) => refIds.add(id)));
    compactSample.skillRequirements.forEach((r) => r.evidenceIds.forEach((id) => refIds.add(id)));
    compactSample.featureEvidence = compactSample.featureEvidence
      .filter((ev) => refIds.has(ev.featureId))
      .map((ev) => ({
        ...ev,
        explanation: 'x',
      }));
    compactSample.dimensions = compactSample.dimensions.map((d) => ({
      ...d,
      explanation: 'x',
      limitations: undefined,
    }));
    compactSample.skillRequirements = compactSample.skillRequirements.map((r) => ({
      ...r,
      explanation: 'x',
    }));
    compactSample.limitations = [];
    compactSample.demandingPassages = [];
    for (let i = 0; i < MAX_CACHED_ANALYSES + 5; i++) {
      const clonePiece: Piece = { ...piece, id: `count-cap-${i}` };
      saveCachedCompositionAnalysis(
        {
          ...compactSample,
          pieceId: clonePiece.id,
        },
        countCapStorage,
        'clave-score'
      );
    }
    assert.equal(listCachedAnalysisPieceIds(countCapStorage).length, MAX_CACHED_ANALYSES);

    clearCachedCompositionAnalysis('count-cap-54', countCapStorage);
    assert.equal(listCachedAnalysisPieceIds(countCapStorage).includes('count-cap-54'), false);

    clearCachedCompositionAnalysis(undefined, countCapStorage);
    assert.equal(listCachedAnalysisPieceIds(countCapStorage).length, 0);
  });

  test('CI-10: isolates cached analyses by sourceKind for the same piece', () => {
    const storage = createMemoryStorage();
    const piece: Piece = {
      ...BUILTIN_REPERTOIRE[1],
      id: 'ci10-multi-source-piece',
      category: 'custom',
    };

    const firstMidi = getOrAnalyzeComposition(piece, { sourceKind: 'midi' }, storage);
    assert.equal(firstMidi.fromCache, false);

    // Same piece analyzed as MusicXML must NOT reuse the MIDI cache entry
    const firstXml = getOrAnalyzeComposition(piece, { sourceKind: 'musicxml' }, storage);
    assert.equal(firstXml.fromCache, false);

    // Unspecified sourceKind must NOT reuse either explicit sourceKind entry
    const firstUnspecified = getOrAnalyzeComposition(piece, {}, storage);
    assert.equal(firstUnspecified.fromCache, false);

    // Re-reading with matching sourceKind hits its own cached entry
    const secondMidi = getOrAnalyzeComposition(piece, { sourceKind: 'midi' }, storage);
    const secondXml = getOrAnalyzeComposition(piece, { sourceKind: 'musicxml' }, storage);
    assert.equal(secondMidi.fromCache, true);
    assert.equal(secondXml.fromCache, true);
    assert.equal(
      loadCachedCompositionAnalysis(piece, { sourceKind: 'clave-score' }, storage),
      null
    );
  });

  test('CI-11: measures entry size, enforces 400 KB byte budget via LRU eviction/compaction, and reports quota errors cleanly', () => {
    const storage = createMemoryStorage();
    const basePiece = BUILTIN_REPERTOIRE[1] ?? BUILTIN_REPERTOIRE[0];

    // Measure a typical imported piece cache entry
    const singleResult = getOrAnalyzeComposition(basePiece, { sourceKind: 'midi' }, storage);
    const singleJson = storage.getItem(COMPOSITION_ANALYSIS_KEY)!;
    const singleEntryBytes = measureUtf8Bytes(singleJson);
    assert.ok(singleEntryBytes > 1000 && singleEntryBytes < MAX_ANALYSIS_CACHE_BYTES);
    assert.equal(singleResult.analysis.pieceId, basePiece.id);

    // Clear storagehealth failure flag when quota fails & recovers cleanly
    const fullStorage = createMemoryStorage({ throwOnSet: true });
    const quotaResult = getOrAnalyzeComposition(basePiece, { sourceKind: 'midi' }, fullStorage);
    assert.equal(quotaResult.fromCache, false);
    assert.equal(quotaResult.analysis.pieceId, basePiece.id);
    assert.equal(getLastStorageWriteResult()?.key, COMPOSITION_ANALYSIS_KEY);
    assert.equal(getLastStorageWriteResult()?.ok, false);
    assert.equal(getStorageHealth().state, 'write-failed');

    // Recover health cleanly on successful write
    assert.equal(saveCachedCompositionAnalysis(singleResult.analysis, storage, 'midi'), true);
    assert.equal(getLastStorageWriteResult()?.ok, true);

    // Seed many oversized cached entries so total exceeds 400 KB; LRU eviction must enforce <= MAX_ANALYSIS_CACHE_BYTES
    const budgetStorage = createMemoryStorage();
    const largeFiller = 'Measured feature '.repeat(1200); // ~20 KB per entry
    for (let i = 0; i < 30; i++) {
      const cloned: Piece = { ...basePiece, id: `budget-piece-${i}` };
      const analysis = analyzeComposition(cloned, { sourceKind: 'midi' });
      analysis.featureEvidence = analysis.featureEvidence.map((ev, idx) =>
        idx === 0 ? { ...ev, explanation: `${largeFiller}-${i}` } : ev
      );
      const saved = saveCachedCompositionAnalysis(analysis, budgetStorage, 'midi');
      assert.equal(saved, true);
      const rawEnvelope = budgetStorage.getItem(COMPOSITION_ANALYSIS_KEY)!;
      assert.ok(
        measureUtf8Bytes(rawEnvelope) <= MAX_ANALYSIS_CACHE_BYTES,
        `Cache size ${measureUtf8Bytes(rawEnvelope)} exceeded ${MAX_ANALYSIS_CACHE_BYTES} bytes`
      );
    }

    // Oldest entries must have been evicted while newest entry stays cached
    assert.equal(
      loadCachedCompositionAnalysis(
        { ...basePiece, id: 'budget-piece-0' },
        { sourceKind: 'midi' },
        budgetStorage
      ),
      null
    );
    assert.ok(
      loadCachedCompositionAnalysis(
        { ...basePiece, id: 'budget-piece-29' },
        { sourceKind: 'midi' },
        budgetStorage
      )
    );

    // Single entry exceeding budget on its own compacts evidence explanations to fit
    const singleHugeStorage = createMemoryStorage();
    const hugePiece: Piece = { ...basePiece, id: 'huge-single-piece' };
    const hugeAnalysis = analyzeComposition(hugePiece, { sourceKind: 'midi' });
    hugeAnalysis.featureEvidence = hugeAnalysis.featureEvidence.map((ev, idx) => ({
      ...ev,
      explanation: `${'Detailed evidence explanation '.repeat(500)} #${idx}`,
    }));
    assert.ok(
      measureUtf8Bytes(JSON.stringify(hugeAnalysis)) > MAX_ANALYSIS_CACHE_BYTES,
      'Fixture must exceed 400 KB before compaction'
    );
    const savedCompacted = saveCachedCompositionAnalysis(hugeAnalysis, singleHugeStorage, 'midi');
    assert.equal(savedCompacted, true);
    const compactedJson = singleHugeStorage.getItem(COMPOSITION_ANALYSIS_KEY)!;
    assert.ok(measureUtf8Bytes(compactedJson) <= MAX_ANALYSIS_CACHE_BYTES);
    assert.ok(loadCachedCompositionAnalysis(hugePiece, { sourceKind: 'midi' }, singleHugeStorage));
  });

  test('enforces non-gating UX copy and module boundary guarantees across Phase 3 UI & store', () => {
    const analysisStoreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/storage/analysisStore.ts'),
      'utf8'
    );
    assert.equal(/\b(window|document)\./.test(analysisStoreSrc), false);
    assert.equal(/from\s+['"]react['"]/.test(analysisStoreSrc), false);

    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CompositionAnalysisPanel.tsx'),
      'utf8'
    );
    assert.equal(/not ready|must complete|\blocked\b/i.test(panelSrc), false);
    assert.ok(panelSrc.includes('Try piece now'));
    assert.ok(panelSrc.includes('Practice mm.'));
    assert.ok(panelSrc.includes('Skills this piece draws on'));

    const librarySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/RepertoireLibrary.tsx'),
      'utf8'
    );
    assert.ok(librarySrc.includes('onSelectPiece(piece)'));
    assert.ok(librarySrc.includes('Save & Practice'));
    assert.ok(librarySrc.includes('Analyze difficulty & skills'));

    const workspaceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PracticeWorkspace.tsx'),
      'utf8'
    );
    assert.ok(workspaceSrc.includes('useState<boolean>(false)'));
    assert.ok(workspaceSrc.includes('activateMeasureLoop'));
    assert.ok(workspaceSrc.includes('Analyze difficulty & skills'));
  });
});
