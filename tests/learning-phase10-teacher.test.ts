import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExerciseAttemptSummary } from '../src/learning/skillTracker';
import type { PracticeSessionRecord } from '../src/types/music';
import {
  addAssignment,
  addGroup,
  addMeasureNoteComment,
  addStudent,
  buildGroupReport,
  buildStudentReport,
  createEmptyTeacherWorkspace,
  deleteMeasureNoteComment,
  describeTeacherVisibility,
  exportReportAsJson,
  exportStudentReportAsCsv,
  hasTeacherPermission,
  updateAssignmentStatus,
  updateVisibilitySettings,
  type TeacherWorkspaceState,
} from '../src/teacher';

function makeAttempt(id: string, skillId: string, correct: boolean, ts: number): ExerciseAttemptSummary {
  return {
    id,
    exerciseId: `ex-${id}`,
    fingerprint: `fp-${id}`,
    generatorId: 'gen-test',
    generatorVersion: 1,
    seed: 1,
    exerciseType: 'interval-identification',
    targetSkillIds: [skillId],
    supportingSkillIds: [],
    difficulty: 5,
    correct,
    accuracy: correct ? 1 : 0.4,
    usedHint: false,
    responseMs: 1000,
    timingStability: 0.8,
    errorCategories: [],
    timestampMs: ts,
  };
}

function makeSession(id: string, offsetMs: number): PracticeSessionRecord {
  return {
    id,
    pieceId: 'piece-1',
    pieceTitle: 'Test Piece',
    category: 'composition',
    mode: 'wait',
    handFilter: 'both',
    tempoBpm: 90,
    accuracyPct: 90,
    perfectCount: 12,
    earlyCount: 1,
    lateCount: 1,
    missCount: 0,
    avgTimingOffsetMs: offsetMs,
    maxStreak: 10,
    durationSec: 60,
    completedAt: '2026-12-01T12:00:00.000Z',
    weakNotes: {},
  };
}

describe('Phase 10: Teacher Mode (local-first RBAC, assignments, comments, reports)', () => {
  it('enforces least-privilege role permissions and rejects unauthorized mutations', () => {
    assert.equal(hasTeacherPermission('observer', 'view_progress'), true);
    assert.equal(hasTeacherPermission('observer', 'manage_assignments'), false);
    assert.equal(hasTeacherPermission('observer', 'add_comments'), false);
    assert.equal(hasTeacherPermission('student', 'manage_groups'), false);
    assert.equal(hasTeacherPermission('assistant', 'add_comments'), true);
    assert.equal(hasTeacherPermission('assistant', 'manage_assignments'), false);
    assert.equal(hasTeacherPermission('teacher', 'export_reports'), true);

    const ws = createEmptyTeacherWorkspace(); // defaults to student
    assert.throws(() => addGroup(ws, { name: 'Studio A' }));
    assert.throws(() => addAssignment(ws, { title: 'Scales' }));
    assert.throws(() =>
      addMeasureNoteComment(ws, {
        authorName: 'Student',
        targetPieceId: 'piece-1',
        measureNumber: 4,
        body: 'Check fingering',
      })
    );
  });

  it('manages groups, students, assignments, and measure/note comments cleanly', () => {
    let ws: TeacherWorkspaceState = { ...createEmptyTeacherWorkspace(), activeRole: 'teacher' };
    ws = addGroup(ws, { name: 'Tuesday Piano', description: 'Intermediate group' });
    const groupId = ws.groups[0].id;

    ws = addStudent(ws, { displayName: 'Elena', groupId });
    assert.equal(ws.groups[0].studentIds.length, 1);

    ws = addAssignment(ws, {
      title: 'C Major Arpeggios',
      goalDescription: '90% accuracy at 84 BPM',
      targetSkillIds: ['scales-major'],
      groupId,
      studentIds: ws.groups[0].studentIds,
      dueDateIso: '2026-12-30',
    });
    assert.equal(ws.assignments.length, 1);
    const asgId = ws.assignments[0].id;
    ws = updateAssignmentStatus(ws, asgId, 'completed');
    assert.equal(ws.assignments[0].status, 'completed');

    ws = addMeasureNoteComment(ws, {
      authorName: 'Prof. Ionescu',
      targetPieceId: 'minuet-g',
      measureNumber: 8,
      noteId: 'n-12',
      body: 'Keep the wrist relaxed on the turn.',
    });
    assert.equal(ws.comments.length, 1);
    assert.equal(ws.comments[0].measureNumber, 8);
    assert.equal(ws.comments[0].noteId, 'n-12');

    ws = deleteMeasureNoteComment(ws, ws.comments[0].id);
    assert.equal(ws.comments.length, 0);
  });

  it('respects explicit teacher visibility settings and exports safe JSON/CSV reports', () => {
    let ws: TeacherWorkspaceState = { ...createEmptyTeacherWorkspace(), activeRole: 'teacher' };
    ws = addGroup(ws, { name: 'Solo Studio', studentIds: ['local-student'] });
    ws = addAssignment(ws, { title: '=SUM(1,2) Drill', targetSkillIds: ['intervals-basic'] });
    ws = addMeasureNoteComment(ws, {
      authorName: 'Teacher',
      targetPieceId: 'piece-1',
      measureNumber: 3,
      body: 'Count subdivision aloud.',
    });

    const attempts = [
      makeAttempt('a1', 'intervals-basic', true, 1000),
      makeAttempt('a2', 'intervals-basic', false, 2000),
      makeAttempt('a3', '=evil-skill', true, 3000),
    ];
    const sessions = [makeSession('s1', -12), makeSession('s2', -8)];

    const fullReport = buildStudentReport(ws, 'local-student', attempts, sessions);
    assert.equal(fullReport.attemptCount, 3);
    assert.equal(fullReport.sessionCount, 2);
    assert.equal(fullReport.avgTimingOffsetMs, -10);
    assert.equal(fullReport.comments.length, 1);
    assert.equal(fullReport.visibility.requireCloudSync, false);

    // Safe CSV neutralizes formula injection
    const csv = exportStudentReportAsCsv(fullReport);
    assert.ok(csv.includes('"\'=evil-skill"'));
    assert.ok(exportReportAsJson(fullReport).includes('"reportType": "student"'));

    // Hide attempt history, timing, sessions, comments
    ws = updateVisibilitySettings(ws, {
      shareAttemptHistory: false,
      shareTimingStats: false,
      sharePracticeSessions: false,
      shareComments: false,
    });
    const visSummary = describeTeacherVisibility(ws.visibility);
    assert.equal(visSummary.cloudSyncRequired, false);
    assert.equal(visSummary.hiddenItems.length, 4);

    const restricted = buildStudentReport(ws, 'local-student', attempts, sessions);
    assert.equal(restricted.attemptCount, null);
    assert.equal(restricted.sessionCount, null);
    assert.equal(restricted.avgTimingOffsetMs, null);
    assert.equal(restricted.comments.length, 0);

    const groupReport = buildGroupReport(ws, ws.groups[0].id, attempts, sessions);
    assert.equal(groupReport.reportType, 'group');
    assert.equal(groupReport.memberCount, 1);
    assert.equal(groupReport.studentReports[0].attemptCount, null);
  });
});
