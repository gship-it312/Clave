import {
  DEFAULT_VISIBILITY_SETTINGS,
  TEACHER_WORKSPACE_SCHEMA_VERSION,
  createEmptyTeacherWorkspace,
  type AssignmentStatus,
  type MeasureNoteComment,
  type TeacherAssignment,
  type TeacherGroup,
  type TeacherRole,
  type TeacherStudent,
  type TeacherVisibilitySettings,
  type TeacherWorkspaceState,
} from '../teacher';
import { getSafeStorage, quarantineRaw, reportWriteResult } from './storageHealth';
import { TEACHER_WORKSPACE_KEY, isRecord } from './storageKeys';

const VALID_ROLES = new Set<TeacherRole>(['owner', 'teacher', 'assistant', 'student', 'observer']);
const VALID_ASSIGNMENT_STATUSES = new Set<AssignmentStatus>(['assigned', 'in-progress', 'completed', 'overdue']);

function sanitizeString(value: unknown, fallback: string, maxLen = 200): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeStringArray(value: unknown, maxItems = 100): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) {
      out.add(item.trim().slice(0, 100));
      if (out.size >= maxItems) break;
    }
  }
  return Array.from(out);
}

function normalizeVisibility(raw: unknown): TeacherVisibilitySettings {
  if (!isRecord(raw)) return { ...DEFAULT_VISIBILITY_SETTINGS };
  return {
    shareSkillProgress: raw.shareSkillProgress !== false,
    shareAttemptHistory: raw.shareAttemptHistory !== false,
    shareTimingStats: raw.shareTimingStats !== false,
    sharePracticeSessions: raw.sharePracticeSessions !== false,
    shareComments: raw.shareComments !== false,
    requireCloudSync: false,
  };
}

function normalizeGroup(raw: unknown): TeacherGroup | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  return {
    id: raw.id.trim().slice(0, 80),
    name: sanitizeString(raw.name, 'Untitled Group', 80),
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 300) : '',
    studentIds: sanitizeStringArray(raw.studentIds, 200),
    createdAtIso: sanitizeString(raw.createdAtIso, new Date().toISOString(), 40),
  };
}

function normalizeStudent(raw: unknown): TeacherStudent | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  return {
    id: raw.id.trim().slice(0, 80),
    displayName: sanitizeString(raw.displayName, 'Student', 80),
    role: 'student',
    visibility: normalizeVisibility(raw.visibility),
    createdAtIso: sanitizeString(raw.createdAtIso, new Date().toISOString(), 40),
  };
}

function normalizeAssignment(raw: unknown): TeacherAssignment | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const status: AssignmentStatus =
    typeof raw.status === 'string' && VALID_ASSIGNMENT_STATUSES.has(raw.status as AssignmentStatus)
      ? (raw.status as AssignmentStatus)
      : 'assigned';
  return {
    id: raw.id.trim().slice(0, 80),
    groupId: typeof raw.groupId === 'string' && raw.groupId.trim() ? raw.groupId.trim().slice(0, 80) : null,
    studentIds: sanitizeStringArray(raw.studentIds, 200),
    title: sanitizeString(raw.title, 'Practice Assignment', 120),
    goalDescription: typeof raw.goalDescription === 'string' ? raw.goalDescription.trim().slice(0, 400) : '',
    targetSkillIds: sanitizeStringArray(raw.targetSkillIds, 20),
    pieceId: typeof raw.pieceId === 'string' && raw.pieceId.trim() ? raw.pieceId.trim().slice(0, 120) : null,
    dueDateIso: typeof raw.dueDateIso === 'string' && raw.dueDateIso.trim() ? raw.dueDateIso.trim().slice(0, 40) : null,
    status,
    createdAtIso: sanitizeString(raw.createdAtIso, new Date().toISOString(), 40),
  };
}

