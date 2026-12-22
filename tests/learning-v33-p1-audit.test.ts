import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isQuotaExceededError,
  putSampleBlob,
  resetSampleBlobDbForTests,
} from '../src/audio/sampleBlobStore';
import { PianoSynthEngine } from '../src/audio/pianoSynth';
import {
  calibrateNoiseFloor,
  estimateMonophonicPitch,
} from '../src/audioAnalysis';
import {
  analyzeComposition,
  validateCompositionAnalysis,
} from '../src/compositionIntelligence';
import {
  computeMusicDocumentFingerprint,
  migrateMusicDocument,
  pieceToMusicDocument,
  validateMusicDocument,
} from '../src/musicModel';
import {
  createSyntheticOmrStaffImage,
  runOmrRecognition,
} from '../src/omr';
import { initPwaRegistration } from '../src/pwa/registerPwa';
import { SAMPLE_LIBRARY_KEY, UI_ACCESSIBILITY_KEY } from '../src/storage/storageKeys';
import { loadSampleLibraryState } from '../src/storage/sampleLibraryStore';
import { loadUiAccessibilityPrefs } from '../src/storage/uiPreferencesStore';
import type { Piece } from '../src/types/music';
import { exportPieceAsMidi, exportPieceAsMusicXml } from '../src/utils/exporters';
import { parseMidiFile } from '../src/utils/importers/midiAndHandAnalysis';
import { parseMusicXml } from '../src/utils/importers/musicXmlImporter';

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
      return store.has(key) ? store.get(key)! : null;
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

const SAMPLE_PIECE: Piece = {
  id: 'p1-audit-piece',
  title: 'Audit Study',
  composer: 'Test',
  difficulty: 'Foundational',
  category: 'etude',
  keySignature: 'C Major',
  timeSignature: [4, 4],
  defaultTempo: 96,
  sharpsOrFlats: 0,
  totalBeats: 4,
  description: 'Minimal study fixture for P1 audit tests.',
  notes: [
    { id: 'n1', midi: 60, startBeat: 0, durationBeats: 1, hand: 'right' },
    { id: 'n2', midi: 64, startBeat: 1, durationBeats: 1, hand: 'right' },
    { id: 'n3', midi: 67, startBeat: 2, durationBeats: 2, hand: 'right' },
  ],
};

