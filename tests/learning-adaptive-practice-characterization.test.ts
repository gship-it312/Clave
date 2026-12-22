import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView.tsx';
import { PracticeToolbar } from '../src/components/PracticeToolbar.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import {
  type AdaptiveExerciseHistoryEntry,
  appendExerciseHistoryEntry,
  buildCustomExercisePlanItem,
  collectSeenStimulusIds,
  resolveCreativeStageTarget,
  resolveCustomExerciseDifficulty,
  resolveCustomExerciseType,
  selectNextActionablePlanItem,
  selectSkipReplacementPlanItem,
} from '../src/learning/adaptivePracticeHelpers.ts';
import type { ExerciseGeneratorConfig, GeneratedExercise } from '../src/learning/exercise/exerciseTypes.ts';
import type { AdaptivePracticeItem } from '../src/learning/learningRecommendations.ts';
import {
  type ExerciseAttemptSummary,
  createEmptyLearningState,
} from '../src/learning/skillTracker.ts';
import type { SkillEvidence } from '../src/learning/skillTypes.ts';
import type { StageSelectionResult } from '../src/learning/stageProgression.ts';

function makePlanItem(id: string, actionable = true): AdaptivePracticeItem {
  return {
    id,
    role: actionable ? 'due-review' : 'repertoire-optional',
    skillId: actionable ? `skill-${id}` : null,
    skillTitle: `Title ${id}`,
    exerciseType: actionable ? 'staff-note-identification' : null,
    estimatedMinutes: 3,
    priorityScore: 50,
    reason: 'Test reason',
    evidenceSummary: 'Test evidence',
    generatorConfig: actionable ? ({ seed: 1 } as ExerciseGeneratorConfig) : null,
    optional: !actionable,
  };
}

