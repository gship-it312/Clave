import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_UNREHEARSED_REPERTOIRE_POOL,
  selectUnrehearsedSightReadingExcerpt,
} from '../src/data/unrehearsedSightReadingPool.ts';
import { sightReadingExerciseGenerator } from '../src/learning/exercise/generators/sightReadingExerciseGenerator.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { evaluateSightReadingPerformance } from '../src/learning/exercise/exerciseEvaluator.ts';
import {
  MANAGED_STORAGE_KEYS,
  REPERTOIRE_EXPOSURE_KEY,
  exportProgressJson,
  getSeenStimulusIdsFromExposure,
  importProgressJson,
  loadRepertoireExposure,
  recordRepertoireExposure,
} from '../src/storage/progressStore.ts';
import type { NoteAttempt, Piece } from '../src/types/music.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

let mockStorage: MockStorage;

beforeEach(() => {
  mockStorage = new MockStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

function makeCleanAttempts(
  notes: readonly { id: string; midi: number; startBeat: number }[],
  tempoBpm = 72
): NoteAttempt[] {
  const msPerBeat = 60_000 / tempoBpm;
  return notes.map((n) => ({
    noteId: n.id,
    expectedMidi: n.midi,
    playedMidi: n.midi,
    timingOffsetMs: Math.round(n.startBeat * msPerBeat * 0.01),
    judgment: 'perfect',
    timestamp: 1_700_000_000_000 + Math.round(n.startBeat * msPerBeat),
  }));
}

describe('Phase 20 WP-20D: Sight-Reading Pool Expansion, Exposure Persistence & Transfer Integrity', () => {
  it('expands curated unfamiliar repertoire across keys and meters and validates every excerpt', () => {
    assert.ok(
      CURATED_UNREHEARSED_REPERTOIRE_POOL.length >= 16,
      `Expected >= 16 curated excerpts, got ${CURATED_UNREHEARSED_REPERTOIRE_POOL.length}`
    );

    const keys = new Set(CURATED_UNREHEARSED_REPERTOIRE_POOL.map((e) => e.keyId));
    const meters = new Set(CURATED_UNREHEARSED_REPERTOIRE_POOL.map((e) => e.timeSignature.join('/')));

    assert.ok(keys.has('c-major'));
    assert.ok(keys.has('g-major'));
    assert.ok(keys.has('f-major'));
    assert.ok(keys.has('d-major'));
    assert.ok(keys.has('a-minor'));
    assert.ok(meters.has('2/4'));
    assert.ok(meters.has('3/4'));
    assert.ok(meters.has('4/4'));

    // Every single curated excerpt must generate & pass exercise validation cleanly
    const ids = CURATED_UNREHEARSED_REPERTOIRE_POOL.map((e) => e.stimulusId);
    for (let i = 0; i < CURATED_UNREHEARSED_REPERTOIRE_POOL.length; i++) {
      const target = CURATED_UNREHEARSED_REPERTOIRE_POOL[i];
      const seenOthers = ids.filter((id) => id !== target.stimulusId);
      const cfg = createDefaultGeneratorConfig({
        skillId: 'sight-reading-elementary',
        exerciseType: 'simple-sight-reading',
        pedagogicalStage: 6,
        difficulty: 6,
        seed: 900 + i,
        seenStimulusIds: seenOthers,
      });
      assert.ok(cfg);
      const ex = sightReadingExerciseGenerator.generate(cfg);
      const val = validateGeneratedExercise(ex);
      assert.equal(
        val.valid,
        true,
        `Excerpt ${target.stimulusId} failed validation: ${val.errors.join('; ')}`
      );
      assert.equal(ex.stimulusId, target.stimulusId);
      assert.equal(ex.stimulusSource, 'repertoire');
      assert.equal(ex.stimulusSourceCategory, 'unfamiliar-repertoire');
      if (ex.answerPayload.kind === 'sight-reading') {
        assert.equal(ex.answerPayload.unfamiliarityStatus, 'verified-unfamiliar');
        assert.equal(ex.answerPayload.exposureStatus, 'new');
      }
    }
  });

  it('persists exposure history across reloads, prevents status downgrade, and round-trips in JSON backups', () => {
    assert.ok(
      (MANAGED_STORAGE_KEYS as readonly string[]).includes(REPERTOIRE_EXPOSURE_KEY),
      'REPERTOIRE_EXPOSURE_KEY must be registered in MANAGED_STORAGE_KEYS'
    );

    const first = CURATED_UNREHEARSED_REPERTOIRE_POOL[0];
    recordRepertoireExposure({
      stimulusId: first.stimulusId,
      excerptFingerprint: first.meta.excerptFingerprint,
      sourceCategory: 'curatedRepertoire',
      status: 'seen',
      attemptIncrement: 1,
      lastAccuracy: 0.85,
      hintsUsed: false,
    });
    recordRepertoireExposure({
      stimulusId: first.stimulusId,
      status: 'rehearsed',
      attemptIncrement: 1,
      lastAccuracy: 0.94,
    });
    // Attempting to write 'seen' or 'new' later must never downgrade 'rehearsed'
    recordRepertoireExposure({
      stimulusId: first.stimulusId,
      status: 'new',
      attemptIncrement: 0,
    });

    const loaded = loadRepertoireExposure();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].status, 'rehearsed');
    assert.equal(loaded[0].attemptCount, 2);

    const seenIds = getSeenStimulusIdsFromExposure(loaded);
    assert.ok(seenIds.includes(first.stimulusId));
    assert.ok(seenIds.includes(first.meta.excerptFingerprint));

    // Previously seen excerpt never re-enters verified-unfamiliar pool
    for (let s = 0; s < 30; s++) {
      const sel = selectUnrehearsedSightReadingExcerpt({
        exposureRecords: loaded,
        seed: s,
      });
      assert.notEqual(sel.excerpt?.stimulusId, first.stimulusId);
    }

    // Export and import into fresh storage round-trips exposure safely
    const backup = exportProgressJson();
    const parsed = JSON.parse(backup);
    assert.ok(Array.isArray(parsed.repertoireExposure));
    assert.equal(parsed.repertoireExposure.length, 1);

    mockStorage.clear();
    const imported = importProgressJson(backup);
    assert.equal(imported.repertoireExposure.length, 1);
    assert.equal(imported.repertoireExposure[0].status, 'rehearsed');

    // Older backups without repertoireExposure field still import without wiping exposure
    const legacyBackup = JSON.stringify({
      version: 2,
      completedLessons: ['lesson-middle-c'],
    });
    const afterLegacy = importProgressJson(legacyBackup);
    assert.equal(afterLegacy.repertoireExposure.length, 1);
    assert.equal(afterLegacy.completedLessons.includes('lesson-middle-c'), true);
  });

  it('marks user imports with unknown history as unfamiliarity-not-verified and keeps synthetic fallback separate', () => {
    const allCuratedIds = CURATED_UNREHEARSED_REPERTOIRE_POOL.map((e) => e.stimulusId);
    const customPiece: Piece = {
      id: 'user-imported-sonatina',
      title: 'Personal Sonatina Sketch',
      composer: 'Learner Import',
      category: 'custom',
      difficulty: 'Intermediate',
      keySignature: 'D Major',
      sharpsOrFlats: 2,
      timeSignature: [4, 4],
      defaultTempo: 74,
      defaultHand: 'both',
      totalBeats: 8,
      description: 'User imported piece',
      notes: [
        { id: 'n1', midi: 50, startBeat: 0, durationBeats: 2, hand: 'left' },
        { id: 'n2', midi: 62, startBeat: 0, durationBeats: 1, hand: 'right' },
        { id: 'n3', midi: 66, startBeat: 1, durationBeats: 1, hand: 'right' },
        { id: 'n4', midi: 69, startBeat: 2, durationBeats: 2, hand: 'right' },
        { id: 'n5', midi: 57, startBeat: 4, durationBeats: 4, hand: 'left' },
        { id: 'n6', midi: 62, startBeat: 4, durationBeats: 4, hand: 'right' },
      ],
    };

    const userCfg = createDefaultGeneratorConfig({
      skillId: 'sight-reading-elementary',
      exerciseType: 'simple-sight-reading',
      pedagogicalStage: 6,
      difficulty: 6,
      seed: 42,
      seenStimulusIds: allCuratedIds,
      customRepertoirePieces: [customPiece],
    });
    assert.ok(userCfg);

    const userEx = sightReadingExerciseGenerator.generate(userCfg);
    assert.equal(userEx.answerPayload.kind, 'sight-reading');
    if (userEx.answerPayload.kind === 'sight-reading') {
      assert.equal(userEx.answerPayload.unfamiliarityStatus, 'unfamiliarity-not-verified');
      assert.equal(userEx.answerPayload.exposureStatus, 'unknown');
      assert.equal(userEx.answerPayload.noveltyCheckPassed, false);
      assert.match(userEx.answerPayload.unfamiliarContextReason ?? '', /Unfamiliarity not verified/i);
    }

    const expectedNotes = userEx.expectedNotes ?? [];
    const userOutcome = evaluateSightReadingPerformance({
      exercise: userEx,
      attempts: makeCleanAttempts(expectedNotes, 74),
      maxStreak: expectedNotes.length,
      durationSec: 6,
      usedHint: false,
    });
    assert.equal(userOutcome.transferEvidence?.verified, false);
    assert.match(userOutcome.invalidationReason ?? '', /Unfamiliarity not verified/i);

    // If user piece was already rehearsed in repertoire studio, it is excluded from Stage 6 pool -> synthetic fallback
    const fallbackSel = selectUnrehearsedSightReadingExcerpt({
      seenStimulusIds: allCuratedIds,
      rehearsedPieceIds: [customPiece.id],
      customPieces: [customPiece],
      seed: 42,
    });
    assert.equal(fallbackSel.excerpt, null);
    assert.equal(fallbackSel.stimulusSourceCategory, 'unfamiliar-generated');
    assert.equal(fallbackSel.unfamiliarityStatus, 'synthetic-fallback');
  });
});