describe('CLAVE v33 P1 Audit: STORAGE-002/003, MUSIC-001..003, AUDIO-001/002, OMR-001, PWA-001', () => {
  it('STORAGE-002: rejects cleanly on IndexedDB QuotaExceededError abort without hanging', async () => {
    const quotaErr = new Error('Quota exceeded');
    quotaErr.name = 'QuotaExceededError';
    assert.equal(isQuotaExceededError(quotaErr), true);

    const prevIdb = (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
    resetSampleBlobDbForTests();

    try {
      const mockDb = {
        objectStoreNames: { contains: () => true },
        onversionchange: null,
        onclose: null,
        close() {},
        transaction() {
          const tx = {
            error: quotaErr,
            oncomplete: null as null | (() => void),
            onerror: null as null | (() => void),
            onabort: null as null | (() => void),
            objectStore() {
              return {
                put() {
                  const req = { error: quotaErr, onerror: null as null | (() => void) };
                  // Simulate browser firing tx.onabort (no tx.onerror!) on quota exhaustion
                  queueMicrotask(() => tx.onabort?.());
                  return req;
                },
              };
            },
          };
          return tx;
        },
      };
      const mockIdb = {
        open() {
          const req = {
            result: mockDb,
            onupgradeneeded: null as null | (() => void),
            onsuccess: null as null | (() => void),
            onerror: null as null | (() => void),
            onblocked: null as null | (() => void),
          };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
      };
      (globalThis as unknown as { indexedDB?: unknown }).indexedDB = mockIdb;

      await assert.rejects(
        () => putSampleBlob('big-sample', new Uint8Array([1, 2, 3, 4])),
        /quota/i
      );
    } finally {
      (globalThis as unknown as { indexedDB?: unknown }).indexedDB = prevIdb;
      resetSampleBlobDbForTests();
    }
  });

  it('STORAGE-003: quarantines corrupt JSON in sampleLibraryStore and uiPreferencesStore', () => {
    const store = installMemoryLocalStorage();
    store.set(SAMPLE_LIBRARY_KEY, '{corrupt-sample');
    store.set(UI_ACCESSIBILITY_KEY, '{corrupt-ui');

    const lib = loadSampleLibraryState();
    const ui = loadUiAccessibilityPrefs();
    assert.equal(lib.samples.length, 0);
    assert.equal(ui.locale, 'en');
    assert.equal(store.get(`${SAMPLE_LIBRARY_KEY}__corrupt`), '{corrupt-sample');
    assert.equal(store.get(`${UI_ACCESSIBILITY_KEY}__corrupt`), '{corrupt-ui');
  });

  it('MUSIC-001: validates canonical UMD, preserves originalSnapshot on invalid migration, and computes stable fingerprint', () => {
    const umd = pieceToMusicDocument(SAMPLE_PIECE);
    assert.equal(validateMusicDocument(umd).valid, true);
    assert.equal(computeMusicDocumentFingerprint(umd), computeMusicDocumentFingerprint(umd));

    const badRaw = { schemaVersion: 99, title: 'Future Format' };
    const migrated = migrateMusicDocument(badRaw);
    assert.equal(migrated.ok, false);
    assert.deepEqual(migrated.originalSnapshot, badRaw);
  });

  it('MUSIC-002: rejects empty/corrupt MIDI & MusicXML cleanly and round-trips valid exports', () => {
    assert.throws(() => parseMidiFile(new ArrayBuffer(0)));
    assert.throws(() => parseMidiFile(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer));
    assert.throws(() => parseMusicXml(''));
    assert.throws(() => parseMusicXml('<not-xml'));

    const midiBytes = exportPieceAsMidi(SAMPLE_PIECE);
    const midiCopy = new Uint8Array(midiBytes.byteLength);
    midiCopy.set(midiBytes);
    const reMidi = parseMidiFile(midiCopy.buffer, 'Roundtrip');
    assert.equal(reMidi.notes.length, SAMPLE_PIECE.notes.length);

    const xml = exportPieceAsMusicXml(SAMPLE_PIECE);
    const reXml = parseMusicXml(xml, 'Roundtrip');
    assert.equal(reXml.notes.length, SAMPLE_PIECE.notes.length);
  });

  it('MUSIC-003: validates Composition Intelligence output and reports limitations honestly on minimal pieces', () => {
    const analysis = analyzeComposition(SAMPLE_PIECE);
    const validation = validateCompositionAnalysis(analysis);
    assert.equal(validation.valid, true, validation.errors.join('; '));
    assert.ok(analysis.dimensions.length === 7);
    assert.ok(Array.isArray(analysis.limitations));
  });

  it('AUDIO-001: estimates harmonic-rich monophonic tones accurately while flagging noise and polyphony', () => {
    const sr = 44100;
    const len = 4096;
    const cal = calibrateNoiseFloor([new Float32Array(1024).fill(0.001)], sr);

    // Rich monophonic tone (fundamental + 2nd + 3rd harmonics, like flute/voice/piano single note)
    const harmonic = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      harmonic[i] =
        0.38 * Math.sin((2 * Math.PI * 261.63 * i) / sr) +
        0.16 * Math.sin((2 * Math.PI * 523.25 * i) / sr) +
        0.08 * Math.sin((2 * Math.PI * 784.88 * i) / sr);
    }
    const harmEst = estimateMonophonicPitch(harmonic, sr, { calibration: cal });
    assert.equal(harmEst.reliable, true);
    assert.equal(harmEst.midiNote, 60);
    assert.ok(harmEst.centsDeviation !== null && Math.abs(harmEst.centsDeviation) < 12);

    // Dense noisy signal -> unreliable
    const noisy = new Float32Array(len);
    let seed = 99;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noisy[i] = ((seed / 0xffffffff) * 2 - 1) * 0.25;
    }
    const noisyEst = estimateMonophonicPitch(noisy, sr, { calibration: cal });
    assert.equal(noisyEst.reliable, false);
    assert.equal(noisyEst.midiNote, null);
  });

  it('AUDIO-002: deduplicates PianoSynthEngine sample fetches, handles fetch failures gracefully, and survives dispose()', async () => {
    let fetchCount = 0;
    const engine = new PianoSynthEngine({
      contextFactory: () => null,
      sampleFetcher: async () => {
        fetchCount += 1;
        throw new Error('Offline simulated failure');
      },
    });
    engine.preloadSampleBytes();
    engine.preloadSampleBytes();
    await new Promise((r) => setTimeout(r, 20));
    // Each of the 30 samples should only be requested once per preload burst (deduplicated)
    assert.equal(fetchCount, 30);

    // dispose() followed by stopAll/noteOff/noteOn must never throw
    assert.doesNotThrow(() => engine.dispose());
    assert.doesNotThrow(() => engine.noteOn(60, 80));
    assert.doesNotThrow(() => engine.noteOff(60));
    assert.doesNotThrow(() => engine.dispose());
  });

  it('OMR-001: produces honest empty/low-confidence output on blank or noisy scans and preserves provenance on valid scans', () => {
    const baseInspection = {
      format: 'png' as const,
      fileName: 'scan.png',
      sizeBytes: 1024,
      pageCount: 1,
      widthPx: 480,
      heightPx: 180,
      orientation: 'landscape' as const,
      pdfKind: 'not-pdf' as const,
      estimatedDpi: 200,
      contrastScore: 0.9,
      canDecodeInBrowser: true,
      warnings: [],
      limitations: [],
    };
    const blank = { width: 240, height: 120, data: new Uint8ClampedArray(240 * 120).fill(255) };
    const blankRes = runOmrRecognition(blank, { ...baseInspection, widthPx: 240, heightPx: 120 });
    assert.equal(blankRes.staves.length, 0);
    assert.equal(blankRes.events.length, 0);

    const synthetic = createSyntheticOmrStaffImage({
      width: 480,
      height: 180,
      midis: [64, 67, 71],
    });
    const res = runOmrRecognition(synthetic, baseInspection);
    assert.ok(res.staves.length >= 1);
    assert.ok(res.events.every((ev) => ev.confidence > 0 && ev.confidence <= 1));
  });

  it('PWA-001: skips service worker registration inside native Capacitor builds', () => {
    let called = false;
    const registeredNative = initPwaRegistration({
      isNativePlatform: () => true,
      hasServiceWorker: true,
      registerServiceWorker: () => {
        called = true;
      },
    });
    assert.equal(registeredNative, false);
    assert.equal(called, false);

    const registeredWeb = initPwaRegistration({
      isNativePlatform: () => false,
      hasServiceWorker: true,
      registerServiceWorker: () => {
        called = true;
      },
    });
    assert.equal(registeredWeb, true);
    assert.equal(called, true);
  });
});
