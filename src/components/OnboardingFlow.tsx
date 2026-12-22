import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Ear, Keyboard } from 'lucide-react';
import { type ActiveLocaleCode, type TranslationCatalog, getCatalog } from '../i18n';

export interface OnboardingFlowProps {
  onStartLesson1: () => void;
  onSkip: () => void;
  onChooseOwnStart?: () => void;
  onPreviewNote?: (midi: number) => void;
  skipLabel?: string;
  locale?: ActiveLocaleCode;
}

const TOTAL_STEPS = 3;

type LandmarkKey =
  | 'landmarkC'
  | 'landmarkD'
  | 'landmarkE'
  | 'landmarkF'
  | 'landmarkG'
  | 'landmarkA'
  | 'landmarkB'
  | 'landmarkCs'
  | 'landmarkDs'
  | 'landmarkFs'
  | 'landmarkGs'
  | 'landmarkAs';

interface PreviewKey {
  midi: number;
  label: string;
  isBlack: boolean;
  landmarkKey: LandmarkKey;
  leftPercent?: number;
}

const WHITE_PREVIEW_KEYS: PreviewKey[] = [
  { midi: 60, label: 'C4', isBlack: false, landmarkKey: 'landmarkC' },
  { midi: 62, label: 'D4', isBlack: false, landmarkKey: 'landmarkD' },
  { midi: 64, label: 'E4', isBlack: false, landmarkKey: 'landmarkE' },
  { midi: 65, label: 'F4', isBlack: false, landmarkKey: 'landmarkF' },
  { midi: 67, label: 'G4', isBlack: false, landmarkKey: 'landmarkG' },
  { midi: 69, label: 'A4', isBlack: false, landmarkKey: 'landmarkA' },
  { midi: 71, label: 'B4', isBlack: false, landmarkKey: 'landmarkB' },
];

const BLACK_PREVIEW_KEYS: PreviewKey[] = [
  { midi: 61, label: 'C♯4 / D♭4', isBlack: true, leftPercent: 9.5, landmarkKey: 'landmarkCs' },
  { midi: 63, label: 'D♯4 / E♭4', isBlack: true, leftPercent: 23.8, landmarkKey: 'landmarkDs' },
  { midi: 66, label: 'F♯4 / G♭4', isBlack: true, leftPercent: 52.4, landmarkKey: 'landmarkFs' },
  { midi: 68, label: 'G♯4 / A♭4', isBlack: true, leftPercent: 66.7, landmarkKey: 'landmarkGs' },
  { midi: 70, label: 'A♯4 / B♭4', isBlack: true, leftPercent: 81.0, landmarkKey: 'landmarkAs' },
];

const ALL_PREVIEW_KEYS = [...WHITE_PREVIEW_KEYS, ...BLACK_PREVIEW_KEYS];

function fillTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
    template
  );
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  onStartLesson1,
  onSkip,
  onChooseOwnStart,
  onPreviewNote,
  skipLabel,
  locale = 'en',
}) => {
  const [step, setStep] = useState<number>(0);
  const [selectedMidi, setSelectedMidi] = useState<number | null>(null);
  const [activeMidi, setActiveMidi] = useState<number | null>(null);
  const [discoveredMiddleC, setDiscoveredMiddleC] = useState<boolean>(false);
  const releaseTimerRef = useRef<number | null>(null);

  const t: TranslationCatalog['onboarding'] = getCatalog(locale).onboarding;
  const effectiveSkipLabel = skipLabel ?? t.skipGuide;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (releaseTimerRef.current !== null) {
        window.clearTimeout(releaseTimerRef.current);
      }
    };
  }, [onSkip]);

  const handleKeyPreview = (midi: number) => {
    setSelectedMidi(midi);
    setActiveMidi(midi);
    if (midi === 60) {
      setDiscoveredMiddleC(true);
    }
    onPreviewNote?.(midi);
    if (releaseTimerRef.current !== null) {
      window.clearTimeout(releaseTimerRef.current);
    }
    releaseTimerRef.current = window.setTimeout(() => {
      setActiveMidi(null);
      releaseTimerRef.current = null;
    }, 280);
  };

  const selectedKeyInfo =
    selectedMidi !== null ? ALL_PREVIEW_KEYS.find((k) => k.midi === selectedMidi) ?? null : null;

  const discoveryFeedback =
    selectedKeyInfo === null
      ? t.feedbackDefault
      : selectedKeyInfo.midi === 60
        ? t.feedbackMiddleC
        : fillTemplate(t.feedbackOtherKey, {
            label: selectedKeyInfo.label,
            landmark: t[selectedKeyInfo.landmarkKey],
          });

  return (
    <div
      className="min-h-screen flex flex-col justify-between bg-[#F8F9FA] text-[#111827] dark:bg-[#0B0E14] dark:text-[#F3F4F6] px-4 py-6 sm:px-8 sm:py-8"
      role="region"
      aria-label={t.regionAriaLabel}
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
          {effectiveSkipLabel}
        </button>
      </div>

      {/* Centered onboarding card */}
      <div className="mx-auto w-full max-w-3xl my-6 rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 sm:p-10 shadow-xs space-y-8">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {fillTemplate(t.stepCounter, { current: step + 1, total: TOTAL_STEPS })}
          </span>
          <div className="flex items-center gap-1.5" role="tablist" aria-label={t.stepsAriaLabel}>
            {[0, 1, 2].map((idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={step === idx}
                aria-label={fillTemplate(t.goToStepAriaLabel, { step: idx + 1 })}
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
                {t.step1Title}
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {t.step1Body}
              </p>
            </div>

            {/* Interactive one-octave landmark discovery keyboard */}
            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {t.step1CheckPrompt}
                </span>
                {discoveredMiddleC ? (
                  <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {t.step1FoundC}
                  </span>
                ) : (
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {t.step1GroupsBadge}
                  </span>
                )}
              </div>

              <div
                data-musical-surface="true"
                className="relative h-32 w-full max-w-md mx-auto select-none flex gap-[2px]"
                role="group"
                aria-label={t.keyboardAriaLabel}
              >
                {WHITE_PREVIEW_KEYS.map((key, index) => {
                  const isSelected = selectedMidi === key.midi;
                  const isActive = activeMidi === key.midi;
                  const isFoundC = discoveredMiddleC && key.midi === 60;
                  const showLabel = isSelected || isFoundC;
                  return (
                    <button
                      key={key.midi}
                      type="button"
                      onClick={() => handleKeyPreview(key.midi)}
                      aria-label={fillTemplate(t.whiteKeyAriaLabel, {
                        index: index + 1,
                        total: WHITE_PREVIEW_KEYS.length,
                        label: key.label,
                        landmark: t[key.landmarkKey],
                      })}
                      aria-pressed={isSelected}
                      className={`flex-1 min-w-0 h-full rounded-b-lg border flex items-end justify-center pb-2 text-[11px] font-mono transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-600 dark:focus-visible:ring-offset-[#0B0E14] ${
                        isActive
                          ? 'bg-blue-200 dark:bg-blue-900 border-blue-700 text-blue-950 dark:text-blue-100 font-semibold ring-2 ring-inset ring-blue-600'
                          : isFoundC
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-600 text-emerald-900 dark:text-emerald-200 font-semibold ring-2 ring-inset ring-emerald-500'
                            : isSelected
                              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-900 dark:text-blue-200 font-semibold ring-2 ring-inset ring-blue-500'
                              : 'bg-white dark:bg-slate-200 border-slate-300 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {showLabel ? key.label : ''}
                    </button>
                  );
                })}
                {BLACK_PREVIEW_KEYS.map((key) => {
                  const isSelected = selectedMidi === key.midi;
                  const isActive = activeMidi === key.midi;
                  return (
                    <button
                      key={key.midi}
                      type="button"
                      onClick={() => handleKeyPreview(key.midi)}
                      aria-label={fillTemplate(t.blackKeyAriaLabel, {
                        label: key.label,
                        landmark: t[key.landmarkKey],
                      })}
                      aria-pressed={isSelected}
                      style={{ left: `${key.leftPercent}%` }}
                      className={`absolute top-0 w-[8.5%] min-w-[24px] h-[58%] rounded-b-md border transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-500 dark:focus-visible:ring-offset-[#0B0E14] ${
                        isActive
                          ? 'bg-blue-600 border-blue-300'
                          : isSelected
                            ? 'bg-blue-700 border-blue-400'
                            : 'bg-slate-900 border-slate-950 hover:bg-slate-800'
                      }`}
                    />
                  );
                })}
              </div>

              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm text-center leading-relaxed transition-colors ${
                  selectedKeyInfo?.midi === 60
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-[#E4E7EC] bg-white text-slate-700 dark:border-[#222938] dark:bg-[#131822] dark:text-slate-300'
                }`}
                aria-live="polite"
              >
                {discoveryFeedback}
              </div>

              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                {t.audioFallbackNote}
              </p>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              <span className="font-medium text-slate-800 dark:text-slate-200">{t.whereThisLeadsLabel}</span>{' '}
              {t.whereThisLeadsPath}
            </p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-2xl">
                {t.step2Title}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
                {t.step2Subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <Ear className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.step2Card1Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.step2Card1Body}
                </p>
              </div>

              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <Keyboard className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.step2Card2Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.step2Card2Body}
                </p>
              </div>

              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 space-y-2">
                <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.step2Card3Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.step2Card3Body}
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed border-t border-[#E4E7EC] dark:border-[#222938] pt-4">
              {t.step2Disclaimer}
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance max-w-2xl">
                {t.step3Title}
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {t.step3Body}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                {t.step3Continuation}
              </p>
            </div>

            <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-[#F8F9FA] dark:bg-[#0B0E14] p-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>{t.step3Meta}</span>
              <span className="text-slate-500 dark:text-slate-400">
                {t.step3HelpHint}
              </span>
            </div>

            {onChooseOwnStart && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {t.alreadyFamiliar}{' '}
                <button
                  type="button"
                  onClick={onChooseOwnStart}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                >
                  {t.browseAcademyCta}
                </button>
              </p>
            )}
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
              {t.back}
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
              {t.next}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartLesson1}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {t.startLesson1}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl text-center text-xs text-slate-500 dark:text-slate-400">
        {t.privacyNote}
      </div>
    </div>
  );
};

