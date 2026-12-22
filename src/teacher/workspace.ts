import type { ExerciseAttemptSummary } from '../learning/skillTracker';
import type { PracticeSessionRecord } from '../types/music';
import { DEFAULT_VISIBILITY_SETTINGS, hasTeacherPermission } from './permissions';
import {
  TEACHER_WORKSPACE_SCHEMA_VERSION,
  type AssignmentStatus,
  type GroupProgressReport,
  type MeasureNoteComment,
  type SkillProgressRow,
  type StudentProgressReport,
  type TeacherAssignment,
  type TeacherGroup,
  type TeacherStudent,
  type TeacherVisibilitySettings,
  type TeacherWorkspaceState,
} from './types';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function csvSafeCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection characters
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function createEmptyTeacherWorkspace(): TeacherWorkspaceState {
  return {
    schemaVersion: TEACHER_WORKSPACE_SCHEMA_VERSION,
    workspaceName: 'Local Studio Workspace',
    activeRole: 'student',
    groups: [],
    students: [
      {
        id: 'local-student',
        displayName: 'Local Learner',
        role: 'student',
        visibility: { ...DEFAULT_VISIBILITY_SETTINGS },
        createdAtIso: new Date().toISOString(),
      },
    ],
    assignments: [],
    comments: [],
    visibility: { ...DEFAULT_VISIBILITY_SETTINGS },
  };
}

export function addGroup(
  state: TeacherWorkspaceState,
  input: { name: string; description?: string; studentIds?: string[] }
): TeacherWorkspaceState {
  if (!hasTeacherPermission(state.activeRole, 'manage_groups')) {
    throw new Error(`Role "${state.activeRole}" does not have permission to manage groups.`);
  }
  const group: TeacherGroup = {
    id: makeId('grp'),
    name: input.name.trim() || 'Untitled Group',
    description: (input.description ?? '').trim(),
    studentIds: Array.from(new Set(input.studentIds ?? [])),
    createdAtIso: new Date().toISOString(),
  };
  return { ...state, groups: [...state.groups, group] };
}

export function addStudent(
  state: TeacherWorkspaceState,
  input: { displayName: string; groupId?: string | null }
): TeacherWorkspaceState {
  if (!hasTeacherPermission(state.activeRole, 'manage_groups')) {
    throw new Error(`Role "${state.activeRole}" does not have permission to add students.`);
  }
  const student: TeacherStudent = {
    id: makeId('stu'),
    displayName: input.displayName.trim() || 'Student',
    role: 'student',
    visibility: { ...state.visibility },
    createdAtIso: new Date().toISOString(),
  };
  const groups = input.groupId
    ? state.groups.map((g) =>
        g.id === input.groupId
          ? { ...g, studentIds: Array.from(new Set([...g.studentIds, student.id])) }
          : g
      )
    : state.groups;
  return { ...state, students: [...state.students, student], groups };
}

export function addAssignment(
  state: TeacherWorkspaceState,
  input: {
    title: string;
    goalDescription?: string;
    targetSkillIds?: string[];
    pieceId?: string | null;
    groupId?: string | null;
    studentIds?: string[];
    dueDateIso?: string | null;
  }
): TeacherWorkspaceState {
  if (!hasTeacherPermission(state.activeRole, 'manage_assignments')) {
    throw new Error(`Role "${state.activeRole}" does not have permission to create assignments.`);
  }
  const assignment: TeacherAssignment = {
    id: makeId('asg'),
    groupId: input.groupId ?? null,
    studentIds: Array.from(new Set(input.studentIds ?? ['local-student'])),
    title: input.title.trim() || 'Practice Assignment',
    goalDescription: (input.goalDescription ?? '').trim(),
    targetSkillIds: input.targetSkillIds?.filter(Boolean) ?? [],
    pieceId: input.pieceId ?? null,
    dueDateIso: input.dueDateIso ?? null,
    status: 'assigned',
    createdAtIso: new Date().toISOString(),
  };
  return { ...state, assignments: [assignment, ...state.assignments] };
}

export function updateAssignmentStatus(
  state: TeacherWorkspaceState,
  assignmentId: string,
  status: AssignmentStatus
): TeacherWorkspaceState {
  return {
    ...state,
    assignments: state.assignments.map((a) => (a.id === assignmentId ? { ...a, status } : a)),
  };
}

export function addMeasureNoteComment(
  state: TeacherWorkspaceState,
  input: {
    authorName: string;
    targetPieceId: string;
    measureNumber: number;
    noteId?: string | null;
    body: string;
  }
): TeacherWorkspaceState {
  if (!hasTeacherPermission(state.activeRole, 'add_comments')) {
    throw new Error(`Role "${state.activeRole}" does not have permission to add comments.`);
  }
  const body = input.body.trim();
  if (!body) return state;
  const comment: MeasureNoteComment = {
    id: makeId('cmt'),
    authorName: input.authorName.trim() || 'Teacher',
    authorRole: state.activeRole,
    targetPieceId: input.targetPieceId.trim() || 'general',
    measureNumber: Math.max(1, Math.round(input.measureNumber || 1)),
    noteId: input.noteId?.trim() || null,
    body,
    createdAtIso: new Date().toISOString(),
  };
  return { ...state, comments: [comment, ...state.comments] };
}

