import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import type { ExerciseAttemptSummary } from '../learning/skillTracker';
import type { PracticeSessionRecord } from '../types/music';
import {
  addAssignment,
  addGroup,
  addMeasureNoteComment,
  buildStudentReport,
  deleteMeasureNoteComment,
  describeTeacherVisibility,
  exportReportAsJson,
  exportStudentReportAsCsv,
  getRolePermissions,
  hasTeacherPermission,
  updateAssignmentStatus,
  updateVisibilitySettings,
  type AssignmentStatus,
  type TeacherRole,
  type TeacherWorkspaceState,
} from '../teacher';
import { loadTeacherWorkspace, saveTeacherWorkspace } from '../storage/teacherWorkspaceStore';
import { downloadTextBlob } from '../utils/downloadBackup';

interface TeacherModePanelProps {
  sessions: PracticeSessionRecord[];
  attemptSummaries: ExerciseAttemptSummary[];
}

const ROLES: ReadonlyArray<{ id: TeacherRole; label: string }> = [
  { id: 'student', label: 'Student' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'assistant', label: 'Assistant' },
  { id: 'observer', label: 'Observer' },
  { id: 'owner', label: 'Owner' },
];

export const TeacherModePanel: React.FC<TeacherModePanelProps> = ({
  sessions,
  attemptSummaries,
}) => {
  const [workspace, setWorkspace] = useState<TeacherWorkspaceState>(() => loadTeacherWorkspace());
  const [groupName, setGroupName] = useState('');
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [assignmentGoal, setAssignmentGoal] = useState('');
  const [assignmentSkill, setAssignmentSkill] = useState('');
  const [assignmentDue, setAssignmentDue] = useState('');
  const [commentPiece, setCommentPiece] = useState('general');
  const [commentMeasure, setCommentMeasure] = useState('1');
  const [commentNoteId, setCommentNoteId] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    saveTeacherWorkspace(workspace);
  }, [workspace]);

  const canManageGroups = hasTeacherPermission(workspace.activeRole, 'manage_groups');
  const canManageAssignments = hasTeacherPermission(workspace.activeRole, 'manage_assignments');
  const canAddComments = hasTeacherPermission(workspace.activeRole, 'add_comments');
  const canExportReports = hasTeacherPermission(workspace.activeRole, 'export_reports');

  const permissions = useMemo(() => getRolePermissions(workspace.activeRole), [workspace.activeRole]);
  const visibilitySummary = useMemo(
    () => describeTeacherVisibility(workspace.visibility),
    [workspace.visibility]
  );
  const localReport = useMemo(
    () => buildStudentReport(workspace, 'local-student', attemptSummaries, sessions),
    [workspace, attemptSummaries, sessions]
  );

  const handleAddGroup = () => {
    if (!groupName.trim()) return;
    try {
      setWorkspace((prev) => addGroup(prev, { name: groupName }));
      setGroupName('');
      setStatusMessage('Group added locally.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to add group.');
    }
  };

  const handleAddAssignment = () => {
    if (!assignmentTitle.trim()) return;
    try {
      setWorkspace((prev) =>
        addAssignment(prev, {
          title: assignmentTitle,
          goalDescription: assignmentGoal,
          targetSkillIds: assignmentSkill.trim() ? [assignmentSkill.trim()] : [],
          dueDateIso: assignmentDue || null,
        })
      );
      setAssignmentTitle('');
      setAssignmentGoal('');
      setAssignmentSkill('');
      setAssignmentDue('');
      setStatusMessage('Assignment saved locally.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to add assignment.');
    }
  };

  const handleAddComment = () => {
    if (!commentBody.trim()) return;
    try {
      setWorkspace((prev) =>
        addMeasureNoteComment(prev, {
          authorName: prev.activeRole === 'student' ? 'Local Learner' : 'Teacher',
          targetPieceId: commentPiece,
          measureNumber: Number.parseInt(commentMeasure, 10) || 1,
          noteId: commentNoteId || null,
          body: commentBody,
        })
      );
      setCommentBody('');
      setCommentNoteId('');
      setStatusMessage('Measure/note comment saved locally.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to add comment.');
    }
  };

  const handleExportJson = () => {
    const json = exportReportAsJson(localReport);
    downloadTextBlob(`clave-student-report-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
    setStatusMessage('Exported student progress report (JSON).');
  };

  const handleExportCsv = () => {
    const csv = exportStudentReportAsCsv(localReport);
    downloadTextBlob(`clave-student-skills-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
    setStatusMessage('Exported student skill summary (CSV).');
  };

  return (
    <section
      aria-labelledby="teacher-mode-heading"
      className="bg-white dark:bg-[#131822] rounded-xl border border-[#E4E7EC] dark:border-[#222938] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 id="teacher-mode-heading" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Teacher Mode (Local-First Studio Workspace)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Groups, assignments, measure/note comments, explicit roles, and exportable reports. No cloud sync is required for basic practice.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="teacher-role-select" className="text-xs text-slate-500 dark:text-slate-400">
            Role
          </label>
          <select
            id="teacher-role-select"
            value={workspace.activeRole}
            onChange={(e) => {
              setWorkspace((prev) => ({ ...prev, activeRole: e.target.value as TeacherRole }));
              setStatusMessage(null);
            }}
            className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 min-h-[34px]"
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {statusMessage && (
          <p role="status" className="text-xs text-slate-600 dark:text-slate-300">
            {statusMessage}
          </p>
        )}

        {/* Role permissions + Visibility transparency */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60 space-y-2">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              Active Role Permissions (Least Privilege)
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 font-mono break-words">
              {permissions.join(', ')}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={!canExportReports}
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none min-h-[34px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON Report
              </button>
              <button
                type="button"
                disabled={!canExportReports}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none min-h-[34px]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export CSV Skills
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 bg-slate-50/60 dark:bg-[#0D111A]/60 space-y-2">
            <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-medium">
              What a Teacher Can See (Transparency)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-200">
              {(
                [
                  ['shareSkillProgress', 'Skill summaries'],
                  ['shareAttemptHistory', 'Attempt history'],
                  ['shareTimingStats', 'Timing stats'],
                  ['sharePracticeSessions', 'Session totals'],
                  ['shareComments', 'Measure/note comments'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={workspace.visibility[key]}
                    onChange={(e) =>
                      setWorkspace((prev) =>
                        updateVisibilitySettings(prev, { [key]: e.target.checked })
                      )
                    }
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Visible: {visibilitySummary.visibleItems.length} · Hidden: {visibilitySummary.hiddenItems.length} · Cloud sync required: No
            </p>
          </div>
        </div>

        {/* Groups & Assignments */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Groups ({workspace.groups.length})
            </h4>
            {canManageGroups && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="New group name (e.g. Tuesday Studio)"
                  className="flex-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddGroup}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            )}
            {workspace.groups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No groups created yet.</p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
                {workspace.groups.map((g) => (
                  <li key={g.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{g.name}</span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {g.studentIds.length} learners
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Assignments &amp; Goals ({workspace.assignments.length})
            </h4>
            {canManageAssignments && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={assignmentTitle}
                  onChange={(e) => setAssignmentTitle(e.target.value)}
                  placeholder="Assignment title"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={assignmentSkill}
                  onChange={(e) => setAssignmentSkill(e.target.value)}
                  placeholder="Skill ID (optional)"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={assignmentGoal}
                  onChange={(e) => setAssignmentGoal(e.target.value)}
                  placeholder="Goal (e.g. 90% accuracy at 80 BPM)"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={assignmentDue}
                    onChange={(e) => setAssignmentDue(e.target.value)}
                    aria-label="Assignment deadline"
                    className="flex-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddAssignment}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                </div>
              </div>
            )}
            {workspace.assignments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No assignments yet. Switch role to Teacher or Owner to create assignments.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
                {workspace.assignments.slice(0, 6).map((a) => (
                  <li key={a.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{a.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {a.goalDescription || 'General practice'}
                        {a.dueDateIso ? ` · due ${a.dueDateIso}` : ''}
                      </div>
                    </div>
                    <select
                      value={a.status}
                      aria-label={`Status for ${a.title}`}
                      onChange={(e) =>
                        setWorkspace((prev) =>
                          updateAssignmentStatus(prev, a.id, e.target.value as AssignmentStatus)
                        )
                      }
                      className="rounded border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-1.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 shrink-0"
                    >
                      <option value="assigned">Assigned</option>
                      <option value="in-progress">In progress</option>
                      <option value="completed">Completed</option>
                      <option value="overdue">Overdue</option>
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Comments attached to Measure / Note */}
        <div className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-3.5 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Measure &amp; Note Comments ({workspace.comments.length})
          </h4>
          {canAddComments && (
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
              <input
                type="text"
                value={commentPiece}
                onChange={(e) => setCommentPiece(e.target.value)}
                placeholder="Piece ID"
                className="sm:col-span-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <input
                type="number"
                min={1}
                value={commentMeasure}
                onChange={(e) => setCommentMeasure(e.target.value)}
                placeholder="Meas."
                aria-label="Measure number"
                className="sm:col-span-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <input
                type="text"
                value={commentNoteId}
                onChange={(e) => setCommentNoteId(e.target.value)}
                placeholder="Note ID (opt.)"
                className="sm:col-span-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Feedback note for this measure or note"
                className="sm:col-span-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0D111A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddComment}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Post Note
              </button>
            </div>
          )}
          {workspace.comments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No measure or note comments yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
              {workspace.comments.slice(0, 8).map((c) => (
                <li key={c.id} className="py-1.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mr-2">
                      {c.targetPieceId} · m.{c.measureNumber}
                      {c.noteId ? ` · note ${c.noteId}` : ''}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">{c.body}</span>
                  </div>
                  {canAddComments && (
                    <button
                      type="button"
                      aria-label="Delete comment"
                      onClick={() => setWorkspace((prev) => deleteMeasureNoteComment(prev, c.id))}
                      className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};
