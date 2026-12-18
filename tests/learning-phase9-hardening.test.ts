import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetricsDashboard } from '../src/components/MetricsDashboard.tsx';
import { PianoKeyboard } from '../src/components/PianoKeyboard.tsx';
import { SkillMapView } from '../src/components/SkillMapView.tsx';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { createDefaultGeneratorConfig } from '../src/learning/exercise/generators/index.ts';
import { buildAdaptivePracticePlan } from '../src/learning/learningRecommendations.ts';
import { DAY_MS } from '../src/learning/reviewScheduler.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import {
  ExerciseAttemptSummary,
  MAX_EXERCISE_ATTEMPTS,
  PersistedLearningState,
  createEmptyLearningState,
  recordExerciseAttempt,
} from '../src/learning/skillTracker.ts';
import {
  LEARNING_STATE_KEY,
  MAX_SESSIONS,
  exportProgressJson,
  importProgressJson,
  loadCustomPieces,
  loadLearningState,
  saveCustomPiece,
  saveLearningState,
  saveSession,
} from '../src/storage/progressStore.ts';
import type { Piece, PracticeSessionRecord } from '../src/types/music.ts';

const ROOT = process.cwd();

class MockStorage implements Storage {
  private store = new Map<string, string>();
  public maxBytes: number | null = null;

  get length(): number {
    return this.store.size;
  }