export function deleteMeasureNoteComment(
  state: TeacherWorkspaceState,
  commentId: string
): TeacherWorkspaceState {
  if (!hasTeacherPermission(state.activeRole, 'add_comments')) {
    throw new Error(`Role "${state.activeRole}" does not have permission to delete comments.`);
  }
  return { ...state, comments: state.comments.filter((c) => c.id !== commentId) };
}

export function updateVisibilitySettings(
  state: TeacherWorkspaceState,
  patch: Partial<Omit<TeacherVisibilitySettings, 'requireCloudSync'>>
): TeacherWorkspaceState {
  const next: TeacherVisibilitySettings = {
    ...state.visibility,
    ...patch,
    requireCloudSync: false,
  };
  return {
    ...state,
    visibility: next,
    students: state.students.map((s) =>
      s.id === 'local-student' ? { ...s, visibility: next } : s
    ),
  };
}

export function buildSkillProgressSummary(
  attempts: readonly ExerciseAttemptSummary[]
): SkillProgressRow[] {
  const bySkill = new Map<string, { attempts: number; correct: number; lastTs: number }>();
  for (const att of attempts) {
    const skillId = att.targetSkillIds[0] ?? 'general-practice';
    const cur = bySkill.get(skillId) ?? { attempts: 0, correct: 0, lastTs: 0 };
    cur.attempts += 1;
    if (att.correct) cur.correct += 1;
    if (att.timestampMs > cur.lastTs) cur.lastTs = att.timestampMs;
    bySkill.set(skillId, cur);
  }
  return Array.from(bySkill.entries())
    .map(([skillId, agg]) => ({
      skillId,
      attempts: agg.attempts,
      correctCount: agg.correct,
      accuracyPct: agg.attempts > 0 ? Math.round((agg.correct / agg.attempts) * 100) : 0,
      lastTimestampMs: agg.lastTs,
    }))
    .sort((a, b) => b.attempts - a.attempts);
}

/**
 * Generates a student progress report strictly honoring explicit visibility toggles.
 */
export function buildStudentReport(
  state: TeacherWorkspaceState,
  studentId: string,
  attempts: readonly ExerciseAttemptSummary[],
  sessions: readonly PracticeSessionRecord[]
): StudentProgressReport {
  const student = state.students.find((s) => s.id === studentId);
  const visibility = student?.visibility ?? state.visibility;
  const studentAssignments = state.assignments.filter(
    (a) => a.studentIds.includes(studentId) || a.groupId === null
  );
  const timingOffsets = sessions
    .map((s) => s.avgTimingOffsetMs)
    .filter((v): v is number => Number.isFinite(v));
  const avgTiming =
    visibility.shareTimingStats && timingOffsets.length > 0
      ? Math.round((timingOffsets.reduce((s, v) => s + v, 0) / timingOffsets.length) * 10) / 10
      : null;

  return {
    reportType: 'student',
    generatedAtIso: new Date().toISOString(),
    studentId,
    studentName: student?.displayName ?? studentId,
    visibility: { ...visibility, requireCloudSync: false },
    assignmentCount: studentAssignments.length,
    completedAssignmentCount: studentAssignments.filter((a) => a.status === 'completed').length,
    skillProgress: visibility.shareSkillProgress ? buildSkillProgressSummary(attempts) : [],
    attemptCount: visibility.shareAttemptHistory ? attempts.length : null,
    sessionCount: visibility.sharePracticeSessions ? sessions.length : null,
    avgTimingOffsetMs: avgTiming,
    comments: visibility.shareComments ? state.comments : [],
  };
}

export function buildGroupReport(
  state: TeacherWorkspaceState,
  groupId: string,
  attempts: readonly ExerciseAttemptSummary[],
  sessions: readonly PracticeSessionRecord[]
): GroupProgressReport {
  const group = state.groups.find((g) => g.id === groupId);
  const memberIds = group?.studentIds ?? [];
  return {
    reportType: 'group',
    generatedAtIso: new Date().toISOString(),
    groupId,
    groupName: group?.name ?? groupId,
    memberCount: memberIds.length,
    assignments: state.assignments.filter((a) => a.groupId === groupId),
    studentReports: memberIds.map((id) => buildStudentReport(state, id, attempts, sessions)),
  };
}

export function exportReportAsJson(report: StudentProgressReport | GroupProgressReport): string {
  return JSON.stringify(report, null, 2);
}

export function exportStudentReportAsCsv(report: StudentProgressReport): string {
  const header = ['skill_id', 'attempts', 'correct_count', 'accuracy_pct', 'last_timestamp_ms'].join(',');
  const rows = report.skillProgress.map((r) =>
    [
      csvSafeCell(r.skillId),
      csvSafeCell(r.attempts),
      csvSafeCell(r.correctCount),
      csvSafeCell(r.accuracyPct),
      csvSafeCell(r.lastTimestampMs),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
