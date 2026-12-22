import { readContinuousPracticeFlagOverride } from '../storage/featureFlags';
import { CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY } from '../storage/storageKeys';
import { CODE_TO_BASE_MIDI } from '../utils/musicTheory';

export type PracticeLayoutMode = 'continuous' | 'classic';

export type PracticeCommandAction = 'previous' | 'next' | 'repeat' | 'pauseResume';

export type PracticeKeyboardShortcuts = Record<PracticeCommandAction, string>;

export type MidiCommandBinding =
  | { kind: 'none' }
  | { kind: 'cc'; ccNumber: number; minValue: number }
  | { kind: 'note'; midi: number };

export interface MidiNavigationMapping {
  enabled: boolean;
  requireNoHeldNotes: boolean;
  bindings: Record<PracticeCommandAction, MidiCommandBinding>;
}

export interface PracticeTransportState {
  hasPlayPause: boolean;
  isPlaying: boolean;
  playPauseLabel: string;
  togglePlayPause?: () => void;
  repeat?: () => void;
}

export { CONTINUOUS_PRACTICE_FLAG_STORAGE_KEY };

export const DEFAULT_PRACTICE_LAYOUT_MODE: PracticeLayoutMode = 'continuous';

/**
 * Default non-colliding keyboard shortcuts.
 * Verified against CODE_TO_BASE_MIDI (KeyZ..KeyM, KeyA..Quote) and Space.
 */
export const DEFAULT_PRACTICE_SHORTCUTS: Readonly<PracticeKeyboardShortcuts> = {
  previous: 'ArrowLeft',
  next: 'ArrowRight',
  repeat: 'KeyR',
  pauseResume: 'KeyQ',
};

export const DEFAULT_MIDI_NAVIGATION_MAPPING: Readonly<MidiNavigationMapping> = {
  enabled: false,
  requireNoHeldNotes: true,
  bindings: {
    previous: { kind: 'cc', ccNumber: 80, minValue: 64 },
    next: { kind: 'cc', ccNumber: 81, minValue: 64 },
    repeat: { kind: 'cc', ccNumber: 82, minValue: 64 },
    pauseResume: { kind: 'cc', ccNumber: 83, minValue: 64 },
  },
};

export const PRACTICE_COMMAND_LABELS: Readonly<Record<PracticeCommandAction, string>> = {
  previous: 'Previous Exercise',
  next: 'Next Exercise',
  repeat: 'Repeat Exercise',
  pauseResume: 'Pause / Play',
};

const RESERVED_UI_CODES: ReadonlySet<string> = new Set([
  'Tab',
  'Enter',
  'NumpadEnter',
  'Escape',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
]);

const RESERVED_MIDI_CC_NUMBERS: ReadonlySet<number> = new Set([64, 120, 123]);

export function isContinuousPracticeFeatureEnabled(): boolean {
  const override = readContinuousPracticeFlagOverride();
  if (override !== null) {
    return override;
  }

  try {
    const envVal = (import.meta as unknown as { env?: Record<string, unknown> })?.env
      ?.VITE_CONTINUOUS_PRACTICE_FLAG;
    if (envVal === 'false' || envVal === false || envVal === '0') {
      return false;
    }
  } catch {
    // Ignore non-Vite runtime lookup
  }

  return true;
}

export function normalizePracticeLayoutMode(raw: unknown): PracticeLayoutMode {
  if (!isContinuousPracticeFeatureEnabled()) {
    return 'classic';
  }
  return raw === 'classic' || raw === 'continuous' ? raw : DEFAULT_PRACTICE_LAYOUT_MODE;
}

export function isPianoKeyboardCode(code: string): boolean {
  return code === 'Space' || Object.prototype.hasOwnProperty.call(CODE_TO_BASE_MIDI, code);
}