  private totalBytesWith(key: string, nextVal: string): number {
    let total = 0;
    for (const [k, v] of this.store.entries()) {
      if (k !== key) total += k.length + v.length;
    }
    return total + key.length + nextVal.length;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    const str = String(value);
    if (this.maxBytes !== null && this.totalBytesWith(key, str) > this.maxBytes) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, str);
  }
}

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 9: Persistence, Performance, Offline & Accessibility Hardening', () => {
  let originalLocalStorage: Storage | undefined;
  let mockStorage: MockStorage;

  beforeEach(() => {
    originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
    mockStorage = new MockStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: mockStorage,
    });
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        writable: true,
        value: originalLocalStorage,
      });
    }
  });

  it('generates 400+ exercises and 100 adaptive practice plans cleanly within tight performance budget', () => {
    const generatorConfigs = [
      createDefaultGeneratorConfig({
        skillId: 'treble-clef-lines-spaces',
        exerciseType: 'staff-note-identification',
        seed: 100,
      })!,
      createDefaultGeneratorConfig({
        skillId: 'keyboard-black-key-groups',
        exerciseType: 'keyboard-note-finding',
        seed: 200,
      })!,
      createDefaultGeneratorConfig({
        skillId: 'rh-five-finger-c4',
        exerciseType: 'note-sequence-performance',
        seed: 300,
      })!,
      createDefaultGeneratorConfig({
        skillId: 'rhythm-basic-durations',
        exerciseType: 'rhythm-performance',
        seed: 400,
      })!,
    ];

    for (const cfg of generatorConfigs) {
      assert.ok(cfg);
    }

    const learningState = createEmptyLearningState();
    const startMs = performance.now();

    for (let i = 0; i < 400; i++) {
      const baseCfg = generatorConfigs[i % generatorConfigs.length];
      const res = defaultExerciseRegistry.generate({
        ...baseCfg,
        seed: baseCfg.seed + i,
      });
      assert.equal(res.ok, true, `Generation failed at iteration ${i}`);
      if (res.ok) {
        assert.ok(res.exercise.id.length > 0);
        assert.ok(res.exercise.fingerprint.length > 0);
      }
    }

    for (let i = 0; i < 100; i++) {
      const plan = buildAdaptivePracticePlan(learningState, {
        nowMs: 1_700_000_000_000 + i * 1000,
        sessionMinutes: 10,
        completedLessonIds: ['lesson-middle-c', 'lesson-treble-clef'],
        seed: 1000 + i,
      });
      assert.ok(plan.items.length >= 1);
    }

    const elapsedMs = performance.now() - startMs;
    assert.ok(elapsedMs < 1500, `400 exercises + 100 plans took ${elapsedMs.toFixed(1)}ms (>1500ms)`);

    // Determinism verification on identical seed
    const a = defaultExerciseRegistry.generate({ ...generatorConfigs[0], seed: 777 });
    const b = defaultExerciseRegistry.generate({ ...generatorConfigs[0], seed: 777 });
    assert.equal(a.ok && b.ok, true);
    if (a.ok && b.ok) {
      assert.equal(a.exercise.id, b.exercise.id);
      assert.equal(a.exercise.fingerprint, b.exercise.fingerprint);
      assert.deepEqual(a.exercise.answerPayload, b.exercise.answerPayload);
    }
  });

  it('bounds worst-case localStorage footprint and preserves skillEvidence/reviewStates under QuotaExceededError', () => {
    const t0 = 1_700_000_000_000;
    let state: PersistedLearningState = createEmptyLearningState();

    // Populate 300 attempts spanning all 25 catalog skills
    for (let i = 0; i < MAX_EXERCISE_ATTEMPTS + 25; i++) {
      const skill = SKILL_CATALOG[i % SKILL_CATALOG.length];
      const attempt: ExerciseAttemptSummary = {
        id: `att-${i}`,
        exerciseId: `ex-${i}`,
        fingerprint: `fp-${i % 60}`,
        generatorId: 'note-recognition-v1',
        generatorVersion: 1,
        seed: i + 1,
        exerciseType: skill.supportedExerciseTypes[0],
        targetSkillIds: [skill.id],
        supportingSkillIds: [],
        difficulty: skill.difficultyRange[0],
        correct: i % 5 !== 0,
        accuracy: i % 5 === 0 ? 0.5 : 0.95,
        usedHint: i % 7 === 0,
        responseMs: 900 + (i % 400),
        timingStability: 0.88,
        errorCategories: i % 5 === 0 ? ['wrong-pitch'] : [],
        timestampMs: t0 + i * DAY_MS * 0.25,
      };
      state = recordExerciseAttempt(state, attempt, ['lesson-middle-c']);
    }

    assert.equal(state.attemptSummaries.length, MAX_EXERCISE_ATTEMPTS);
    assert.equal(Object.keys(state.skillEvidence).length, SKILL_CATALOG.length);
    assert.equal(Object.keys(state.reviewStates).length, SKILL_CATALOG.length);

    // Save 200 practice sessions at capacity
    for (let i = 0; i < MAX_SESSIONS; i++) {
      const rec: PracticeSessionRecord = {
        id: `sess-${i}`,
        pieceId: 'scale-c-major-1',
        pieceTitle: 'C Major Scale',
        category: 'scale',
        mode: 'wait',
        handFilter: 'right',
        tempoBpm: 84,
        accuracyPct: 92,
        perfectCount: 14,
        earlyCount: 1,
        lateCount: 0,
        missCount: 1,
        avgTimingOffsetMs: -5,
        maxStreak: 12,
        durationSec: 60,
        completedAt: new Date(t0 + i * 60_000).toISOString(),
        weakNotes: { 65: 1 },
      };
      if (i === MAX_SESSIONS - 1) {
        saveSession(rec);
      } else {
        // Seed directly to keep test fast while still hitting 200 records
        const curRaw = mockStorage.getItem('clave_practice_sessions_v1');
        const curArr = curRaw ? (JSON.parse(curRaw).items as PracticeSessionRecord[]) : [];
        curArr.push(rec);
        mockStorage.setItem(
          'clave_practice_sessions_v1',
          JSON.stringify({ schemaVersion: 3, items: curArr })
        );
      }
    }

    assert.equal(saveLearningState(state), true);
    const fullExport = exportProgressJson();
    assert.ok(
      fullExport.length < 1_000_000,
      `Worst-case v3 export unexpectedly large: ${fullExport.length} bytes`
    );

    // Now simulate tight quota so 300 attempts fail, forcing saveLearningState progressive trim fallback
    const fullLearningStr = mockStorage.getItem(LEARNING_STATE_KEY)!;
    assert.ok(fullLearningStr.length > 10_000);
    mockStorage.removeItem(LEARNING_STATE_KEY);
    // Allow enough space for skillEvidence + reviewStates + 25 attempts, but block the full 300-attempt payload
    const usedElsewhere = Array.from({ length: mockStorage.length }, (_, idx) => {
      const k = mockStorage.key(idx)!;
      return k.length + (mockStorage.getItem(k)?.length ?? 0);
    }).reduce((a, b) => a + b, 0);
    mockStorage.maxBytes = usedElsewhere + Math.floor(fullLearningStr.length * 0.65);

    const savedUnderTightQuota = saveLearningState(state);
    assert.equal(savedUnderTightQuota, true, 'Progressive trimming fallback should succeed under tight quota');

    mockStorage.maxBytes = null;
    const reloaded = loadLearningState();
    assert.equal(Object.keys(reloaded.skillEvidence).length, SKILL_CATALOG.length);
    assert.equal(Object.keys(reloaded.reviewStates).length, SKILL_CATALOG.length);
    assert.ok(reloaded.attemptSummaries.length > 0 && reloaded.attemptSummaries.length < MAX_EXERCISE_ATTEMPTS);
  });

  it('preserves NoteEvent.preferFlats across custom piece persistence and JSON backup round-trip', () => {
    const pieceWithFlats: Piece = {
      id: 'custom-flat-spelling',
      title: 'Flat Spelling Study',
      composer: 'Test Suite',
      category: 'custom',
      difficulty: 'Intermediate',
      keySignature: 'Bb Major',
      sharpsOrFlats: -2,
      timeSignature: [4, 4],
      defaultTempo: 80,
      totalBeats: 4,
      description: 'Verifies preferFlats round-trip.',
      notes: [
        { id: 'n1', midi: 66, startBeat: 0, durationBeats: 2, hand: 'right', preferFlats: false },
        { id: 'n2', midi: 70, startBeat: 2, durationBeats: 2, hand: 'right', preferFlats: true },
      ],
    };

    saveCustomPiece(pieceWithFlats);
    const exported = exportProgressJson();
    mockStorage.clear();

    const imported = importProgressJson(exported);
    assert.equal(imported.customPieces.length, 1);
    assert.equal(imported.customPieces[0].notes[0].preferFlats, false);
    assert.equal(imported.customPieces[0].notes[1].preferFlats, true);

    const reloaded = loadCustomPieces();
    assert.equal(reloaded[0].notes[0].preferFlats, false);
    assert.equal(reloaded[0].notes[1].preferFlats, true);
  });

  it('enforces offline determinism and zero AI/randomness/external-network leaks', () => {
    // 1. Learning & curriculum modules must remain pure/deterministic/AI-free
    const learningFiles = collectFiles(path.join(ROOT, 'src', 'learning'));
    const dataFiles = collectFiles(path.join(ROOT, 'src', 'data'));
    for (const file of [...learningFiles, ...dataFiles]) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /\bMath\.random\b/.test(content),
        false,
        `Math.random is forbidden in ${path.relative(ROOT, file)}`
      );
      assert.equal(
        /from\s+['"]react['"]/.test(content),
        false,
        `React UI import is forbidden in ${path.relative(ROOT, file)}`
      );
    }

    // 3. Zero @google/genai or external network fetch anywhere in src/
    const allSrc = collectFiles(path.join(ROOT, 'src'));
    for (const file of allSrc) {
      const rel = path.relative(ROOT, file);
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /@google\/genai/.test(content),
        false,
        `@google/genai import forbidden in ${rel}`
      );
      assert.equal(
        /\b(XMLHttpRequest|WebSocket|navigator\.sendBeacon)\b/.test(content),
        false,
        `External network transport forbidden in ${rel}`
      );
      if (/\bfetch\s*\(/.test(content)) {
        assert.equal(
          rel,
          path.join('src', 'audio', 'pianoSynth.ts'),
          `Unexpected fetch() usage outside local piano sample loader in ${rel}`
        );
        assert.match(content, /baseSamplePath\s*=\s*options\?\.baseSamplePath\s*\?\?\s*'\/samples\/piano'/);
      }
    }
  });

  it('renders accessible backup/reset controls in MetricsDashboard, SkillMapView, and PianoKeyboard', () => {
    const metricsHtml = renderToStaticMarkup(
      React.createElement(MetricsDashboard, {
        sessions: [
          {
            id: 's1',
            pieceId: 'scale-c-major-1',
            pieceTitle: 'C Major Scale',
            category: 'scale',
            mode: 'wait',
            handFilter: 'right',
            tempoBpm: 84,
            accuracyPct: 96,
            perfectCount: 15,
            earlyCount: 0,
            lateCount: 1,
            missCount: 0,
            avgTimingOffsetMs: 4,
            maxStreak: 15,
            durationSec: 45,
            completedAt: '2026-11-20T12:00:00.000Z',
            weakNotes: {},
          },
        ],
        onImportBackup: () => {},
        onClearHistory: () => {},
      })
    );
    assert.match(metricsHtml, /Export JSON/);
    assert.match(metricsHtml, /Import JSON/);
    assert.match(metricsHtml, /Reset History/);
    assert.match(metricsHtml, /adaptive skill evidence as local JSON/);

    const skillMapHtml = renderToStaticMarkup(
      React.createElement(SkillMapView, {
        learningState: createEmptyLearningState(),
        completedLessonIds: [],
        onPracticeSkill: () => {},
        onOpenLesson: () => {},
        onResetLearning: () => {},
      })
    );
    assert.match(skillMapHtml, /Reset Skill Progress/);

    const kbHtml = renderToStaticMarkup(
      React.createElement(PianoKeyboard, {
        startMidi: 48,
        endMidi: 72,
        targetMidiNotes: new Set([60]),
        activeMidiNotes: new Set<number>(),
        wrongMidiNotes: new Set<number>(),
        showKeyLabels: true,
        showQwertyHints: false,
        onNoteOn: () => {},
        onNoteOff: () => {},
      })
    );
    assert.match(kbHtml, /role="group"/);
    assert.match(kbHtml, /aria-label="Interactive Piano Keyboard"/);
    assert.match(kbHtml, /aria-label="Piano key C4"/);
    assert.match(kbHtml, /aria-pressed="false"/);
  });
});
