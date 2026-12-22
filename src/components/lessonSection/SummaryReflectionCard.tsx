import React, { useState } from 'react';

export const SummaryReflectionCard: React.FC<{
  sectionId: string;
  title: string;
  takeaways: string[];
  reflectionQuestion: string;
  savedReflection: string;
  disabled?: boolean;
  onSaveReflection: (text: string) => void;
}> = ({ title, takeaways, reflectionQuestion, savedReflection, disabled = false, onSaveReflection }) => {
  const [draft, setDraft] = useState(savedReflection);
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
      <div className="text-xs font-mono text-slate-400 dark:text-slate-500">
        SUMMARY &amp; REFLECTION
      </div>
      <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h2>
      <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
        {takeaways.map((t, idx) => (
          <li key={idx}>{t}</li>
        ))}
      </ul>
      <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2">
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          Self-check: {reflectionQuestion}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={draft}
            disabled={disabled}
            onChange={(e) => {
              setDraft(e.target.value);
              setSavedNotice(false);
            }}
            placeholder={
              disabled
                ? 'Reflection saves once required foundations are completed...'
                : 'Optional personal practice note (stored locally)...'
            }
            className="flex-1 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[40px] disabled:opacity-55"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onSaveReflection(draft);
              setSavedNotice(true);
            }}
            className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px] disabled:opacity-55"
          >
            {savedNotice ? 'Note Saved' : 'Save Note'}
          </button>
        </div>
      </div>
    </section>
  );
};
