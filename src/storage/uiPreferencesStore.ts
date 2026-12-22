import { resolveLocale, type ActiveLocaleCode } from '../i18n';
import { getSafeStorage, quarantineRaw, reportWriteResult } from './storageHealth';
import { UI_ACCESSIBILITY_KEY, isRecord } from './storageKeys';

export type TextScalePercent = 100 | 112 | 125;
export type UiStyleMode = 'classic' | 'nocturne';

export interface UiAccessibilityPreferences {
  schemaVersion: 1;
  locale: ActiveLocaleCode;
  textScalePercent: TextScalePercent;
  highContrast: boolean;
  nonColorSymbols: boolean;
  tactileFeedback: boolean;
  uiStyle?: UiStyleMode;
}

export const DEFAULT_UI_ACCESSIBILITY_PREFS: Readonly<UiAccessibilityPreferences> = {
  schemaVersion: 1,
  locale: 'en',
  textScalePercent: 100,
  highContrast: false,
  nonColorSymbols: true,
  tactileFeedback: false,
  uiStyle: 'nocturne',
};

function normalizeScale(value: unknown): TextScalePercent {
  if (value === 112 || value === 125) return value;
  return 100;
}

export function normalizeUiStyle(value: unknown): UiStyleMode {
  return value === 'classic' ? 'classic' : 'nocturne';
}

export function normalizeUiAccessibilityPrefs(raw: unknown): UiAccessibilityPreferences {
  if (!isRecord(raw)) return { ...DEFAULT_UI_ACCESSIBILITY_PREFS };
  return {
    schemaVersion: 1,
    locale: resolveLocale(typeof raw.locale === 'string' ? raw.locale : 'en'),
    textScalePercent: normalizeScale(raw.textScalePercent),
    highContrast: raw.highContrast === true,
    nonColorSymbols: raw.nonColorSymbols !== false,
    tactileFeedback: raw.tactileFeedback === true,
    uiStyle: normalizeUiStyle(raw.uiStyle),
  };
}

export function loadUiAccessibilityPrefs(): UiAccessibilityPreferences {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_UI_ACCESSIBILITY_PREFS };
  let raw: string | null = null;
  try {
    raw = storage.getItem(UI_ACCESSIBILITY_KEY);
    if (!raw) return { ...DEFAULT_UI_ACCESSIBILITY_PREFS };
    return normalizeUiAccessibilityPrefs(JSON.parse(raw));
  } catch {
    if (raw !== null) {
      quarantineRaw(storage, UI_ACCESSIBILITY_KEY, raw);
    }
    return { ...DEFAULT_UI_ACCESSIBILITY_PREFS };
  }
}

export function saveUiAccessibilityPrefs(prefs: UiAccessibilityPreferences): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    const normalized = normalizeUiAccessibilityPrefs(prefs);
    storage.setItem(UI_ACCESSIBILITY_KEY, JSON.stringify(normalized));
    reportWriteResult(UI_ACCESSIBILITY_KEY, true);
    return true;
  } catch (err) {
    reportWriteResult(UI_ACCESSIBILITY_KEY, false, err instanceof Error ? err.message : String(err));
    return false;
  }
}

export function triggerTactileFeedback(enabled: boolean, pattern: number | number[] = 18): boolean {
  if (!enabled) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}
