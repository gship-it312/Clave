import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  validateGeneratedExercise,
  validateGeneratorConfig,
} from '../src/learning/exercise/exerciseValidator.ts';
import type { ExerciseGeneratorConfig, GeneratedExercise } from '../src/learning/exercise/exerciseTypes.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';

function pickFirstSkillForType(exerciseType: ExerciseGeneratorConfig['exerciseType']) {
  const found = SKILL_CATALOG.find((s) => s.supportedExerciseTypes.includes(exerciseType));
  assert.ok(found, `Expected at least one skill supporting "${exerciseType}"`);
  return found.id;
}

describe('Task 5 Characterization: exerciseValidator public contract', () => {
  it('validates generator config constraints and rejects invalid bounds', () => {
    const skillId = pickFirstSkillForType('staff-note-identification');
    const validCfg: ExerciseGeneratorConfig = {
      generatorId: 'char-gen',
      seed: 42,
      difficulty: 3,
      exerciseType: 'staff-note-identification',
      targetSkillIds: [skillId],
      constraints: {
        minMidi: 48,
        maxMidi: 72,
        hand: 'right',
        tempoBpm: 90,
        timeSignature: [4, 4],
        bars: 2,
        choiceCount: 4,
        sharpsOrFlats: 0,
        allowAccidentals: false,
        allowLedgerLines: false,
        hintAvailable: true,
      },
    };
    assert.deepEqual(validateGeneratorConfig(validCfg), { valid: true, errors: [] });

    const invalidCfg: ExerciseGeneratorConfig = {
      ...validCfg,
      generatorId: '  ',
      difficulty: 15,
      constraints: {
        ...validCfg.constraints,
        minMidi: 10,
        maxMidi: 120,
        tempoBpm: 300,
        timeSignature: [4, 3],
        bars: 20,
        choiceCount: 1,
        sharpsOrFlats: 9,
      },
    };
    const res = validateGeneratorConfig(invalidCfg);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('generatorId')));
    assert.ok(res.errors.some((e) => e.includes('difficulty')));
    assert.ok(res.errors.some((e) => e.includes('MIDI pitch range')));
    assert.ok(res.errors.some((e) => e.includes('tempoBpm')));
    assert.ok(res.errors.some((e) => e.includes('timeSignature')));
    assert.ok(res.errors.some((e) => e.includes('bars')));
    assert.ok(res.errors.some((e) => e.includes('choiceCount')));
    assert.ok(res.errors.some((e) => e.includes('sharpsOrFlats')));
  });

  it('validates note-recognition and keyboard-finding payloads and rejects mismatches', () => {
    const skillId = pickFirstSkillForType('staff-note-identification');
    const baseExercise: GeneratedExercise = {
      id: 'ex-char-1',
      fingerprint: 'fp-char-1',
      generatorId: 'char-gen',
      generatorVersion: 1,
      seed: 1,
      difficulty: 1,
      difficultyLabel: 'Foundational',
      evaluationProfile: 'default',
      practiceMode: 'wait',
      createdAt: 0,
      exerciseType: 'staff-note-identification',
      title: 'Note Name Check',
      instructions: 'Identify the note.',
      targetSkillIds: [skillId],
      supportingSkillIds: [],
      constraints: {
        minMidi: 48,
        maxMidi: 72,
        hand: 'right',
        tempoBpm: 80,
        timeSignature: [4, 4],
        bars: 1,
        allowAccidentals: false,
        allowLedgerLines: false,
        hintAvailable: true,
      },
      answerPayload: {
        kind: 'note-recognition',
        promptMidi: 60,
        clef: 'treble',
        expectedNoteName: 'C4',
        expectedLetter: 'C',
        choices: ['C4', 'D4', 'E4'],
        acceptAnyOctave: false,
      },
    };
    assert.deepEqual(validateGeneratedExercise(baseExercise), { valid: true, errors: [] });

    const broken: GeneratedExercise = {
      ...baseExercise,
      answerPayload: {
        kind: 'note-recognition',
        promptMidi: 99,
        clef: 'treble',
        expectedNoteName: 'C4',
        expectedLetter: 'C',
        choices: ['D4', 'E4'],
        acceptAnyOctave: false,
      },
    };
    const res = validateGeneratedExercise(broken);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('promptMidi')));
    assert.ok(res.errors.some((e) => e.includes('choices must include')));
  });

  it('validates pedaling and creative-task payload invariants', () => {
    const creativeSkill = pickFirstSkillForType('note-sequence-performance');
    const invalidCreative: GeneratedExercise = {
      id: 'ex-creative-bad',
      fingerprint: 'fp-creative-bad',
      generatorId: 'creative-gen',
      generatorVersion: 1,
      seed: 7,
      difficulty: 2,
      difficultyLabel: 'Foundational',
      evaluationProfile: 'default',
      practiceMode: 'wait',
      createdAt: 0,
      exerciseType: 'note-sequence-performance',
      title: 'Bad C6 Task',
      instructions: 'Compose.',
      targetSkillIds: [creativeSkill],
      supportingSkillIds: [],
      constraints: {
        minMidi: 48,
        maxMidi: 72,
        hand: 'both',
        tempoBpm: 84,
        timeSignature: [4, 4],
        bars: 4,
        allowAccidentals: false,
        allowLedgerLines: false,
        hintAvailable: true,
      },
      answerPayload: {
        kind: 'creative-task',
        creativeStage: 'C6',
        promptText: 'Write ABA',
        allowedPitchClasses: [],
        constraints: {
          minNotes: 0,
          maxNotes: 0,
          minMidi: 72,
          maxMidi: 48,
          requiredFormSections: ['A'],
        },
        targetSkillIds: [],
        evaluatorVersion: '',
        reflectionPrompts: [],
        meter: { beatsPerMeasure: 0, bars: 0 },
        requiredForm: 'A-B',
      } as unknown as GeneratedExercise['answerPayload'],
    };

    const res = validateGeneratedExercise(invalidCreative);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('allowedPitchClasses')));
    assert.ok(res.errors.some((e) => e.includes('minNotes')));
    assert.ok(res.errors.some((e) => e.includes('minMidi < maxMidi')));
    assert.ok(res.errors.some((e) => e.includes('evaluatorVersion')));
    assert.ok(res.errors.some((e) => e.includes('A-B-A')));
  });
});
