import React from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  Globe,
  GraduationCap,
  HelpCircle,
  Layers,
  Moon,
  Music,
  Sun,
  Usb,
} from 'lucide-react';
import type { TranslationCatalog } from '../i18n';
import { PWAInstallButton } from './PWAInstallButton';

type SidebarNavId = 'practice' | 'lessons' | 'review' | 'skills' | 'library';

export interface NocturneSidebarProps {
  activeView: string;
  catalog: TranslationCatalog;
  midiConnected: boolean;
  midiDeviceName: string | null;
  midiCtaLabel: string;
  theme: 'light' | 'dark';
  displaySettingsOpen: boolean;
  helpOpen: boolean;
  onNavigate: (view: SidebarNavId | 'metrics' | 'midi') => void;
  onConnectMidiClick: () => void;
  onOpenDisplaySettings: () => void;
  onToggleHelp: () => void;
  onToggleTheme: () => void;
}

export const NocturneSidebar: React.FC<NocturneSidebarProps> = React.memo(({
  activeView,
  catalog,
  midiConnected,
  midiDeviceName,
  midiCtaLabel,
  theme,
  displaySettingsOpen,
  helpOpen,
  onNavigate,
  onConnectMidiClick,
  onOpenDisplaySettings,
  onToggleHelp,
  onToggleTheme,
}) => {
  const navEntries: Array<{ id: SidebarNavId; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'practice', label: catalog.nav.practice, Icon: Music },
    { id: 'lessons', label: catalog.nav.lessons, Icon: GraduationCap },
    { id: 'review', label: catalog.nav.review, Icon: CalendarClock },
    { id: 'skills', label: catalog.nav.skills, Icon: Layers },
    { id: 'library', label: catalog.nav.library, Icon: BookOpen },
  ];

  return (
    <aside
      className="hidden md:flex flex-col justify-between gap-2 w-[212px] lg:w-[232px] shrink-0 sticky top-0 h-dvh max-h-dvh border-r nocturne-sidebar px-3 lg:px-4 py-2.5 xl:py-4 overflow-y-auto overscroll-contain"
      aria-label={catalog.nav.sidebarAriaLabel}
    >
      <div className="space-y-2.5 xl:space-y-4">
        {/* Studio Wordmark */}
        <div className="px-2">
          <button
            type="button"
            onClick={() => onNavigate('practice')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            <span className="block font-display text-[20px] xl:text-[22px] font-medium tracking-tight leading-tight text-[var(--studio-ink)]">
              Clave
            </span>
            <span className="block text-[11px] xl:text-[12px] text-[var(--studio-ink-soft)] mt-0.5">
              {catalog.nav.studioSubtitle}
            </span>
          </button>
          <div className="nocturne-accent-rule mt-2 xl:mt-3" aria-hidden="true" />
        </div>

        {/* Primary Navigation */}
        <nav
          aria-label={catalog.nav.primaryNavLabel}
          className="space-y-0.5"
        >
          {navEntries.map(({ id, label, Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(id)}
                className={`w-full flex items-center gap-2.5 lg:gap-3 px-2.5 lg:px-3 h-[34px] xl:h-[38px] rounded-lg text-sm transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  active ? 'nocturne-nav-item-active' : 'nocturne-nav-item-idle font-medium'
                }`}
              >
                <Icon className="w-[16px] h-[16px] xl:w-[17px] xl:h-[17px] shrink-0 opacity-90" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility & Instrument Controls */}
      <div className="pt-2 xl:pt-3 border-t border-[var(--studio-line)] space-y-1 shrink-0">
        <button
          type="button"
          onClick={onConnectMidiClick}
          className={`w-full flex items-center gap-2 px-2.5 lg:px-3 min-h-[34px] xl:min-h-[36px] rounded-lg text-xs font-medium border transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            midiConnected
              ? 'border-[var(--studio-success)] bg-[var(--studio-accent-soft)] text-[var(--studio-ink)]'
              : 'border-[var(--studio-line-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-raised)]'
          }`}
        >
          <Usb className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {midiConnected && midiDeviceName ? midiDeviceName : midiCtaLabel}
          </span>
        </button>

        <div className="space-y-0.5 pt-0.5">
          <button
            type="button"
            aria-current={activeView === 'metrics' ? 'page' : undefined}
            onClick={() => onNavigate('metrics')}
            className={`w-full flex items-center gap-2.5 px-2.5 lg:px-3 h-[30px] xl:h-[33px] rounded-lg text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeView === 'metrics' ? 'nocturne-nav-item-active' : 'nocturne-nav-item-idle'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{catalog.nav.metrics}</span>
          </button>

          <button
            type="button"
            aria-expanded={displaySettingsOpen}
            aria-label={catalog.display.dialogTitle}
            onClick={onOpenDisplaySettings}
            className="w-full flex items-center gap-2.5 px-2.5 lg:px-3 h-[30px] xl:h-[33px] rounded-lg text-xs font-medium nocturne-nav-item-idle transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{catalog.display.buttonLabel}</span>
          </button>

          <button
            type="button"
            aria-expanded={helpOpen}
            aria-controls="clave-help-panel"
            aria-label={catalog.nav.helpAriaLabel}
            onClick={onToggleHelp}
            className={`w-full flex items-center gap-2.5 px-2.5 lg:px-3 h-[30px] xl:h-[33px] rounded-lg text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              helpOpen ? 'nocturne-nav-item-active' : 'nocturne-nav-item-idle'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{catalog.nav.help}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? catalog.nav.switchToLight : catalog.nav.switchToDark}
            className="w-full flex items-center gap-2.5 px-2.5 lg:px-3 h-[30px] xl:h-[33px] rounded-lg text-xs font-medium nocturne-nav-item-idle transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{catalog.nav.light}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{catalog.nav.dark}</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-0.5">
          <PWAInstallButton compact />
        </div>
      </div>
    </aside>
  );
});