function normalizeComment(raw: unknown): MeasureNoteComment | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const body = typeof raw.body === 'string' ? raw.body.trim().slice(0, 1000) : '';
  if (!body) return null;
  const authorRole: TeacherRole =
    typeof raw.authorRole === 'string' && VALID_ROLES.has(raw.authorRole as TeacherRole)
      ? (raw.authorRole as TeacherRole)
      : 'teacher';
  const rawMeasure = typeof raw.measureNumber === 'number' && Number.isFinite(raw.measureNumber) ? raw.measureNumber : 1;
  return {
    id: raw.id.trim().slice(0, 80),
    authorName: sanitizeString(raw.authorName, 'Teacher', 80),
    authorRole,
    targetPieceId: sanitizeString(raw.targetPieceId, 'general', 120),
    measureNumber: Math.max(1, Math.round(rawMeasure)),
    noteId: typeof raw.noteId === 'string' && raw.noteId.trim() ? raw.noteId.trim().slice(0, 80) : null,
    body,
    createdAtIso: sanitizeString(raw.createdAtIso, new Date().toISOString(), 40),
  };
}

export function normalizeTeacherWorkspace(raw: unknown): TeacherWorkspaceState {
  if (!isRecord(raw)) return createEmptyTeacherWorkspace();
  const base = createEmptyTeacherWorkspace();
  const activeRole =
    typeof raw.activeRole === 'string' && VALID_ROLES.has(raw.activeRole as TeacherRole)
      ? (raw.activeRole as TeacherRole)
      : base.activeRole;

  const groups = Array.isArray(raw.groups)
    ? raw.groups.map(normalizeGroup).filter((g): g is TeacherGroup => g !== null)
    : [];
  const studentsRaw = Array.isArray(raw.students)
    ? raw.students.map(normalizeStudent).filter((s): s is TeacherStudent => s !== null)
    : [];
  const assignments = Array.isArray(raw.assignments)
    ? raw.assignments.map(normalizeAssignment).filter((a): a is TeacherAssignment => a !== null)
    : [];
  const comments = Array.isArray(raw.comments)
    ? raw.comments.map(normalizeComment).filter((c): c is MeasureNoteComment => c !== null)
    : [];

  return {
    schemaVersion: TEACHER_WORKSPACE_SCHEMA_VERSION,
    workspaceName: sanitizeString(raw.workspaceName, base.workspaceName, 80),
    activeRole,
    groups,
    students: studentsRaw.length > 0 ? studentsRaw : base.students,
    assignments,
    comments,
    visibility: normalizeVisibility(raw.visibility),
  };
}

export function mergeTeacherWorkspaces(
  existing: TeacherWorkspaceState,
  incoming: TeacherWorkspaceState
): TeacherWorkspaceState {
  const mergeById = <T extends { id: string }>(a: readonly T[], b: readonly T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of a) map.set(item.id, item);
    for (const item of b) map.set(item.id, item);
    return Array.from(map.values());
  };

  return {
    schemaVersion: TEACHER_WORKSPACE_SCHEMA_VERSION,
    workspaceName: incoming.workspaceName || existing.workspaceName,
    activeRole: incoming.activeRole || existing.activeRole,
    groups: mergeById(existing.groups, incoming.groups),
    students: mergeById(existing.students, incoming.students),
    assignments: mergeById(existing.assignments, incoming.assignments),
    comments: mergeById(existing.comments, incoming.comments),
    visibility: { ...existing.visibility, ...incoming.visibility, requireCloudSync: false },
  };
}

export function loadTeacherWorkspace(): TeacherWorkspaceState {
  const storage = getSafeStorage();
  if (!storage) return createEmptyTeacherWorkspace();
  let raw: string | null = null;
  try {
    raw = storage.getItem(TEACHER_WORKSPACE_KEY);
    if (!raw) return createEmptyTeacherWorkspace();
    return normalizeTeacherWorkspace(JSON.parse(raw));
  } catch {
    if (raw !== null) {
      quarantineRaw(storage, TEACHER_WORKSPACE_KEY, raw);
    }
    return createEmptyTeacherWorkspace();
  }
}

export function saveTeacherWorkspace(state: TeacherWorkspaceState): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const normalized = normalizeTeacherWorkspace(state);
    storage.setItem(TEACHER_WORKSPACE_KEY, JSON.stringify(normalized));
    reportWriteResult(TEACHER_WORKSPACE_KEY, true);
    return true;
  } catch (err) {
    reportWriteResult(TEACHER_WORKSPACE_KEY, false, err instanceof Error ? err.message : String(err));
    return false;
  }
}
