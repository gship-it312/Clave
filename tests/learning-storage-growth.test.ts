import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATIVE_PORTFOLIO_KEY,
  CUSTOM_PIECES_KEY,
  MAX_CREATIVE_PORTFOLIO,
  MAX_CUSTOM_PIECES,
  MAX_DETAILED_RECENT_SESSIONS,
  MAX_REPERTOIRE_EXPOSURE,
  MAX_SESSIONS,
  MAX_SESSIONS_SERIALIZED_BYTES,
  MAX_SESSION_SUSTAIN_TRANSITIONS,
  REPERTOIRE_EXPOSURE_KEY,
  SESSIONS_KEY,
  loadSessions,
  recordRepertoireExposure,
  saveCreativePortfolioArtifact,
  saveCustomPiece,
  saveSession,
} from '../src/storage/progressStore.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';

class MemoryStorage implements Storage {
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

let mockStorage: MemoryStorage;

beforeEach(() => {
  mockStorage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

function buildMaximalSession(index: number, titleOverride?: string): PracticeSessionRecord {
  const weakNotes: Record<number, number> = {};
  for (let midi = 21; midi <= 108; midi++) {
    weakNotes[midi] = (midi + index) % 5 + 1;
  }
  const sustainTransitions = Array.from({ length: 200 }, (_, j) => ({
    timestampMs: j * 250,
    active: j % 2 === 0,
    source: 'midi',
    value: j % 2 === 0 ? 127 : 0,
  }));
  const longDetail = 'Detailed performance observation '.repeat(12);
  return {
    id: `max-sess-${index}`,
    pieceId: `piece-${index % 10}`,
    pieceTitle: titleOverride ?? `Maximal Etude #${index}`,
    category: 'composition',
    mode: 'flow',
    handFilter: 'both',
    tempoBpm: 96,
    accuracyPct: 88,
    perfectCount: 120,
    earlyCount: 8,
    lateCount: 6,
    missCount: 4,
    avgTimingOffsetMs: -4,
    maxStreak: 42,
    durationSec: 185,
    completedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    weakNotes,
    inputSources: ['midi', 'qwerty'],
    sustainEventCount: sustainTransitions.length,
    sustainTransitions,
    performanceReport: {
      evaluatorVersion: '20.1.0',
      progressionLevel: 'P4',
      progressionLabel: 'P4 — Expressive Control',
      tolerances: { perfectWindowMs: 65, hitWindowMs: 320, pauseThresholdMs: 1500 },
      inputCapabilities: {
        velocityReliable: true,
        sustainSupported: true,
        handAssignmentReliable: true,
      },
      errorMetrics: {
        correctPitchCount: 120,
        wrongPitchCount: 2,
        wrongOctaveCount: 1,
        omissionCount: 1,
        extraNoteCount: 0,
        perfectTimingCount: 100,
        earlyCount: 8,
        lateCount: 6,
        missedTimingCount: 4,
        meanSignedOffsetMs: -4,
        meanAbsOffsetMs: 28,
        pauseCount: 1,
        maxPauseMs: 920,
        recoveredAfterErrorCount: 3,
      },
      dimensions: Array.from({ length: 12 }, (_, d) => ({
        dimension: `dim-${d}`,
        label: `Dimension ${d}`,
        passed: d % 2 === 0,
        score: 0.85,
        detail: longDetail,
        evidenceSummary: longDetail,
        availability: 'directly-measurable' as const,
        required: true,
      })),
      measuredDimensionIds: ['pitch-accuracy', 'rhythm-accuracy', 'continuity', 'pedal-behavior'],
      estimatedDimensionIds: ['tempo-stability'],
      unavailableDimensionIds: [],
      summaryObservations: Array.from({ length: 8 }, () => longDetail),
      overallScore: 0.88,
    },
  };
}

function buildMaximalCustomPiece(index: number): Piece {
  const notes = Array.from({ length: 96 }, (_, n) => ({
    id: `p${index}-n${n}`,
    midi: 48 + (n % 36),
    startBeat: n * 0.5,
    durationBeats: 0.5,
    hand: (n % 2 === 0 ? 'right' : 'left') as 'right' | 'left',
    finger: ((n % 5) + 1) as 1 | 2 | 3 | 4 | 5,
    velocity: 84,
  }));
  return {
    id: `max-piece-${index}`,
    title: `Maximal Custom Piece #${index}`,
    composer: 'Synthetic Heavy User',
    category: 'custom',
    difficulty: 'Advanced',
    keySignature: 'C Major',
    sharpsOrFlats: 0,
    timeSignature: [4, 4],
    defaultTempo: 108,
    totalBeats: 48,
    notes,
    description: 'Stress-test custom piece with 96 full note events.',
  };
}

describe('Clave v23 Item 3: localStorage growth bounds, compaction & byte budget', () => {
  it('bounds performanceReport and sustainTransitions, compacts older sessions, and stays safely under conservative 5 MB quota when filled to all count caps', () => {
    for (let i = 0; i < MAX_SESSIONS; i++) {
      saveSession(buildMaximalSession(i));
    }
    for (let i = 0; i < MAX_CUSTOM_PIECES; i++) {
      saveCustomPiece(buildMaximalCustomPiece(i));
    }
    for (let i = 0; i < MAX_CREATIVE_PORTFOLIO; i++) {
      saveCreativePortfolioArtifact({
        id: `port-${i}`,
        lessonId: 'lesson-motif-writing',
        activityId: 'act-1',
        title: `Portfolio Study #${i}`,
        prompt: 'Compose a balanced 8-bar phrase with tonic cadence.',
        constraintsSummary: ['diatonic', 'smooth voice leading', 'tonic cadence'],
        notes: Array.from({ length: 16 }, (_, n) => ({ midi: 60 + (n % 8) })),
        reflection: 'Worked on balanced phrase symmetry and clean resolution.',
        selfRatings: {
          coherence: 4,
          motifUse: 4,
          contrast: 4,
          phraseShape: 4,
          harmonicFit: 4,
          revisionEffort: 4,
        },
      });
    }
    for (let i = 0; i < MAX_REPERTOIRE_EXPOSURE; i++) {
      recordRepertoireExposure({
        stimulusId: `rep-${i}`,
        sourceCategory: 'curatedRepertoire',
        status: 'rehearsed',
        excerptFingerprint: `hash-${i}`,
      });
    }

    const sessions = loadSessions();
    assert.equal(sessions.length, MAX_SESSIONS);

    // Recent sessions preserve bounded sustainTransitions & bounded performanceReport
    const newest = sessions[0];
    assert.equal(newest.sustainTransitions?.length, MAX_SESSION_SUSTAIN_TRANSITIONS);
    assert.equal(newest.sustainEventCount, 200);
    assert.ok(newest.performanceReport);
    assert.ok((newest.performanceReport?.summaryObservations.length ?? 0) <= 4);
    assert.ok((newest.performanceReport?.dimensions[0]?.detail?.length ?? 0) <= 200);

    // Older sessions beyond MAX_DETAILED_RECENT_SESSIONS are compacted while preserving aggregate stats
    const older = sessions[MAX_DETAILED_RECENT_SESSIONS];
    assert.equal(older.sustainTransitions, undefined);
    assert.equal(older.sustainEventCount, 200);
    assert.equal(older.performanceReport?.overallScore, 0.88);
    assert.deepEqual(older.performanceReport?.summaryObservations, []);
    assert.equal(older.performanceReport?.dimensions[0]?.detail, undefined);

    const sessionsBytes = mockStorage.getItem(SESSIONS_KEY)?.length ?? 0;
    assert.ok(
      sessionsBytes <= MAX_SESSIONS_SERIALIZED_BYTES,
      `Expected SESSIONS_KEY (${sessionsBytes}) <= ${MAX_SESSIONS_SERIALIZED_BYTES}`
    );

    let totalManagedBytes = 0;
    for (let i = 0; i < mockStorage.length; i++) {
      const k = mockStorage.key(i)!;
      totalManagedBytes += k.length + (mockStorage.getItem(k)?.length ?? 0);
    }
    // Conservative Safari/iOS 5 MB localStorage quota estimate (5 * 1024 * 1024)
    assert.ok(
      totalManagedBytes < 3.5 * 1024 * 1024,
      `Expected total storage footprint (${totalManagedBytes} bytes) to stay comfortably under 5 MB conservative quota`
    );
    assert.ok((mockStorage.getItem(CUSTOM_PIECES_KEY)?.length ?? 0) > 0);
    assert.ok((mockStorage.getItem(CREATIVE_PORTFOLIO_KEY)?.length ?? 0) > 0);
    assert.ok((mockStorage.getItem(REPERTOIRE_EXPOSURE_KEY)?.length ?? 0) > 0);
  });

  it('trims oldest sessions when SESSIONS_KEY exceeds MAX_SESSIONS_SERIALIZED_BYTES (~2 MB) budget', () => {
    const hugeTitle = 'A'.repeat(22_000);
    for (let i = 0; i < 120; i++) {
      saveSession(buildMaximalSession(i, `${hugeTitle}-${i}`));
    }

    const sessions = loadSessions();
    const rawSessions = mockStorage.getItem(SESSIONS_KEY) ?? '';
    assert.ok(
      rawSessions.length <= MAX_SESSIONS_SERIALIZED_BYTES,
      `Expected SESSIONS_KEY serialized bytes (${rawSessions.length}) <= ${MAX_SESSIONS_SERIALIZED_BYTES}`
    );
    assert.ok(sessions.length < 120, 'Expected oldest sessions to be trimmed to stay under 2 MB budget');
    assert.equal(sessions[0].id, 'max-sess-119');
  });
});
