export const TEACHER_WORKSPACE_SCHEMA_VERSION = 1;

export type TeacherRole = 'owner' | 'teacher' | 'assistant' | 'student' | 'observer';

export type TeacherPermission =
  | 'view_progress'
  | 'view_attempts'
  | 'view_comments'
  | 'manage_assignments'
  | 'add_comments'
  | 'manage_groups'
  | 'export_reports';

export interface TeacherVisibilitySettings {
  shareSkillProgress: boolean;
  shareAttemptHistory: boolean;
  shareTimingStats: boolean;
  sharePracticeSessions: boolean;
  shareComments: boolean;
  /** Always false in local-first Clave; basic practice never requires cloud sync. */
  requireCloudSync: false;
}

export interface TeacherStudent {
  id: string;
  displayName: string;
  role: 'student';
  visibility: TeacherVisibilitySettings;
  createdAtIso: string;
}

export interface TeacherGroup {
  id: string;
  name: string;
  description: string;
  studentIds: string[];
  createdAtIso: string;
}

export type AssignmentStatus = 'assigned' | 'in-progress' | 'completed' | 'overdue';

export interface TeacherAssignment {
  id: string;
  groupId: string | null;
  studentIds: string[];
  title: string;
  goalDescription: string;
  targetSkillIds: string[];
  pieceId: string | null;
  dueDateIso: string | null;
  status: AssignmentStatus;
  createdAtIso: string;
}

export interface MeasureNoteComment {
  id: string;
  authorName: string;
  authorRole: TeacherRole;
  targetPieceId: string;
  measureNumber: number;
  noteId: string | null;
  body: string;
  createdAtIso: string;
}

export interface TeacherWorkspaceState {
  schemaVersion: number;
  workspaceName: string;
  activeRole: TeacherRole;
  groups: TeacherGroup[];
  students: TeacherStudent[];
  assignments: TeacherAssignment[];
  comments: MeasureNoteComment[];
  visibility: TeacherVisibilitySettings;
}

export interface SkillProgressRow {
  skillId: string;
  attempts: number;
  correctCount: number;
  accuracyPct: number;
  lastTimestampMs: number;
}

export interface TeacherVisibilitySummary {
  visibleItems: string[];
  hiddenItems: string[];
  cloudSyncRequired: false;
}

export interface StudentProgressReport {
  reportType: 'student';
  generatedAtIso: string;
  studentId: string;
  studentName: string;
  visibility: TeacherVisibilitySettings;
  assignmentCount: number;
  completedAssignmentCount: number;
  skillProgress: SkillProgressRow[];
  attemptCount: number | null;
  sessionCount: number | null;
  avgTimingOffsetMs: number | null;
  comments: MeasureNoteComment[];
}

export interface GroupProgressReport {
  reportType: 'group';
  generatedAtIso: string;
  groupId: string;
  groupName: string;
  memberCount: number;
  assignments: TeacherAssignment[];
  studentReports: StudentProgressReport[];
}
