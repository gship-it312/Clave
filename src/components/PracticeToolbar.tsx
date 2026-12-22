import React, { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { type ActiveLocaleCode, getCatalog } from '../i18n';
import {
  DEFAULT_PRACTICE_LAYOUT_MODE,
  type PracticeLayoutMode,
} from '../learning/practiceNavigation';

export interface PracticeToolbarProps {
  practiceModeTab: 'adaptive' | 'repertoire';
  onChangePracticeModeTab: (tab: 'adaptive' | 'repertoire') => void;
  sessionMinutes: number;
  onChangeSessionMinutes: (minutes: number) => void;
  hintsEnabledByDefault: boolean;
  onToggleHints: () => void;
  showInstructionalKeyHighlights: boolean;
  onToggleKeyHighlights: () => void;
  isSightReadingChallenge: boolean;
  onToggleSightReadingChallenge: () => void;
  continuousFeatureEnabled: boolean;
  effectiveLayoutMode: PracticeLayoutMode;
  onChangeLayoutMode: (mode: PracticeLayoutMode) => void;
  midiNavigationEnabled: boolean;
  onOpenNavigationSettings: () => void;
  locale?: ActiveLocaleCode;
  initialControlsOpen?: boolean;
}

export const PracticeToolbar: React.FC<PracticeToolbarProps> = ({
  practiceModeTab,
  onChangePracticeModeTab,
  sessionMinutes,
  onChangeSessionMinutes,
  hintsEnabledByDefault,
  onToggleHints,
  showInstructionalKeyHighlights,
  onToggleKeyHighlights,
  isSightReadingChallenge,
  onToggleSightReadingChallenge,
  continuousFeatureEnabled,
  effectiveLayoutMode,
  onChangeLayoutMode,
  midiNavigationEnabled,
  onOpenNavigationSettings,
  locale = 'en',
  initialControlsOpen = false,
}) => {
  const [controlsOpen, setControlsOpen] = useState<boolean>(initialControlsOpen);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverId = useId();

  const t = getCatalog(locale).practice;

  const nonDefaultToggleCount =
    (!hintsEnabledByDefault ? 1 : 0) +
    (!showInstructionalKeyHighlights ? 1 : 0) +
    (continuousFeatureEnabled && effectiveLayoutMode !== DEFAULT_PRACTICE_LAYOUT_MODE ? 1 : 0) +
    (midiNavigationEnabled ? 1 : 0);

  useEffect(() => {
    if (!controlsOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setControlsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setControlsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [controlsOpen]);

  return (
    <div
      data-testid="practice-toolbar"
      className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 pb-3 border-b border-[#E4E7EC] dark:border-[#222938]"
    >
      <div
        role="tablist"
        aria-label={t.workspaceModeAriaLabel}
        className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] self-start shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={practiceModeTab === 'adaptive'}
          onClick={() => onChangePracticeModeTab('adaptive')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
            practiceModeTab === 'adaptive'
              ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {t.adaptiveTab}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={practiceModeTab === 'repertoire'}
          onClick={() => onChangePracticeModeTab('repertoire')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
            practiceModeTab === 'repertoire'
              ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {t.repertoireTab}
        </button>
      </div>

      <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 text-xs min-w-0">
        {practiceModeTab === 'adaptive' && (
          <>
            <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
              <span>{t.sessionGoalLabel}</span>
              <select
                value={sessionMinutes}
                onChange={(e) => onChangeSessionMinutes(Number(e.target.value))}
                aria-label={t.sessionGoalAriaLabel}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[36px]"
              >
                {[5, 10, 15, 20].map((m) => (
                  <option key={m} value={m}>
                    {m} {t.minShort}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              aria-pressed={isSightReadingChallenge}
              onClick={onToggleSightReadingChallenge}
              className={`rounded-lg border px-3 py-1.5 font-medium whitespace-nowrap shrink-0 min-h-[36px] transition-colors ${
                isSightReadingChallenge
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                  : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t.sightReadingChallenge}
            </button>
          </>
        )}

        <div ref={containerRef} className="relative shrink-0">
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={controlsOpen}
            aria-controls={popoverId}
            aria-label={t.controlsAriaLabel}
            onClick={() => setControlsOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium whitespace-nowrap shrink-0 min-h-[36px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              controlsOpen
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.controlsLabel}</span>
            {nonDefaultToggleCount > 0 && (
              <span
                data-testid="controls-active-badge"
                aria-hidden="true"
                className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-mono tabular-nums"
              >
                {nonDefaultToggleCount}
              </span>
            )}
          </button>

          {controlsOpen && (
            <div
              id={popoverId}
              role="region"
              aria-label={t.controlsPopoverLabel}
              className="absolute right-0 mt-2 z-40 w-[min(300px,calc(100vw-2rem))] rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] nocturne-popover p-3.5 shadow-lg space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.controlsPopoverLabel}
              </div>

              <div className="space-y-2">
                {practiceModeTab === 'adaptive' && (
                  <button
                    type="button"
                    aria-pressed={hintsEnabledByDefault}
                    onClick={onToggleHints}
                    className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium min-h-[38px] transition-colors ${
                      hintsEnabledByDefault
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span>{hintsEnabledByDefault ? t.hintsOn : t.hintsOff}</span>
                    <span className="font-mono text-[11px] opacity-80" aria-hidden="true">
                      {hintsEnabledByDefault ? '✓' : '—'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={showInstructionalKeyHighlights}
                  onClick={onToggleKeyHighlights}
                  className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium min-h-[38px] transition-colors ${
                    showInstructionalKeyHighlights
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>
                    {showInstructionalKeyHighlights ? t.keyHighlightsOn : t.keyHighlightsOff}
                  </span>
                  <span className="font-mono text-[11px] opacity-80" aria-hidden="true">
                    {showInstructionalKeyHighlights ? '✓' : '—'}
                  </span>
                </button>

                {continuousFeatureEnabled && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t.layoutModeLabel}
                    </div>
                    <div
                      role="group"
                      aria-label={t.layoutModeLabel}
                      className="grid grid-cols-2 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B0E14] border border-[#E4E7EC] dark:border-[#222938]"
                    >
                      {(
                        [
                          { id: 'continuous' as PracticeLayoutMode, label: t.layoutContinuous },
                          { id: 'classic' as PracticeLayoutMode, label: t.layoutClassic },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={effectiveLayoutMode === opt.id}
                          onClick={() => onChangeLayoutMode(opt.id)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[34px] ${
                            effectiveLayoutMode === opt.id
                              ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[#E4E7EC] dark:border-[#222938]">
                <button
                  type="button"
                  onClick={() => {
                    setControlsOpen(false);
                    onOpenNavigationSettings();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[36px]"
                >
                  {t.shortcutsAndMidi}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
