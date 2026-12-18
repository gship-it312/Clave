import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATIVE_PORTFOLIO_KEY,
  MANAGED_STORAGE_KEYS,
  deleteCreativePortfolioArtifact,
  exportProgressJson,
  importProgressJson,
  listQuarantinedKeys,
  loadCreativePortfolio,
  saveCreativePortfolioArtifact,
  saveSession,
} from '../src/storage/progressStore.ts';
import { evaluateCreativeAttempt } from '../src/learning/creativeEvaluator.ts';
import type { PracticeSessionRecord } from '../src/types/music.ts';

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

function makeSampleSession(id = 'sess-wp-l'): PracticeSessionRecord {
  return {
    id,
    pieceId: 'scale-c-major-1',
    pieceTitle: 'C Major Scale (1 Octave)',
    category: 'scale',
    mode: 'wait',
    handFilter: 'right',
    tempoBpm: 80,
    accuracyPct: 95,
    perfectCount: 14,
    earlyCount: 1,
    lateCount: 0,
    missCount: 1,
    avgTimingOffsetMs: -8,
    maxStreak: 12,
    durationSec: 45,
    completedAt: '2026-11-20T12:00:00.000Z',
    weakNotes: { 65: 1 },
  };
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

describe('Clave 17 WP-L: Creative Portfolio persistence, quarantine & backup compatibility', () => {
  it('registers CREATIVE_PORTFOLIO_KEY in MANAGED_STORAGE_KEYS and saves/updates/deletes artifacts cleanly', () => {
    assert.ok(
      (MANAGED_STORAGE_KEYS as readonly string[]).includes(CREATIVE_PORTFOLIO_KEY),
      'MANAGED_STORAGE_KEYS must include CREATIVE_PORTFOLIO_KEY'
    );

    const saved = saveCreativePortfolioArtifact({
      id: 'portfolio-lesson1-act1',
      lessonId: 'lesson-motif-writing',
      activityId: 'act-motif-create',
      title: 'D Dorian Question & Answer',
      prompt: 'Compose a 6-note phrase ending on tonic D.',
      constraintsSummary: ['6 notes in D Dorian', 'Ends on D4'],
      notes: [
        { midi: 62, onsetMs: 0, durationMs: 320 },
        { midi: 65, onsetMs: 360, durationMs: 300 },
        { midi: 69, onsetMs: 720, durationMs: 420 },
        { midi: 62, onsetMs: 1200, durationMs: 600 },
      ],
      reflection: 'Repeated D anchor grounded the closing cadence.',
      selfRatings: {
        coherence: 4,
        motifUse: 3,
        contrast: 3,
        phraseShape: 4,
        harmonicFit: 4,
        revisionEffort: 3,
      },
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
    });

    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'D Dorian Question & Answer');
    assert.equal(saved[0].selfRatings.coherence, 4);
    assert.equal(saved[0].notes.length, 4);

    // Updating same ID preserves original createdAt while refreshing updatedAt
    const updated = saveCreativePortfolioArtifact({
      id: 'portfolio-lesson1-act1',
      lessonId: 'lesson-motif-writing',
      activityId: 'act-motif-create',
      title: 'D Dorian Question & Answer v2',
      prompt: 'Compose a 6-note phrase ending on tonic D.',
      constraintsSummary: ['6 notes in D Dorian', 'Ends on D4'],
      notes: [{ midi: 62 }, { midi: 64 }, { midi: 65 }, { midi: 62 }],
      reflection: 'Shortened step motion into D4.',
      selfRatings: {
        coherence: 4,
        motifUse: 4,
        contrast: 3,
        phraseShape: 4,
        harmonicFit: 4,
        revisionEffort: 4,
      },
      updatedAt: '2026-12-02T09:00:00.000Z',
    });

    assert.equal(updated.length, 1);
    assert.equal(updated[0].createdAt, '2026-12-01T10:00:00.000Z');
    assert.equal(updated[0].title, 'D Dorian Question & Answer v2');
    assert.equal(loadCreativePortfolio().length, 1);

    const afterDelete = deleteCreativePortfolioArtifact('portfolio-lesson1-act1');
    assert.equal(afterDelete.length, 0);
    assert.deepEqual(loadCreativePortfolio(), []);
  });

  it('quarantines corrupt creative portfolio JSON safely without throwing', () => {
    mockStorage.setItem(CREATIVE_PORTFOLIO_KEY, '{broken-portfolio-json');
    assert.deepEqual(loadCreativePortfolio(), []);
    assert.ok(listQuarantinedKeys().includes(`${CREATIVE_PORTFOLIO_KEY}__corrupt`));
  });

  it('round-trips creativePortfolio in backup export/import, merges safely, and preserves legacy backups', () => {
    saveSession(makeSampleSession());
    saveCreativePortfolioArtifact({
      id: 'art-1',
      lessonId: 'lesson-capstone',
      activityId: 'capstone-act',
      title: 'Local Study 1',
      prompt: 'Prompt 1',
      constraintsSummary: ['Phrase length fits 4-8 notes'],
      notes: [{ midi: 60 }, { midi: 64 }, { midi: 67 }, { midi: 60 }],
      reflection: 'Initial draft',
      selfRatings: {
        coherence: 3,
        motifUse: 3,
        contrast: 2,
        phraseShape: 3,
        harmonicFit: 4,
        revisionEffort: 3,
      },
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
    });

    const exportedJson = exportProgressJson();
    const parsedExport = JSON.parse(exportedJson);
    assert.equal(Array.isArray(parsedExport.creativePortfolio), true);
    assert.equal(parsedExport.creativePortfolio.length, 1);

    // Import into clean storage
    mockStorage.clear();
    const restored = importProgressJson(exportedJson);
    assert.equal(restored.creativePortfolio.length, 1);
    assert.equal(restored.creativePortfolio[0].id, 'art-1');

    // Legacy backup without creativePortfolio must import cleanly and preserve existing artifacts
    const legacyBackup = JSON.stringify({
      version: 2,
      sessions: [makeSampleSession('legacy-s2')],
      completedLessons: ['lesson-middle-c'],
    });
    const mergedLegacy = importProgressJson(legacyBackup);
    assert.equal(mergedLegacy.creativePortfolio.length, 1);
    assert.equal(mergedLegacy.creativePortfolio[0].id, 'art-1');
    assert.equal(mergedLegacy.sessions.length, 2);

    // Malformed creativePortfolio entry must reject atomically without wiping existing data
    assert.throws(
      () =>
        importProgressJson(
          JSON.stringify({
            version: 3,
            creativePortfolio: [{ id: 'bad', lessonId: 'x', activityId: 'y', notes: [] }],
          })
        ),
      /creative portfolio/i
    );
    assert.equal(loadCreativePortfolio().length, 1);
  });

  it('keeps creative constraint evaluation deterministic without presenting an objective artistic score', () => {
    const res = evaluateCreativeAttempt([60, 62, 64, 67, 60], {
      id: 'c-pentatonic',
      prompt: 'Improvise a 4-8 note C major pentatonic phrase ending on C.',
      allowedPitchClasses: [0, 2, 4, 7, 9],
      minNotes: 4,
      maxNotes: 8,
      suggestedEndingPitchClasses: [0],
      minDistinctPitchClasses: 3,
      scaleLabel: 'C Major Pentatonic',
    });
    assert.equal(res.passed, true);
    assert.equal('artisticScore' in res, false);
    assert.ok(res.satisfiedConstraints.length >= 2);
  });
});
