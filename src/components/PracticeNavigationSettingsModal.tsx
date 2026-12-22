import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  DEFAULT_MIDI_NAVIGATION_MAPPING,
  DEFAULT_PRACTICE_SHORTCUTS,
  MidiCommandBinding,
  MidiNavigationMapping,
  PRACTICE_COMMAND_LABELS,
  PracticeCommandAction,
  PracticeKeyboardShortcuts,
  PracticeLayoutMode,
  formatShortcutCodeLabel,
  isContinuousPracticeFeatureEnabled,
  validateKeyboardShortcut,
  validateMidiBinding,
} from '../learning/practiceNavigation';
import { midiToNoteName } from '../utils/musicTheory';

interface PracticeNavigationSettingsModalProps {
  open: boolean;
  onClose: () => void;
  layoutMode: PracticeLayoutMode;
  onChangeLayoutMode: (mode: PracticeLayoutMode) => void;
  shortcuts: PracticeKeyboardShortcuts;
  onChangeShortcuts: (next: PracticeKeyboardShortcuts) => void;
  midiMapping: MidiNavigationMapping;
  onChangeMidiMapping: (next: MidiNavigationMapping) => void;
}

const ACTIONS: PracticeCommandAction[] = ['previous', 'next', 'repeat', 'pauseResume'];