describe('Task 5 Characterization: AdaptivePracticeView baseline', () => {
  it('renders adaptive plan overview, mode tabs, custom generator, and creative briefs cleanly', () => {
    const learningState = createEmptyLearningState();
    const html = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState,
        completedLessonIds: ['lesson-middle-c'],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: () => {},
        preferredSkillId: null,
        onClearPreferredSkill: () => {},
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onUpdatePreferences: () => {},
      })
    );

    assert.match(html, /Your practice for today/);
    assert.match(html, /Practice workspace mode/);
    assert.match(html, /Adaptive Practice/);
    assert.match(html, /Repertoire Studio/);
    assert.match(html, /Generate a Custom Exercise/);
    assert.match(html, /Creative Independence Briefs \(C1–C7\)/);
  });

  it('renders repertoire studio mode tab and keeps global key highlights toggle visible', () => {
    const learningState = createEmptyLearningState();
    const html = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState,
        completedLessonIds: ['lesson-middle-c'],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'repertoire',
        onChangePracticeModeTab: () => {},
        preferredSkillId: null,
        onClearPreferredSkill: () => {},
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onUpdatePreferences: () => {},
      })
    );

    assert.match(html, />Controls</);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /Wait Mode/);
    assert.doesNotMatch(html, /Your practice for today/);

    const openToolbarHtml = renderToStaticMarkup(
      React.createElement(PracticeToolbar, {
        practiceModeTab: 'repertoire',
        onChangePracticeModeTab: () => {},
        sessionMinutes: 10,
        onChangeSessionMinutes: () => {},
        hintsEnabledByDefault: true,
        onToggleHints: () => {},
        showInstructionalKeyHighlights: false,
        onToggleKeyHighlights: () => {},
        isSightReadingChallenge: false,
        onToggleSightReadingChallenge: () => {},
        continuousFeatureEnabled: true,
        effectiveLayoutMode: 'continuous',
        onChangeLayoutMode: () => {},
        midiNavigationEnabled: false,
        onOpenNavigationSettings: () => {},
        initialControlsOpen: true,
      })
    );
    assert.match(openToolbarHtml, /Key Highlights Off/);
    assert.match(openToolbarHtml, /data-testid="controls-active-badge"[^>]*>1</);
  });

  it('surfaces unavailable override notice when preferredSkillId is not enabled', () => {
    const learningState = createEmptyLearningState();
    const html = renderToStaticMarkup(
      React.createElement(AdaptivePracticeView, {
        learningState,
        completedLessonIds: ['lesson-middle-c'],
        activePiece: BUILTIN_REPERTOIRE[0],
        practiceModeTab: 'adaptive',
        onChangePracticeModeTab: () => {},
        preferredSkillId: 'non-existent-skill-id',
        onClearPreferredSkill: () => {},
        sustainActive: false,
        onSustainToggle: () => {},
        onTriggerNoteOn: () => {},
        onTriggerNoteOff: () => {},
        registerPracticeNoteHandler: () => {},
        onAttemptRecorded: () => {},
        onSessionComplete: () => {},
        onOpenLibrary: () => {},
        onUpdatePreferences: () => {},
      })
    );

    assert.match(html, /Dismiss/);
  });

  it('collects deduplicated stimulus IDs and fingerprints from exposures and attempts', () => {
    const attempts = [
      { stimulusId: 'stim-2', fingerprint: 'fp-2' },
      { stimulusId: 'stim-1', fingerprint: 'fp-3' },
    ] as unknown as ExerciseAttemptSummary[];
    assert.deepEqual(
      collectSeenStimulusIds(['stim-1', 'fp-1'], attempts).sort(),
      ['fp-1', 'fp-2', 'fp-3', 'stim-1', 'stim-2']
    );
  });

  it('resolves custom exercise type, difficulty, and creative targets deterministically', () => {
    const stageSelection = {
      recommendedExerciseType: 'keyboard-note-finding',
      selectedStage: 'stage-1',
      selectedStageLabel: 'Stage 1',
      status: 'in-progress',
    } as unknown as StageSelectionResult;

    assert.equal(
      resolveCustomExerciseType({
        customExerciseType: 'auto',
        supportedTypes: ['staff-note-identification', 'keyboard-note-finding'],
        stageSelection,
      }),
      'keyboard-note-finding'
    );
    assert.equal(
      resolveCustomExerciseType({
        customExerciseType: 'staff-note-identification',
        supportedTypes: ['staff-note-identification', 'keyboard-note-finding'],
        stageSelection,
      }),
      'staff-note-identification'
    );
    assert.equal(
      resolveCustomExerciseType({
        customExerciseType: 'scale-practice',
        supportedTypes: ['staff-note-identification'],
        stageSelection: null,
      }),
      'staff-note-identification'
    );

    const highEvidence = { recentAccuracy: 0.9, attempts: 4, estimatedStatus: 'developing' } as unknown as SkillEvidence;
    const lowEvidence = { recentAccuracy: 0.6, attempts: 5, estimatedStatus: 'developing' } as unknown as SkillEvidence;
    assert.equal(resolveCustomExerciseDifficulty([1, 3], highEvidence), 2);
    assert.equal(resolveCustomExerciseDifficulty([3, 3], highEvidence), 3);
    assert.equal(resolveCustomExerciseDifficulty([1, 3], lowEvidence), 1);
    assert.equal(resolveCustomExerciseDifficulty(undefined, highEvidence), 1);

    const customItem = buildCustomExercisePlanItem({
      skillId: 'treble-clef-lines-spaces',
      skillTitle: 'Treble Clef',
      exerciseType: 'staff-note-identification',
      evidence: highEvidence,
      config: { seed: 42 } as ExerciseGeneratorConfig,
      stageSelection,
    });
    assert.equal(customItem.id, 'custom-treble-clef-lines-spaces-staff-note-identification');
    assert.equal(customItem.pedagogicalStageLabel, 'Stage 1');
    assert.equal(customItem.evidenceSummary, '4 prior attempts · status: developing');

    assert.deepEqual(resolveCreativeStageTarget('C3'), {
      targetSkillId: 'chord-progressions-diatonic',
      chosenType: 'hand-coordination',
    });
    assert.deepEqual(resolveCreativeStageTarget('C1'), {
      targetSkillId: 'melody-imitation-memory',
      chosenType: 'melody-imitation',
    });
  });

  it('appends capped exercise history entries and selects next/skip plan items safely', () => {
    const entry = (key: string): AdaptiveExerciseHistoryEntry => ({
      key,
      planItem: makePlanItem(key),
      exercise: { id: key } as GeneratedExercise,
      outcome: null,
      attemptRecorded: false,
    });

    const first = appendExerciseHistoryEntry({
      history: [],
      currentIndex: -1,
      entry: entry('a'),
      maxEntries: 2,
    });
    const second = appendExerciseHistoryEntry({
      history: first.nextHistory,
      currentIndex: first.nextIndex,
      entry: entry('b'),
      maxEntries: 2,
    });
    const third = appendExerciseHistoryEntry({
      history: second.nextHistory,
      currentIndex: second.nextIndex,
      entry: entry('c'),
      maxEntries: 2,
    });
    assert.deepEqual(third.nextHistory.map((e) => e.key), ['b', 'c']);
    assert.equal(third.nextIndex, 1);

    const rewound = appendExerciseHistoryEntry({
      history: third.nextHistory,
      currentIndex: 0,
      entry: entry('d'),
      maxEntries: 2,
    });
    assert.deepEqual(rewound.nextHistory.map((e) => e.key), ['b', 'd']);

    const items = [makePlanItem('1', true), makePlanItem('opt', false), makePlanItem('2', true)];
    assert.equal(selectNextActionablePlanItem(items, '1')?.id, '2');
    assert.equal(selectNextActionablePlanItem(items, '2')?.id, '1');
    assert.equal(selectSkipReplacementPlanItem(items, '1')?.id, '2');
    assert.equal(selectSkipReplacementPlanItem([makePlanItem('opt', false)], undefined), null);
  });
});
