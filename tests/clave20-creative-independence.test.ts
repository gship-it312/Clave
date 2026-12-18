import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { CreativeStageNoteEvent } from '../src/learning/creativeEvaluator.ts';
import { evaluateCreativeTaskAnswer } from '../src/learning/exercise/exerciseEvaluator.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { CreativeStageId } from '../src/learning/exercise/exerciseTypes.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import {
  CREATIVE_TASK_GENERATOR_ID,
  createDefaultGeneratorConfig,
} from '../src/learning/exercise/generators/index.ts';
import {
  SKILL_CAPABILITY_MATRIX,
  validateSkillCapabilityMatrix,
} from '../src/learning/skillCapabilityMatrix.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';
import {
  exportProgressJson,
  importProgressJson,
  loadCreativePortfolio,
  saveCreativePortfolioArtifact,
} from '../src/storage/progressStore.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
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
    this.store.set(key, String(value));
  }
}

function buildValidEventsForStage(
  stage: CreativeStageId,
  payload: Extract<import('../src/learning/exercise/exerciseTypes.ts').ExerciseAnswerPayload, { kind: 'creative-task' }>,
  variant: 'A' | 'B' = 'A'
): CreativeStageNoteEvent[] {
  const tonicMidi = 60 + payload.tonalContext.tonicPitchClass;
  const secondMidi = tonicMidi + 2;
  const thirdMidi = tonicMidi + 4;
  const fourthMidi = tonicMidi + 5;
  const fifthMidi = tonicMidi + 7;
  const sixthMidi = tonicMidi + 9;

  if (stage === 'C1') {
    return variant === 'A'
      ? [
          { midi: tonicMidi, onsetMs: 0, durationMs: 400 },
          { midi: thirdMidi, onsetMs: 420, durationMs: 400 },
          { midi: fifthMidi, onsetMs: 840, durationMs: 400 },
          { midi: tonicMidi, onsetMs: 1260, durationMs: 700 },
        ]
      : [
          { midi: thirdMidi, onsetMs: 0, durationMs: 360 },
          { midi: secondMidi, onsetMs: 380, durationMs: 360 },
          { midi: fifthMidi, onsetMs: 760, durationMs: 360 },
          { midi: thirdMidi, onsetMs: 1140, durationMs: 360 },
          { midi: tonicMidi, onsetMs: 1520, durationMs: 800 },
        ];
  }

  if (stage === 'C2') {
    const motif = payload.constraints.motifSourceMidis ?? [tonicMidi, secondMidi, thirdMidi, fifthMidi];
    // Transposed or rhythmically varied motif + extra tail note
    return variant === 'A'
      ? [
          { midi: motif[0] + 12, onsetMs: 0, durationMs: 300 },
          { midi: motif[1] + 12, onsetMs: 320, durationMs: 600 },
          { midi: motif[2] + 12, onsetMs: 950, durationMs: 300 },
          { midi: motif[3] + 12, onsetMs: 1270, durationMs: 650 },
          { midi: tonicMidi, onsetMs: 1950, durationMs: 750 },
        ]
      : [
          { midi: motif[0], onsetMs: 0, durationMs: 250 },
          { midi: motif[1], onsetMs: 260, durationMs: 250 },
          { midi: motif[2], onsetMs: 520, durationMs: 750 },
          { midi: motif[3], onsetMs: 1300, durationMs: 500 },
          { midi: secondMidi, onsetMs: 1850, durationMs: 350 },
          { midi: tonicMidi, onsetMs: 2220, durationMs: 700 },
        ];
  }

  if (stage === 'C3') {
    // Alternative chord voicings / inversions (not root position!)
    // Chord 1: V first inversion (B-D-G), Chord 2: I second inversion (G-C-E) transposed to tonal center
    const vBass = (tonicMidi - 12) - 1; // 7th below
    const vNotes = [vBass, tonicMidi + 2, fifthMidi]; // 1st-inv V
    const iNotes =
      variant === 'A'
        ? [fifthMidi - 12, tonicMidi, thirdMidi] // 2nd-inv I
        : [thirdMidi - 12, fifthMidi, tonicMidi + 12]; // 1st-inv I
    return [
      ...vNotes.map((m) => ({ midi: m, onsetMs: 0, durationMs: 700 })),
      ...iNotes.map((m) => ({ midi: m, onsetMs: 900, durationMs: 900 })),
    ];
  }

  if (stage === 'C4') {
    return variant === 'A'
      ? [
          { midi: tonicMidi, onsetMs: 0, durationMs: 280 },
          { midi: thirdMidi, onsetMs: 300, durationMs: 300 },
          { midi: fifthMidi, onsetMs: 620, durationMs: 680 },
          { midi: sixthMidi, onsetMs: 1320, durationMs: 300 },
          { midi: fifthMidi, onsetMs: 1640, durationMs: 300 },
          { midi: thirdMidi, onsetMs: 1960, durationMs: 750 },
        ]
      : [
          { midi: fifthMidi, onsetMs: 0, durationMs: 320 },
          { midi: fourthMidi, onsetMs: 340, durationMs: 320 },
          { midi: thirdMidi, onsetMs: 680, durationMs: 640 },
          { midi: secondMidi, onsetMs: 1340, durationMs: 320 },
          { midi: tonicMidi, onsetMs: 1680, durationMs: 900 },
          { midi: tonicMidi, onsetMs: 2600, durationMs: 750 },
        ];
  }

  if (stage === 'C5') {
    const chromaticColor = tonicMidi + 3; // blue 3rd / non-diatonic chromatic choice
    return [
      { midi: tonicMidi, onsetMs: 0, durationMs: 300 },
      { midi: chromaticColor, onsetMs: 320, durationMs: 300 },
      { midi: fourthMidi, onsetMs: 640, durationMs: 650 },
      { midi: tonicMidi + 6, onsetMs: 1320, durationMs: 300 }, // tritone blue color
      { midi: fifthMidi, onsetMs: 1640, durationMs: 550 },
      { midi: thirdMidi, onsetMs: 2220, durationMs: 300 },
      { midi: tonicMidi, onsetMs: 2540, durationMs: 850 },
    ];
  }

  if (stage === 'C6') {
    return [
      { midi: tonicMidi, onsetMs: 0, durationMs: 420, section: 'A' },
      { midi: thirdMidi, onsetMs: 440, durationMs: 420, section: 'A' },
      { midi: fifthMidi, onsetMs: 880, durationMs: 680, section: 'A' },
      // Section B contrasts by higher register and sixth/fourth emphasis
      { midi: sixthMidi + 12, onsetMs: 1600, durationMs: 320, section: 'B' },
      { midi: fourthMidi + 12, onsetMs: 1940, durationMs: 320, section: 'B' },
      { midi: thirdMidi + 12, onsetMs: 2280, durationMs: 640, section: 'B' },
      // Return to A resolving to tonic
      { midi: thirdMidi, onsetMs: 2960, durationMs: 420, section: 'A' },
      { midi: secondMidi, onsetMs: 3400, durationMs: 420, section: 'A' },
      { midi: tonicMidi, onsetMs: 3840, durationMs: 850, section: 'A' },
    ];
  }

  // C7 — Independent Brief including intentional dissonance (m2/tritone) & chromatic color
  return [
    { midi: tonicMidi, onsetMs: 0, durationMs: 320 },
    { midi: tonicMidi + 1, onsetMs: 340, durationMs: 580 }, // m2 dissonance
    { midi: tonicMidi + 6, onsetMs: 960, durationMs: 320 }, // tritone color
    { midi: fifthMidi, onsetMs: 1300, durationMs: 740 },
    { midi: tonicMidi + 8, onsetMs: 2080, durationMs: 340 },
    { midi: thirdMidi, onsetMs: 2440, durationMs: 420 },
    { midi: tonicMidi + 11, onsetMs: 2880, durationMs: 340 },
    { midi: tonicMidi + 12, onsetMs: 3240, durationMs: 900 },
  ];
}