export function isValidShortcutCodeCandidate(code: string): boolean {
  if (typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (!trimmed || trimmed.length > 32) return false;
  if (RESERVED_UI_CODES.has(trimmed)) return false;
  if (isPianoKeyboardCode(trimmed)) return false;
  return true;
}

export function normalizeKeyboardShortcuts(raw: unknown): PracticeKeyboardShortcuts {
  const result: PracticeKeyboardShortcuts = { ...DEFAULT_PRACTICE_SHORTCUTS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }

  const record = raw as Record<string, unknown>;
  const usedCodes = new Set<string>();
  const actions: PracticeCommandAction[] = ['previous', 'next', 'repeat', 'pauseResume'];

  for (const action of actions) {
    const candidate = record[action];
    if (typeof candidate === 'string' && isValidShortcutCodeCandidate(candidate) && !usedCodes.has(candidate.trim())) {
      const clean = candidate.trim();
      result[action] = clean;
      usedCodes.add(clean);
    } else {
      usedCodes.add(result[action]);
    }
  }

  return result;
}

export function validateKeyboardShortcut(
  action: PracticeCommandAction,
  code: string,
  current: PracticeKeyboardShortcuts
): { ok: true; code: string } | { ok: false; error: string } {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: 'Choose a valid key before saving.' };
  }
  if (trimmed === 'Space') {
    return { ok: false, error: 'Space is reserved for Sustain Pedal and Rhythm Tapping.' };
  }
  if (Object.prototype.hasOwnProperty.call(CODE_TO_BASE_MIDI, trimmed)) {
    return {
      ok: false,
      error: `${formatShortcutCodeLabel(trimmed)} is a musical piano key and cannot be used for navigation.`,
    };
  }
  if (RESERVED_UI_CODES.has(trimmed)) {
    return {
      ok: false,
      error: `${formatShortcutCodeLabel(trimmed)} is reserved for browser focus and dialog controls.`,
    };
  }

  for (const [otherAction, otherCode] of Object.entries(current)) {
    if (otherAction !== action && otherCode === trimmed) {
      return {
        ok: false,
        error: `${formatShortcutCodeLabel(trimmed)} is already assigned to ${
          PRACTICE_COMMAND_LABELS[otherAction as PracticeCommandAction]
        }.`,
      };
    }
  }

  return { ok: true, code: trimmed };
}

export function formatShortcutCodeLabel(code: string): string {
  if (!code) return 'Unassigned';
  if (code === 'ArrowLeft') return 'Left Arrow';
  if (code === 'ArrowRight') return 'Right Arrow';
  if (code === 'ArrowUp') return 'Up Arrow';
  if (code === 'ArrowDown') return 'Down Arrow';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Backslash') return '\\';
  if (code === 'Minus') return '-';
  if (code === 'Equal') return '=';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'Backquote') return '`';
  return code;
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function') {
    const contentEditable = el.getAttribute('contenteditable');
    if (contentEditable === '' || contentEditable === 'true') return true;
    const role = el.getAttribute('role');
    if (role === 'textbox') return true;
  }
  if (typeof el.closest === 'function') {
    if (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]')) {
      return true;
    }
  }
  return false;
}

function isArrowInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    closest?: (selector: string) => unknown;
    getAttribute?: (name: string) => string | null;
  };
  if (typeof el.closest === 'function') {
    if (el.closest('[role="tab"], [role="tablist"], [role="slider"], [role="radiogroup"], details > summary')) {
      return true;
    }
  }
  if (typeof el.getAttribute === 'function') {
    const role = el.getAttribute('role');
    if (role === 'tab' || role === 'slider') return true;
  }
  return false;
}

export function matchKeyboardCommand(
  event: {
    code: string;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    repeat?: boolean;
    target?: EventTarget | null;
  },
  shortcuts: PracticeKeyboardShortcuts
): PracticeCommandAction | null {
  if (event.repeat) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (isEditableKeyboardTarget(event.target ?? null)) return null;
  if (isPianoKeyboardCode(event.code)) return null;

  const isArrow =
    event.code === 'ArrowLeft' ||
    event.code === 'ArrowRight' ||
    event.code === 'ArrowUp' ||
    event.code === 'ArrowDown';
  if (isArrow && isArrowInteractiveTarget(event.target ?? null)) {
    return null;
  }

  const actions: PracticeCommandAction[] = ['previous', 'next', 'repeat', 'pauseResume'];
  for (const action of actions) {
    if (shortcuts[action] === event.code) {
      return action;
    }
  }
  return null;
}

