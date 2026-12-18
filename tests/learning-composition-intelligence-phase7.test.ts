import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  REGRESSION_FIXTURE_SUITE,
  runCompositionBenchmarkCalibration,
} from '../src/compositionIntelligence/calibration/benchmarkSuite.ts';
import { analyzeComposition } from '../src/compositionIntelligence/index.ts';
import type { NoteEvent, Piece } from '../src/types/music.ts';

describe('Composition Intelligence Phase 7: Regression Fixtures, UX & Performance', () => {
  test('covers all 13 authored regression fixture archetypes with valid scores, skills, and gaps', () => {
    const expectedIds = [
      'beginner-melody',
      'two-hand-piece',
      'block-chords',
      'alberti-broken-chords',
      'scales',
      'arpeggios',
      'triplets',
      'syncopation',
      'polyphony',
      'leaps',
      'dense-chords',
      'unusual-meters',
      'ambiguous-midi',
    ];
    assert.deepStrictEqual(
      REGRESSION_FIXTURE_SUITE.map((s) => s.id),
      expectedIds
    );

    const report = runCompositionBenchmarkCalibration();
    assert.equal(
      report.allPassed,
      true,
      `Calibration failures: ${report.archetypeRows
        .filter((r) => !r.passed)
        .map((r) => `${r.id}: ${r.failures.join(', ')}`)
        .join(' | ')}`
    );

    const rowById = new Map(report.archetypeRows.map((r) => [r.id, r]));
    assert.ok(
      rowById.get('beginner-melody')!.overallScore < rowById.get('two-hand-piece')!.overallScore
    );
    assert.ok(
      rowById.get('two-hand-piece')!.overallScore < rowById.get('alberti-broken-chords')!.overallScore
    );
    assert.ok(
      rowById.get('scales')!.overallScore < rowById.get('polyphony')!.overallScore
    );
    assert.ok(
      rowById.get('scales')!.overallScore < rowById.get('dense-chords')!.overallScore
    );
    assert.equal(rowById.get('ambiguous-midi')!.confidence, 'low');
  });

  test('ranks built-in repertoire progression coherently from Foundational etudes through classical pieces', () => {
    const report = runCompositionBenchmarkCalibration();
    const byId = new Map(report.builtinRows.map((r) => [r.pieceId, r]));

    assert.equal(byId.get('etude-l1-landmarks-pulse')!.overallBand, 'Foundational');
    assert.equal(byId.get('etude-l2-first-melodies')!.overallBand, 'Foundational');
    assert.equal(byId.get('etude-l3-two-hand-study')!.overallBand, 'Beginner');
    assert.equal(byId.get('scale-c-major-1')!.overallBand, 'Beginner');
    assert.equal(byId.get('hanon-no-1')!.overallBand, 'Beginner');

    assert.ok(
      byId.get('scale-c-major-1')!.overallScore < byId.get('mozart-k545')!.overallScore,
      '1-octave C major scale should score easier than Mozart K.545'
    );
    assert.ok(
      byId.get('mozart-k545')!.overallScore < byId.get('bach-prelude-c')!.overallScore,
      'Mozart K.545 theme should score below Bach Prelude in C'
    );
  });

  test('executes full analysis deterministically within linear performance bounds on a 1,000-note piece', () => {
    const notes: NoteEvent[] = [];
    for (let i = 0; i < 1000; i++) {
      notes.push({
        id: `perf-${i}`,
        midi: i % 2 === 0 ? 48 + (i % 12) : 60 + (i % 24),
        startBeat: Math.floor(i / 2) * 0.5,
        durationBeats: 0.5,
        hand: i % 2 === 0 ? 'left' : 'right',
      });
    }
    const piece: Piece = {
      id: 'perf-1000-notes',
      title: '1000-Note Linear Scaling Test',
      composer: 'Benchmark',
      category: 'composition',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 112,
      totalBeats: 250,
      notes,
      description: 'Performance verification piece.',
    };

    // Warm JIT once, then time deterministic re-run
    const first = analyzeComposition(piece);
    const t0 = performance.now();
    const second = analyzeComposition(piece);
    const elapsedMs = performance.now() - t0;

    assert.deepStrictEqual(first, second);
    assert.ok(
      elapsedMs < 150,
      `Expected 1,000-note analysis under 150ms, took ${elapsedMs.toFixed(2)}ms`
    );
  });

  test('preserves module boundaries, keyboard modal dismissal, and non-gating zero-pill UI across audited components', () => {
    const benchmarkSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/calibration/benchmarkSuite.ts'),
      'utf8'
    );
    assert.equal(/from\s+['"]react['"]|components\/|\b(window|document)\./.test(benchmarkSource), false);

    const analysisPanelSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CompositionAnalysisPanel.tsx'),
      'utf8'
    );
    const planSectionSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PreparationPlanSection.tsx'),
      'utf8'
    );
    const repertoireSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/RepertoireLibrary.tsx'),
      'utf8'
    );

    assert.equal(/\brounded-full\b/.test(analysisPanelSource), false);
    assert.equal(/\brounded-full\b/.test(planSectionSource), false);
    assert.equal(analysisPanelSource.includes('Show fewer skills'), true);
    assert.equal(repertoireSource.includes("event.key !== 'Escape'"), true);
    assert.equal(/must complete|locked/i.test(analysisPanelSource), false);
    assert.equal(/must complete|locked/i.test(planSectionSource), false);
  });
});
