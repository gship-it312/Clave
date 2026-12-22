import React, { useEffect } from 'react';
import { HelpCircle, X } from 'lucide-react';

export interface HelpGuidePanelProps {
  open: boolean;
  onClose: () => void;
  onReopenOnboarding: () => void;
}

export const HelpGuidePanel: React.FC<HelpGuidePanelProps> = ({
  open,
  onClose,
  onReopenOnboarding,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside
      id="clave-help-panel"
      aria-label="Controls and feedback guide"
      className="fixed right-4 top-16 md:top-5 z-40 w-[min(25rem,calc(100vw-2rem))] max-h-[calc(100dvh-4.5rem)] md:max-h-[calc(100dvh-2.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 shadow-xl space-y-5"
    >
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E4E7EC] dark:border-[#222938]">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            How Clave Works
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help guide"
          className="rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <section className="space-y-1.5">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Supported Input Methods
        </h3>
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <li>
            <span className="font-medium text-slate-800 dark:text-slate-100">On-screen keys:</span>{' '}
            Click or tap piano keys directly at any time.
          </li>
          <li>
            <span className="font-medium text-slate-800 dark:text-slate-100">Computer keyboard:</span>{' '}
            Play Middle C and upper keys with <code className="font-mono">a</code>–<code className="font-mono">&apos;</code>, lower octave with <code className="font-mono">z</code>–<code className="font-mono">m</code>, and hold <code className="font-mono">Space</code> for sustain.
          </li>
          <li>
            <span className="font-medium text-slate-800 dark:text-slate-100">USB MIDI keyboard:</span>{' '}
            Use <strong>Connect MIDI</strong> in the top bar for real velocity and sustain pedal (CC64).
          </li>
        </ul>
      </section>

      <section className="space-y-2 pt-3 border-t border-[#E4E7EC] dark:border-[#222938]">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Keyboard &amp; Feedback Colors
        </h3>
        <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
          <li className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded bg-blue-100 border-2 border-blue-600 shrink-0"
            />
            <span>
              <strong className="text-slate-800 dark:text-slate-100">Target note:</strong> Key(s) expected next.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded bg-emerald-400 border border-emerald-600 shrink-0"
            />
            <span>
              <strong className="text-slate-800 dark:text-slate-100">Correct match:</strong> Expected key played accurately.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded bg-rose-300 border border-rose-600 shrink-0"
            />
            <span>
              <strong className="text-slate-800 dark:text-slate-100">Off-target:</strong> Note or timing differed from the expected target.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded bg-blue-500 border border-blue-700 shrink-0"
            />
            <span>
              <strong className="text-slate-800 dark:text-slate-100">Free play:</strong> Key held during exploration or open response.
            </span>
          </li>
        </ul>
      </section>

      <section className="space-y-1.5 pt-3 border-t border-[#E4E7EC] dark:border-[#222938]">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Modes &amp; Scoring
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <strong>Wait Mode</strong> pauses until you play the target note. <strong>Tempo Flow</strong> keeps a steady pulse and reports whether notes landed On Beat, Early, Late, or Missed.
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Scores combine only the signals your input device can measure—missing velocity or sustain pedal data is marked unavailable rather than counted against you.
        </p>
      </section>

      <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onReopenOnboarding();
          }}
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          Open Getting Started Guide
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          Done
        </button>
      </div>
    </aside>
  );
};
