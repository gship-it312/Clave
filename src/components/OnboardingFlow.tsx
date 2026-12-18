import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Ear, Keyboard, Sparkles } from 'lucide-react';

export interface OnboardingFlowProps {
  onStartLesson1: () => void;
  onSkip: () => void;
  skipLabel?: string;
}

const TOTAL_STEPS = 3;

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  onStartLesson1,
  onSkip,
  skipLabel = 'Skip intro',
}) => {
  const [step, setStep] = useState<number>(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSkip]);

  return (
    <div
      className="min-h-screen flex flex-col justify-between bg-[#F8F9FA] text-[#111827] dark:bg-[#0B0E14] dark:text-[#F3F4F6] px-4 py-6 sm:px-8 sm:py-8"
      role="region"
      aria-label="Welcome to Clave onboarding"
    >
      {/* Top minimal bar */}
      <div className="mx-auto w-full max-w-3xl flex items-center justify-between gap-4">
        <span className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          Clave
        </span>
        <button
          type="button"
          onClick={onSkip}
          className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {skipLabel}
        </button>
      </div>

      {/* Centered onboarding card */}
      <div className="mx-auto w-full max-w-3xl my-6 rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 sm:p-10 shadow-xs space-y-8">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Step {step + 1} of {TOTAL_STEPS}
          </span>
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Onboarding steps">
            {[0, 1, 2].map((idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={step === idx}
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStep(idx)}
                className={`h-2 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  step === idx
                    ? 'w-7 bg-blue-600 dark:bg-blue-500'
                    : 'w-2.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600'
                }`}
              />
            ))}
          </div>
        </div>

        {step === 0 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="text-2xl sm:text-4xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-2xl">
                Learn piano step by step, starting from zero
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Clave guides you from locating your very first key to reading music and playing both hands together—right on your screen, computer keyboard, or USB MIDI piano.
              </p>
            </div>

            {/* Clean inline visual showing the two-black-key landmark and Middle C */}
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>No sheet music required to start</span>
                <span className="font-mono text-blue-700 dark:text-blue-400 font-medium">
                  C4 sits left of 2 black keys
                </span>
              </div>
              <div
                className="relative h-24 w-full max-w-md mx-auto select-none flex gap-[2px]"
                aria-hidden="true"
              >
                {['C4', 'D', 'E', 'F', 'G', 'A', 'B'].map((label, idx) => {
                  const isMiddleC = idx === 0;
                  return (
                    <div
                      key={label}
                      className={`flex-1 h-full rounded-b-lg border flex items-end justify-center pb-2 text-[11px] font-mono ${
                        isMiddleC
                          ? 'bg-blue-100 dark:bg-blue-950/60 border-blue-600 text-blue-800 dark:text-blue-300 font-semibold ring-2 ring-inset ring-blue-600'
                          : 'bg-white dark:bg-slate-200 border-slate-300 text-slate-500'
                      }`}
                    >
                      {isMiddleC ? 'C4' : ''}
                    </div>
                  );
                })}
                {/* Group of 2 black keys */}
                <div className="absolute top-0 left-[9.5%] w-[8.5%] h-[58%] rounded-b-md bg-slate-900 border border-slate-950" />
                <div className="absolute top-0 left-[23.8%] w-[8.5%] h-[58%] rounded-b-md bg-slate-900 border border-slate-950" />
                {/* Group of 3 black keys */}
                <div className="absolute top-0 left-[52.4%] w-[8.5%] h-[58%] rounded-b-md bg-slate-900 border border-slate-950" />
                <div className="absolute top-0 left-[66.7%] w-[8.5%] h-[58%] rounded-b-md bg-slate-900 border border-slate-950" />
                <div className="absolute top-0 left-[81.0%] w-[8.5%] h-[58%] rounded-b-md bg-slate-900 border border-slate-950" />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-2xl">
                What to expect in every lesson
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
                Each lesson walks through the same calm cycle so you always know what to do next.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <Ear className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  01. Listen &amp; Watch
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Hear short audio examples and see target keys highlighted clearly in blue.
                </p>
              </div>

              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <Keyboard className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  02. Try It Yourself
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Play directly on the on-screen keys, your computer keyboard, or a USB MIDI piano.
                </p>
              </div>

              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  03. Get Feedback
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Wait Mode pauses until you play the right key; Tempo Flow checks steady timing.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-2xl">
                Ready for Lesson 1: Finding Middle C
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                You will learn how black-key pairs help you spot Middle C anywhere on the keyboard, then try a gentle five-finger warm-up in Wait Mode—where the music patiently waits for each note you play.
              </p>
            </div>

            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>Lesson 1 · ~3 min · Wait Mode · On-screen, QWERTY, or MIDI</span>
              <span className="text-slate-500 dark:text-slate-400">
                Help (?) is always available at the top
              </span>
            </div>
          </div>
        )}

        {/* Footer navigation */}
        <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-3">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back
            </button>
          ) : (
            <div />
          )}

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Next
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartLesson1}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Start Lesson 1
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl text-center text-xs text-slate-500 dark:text-slate-400">
        All progress stays local in your browser—no account needed.
      </div>
    </div>
  );
};
