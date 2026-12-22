import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LEARNING_PREFERENCES,
  MAX_EXERCISE_ATTEMPTS,
  aggregateSkillEvidence,
  classifyAttemptEvidenceCategory,
  createEmptyLearningState,
  isQuarantinedAttempt,
  normalizeExerciseAttemptSummary,
  normalizeLearningState,
  recordExerciseAttempt,
  refreshAllSkillStatuses,
  resolveAttemptAssistanceLevel,
  resolveAttemptItemId,
  resolveAttemptSourceCategory,
  resolveFlowCountInMode,
  resolveFlowStartOnFirstCorrectNote,
  resolveMidiNavigationMapping,
  resolvePracticeLayoutMode,
  resolvePracticeShortcuts,
  resolveShowInstructionalKeyHighlights,
  syncLessonIntroductions,
} from '../src/learning/skillTracker.ts';
import { SKILL_CATALOG } from '../src/learning/skillCatalog.ts';

describe('Task 5 Characterization: skillTracker public contract', () => {
  const sampleSkillId = SKILL_CATALOG[0]!.id;

  it('preserves defaults, empty state factory, and preference resolvers', () => {
    assert.equal(MAX_EXERCISE_ATTEMPTS, 300);
    assert.equal(DEFAULT_LEARNING_PREFERENCES.dailyGoalMinutes, 10);
    const empty = createEmptyLearningState();
    assert.deepEqual(empty.attemptSummaries, []);
    assert.equal(empty.preferences.hintsEnabledByDefault, true);
    assert.equal(resolveShowInstructionalKeyHighlights(undefined), true);
    assert.equal(resolveShowInstructionalKeyHighlights({ showInstructionalKeyHighlights: false }), false);
    assert.equal(resolvePracticeLayoutMode(undefined), DEFAULT_LEARNING_PREFERENCES.practiceLayoutMode);
    assert.ok(resolvePracticeShortcuts(undefined));
    assert.ok(resolveMidiNavigationMapping(undefined));
    assert.ok(resolveFlowCountInMode(undefined));
    assert.equal(resolveFlowStartOnFirstCorrectNote(undefined), false);
    assert.equal(resolveFlowStartOnFirstCorrectNote({ flowStartOnFirstCorrectNote: true }), true);
  });

  it('normalizes attempts, classifies evidence categories, and sanitizes corrupt learning state', () => {
    const normalized = normalizeExerciseAttemptSummary({
      id: 'att-1',
      exerciseId: 'ex-1',
      fingerprint: 'fp-1',
      generatorId: 'gen-1',
      generatorVersion: 1,
      seed: 7,
      exerciseType: 'staff-note-identification',
      targetSkillIds: [sampleSkillId],
      supportingSkillIds: [],
      difficulty: 2,
      correct: true,
      accuracy: 0.95,
      usedHint: false,
      responseMs: 1200,
      timingStability: 0.9,
      errorCategories: [],
      timestampMs: 1_700_000_000_000,
    });
    assert.ok(normalized);
    assert.equal(resolveAttemptAssistanceLevel(normalized), 'none');
    assert.equal(resolveAttemptSourceCategory(normalized), 'lesson');
    assert.equal(resolveAttemptItemId(normalized), 'fp-1');
    assert.equal(classifyAttemptEvidenceCategory(normalized, []), 'acquisition');
    assert.equal(
      classifyAttemptEvidenceCategory(
        { ...normalized, timestampMs: normalized.timestampMs + 60_000 },
        [normalized]
      ),
      'independence'
    );
    assert.equal(isQuarantinedAttempt(normalized), false);
    assert.equal(isQuarantinedAttempt({ ...normalized, evidenceConfidence: 0.2 }), true);

    assert.equal(normalizeExerciseAttemptSummary({ id: '' }), null);

    const sanitized = normalizeLearningState({
      skillEvidence: 'bad',
      reviewStates: null,
      attemptSummaries: [normalized, { id: '' }],
      recentFingerprints: ['fp-1', ''],
      preferences: { dailyGoalMinutes: 999 },
    });
    assert.equal(sanitized.attemptSummaries.length, 1);
    assert.deepEqual(sanitized.recentFingerprints, ['fp-1']);
    assert.equal(sanitized.preferences.dailyGoalMinutes, 60);
  });

  it('records attempts, aggregates evidence, syncs lesson introductions, and refreshes statuses', () => {
    const now = 1_700_000_000_000;
    const base = createEmptyLearningState();
    const withIntro = syncLessonIntroductions(base, ['lesson-middle-c'], now);
    assert.ok(Object.keys(withIntro.skillEvidence).length > 0);

    const afterAttempt = recordExerciseAttempt(
      withIntro,
      {
        id: 'att-rec-1',
        exerciseId: 'ex-rec-1',
        fingerprint: 'fp-rec-1',
        generatorId: 'gen-1',
        generatorVersion: 1,
        seed: 1,
        exerciseType: 'staff-note-identification',
        targetSkillIds: [sampleSkillId],
        supportingSkillIds: [],
        difficulty: 1,
        correct: true,
        accuracy: 1,
        usedHint: false,
        responseMs: 900,
        timingStability: 0.95,
        errorCategories: [],
        timestampMs: now + 1000,
      },
      ['lesson-middle-c']
    );
    assert.equal(afterAttempt.attemptSummaries.length, 1);
    assert.equal(afterAttempt.skillEvidence[sampleSkillId]?.attempts, 1);
    assert.ok(afterAttempt.reviewStates[sampleSkillId]);

    const agg = aggregateSkillEvidence({
      skillId: sampleSkillId,
      attemptsForSkill: afterAttempt.attemptSummaries,
      existingEvidence: afterAttempt.skillEvidence[sampleSkillId],
      reviewState: afterAttempt.reviewStates[sampleSkillId],
      isLessonIntroduced: true,
      nowMs: now + 2000,
    });
    assert.equal(agg.attempts, 1);
    assert.equal(agg.recentAccuracy, 1);

    const refreshed = refreshAllSkillStatuses(afterAttempt, ['lesson-middle-c'], now + 3000);
    assert.equal(Object.keys(refreshed).length, SKILL_CATALOG.length);
  });
});