function normalizeSingleMidiBinding(raw: unknown, fallback: MidiCommandBinding): MidiCommandBinding {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'none') {
    return { kind: 'none' };
  }
  if (obj.kind === 'cc') {
    const ccNumber = Number(obj.ccNumber);
    const minValue = Number(obj.minValue ?? 64);
    if (
      Number.isInteger(ccNumber) &&
      ccNumber >= 0 &&
      ccNumber <= 127 &&
      !RESERVED_MIDI_CC_NUMBERS.has(ccNumber)
    ) {
      return {
        kind: 'cc',
        ccNumber,
        minValue: Number.isFinite(minValue) ? Math.max(1, Math.min(127, Math.round(minValue))) : 64,
      };
    }
  }
  if (obj.kind === 'note') {
    const midi = Number(obj.midi);
    if (Number.isInteger(midi) && midi >= 0 && midi <= 127) {
      return { kind: 'note', midi };
    }
  }
  return fallback;
}

export function normalizeMidiNavigationMapping(raw: unknown): MidiNavigationMapping {
  const defaults = DEFAULT_MIDI_NAVIGATION_MAPPING;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      enabled: defaults.enabled,
      requireNoHeldNotes: defaults.requireNoHeldNotes,
      bindings: { ...defaults.bindings },
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawBindings =
    obj.bindings && typeof obj.bindings === 'object' && !Array.isArray(obj.bindings)
      ? (obj.bindings as Record<string, unknown>)
      : {};

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : defaults.enabled,
    requireNoHeldNotes:
      typeof obj.requireNoHeldNotes === 'boolean'
        ? obj.requireNoHeldNotes
        : defaults.requireNoHeldNotes,
    bindings: {
      previous: normalizeSingleMidiBinding(rawBindings.previous, defaults.bindings.previous),
      next: normalizeSingleMidiBinding(rawBindings.next, defaults.bindings.next),
      repeat: normalizeSingleMidiBinding(rawBindings.repeat, defaults.bindings.repeat),
      pauseResume: normalizeSingleMidiBinding(rawBindings.pauseResume, defaults.bindings.pauseResume),
    },
  };
}

export function validateMidiBinding(
  action: PracticeCommandAction,
  binding: MidiCommandBinding,
  current: MidiNavigationMapping
): { ok: true; warning?: string } | { ok: false; error: string } {
  if (binding.kind === 'none') {
    return { ok: true };
  }
  if (binding.kind === 'cc') {
    if (!Number.isInteger(binding.ccNumber) || binding.ccNumber < 0 || binding.ccNumber > 127) {
      return { ok: false, error: 'CC number must be between 0 and 127.' };
    }
    if (RESERVED_MIDI_CC_NUMBERS.has(binding.ccNumber)) {
      return {
        ok: false,
        error: `CC ${binding.ccNumber} is reserved for Damper Pedal / All Notes Off.`,
      };
    }
  }
  if (binding.kind === 'note') {
    if (!Number.isInteger(binding.midi) || binding.midi < 0 || binding.midi > 127) {
      return { ok: false, error: 'MIDI note number must be between 0 and 127.' };
    }
  }

  for (const [otherAction, otherBinding] of Object.entries(current.bindings)) {
    if (otherAction === action || otherBinding.kind === 'none') continue;
    if (
      binding.kind === 'cc' &&
      otherBinding.kind === 'cc' &&
      binding.ccNumber === otherBinding.ccNumber
    ) {
      return {
        ok: false,
        error: `CC ${binding.ccNumber} is already mapped to ${
          PRACTICE_COMMAND_LABELS[otherAction as PracticeCommandAction]
        }.`,
      };
    }
    if (
      binding.kind === 'note' &&
      otherBinding.kind === 'note' &&
      binding.midi === otherBinding.midi
    ) {
      return {
        ok: false,
        error: `MIDI note ${binding.midi} is already mapped to ${
          PRACTICE_COMMAND_LABELS[otherAction as PracticeCommandAction]
        }.`,
      };
    }
  }

  if (binding.kind === 'note' && binding.midi >= 21 && binding.midi <= 108) {
    return {
      ok: true,
      warning: `MIDI note ${binding.midi} is within standard 88-key piano range and will trigger navigation instead of playing that note while MIDI shortcuts are enabled.`,
    };
  }

  return { ok: true };
}

