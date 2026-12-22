import type {
  TeacherPermission,
  TeacherRole,
  TeacherVisibilitySettings,
  TeacherVisibilitySummary,
} from './types';

/**
 * Explicit minimum-access role matrix (least privilege by default).
 */
export const ROLE_PERMISSIONS: Readonly<Record<TeacherRole, readonly TeacherPermission[]>> = {
  owner: [
    'view_progress',
    'view_attempts',
    'view_comments',
    'manage_assignments',
    'add_comments',
    'manage_groups',
    'export_reports',
  ],
  teacher: [
    'view_progress',
    'view_attempts',
    'view_comments',
    'manage_assignments',
    'add_comments',
    'manage_groups',
    'export_reports',
  ],
  assistant: ['view_progress', 'view_comments', 'add_comments'],
  student: ['view_progress', 'view_comments'],
  observer: ['view_progress'],
};

export const DEFAULT_VISIBILITY_SETTINGS: Readonly<TeacherVisibilitySettings> = {
  shareSkillProgress: true,
  shareAttemptHistory: true,
  shareTimingStats: true,
  sharePracticeSessions: true,
  shareComments: true,
  requireCloudSync: false,
};

export function hasTeacherPermission(role: TeacherRole, permission: TeacherPermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getRolePermissions(role: TeacherRole): readonly TeacherPermission[] {
  return ROLE_PERMISSIONS[role];
}

/**
 * Returns a plain-language breakdown of exactly what a teacher can and cannot see.
 */
export function describeTeacherVisibility(
  visibility: TeacherVisibilitySettings
): TeacherVisibilitySummary {
  const entries: Array<[boolean, string]> = [
    [visibility.shareSkillProgress, 'Skill mastery summaries'],
    [visibility.shareAttemptHistory, 'Exercise attempt history'],
    [visibility.shareTimingStats, 'Timing offset statistics'],
    [visibility.sharePracticeSessions, 'Practice session totals'],
    [visibility.shareComments, 'Measure & note comments'],
  ];
  const visibleItems: string[] = [];
  const hiddenItems: string[] = [];
  for (const [enabled, label] of entries) {
    if (enabled) visibleItems.push(label);
    else hiddenItems.push(label);
  }
  return {
    visibleItems,
    hiddenItems,
    cloudSyncRequired: false,
  };
}
