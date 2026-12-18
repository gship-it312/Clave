import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import {
  analyzeComposition,
  derivePiecePracticeSkillFeedback,
} from '../src/compositionIntelligence/index.ts';
import type { CompositionAnalysis } from '../src/compositionIntelligence/types/index.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import { summarizeSession } from '../src/engine/practiceEngine.ts';
import {
  createEmptyLearningState,
  recordExerciseAttempt,
} from '../src/learning/skillTracker.ts';
import type { NoteAttempt, Piece } from '../src/types/music.ts';

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

function buildPerfectAttemptsForPiece(
  piece: Piece,
  inputSource: NoteAttempt['inputSource'] = 'midi'
): NoteAttempt[] {
  return piece.notes.map((n, idx) => ({
    noteId: n.id,
    expectedMidi: n.midi,
    playedMidi: n.midi,
    judgment: 'perfect',
    timingOffsetMs: idx % 2 === 0 ? 8 : -6,
    timestamp: 1765770000000 + idx * 450,
    velocity: 84,
    inputSource,
  }));
}

describe('Composition Intelligence Phase 6: Defensible Piece-Practice Skill Feedback', () => {
  const twoHandPiece =
    BUILTIN_REPERTOIRE.find(
      (p) =>
        p.notes.some((n) => n.hand === 'right') &&
        p.notes.some((n) => n.hand === 'left') &&
        p.notes.length >= 12
    ) ?? BUILTIN_REPERTOIRE[1];

  const analysis = analyzeComposition(twoHandPiece, { sourceKind: 'clave-score' });

  test('credits eligible skills from timed Tempo Flow practice as practiced-repertoire without transfer inflation', () => {
    const frozenPiece = deepFreeze(JSON.parse(JSON.stringify(twoHandPiece))) as Piece;
    const frozenAnalysis = deepFreeze(
      JSON.parse(JSON.stringify(analysis))
    ) as CompositionAnalysis;
    const attempts = buildPerfectAttemptsForPiece(frozenPiece, 'midi');
    const record = summarizeSession({
      piece: frozenPiece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: frozenPiece.defaultTempo,
      attempts,
      maxStreak: attempts.length,
      durationSec: 24,
      weakNotes: {},
    });

    const report = derivePiecePracticeSkillFeedback({
      piece: frozenPiece,
      analysis: frozenAnalysis,
      record,
      attempts,
      loopRange: null,
      usedVisualKeyLabels: false,
    });

    assert.ok(report.updatedSkillIds.length >= 1);
    assert.ok(report.attemptSummary);
    assert.equal(report.attemptSummary.stimulusSourceCategory, 'practiced-repertoire');
    assert.equal(report.attemptSummary.exposureStatus, 'rehearsed');
    assert.equal(report.attemptSummary.isTransferAttempt, false);
    assert.equal(report.attemptSummary.isFirstAttempt, false);
    assert.equal(report.attemptSummary.assistanceLevel, 'none');

    // Recording into skillTracker updates targeted skill evidence honestly without granting instant mastery
    const updatedState = recordExerciseAttempt(
      createEmptyLearningState(),
      report.attemptSummary,
      []
    );
    for (const sid of report.updatedSkillIds) {
      const ev = updatedState.skillEvidence[sid];
      assert.ok(ev);
      assert.equal(ev.attempts, 1);
      assert.equal(ev.transferCount ?? 0, 0);
      assert.notEqual(ev.estimatedStatus, 'fluent');
      assert.notEqual(ev.estimatedStatus, 'consistent');
    }
  });

  test('blocks timing/coordination updates in untimed Wait Mode and keeps Wait Mode reading guided', () => {
    const attempts = buildPerfectAttemptsForPiece(twoHandPiece, 'qwerty');
    const waitRecord = summarizeSession({
      piece: twoHandPiece,
      mode: 'wait',
      handFilter: 'both',
      tempoBpm: twoHandPiece.defaultTempo,
      attempts,
      maxStreak: attempts.length,
      durationSec: 32,
      weakNotes: {},
    });

    const syntheticAnalysis: CompositionAnalysis = {
      ...analysis,
      skillRequirements: [
        {
          ruleId: 'test-treble',
          skillId: 'treble-clef-lines-spaces',
          importance: 'essential',
          estimatedDemand: 3.0,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Treble notes present.',
        },
        {
          ruleId: 'test-rhythm',
          skillId: 'rhythm-basic-durations',
          importance: 'essential',
          estimatedDemand: 3.0,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Quarter and eighth notes present.',
        },
        {
          ruleId: 'test-two-hand',
          skillId: 'two-hand-melody-accompaniment',
          importance: 'essential',
          estimatedDemand: 3.5,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Both hands active.',
        },
      ],
    };

    const report = derivePiecePracticeSkillFeedback({
      piece: twoHandPiece,
      analysis: syntheticAnalysis,
      record: waitRecord,
      attempts,
      usedVisualKeyLabels: true,
    });

    assert.equal(report.updatedSkillIds.includes('treble-clef-lines-spaces'), true);
    assert.equal(report.updatedSkillIds.includes('rhythm-basic-durations'), false);
    assert.equal(report.updatedSkillIds.includes('two-hand-melody-accompaniment'), false);
    assert.ok(report.attemptSummary);
    assert.equal(report.attemptSummary.assistanceLevel, 'guided');
    assert.equal(report.attemptSummary.usedHint, true);

    // Even repeating guided Wait Mode many times never yields independent unassisted consistent mastery
    let state = createEmptyLearningState();
    for (let i = 0; i < 6; i++) {
      state = recordExerciseAttempt(state, {
        ...report.attemptSummary,
        id: `wait-run-${i}`,
        sessionId: `sess-${i}`,
        timestampMs: 1765770000000 + i * 36 * 60 * 60 * 1000,
      });
    }
    const trebleEv = state.skillEvidence['treble-clef-lines-spaces'];
    assert.equal(trebleEv.independentCorrectCount, 0);
    assert.notEqual(trebleEv.estimatedStatus, 'consistent');
    assert.notEqual(trebleEv.estimatedStatus, 'fluent');
  });

  test('rejects mouse-only clicks, tiny fragments (< 4 notes), and unreviewed provisional MIDI hand splits', () => {
    const attempts = buildPerfectAttemptsForPiece(twoHandPiece, 'mouse');
    const mouseRecord = summarizeSession({
      piece: twoHandPiece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: twoHandPiece.defaultTempo,
      attempts,
      maxStreak: attempts.length,
      durationSec: 20,
      weakNotes: {},
    });

    const mouseReport = derivePiecePracticeSkillFeedback({
      piece: twoHandPiece,
      analysis,
      record: mouseRecord,
      attempts,
    });
    assert.equal(mouseReport.updatedSkillIds.length, 0);
    assert.equal(mouseReport.attemptSummary, null);

    // Tiny fragment (< 4 notes)
    const shortAttempts = buildPerfectAttemptsForPiece(twoHandPiece, 'midi').slice(0, 3);
    const shortRecord = summarizeSession({
      piece: twoHandPiece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: twoHandPiece.defaultTempo,
      attempts: shortAttempts,
      maxStreak: 3,
      durationSec: 4,
      weakNotes: {},
    });
    const shortReport = derivePiecePracticeSkillFeedback({
      piece: twoHandPiece,
      analysis,
      record: shortRecord,
      attempts: shortAttempts,
    });
    assert.equal(shortReport.attemptSummary, null);

    // Unreviewed provisional hand split blocks hand-specific & two-hand skills
    const provisionalAnalysis: CompositionAnalysis = {
      ...analysis,
      confidence: 'low',
      handProvenance: {
        ...analysis.handProvenance,
        hasProvisionalAssignments: true,
        effectiveConfidence: 'low',
      },
    };
    const flowAttempts = buildPerfectAttemptsForPiece(twoHandPiece, 'midi');
    const flowRecord = summarizeSession({
      piece: twoHandPiece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: twoHandPiece.defaultTempo,
      attempts: flowAttempts,
      maxStreak: flowAttempts.length,
      durationSec: 20,
      weakNotes: {},
    });
    const provReport = derivePiecePracticeSkillFeedback({
      piece: twoHandPiece,
      analysis: provisionalAnalysis,
      record: flowRecord,
      attempts: flowAttempts,
    });
    assert.equal(provReport.attemptSummary, null);
  });

  test('enforces hand-filter scoping and excludes unseen sight-reading, aural, pedal, and incidental skills', () => {
    const rhAttempts = buildPerfectAttemptsForPiece(twoHandPiece, 'midi');
    const rhFlowRecord = summarizeSession({
      piece: twoHandPiece,
      mode: 'flow',
      handFilter: 'right',
      tempoBpm: twoHandPiece.defaultTempo,
      attempts: rhAttempts,
      maxStreak: rhAttempts.length,
      durationSec: 20,
      weakNotes: {},
    });

    const richAnalysis: CompositionAnalysis = {
      ...analysis,
      skillRequirements: [
        {
          ruleId: 'rh',
          skillId: 'treble-clef-lines-spaces',
          importance: 'essential',
          estimatedDemand: 3.0,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Treble reading.',
        },
        {
          ruleId: 'lh',
          skillId: 'bass-clef-lines-spaces',
          importance: 'essential',
          estimatedDemand: 3.0,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Bass reading.',
        },
        {
          ruleId: 'twohand',
          skillId: 'two-hand-melody-accompaniment',
          importance: 'essential',
          estimatedDemand: 3.5,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Two-hand texture.',
        },
        {
          ruleId: 'sight',
          skillId: 'sight-reading-elementary',
          importance: 'useful',
          estimatedDemand: 2.8,
          confidence: 'medium',
          evidenceIds: [],
          explanation: 'Sight reading.',
        },
        {
          ruleId: 'aural',
          skillId: 'melody-imitation-memory',
          importance: 'useful',
          estimatedDemand: 2.5,
          confidence: 'medium',
          evidenceIds: [],
          explanation: 'Melody recall.',
        },
        {
          ruleId: 'pedal',
          skillId: 'pedaling-syncopated-legato',
          importance: 'useful',
          estimatedDemand: 2.5,
          confidence: 'medium',
          evidenceIds: [],
          explanation: 'Pedaling.',
        },
        {
          ruleId: 'incidental',
          skillId: 'accidentals-sharps-flats',
          importance: 'incidental',
          estimatedDemand: 2.0,
          confidence: 'high',
          evidenceIds: [],
          explanation: 'Brief accidental.',
        },
      ],
    };

    const report = derivePiecePracticeSkillFeedback({
      piece: twoHandPiece,
      analysis: richAnalysis,
      record: rhFlowRecord,
      attempts: rhAttempts,
    });

    assert.deepStrictEqual(report.updatedSkillIds, ['treble-clef-lines-spaces']);
    assert.equal(
      report.decisions.find((d) => d.skillId === 'bass-clef-lines-spaces')?.accepted,
      false
    );
    assert.equal(
      report.decisions.find((d) => d.skillId === 'two-hand-melody-accompaniment')?.accepted,
      false
    );
    assert.equal(
      report.decisions.find((d) => d.skillId === 'sight-reading-elementary')?.accepted,
      false
    );
    assert.equal(
      report.decisions.find((d) => d.skillId === 'melody-imitation-memory')?.accepted,
      false
    );
    assert.equal(
      report.decisions.find((d) => d.skillId === 'pedaling-syncopated-legato')?.accepted,
      false
    );
    assert.equal(
      report.decisions.find((d) => d.skillId === 'accidentals-sharps-flats')?.accepted,
      false
    );
  });

  test('enforces module boundaries and clean studio wiring in PracticeWorkspace and AdaptivePracticeView', () => {
    const feedbackSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/compositionIntelligence/feedback/piecePracticeFeedback.ts'),
      'utf8'
    );
    assert.equal(/\b(window|document)\./.test(feedbackSrc), false);
    assert.equal(/from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(feedbackSrc), false);

    const workspaceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PracticeWorkspace.tsx'),
      'utf8'
    );
    assert.ok(workspaceSrc.includes('derivePiecePracticeSkillFeedback'));
    assert.ok(workspaceSrc.includes('onPieceSkillEvidenceRecorded'));
    assert.ok(workspaceSrc.includes('Skill evidence update'));

    const adaptiveSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/AdaptivePracticeView.tsx'),
      'utf8'
    );
    assert.ok(adaptiveSrc.includes('onPieceSkillEvidenceRecorded={onAttemptRecorded}'));
  });
});