export interface MidiCommandTrackerState {
  prevCcValues: Map<number, number>;
  lastTriggeredAtMs: Map<PracticeCommandAction, number>;
}

export function createMidiCommandTrackerState(): MidiCommandTrackerState {
  return {
    prevCcValues: new Map(),
    lastTriggeredAtMs: new Map(),
  };
}

export interface MidiCommandMatchResult {
  action: PracticeCommandAction | null;
  consumeMessage: boolean;
}

const MIDI_COMMAND_DEBOUNCE_MS = 180;

export function matchMidiCommandMessage(
  data: ArrayLike<number>,
  mapping: MidiNavigationMapping,
  activeMusicalNoteCount: number,
  state: MidiCommandTrackerState,
  nowMs: number = Date.now()
): MidiCommandMatchResult {
  if (!mapping.enabled || !data || data.length < 2) {
    return { action: null, consumeMessage: false };
  }

  const statusByte = data[0] ?? 0;
  const msgType = statusByte & 0xf0;
  const d1 = data[1] ?? 0;
  const d2 = data.length >= 3 ? (data[2] ?? 0) : 0;

  const actions: PracticeCommandAction[] = ['previous', 'next', 'repeat', 'pauseResume'];

  if (msgType === 0xb0) {
    const ccNumber = d1;
    const value = d2;
    const prevValue = state.prevCcValues.get(ccNumber) ?? 0;
    state.prevCcValues.set(ccNumber, value);

    for (const action of actions) {
      const binding = mapping.bindings[action];
      if (binding.kind !== 'cc' || binding.ccNumber !== ccNumber) continue;

      const isRisingEdge = prevValue < binding.minValue && value >= binding.minValue;
      if (!isRisingEdge) {
        return { action: null, consumeMessage: true };
      }

      if (mapping.requireNoHeldNotes && activeMusicalNoteCount > 0) {
        return { action: null, consumeMessage: true };
      }

      const lastAt = state.lastTriggeredAtMs.get(action) ?? 0;
      if (nowMs - lastAt < MIDI_COMMAND_DEBOUNCE_MS) {
        return { action: null, consumeMessage: true };
      }

      state.lastTriggeredAtMs.set(action, nowMs);
      return { action, consumeMessage: true };
    }
    return { action: null, consumeMessage: false };
  }

  const isNoteOn = msgType === 0x90 && d2 > 0;
  const isNoteOff = msgType === 0x80 || (msgType === 0x90 && d2 === 0);

  if (isNoteOn || isNoteOff) {
    for (const action of actions) {
      const binding = mapping.bindings[action];
      if (binding.kind !== 'note' || binding.midi !== d1) continue;

      if (isNoteOff) {
        return { action: null, consumeMessage: true };
      }

      if (mapping.requireNoHeldNotes && activeMusicalNoteCount > 0) {
        return { action: null, consumeMessage: true };
      }

      const lastAt = state.lastTriggeredAtMs.get(action) ?? 0;
      if (nowMs - lastAt < MIDI_COMMAND_DEBOUNCE_MS) {
        return { action: null, consumeMessage: true };
      }

      state.lastTriggeredAtMs.set(action, nowMs);
      return { action, consumeMessage: true };
    }
  }

  return { action: null, consumeMessage: false };
}
