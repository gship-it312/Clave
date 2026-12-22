export const SESSIONS_KEY = 'clave_practice_sessions_v1';
export const CUSTOM_PIECES_KEY = 'clave_custom_pieces_v1';
export const COMPLETED_LESSONS_KEY = 'clave_completed_lessons_v1';
export const LESSON_PROGRESS_KEY = 'clave_lesson_progress_v1';
export const LEARNING_STATE_KEY = 'clave_learning_state_v1';
export const CREATIVE_PORTFOLIO_KEY = 'clave_creative_portfolio_v1';
export const REPERTOIRE_EXPOSURE_KEY = 'clave_repertoire_exposure_v1';
export const ACTIVE_PIECE_KEY = 'clave_active_piece';
export const THEME_KEY = 'clave_theme';
export const SCHEMA_VERSION_KEY = 'clave_storage_schema_version';
export const ONBOARDING_DISMISSED_KEY = 'clave_onboarding_dismissed_v1';
export const COMPOSITION_ANALYSIS_KEY = 'clave_composition_analyses_v1';
export const PREPARATION_PLAN_KEY = 'clave_preparation_plans_v1';
export const LIBRARY_METADATA_KEY = 'clave_library_metadata_v1';
export const SAMPLE_LIBRARY_KEY = 'clave_sample_library_v1';
export const UI_ACCESSIBILITY_KEY = 'clave_ui_accessibility_v1';
export const TEACHER_WORKSPACE_KEY = 'clave_teacher_workspace_v1';
export const CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY = 'clave_flag_continuous_practice';

export const MANAGED_STORAGE_KEYS = [
  SESSIONS_KEY,
  CUSTOM_PIECES_KEY,
  COMPLETED_LESSONS_KEY,
  LESSON_PROGRESS_KEY,
  LEARNING_STATE_KEY,
  CREATIVE_PORTFOLIO_KEY,
  REPERTOIRE_EXPOSURE_KEY,
  COMPOSITION_ANALYSIS_KEY,
  PREPARATION_PLAN_KEY,
  LIBRARY_METADATA_KEY,
  SAMPLE_LIBRARY_KEY,
  UI_ACCESSIBILITY_KEY,
  TEACHER_WORKSPACE_KEY,
  THEME_KEY,
  ACTIVE_PIECE_KEY,
  ONBOARDING_DISMISSED_KEY,
] as const;

export const QUARANTINE_SUFFIX = '__corrupt';
export const QUARANTINE_KEY_REGEX = /__corrupt(?:_\d+)?$/;

export function isQuarantineStorageKey(key: string): boolean {
  return QUARANTINE_KEY_REGEX.test(key);
}

export const CURRENT_SCHEMA_VERSION = 3;
export const CURRENT_BACKUP_VERSION = 3;
export const MAX_SESSIONS = 200;
export const MAX_SESSION_SUSTAIN_TRANSITIONS = 64;
export const MAX_DETAILED_RECENT_SESSIONS = 25;
export const MAX_SESSIONS_SERIALIZED_BYTES = 2 * 1024 * 1024; // 2 MB cap leaving headroom under 5 MB quotas
export const MAX_CUSTOM_PIECES = 100;
export const MAX_CREATIVE_PORTFOLIO = 100;
export const MAX_REPERTOIRE_EXPOSURE = 300;
export const MAX_BACKUP_TEXT_LENGTH = 5 * 1024 * 1024; // 5 MB safety limit

export type ThemePreference = 'light' | 'dark';

export interface UserPreferences {
  activePieceId?: string;
  theme?: ThemePreference;
}

export interface VersionedCollection<T> {
  schemaVersion: number;
  items: T[];
}

export function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isValidSchemaVersionNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}