describe('Phase 20 WP-20C: Creative Independence C1-C7 & Portfolio Versioning', () => {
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

  it('keeps skill capability matrix valid with creative-task-v1 registered cleanly', () => {
    const check = validateSkillCapabilityMatrix(SKILL_CATALOG, {
      registry: defaultExerciseRegistry,
      matrix: SKILL_CAPABILITY_MATRIX,
    });
    assert.equal(check.valid, true, check.errors.join('; '));

    // Default generator selection without C1-C7 must remain unchanged
    const defaultAural = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      seed: 101,
    });
    assert.equal(defaultAural?.generatorId, 'melody-imitation-v1');
  });

  it('delivers end-to-end generation, validation, and deterministic multi-solution evaluation for all C1-C7 stages', () => {
    const stages: CreativeStageId[] = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];
    for (let idx = 0; idx < stages.length; idx++) {
      const stage = stages[idx];
      const skillId =
        stage === 'C3' ? 'chord-progressions-diatonic' : 'melody-imitation-memory';
      const config = createDefaultGeneratorConfig({
        skillId,
        seed: 4200 + idx,
        pedagogicalStage: stage,
      });
      assert.ok(config, `Expected config for stage ${stage}`);
      assert.equal(config.generatorId, CREATIVE_TASK_GENERATOR_ID);

      const gen = defaultExerciseRegistry.generate(config);
      assert.equal(gen.ok, true, `Generation failed for ${stage}`);
      if (!gen.ok) continue;

      const validation = validateGeneratedExercise(gen.exercise);
      assert.equal(validation.valid, true, `Validation errors for ${stage}: ${validation.errors.join('; ')}`);
      assert.equal(gen.exercise.answerPayload.kind, 'creative-task');
      if (gen.exercise.answerPayload.kind !== 'creative-task') continue;

      const eventsA = buildValidEventsForStage(stage, gen.exercise.answerPayload, 'A');
      const outcomeA = evaluateCreativeTaskAnswer(gen.exercise, {
        events: eventsA,
        reflectionNotes: 'Balanced contour and harmonic anchor tones.',
      });
      assert.equal(outcomeA.completed, true, `Expected completed for ${stage}`);
      assert.equal(
        outcomeA.correct,
        true,
        `Expected stage ${stage} variant A to pass; unmet: ${outcomeA.unmetConstraints.join('; ')}`
      );
      assert.ok(outcomeA.dimensionResults && outcomeA.dimensionResults.length >= 2);
      assert.equal(
        outcomeA.feedback.toLowerCase().includes('artistic beauty'),
        false,
        'Must never claim to score artistic beauty'
      );

      // Multiple distinct valid solutions accepted where task permits
      if (stage === 'C1' || stage === 'C2' || stage === 'C3' || stage === 'C4') {
        const eventsB = buildValidEventsForStage(stage, gen.exercise.answerPayload, 'B');
        const outcomeB = evaluateCreativeTaskAnswer(gen.exercise, { events: eventsB });
        assert.equal(
          outcomeB.correct,
          true,
          `Expected alternative valid solution B to pass ${stage}; unmet: ${outcomeB.unmetConstraints.join('; ')}`
        );
      }

      // Transfer evidence verified on C5-C7
      if (stage === 'C5' || stage === 'C6' || stage === 'C7') {
        assert.equal(outcomeA.transferEvidence?.isTransferAttempt, true);
        assert.equal(outcomeA.transferEvidence?.verified, true);
      }
    }
  });

  it('reports per-constraint explanations clearly when constraints are unmet (e.g. C2 unvaried copy)', () => {
    const config = createDefaultGeneratorConfig({
      skillId: 'melody-imitation-memory',
      seed: 99,
      pedagogicalStage: 'C2',
    });
    assert.ok(config);
    const gen = defaultExerciseRegistry.generate(config);
    assert.equal(gen.ok, true);
    if (!gen.ok || gen.exercise.answerPayload.kind !== 'creative-task') return;

    const exactSeed = gen.exercise.answerPayload.constraints.motifSourceMidis ?? [60, 62, 64, 67];
    const unvariedCopy: CreativeStageNoteEvent[] = exactSeed.map((midi, i) => ({
      midi,
      onsetMs: i * 400,
      durationMs: 380,
    }));

    const outcome = evaluateCreativeTaskAnswer(gen.exercise, { events: unvariedCopy });
    assert.equal(outcome.correct, false);
    assert.ok(outcome.satisfiedConstraints.length >= 1, 'Should report met constraints');
    assert.ok(outcome.unmetConstraints.length >= 1, 'Should explain unmet variation constraint');
  });

  it('preserves creative portfolio versions non-destructively across updates and backup round-trips', () => {
    const baseArtifact = {
      id: 'creative-study-c6-1',
      lessonId: 'melody-imitation-memory',
      activityId: 'stage-c6',
      title: 'Morning Sketch',
      prompt: 'A-B-A short composition in C Major',
      creativeStage: 'C6',
      taskBrief: 'A-B-A short composition in C Major',
      constraintsSummary: ['Form sections A and B structured'],
      notes: [
        { midi: 60, onsetMs: 0, durationMs: 400, section: 'A' as const },
        { midi: 64, onsetMs: 420, durationMs: 400, section: 'A' as const },
        { midi: 72, onsetMs: 840, durationMs: 600, section: 'B' as const },
      ],
      midiSequence: [
        { midi: 60, onsetMs: 0, durationMs: 400, section: 'A' as const },
        { midi: 64, onsetMs: 420, durationMs: 400, section: 'A' as const },
        { midi: 72, onsetMs: 840, durationMs: 600, section: 'B' as const },
      ],
      reflection: 'Draft 1 established the main triad idea.',
      selfRatings: {
        coherence: 3 as const,
        motifUse: 3 as const,
        contrast: 3 as const,
        phraseShape: 3 as const,
        harmonicFit: 3 as const,
        revisionEffort: 3 as const,
      },
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    const afterV1 = saveCreativePortfolioArtifact(baseArtifact);
    assert.equal(afterV1.length, 1);
    assert.equal(afterV1[0].versions?.length, 1);

    const afterV2 = saveCreativePortfolioArtifact({
      ...baseArtifact,
      title: 'Morning Sketch (Expanded B)',
      notes: [
        ...baseArtifact.notes,
        { midi: 74, onsetMs: 1460, durationMs: 500, section: 'B' as const },
        { midi: 60, onsetMs: 2000, durationMs: 800, section: 'A' as const },
      ],
      reflection: 'Added higher register contrast in B and tonic return.',
      updatedAt: '2026-12-01T10:15:00.000Z',
    });

    assert.equal(afterV2.length, 1);
    assert.equal(afterV2[0].currentVersionNumber, 2);
    assert.equal(afterV2[0].versions?.length, 2, 'Version 1 must NEVER be overwritten');
    assert.equal(afterV2[0].versions?.[0].title, 'Morning Sketch');
    assert.equal(afterV2[0].versions?.[0].notes.length, 3);
    assert.equal(afterV2[0].versions?.[1].title, 'Morning Sketch (Expanded B)');
    assert.equal(afterV2[0].versions?.[1].notes.length, 5);

    const exported = exportProgressJson();
    mockStorage.clear();
    const restored = importProgressJson(exported);
    assert.equal(restored.creativePortfolio.length, 1);
    assert.equal(restored.creativePortfolio[0].versions?.length, 2);
    assert.equal(restored.creativePortfolio[0].versions?.[0].title, 'Morning Sketch');
    assert.equal(loadCreativePortfolio()[0].creativeStage, 'C6');
  });
});