export const PracticeNavigationSettingsModal: React.FC<PracticeNavigationSettingsModalProps> = ({
  open,
  onClose,
  layoutMode,
  onChangeLayoutMode,
  shortcuts,
  onChangeShortcuts,
  midiMapping,
  onChangeMidiMapping,
}) => {
  const [capturingAction, setCapturingAction] = useState<PracticeCommandAction | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [midiWarning, setMidiWarning] = useState<string | null>(null);
  const [midiError, setMidiError] = useState<string | null>(null);
  const featureFlagEnabled = isContinuousPracticeFeatureEnabled();

  useEffect(() => {
    if (!open) {
      setCapturingAction(null);
      setShortcutError(null);
      setMidiError(null);
      setMidiWarning(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !capturingAction) return;

    const handleCaptureKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        setShortcutError(null);
        return;
      }
      const validation = validateKeyboardShortcut(capturingAction, e.code, shortcuts);
      if (!validation.ok) {
        setShortcutError(validation.error);
        return;
      }
      setShortcutError(null);
      onChangeShortcuts({
        ...shortcuts,
        [capturingAction]: validation.code,
      });
      setCapturingAction(null);
    };

    window.addEventListener('keydown', handleCaptureKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleCaptureKeyDown, { capture: true });
    };
  }, [open, capturingAction, shortcuts, onChangeShortcuts]);

  if (!open) return null;

  const updateMidiBinding = (action: PracticeCommandAction, nextBinding: MidiCommandBinding) => {
    const check = validateMidiBinding(action, nextBinding, midiMapping);
    if (!check.ok) {
      setMidiError(check.error);
      setMidiWarning(null);
      return;
    }
    setMidiError(null);
    setMidiWarning(check.warning ?? null);
    onChangeMidiMapping({
      ...midiMapping,
      bindings: {
        ...midiMapping.bindings,
        [action]: nextBinding,
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-nav-settings-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 sm:p-6 space-y-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] dark:border-[#222938] pb-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <div>
              <h2
                id="practice-nav-settings-title"
                className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100"
              >
                Practice Layout &amp; Navigation Controls
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch layout modes or customize non-musical keyboard and MIDI controls.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close layout and navigation settings"
            className="rounded-lg p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Layout Mode Selector */}
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Practice Layout Mode
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Continuous keeps Previous, Repeat, Play/Pause, and Next anchored on mobile &amp; tablet without losing active exercise progress.
            </p>
          </div>

          {!featureFlagEnabled && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              Continuous Practice Mode is currently disabled via rollback flag; Classic layout is active.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'continuous' as PracticeLayoutMode,
                  title: 'Continuous Practice',
                  desc: 'Compact mobile header + fixed bottom action bar for fast thumb flow.',
                },
                {
                  id: 'classic' as PracticeLayoutMode,
                  title: 'Classic Layout',
                  desc: 'Traditional full exercise card and stacked inline buttons.',
                },
              ] as const
            ).map((opt) => {
              const selected = layoutMode === opt.id;
              const disabled = opt.id === 'continuous' && !featureFlagEnabled;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => onChangeLayoutMode(opt.id)}
                  className={`text-left rounded-xl border p-3.5 transition-colors min-h-[60px] disabled:opacity-50 ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-slate-100'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className="mt-1 text-xs opacity-80">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Keyboard Shortcuts */}
        <section className="space-y-3 pt-4 border-t border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  Keyboard Navigation Shortcuts
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Musical QWERTY keys (Z–M, A–&apos;) and Spacebar are protected from reassignment.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCapturingAction(null);
                setShortcutError(null);
                onChangeShortcuts({ ...DEFAULT_PRACTICE_SHORTCUTS });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[36px]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>

          {shortcutError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200"
            >
              {shortcutError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACTIONS.map((action) => {
              const isCapturing = capturingAction === action;
              return (
                <div
                  key={action}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5"
                >
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {PRACTICE_COMMAND_LABELS[action]}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShortcutError(null);
                      setCapturingAction(isCapturing ? null : action);
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-medium whitespace-nowrap min-h-[36px] ${
                      isCapturing
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100 hover:border-blue-500'
                    }`}
                  >
                    {isCapturing ? 'Press a key…' : formatShortcutCodeLabel(shortcuts[action])}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional MIDI Navigation Mapping */}
        <section className="space-y-3 pt-4 border-t border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                Optional MIDI Hardware Commands
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Off by default. Map hardware CC switches (or explicit non-playing notes) without interfering with piano performance.
              </p>
            </div>
            <button
              type="button"
              aria-pressed={midiMapping.enabled}
              onClick={() =>
                onChangeMidiMapping({
                  ...midiMapping,
                  enabled: !midiMapping.enabled,
                })
              }
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap min-h-[38px] self-start sm:self-auto ${
                midiMapping.enabled
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-600 dark:text-slate-300'
              }`}
            >
              {midiMapping.enabled ? 'MIDI Commands On' : 'MIDI Commands Off'}
            </button>
          </div>

          {midiMapping.enabled && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-xs">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={midiMapping.requireNoHeldNotes}
                    onChange={(e) =>
                      onChangeMidiMapping({
                        ...midiMapping,
                        requireNoHeldNotes: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  <span>Ignore navigation commands while piano notes are actively held</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setMidiError(null);
                    setMidiWarning(null);
                    onChangeMidiMapping({
                      ...DEFAULT_MIDI_NAVIGATION_MAPPING,
                      enabled: true,
                      bindings: { ...DEFAULT_MIDI_NAVIGATION_MAPPING.bindings },
                    });
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  Reset CC 80–83
                </button>
              </div>

              {midiError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:text-rose-200"
                >
                  {midiError}
                </div>
              )}

              {midiWarning && !midiError && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
                >
                  {midiWarning}
                </div>
              )}

              <div className="space-y-2">
                {ACTIONS.map((action) => {
                  const binding = midiMapping.bindings[action];
                  return (
                    <div
                      key={action}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {PRACTICE_COMMAND_LABELS[action]}
                      </span>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`${PRACTICE_COMMAND_LABELS[action]} MIDI binding type`}
                          value={binding.kind}
                          onChange={(e) => {
                            const kind = e.target.value as MidiCommandBinding['kind'];
                            if (kind === 'none') {
                              updateMidiBinding(action, { kind: 'none' });
                            } else if (kind === 'cc') {
                              const fallbackCc =
                                DEFAULT_MIDI_NAVIGATION_MAPPING.bindings[action].kind === 'cc'
                                  ? (DEFAULT_MIDI_NAVIGATION_MAPPING.bindings[action] as {
                                      kind: 'cc';
                                      ccNumber: number;
                                      minValue: number;
                                    }).ccNumber
                                  : 80;
                              updateMidiBinding(action, {
                                kind: 'cc',
                                ccNumber: fallbackCc,
                                minValue: 64,
                              });
                            } else {
                              updateMidiBinding(action, { kind: 'note', midi: 109 });
                            }
                          }}
                          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-slate-900 dark:text-slate-100 min-h-[36px]"
                        >
                          <option value="none">Disabled</option>
                          <option value="cc">MIDI CC #</option>
                          <option value="note">MIDI Note</option>
                        </select>

                        {binding.kind === 'cc' && (
                          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span>CC</span>
                            <input
                              type="number"
                              min={0}
                              max={127}
                              aria-label={`${PRACTICE_COMMAND_LABELS[action]} CC number`}
                              value={binding.ccNumber}
                              onChange={(e) =>
                                updateMidiBinding(action, {
                                  kind: 'cc',
                                  ccNumber: Number(e.target.value),
                                  minValue: binding.minValue,
                                })
                              }
                              className="w-16 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[36px]"
                            />
                          </label>
                        )}

                        {binding.kind === 'note' && (
                          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <span>Note</span>
                            <input
                              type="number"
                              min={0}
                              max={127}
                              aria-label={`${PRACTICE_COMMAND_LABELS[action]} MIDI note`}
                              value={binding.midi}
                              onChange={(e) =>
                                updateMidiBinding(action, {
                                  kind: 'note',
                                  midi: Number(e.target.value),
                                })
                              }
                              className="w-16 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[36px]"
                            />
                            <span className="font-mono text-[11px] text-slate-500">
                              {midiToNoteName(binding.midi)}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-5 py-2.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 min-h-[44px]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
