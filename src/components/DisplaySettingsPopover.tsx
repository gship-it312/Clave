import React, { useEffect } from 'react';
import { Globe, X } from 'lucide-react';
import { SUPPORTED_LOCALES, getCatalog, type ActiveLocaleCode } from '../i18n';
import type { TextScalePercent, UiAccessibilityPreferences, UiStyleMode } from '../storage/uiPreferencesStore';

interface DisplaySettingsPopoverProps {
  open: boolean;
  prefs: UiAccessibilityPreferences;
  onChange: (next: UiAccessibilityPreferences) => void;
  onClose: () => void;
}

const SCALE_OPTIONS: ReadonlyArray<TextScalePercent> = [100, 112, 125];

const STYLE_OPTIONS: ReadonlyArray<{
  id: UiStyleMode;
  label: string;
  description: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'nocturne',
    label: 'Nocturne Studio',
    description: 'Default warm studio interface. Practice tools and learning behavior stay the same.',
    swatches: ['#F4F1EA', '#202622', '#557568'],
  },
  {
    id: 'classic',
    label: 'Clave Classic',
    description: 'The original high-density Clave interface.',
    swatches: ['#F8F9FA', '#131822', '#2563EB'],
  },
];

export const DisplaySettingsPopover: React.FC<DisplaySettingsPopoverProps> = ({
  open,
  prefs,
  onChange,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const t = getCatalog(prefs.locale);
  const activeLocales = SUPPORTED_LOCALES.filter((l) => l.status === 'active');
  const activeStyle: UiStyleMode = prefs.uiStyle === 'classic' ? 'classic' : 'nocturne';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.display.dialogTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#111722] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            {t.display.dialogTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.display.close}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          {/* Visual style */}
          <fieldset className="space-y-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <legend className="block font-medium text-slate-800 dark:text-slate-200 mb-1">
              Visual style
            </legend>
            <div className="space-y-2">
              {STYLE_OPTIONS.map((opt) => {
                const selected = activeStyle === opt.id;
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="clave-ui-style"
                        value={opt.id}
                        checked={selected}
                        onChange={() => onChange({ ...prefs, uiStyle: opt.id })}
                        className="mt-0.5 h-4 w-4 text-blue-600 focus:ring-blue-500"
                      />
                      <span>
                        <span className="block font-medium text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {opt.description}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0 pt-0.5" aria-hidden="true">
                      {opt.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-3.5 h-3.5 rounded-sm border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Language */}
          <div className="space-y-1.5">
            <label
              htmlFor="clave-ui-locale-select"
              className="block font-medium text-slate-800 dark:text-slate-200"
            >
              {t.display.languageLabel}
            </label>
            <select
              id="clave-ui-locale-select"
              value={prefs.locale}
              onChange={(e) => onChange({ ...prefs, locale: e.target.value as ActiveLocaleCode })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {activeLocales.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.nativeName} ({loc.englishName})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.display.languageIndependenceNote}
            </p>
          </div>

          {/* Text & UI scale */}
          <div className="space-y-1.5">
            <span className="block font-medium text-slate-800 dark:text-slate-200">
              {t.display.textScaleLabel}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {SCALE_OPTIONS.map((scale) => {
                const selected = prefs.textScalePercent === scale;
                return (
                  <button
                    key={scale}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChange({ ...prefs, textScalePercent: scale })}
                    className={`py-2 rounded-lg border text-xs font-medium transition-colors min-h-[38px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      selected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {scale}%
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.highContrast}
                onChange={(e) => onChange({ ...prefs, highContrast: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block font-medium text-slate-800 dark:text-slate-200">
                  {t.display.highContrastLabel}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {t.display.highContrastHint}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.nonColorSymbols}
                onChange={(e) => onChange({ ...prefs, nonColorSymbols: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block font-medium text-slate-800 dark:text-slate-200">
                  {t.display.nonColorSymbolsLabel}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {t.display.nonColorSymbolsHint}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.tactileFeedback}
                onChange={(e) => onChange({ ...prefs, tactileFeedback: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block font-medium text-slate-800 dark:text-slate-200">
                  {t.display.tactileLabel}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {t.display.tactileHint}
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {t.display.close}
          </button>
        </div>
      </div>
    </div>
  );
};
