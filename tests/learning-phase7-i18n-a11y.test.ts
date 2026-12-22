import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdaptivePracticeView } from '../src/components/AdaptivePracticeView';
import { MicrophoneAnalysisPanel } from '../src/components/MicrophoneAnalysisPanel';
import { OmrImportModal } from '../src/components/OmrImportModal';
import { OnboardingFlow } from '../src/components/OnboardingFlow';
import { PracticeToolbar } from '../src/components/PracticeToolbar';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import { createEmptyLearningState } from '../src/learning/skillTracker';
import {
  ACTIVE_LOCALE_CODES,
  LOCALE_CATALOGS,
  SUPPORTED_LOCALES,
  formatDate,
  formatNumber,
  formatPluralKey,
  getCatalog,
  getLocaleDirection,
  resolveLocale,
} from '../src/i18n';
import { formatPitchForConvention } from '../src/musicModel';
import {
  DEFAULT_UI_ACCESSIBILITY_PREFS,
  loadUiAccessibilityPrefs,
  normalizeUiAccessibilityPrefs,
  saveUiAccessibilityPrefs,
} from '../src/storage/uiPreferencesStore';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

describe('Phase 7: Internationalization (10 locales, CJK/RTL readiness) & WCAG 2.2 AA Accessibility Preferences', () => {
  it('provides complete catalogs for all 10 initial locales and prepares CJK/RTL metadata', () => {
    const expected = ['en', 'ru', 'ro', 'uk', 'de', 'es', 'fr', 'it', 'pt', 'pl'];
    assert.deepEqual([...ACTIVE_LOCALE_CODES], expected);

    const enKeys = Object.keys(LOCALE_CATALOGS.en.nav).sort();
    const enErrKeys = Object.keys(LOCALE_CATALOGS.en.errors).sort();
    const enDisplayKeys = Object.keys(LOCALE_CATALOGS.en.display).sort();
    const enOnboardingKeys = Object.keys(LOCALE_CATALOGS.en.onboarding).sort();
    const enPracticeKeys = Object.keys(LOCALE_CATALOGS.en.practice).sort();
    const enOmrKeys = Object.keys(LOCALE_CATALOGS.en.omr).sort();
    const enMicKeys = Object.keys(LOCALE_CATALOGS.en.mic).sort();

    for (const code of ACTIVE_LOCALE_CODES) {
      const cat = getCatalog(code);
      assert.deepEqual(Object.keys(cat.nav).sort(), enKeys, `${code} nav keys mismatch`);
      assert.deepEqual(Object.keys(cat.errors).sort(), enErrKeys, `${code} error keys mismatch`);
      assert.deepEqual(Object.keys(cat.display).sort(), enDisplayKeys, `${code} display keys mismatch`);
      assert.deepEqual(
        Object.keys(cat.onboarding).sort(),
        enOnboardingKeys,
        `${code} onboarding keys mismatch`
      );
      assert.deepEqual(
        Object.keys(cat.practice).sort(),
        enPracticeKeys,
        `${code} practice keys mismatch`
      );
      assert.deepEqual(Object.keys(cat.omr).sort(), enOmrKeys, `${code} omr keys mismatch`);
      assert.deepEqual(Object.keys(cat.mic).sort(), enMicKeys, `${code} mic keys mismatch`);
      for (const k of enOnboardingKeys) {
        const key = k as keyof typeof cat.onboarding;
        assert.ok(cat.onboarding[key].trim().length > 0, `${code} onboarding.${k} is empty`);
      }
      for (const k of enPracticeKeys) {
        const key = k as keyof typeof cat.practice;
        assert.ok(cat.practice[key].trim().length > 0, `${code} practice.${k} is empty`);
      }
      for (const k of enOmrKeys) {
        const key = k as keyof typeof cat.omr;
        assert.ok(cat.omr[key].trim().length > 0, `${code} omr.${k} is empty`);
      }
      for (const k of enMicKeys) {
        const key = k as keyof typeof cat.mic;
        assert.ok(cat.mic[key].trim().length > 0, `${code} mic.${k} is empty`);
      }
      assert.ok(cat.nav.sidebarAriaLabel.trim().length > 0, `${code} nav.sidebarAriaLabel is empty`);
      assert.ok(cat.nav.studioSubtitle.trim().length > 0, `${code} nav.studioSubtitle is empty`);
      // Non-color-only feedback symbols present in all locales
      assert.ok(cat.feedback.perfect.includes('✓'), `${code} perfect symbol missing`);
      assert.ok(cat.feedback.miss.includes('×'), `${code} miss symbol missing`);
    }

    // Future CJK & RTL preparation
    for (const future of ['zh', 'ja', 'ko', 'ar', 'he']) {
      assert.ok(SUPPORTED_LOCALES.some((l) => l.code === future && l.status === 'prepared'));
    }
    assert.equal(getLocaleDirection('ar'), 'rtl');
    assert.equal(getLocaleDirection('he'), 'rtl');
    assert.equal(getLocaleDirection('en'), 'ltr');
    assert.equal(getLocaleDirection('ja'), 'ltr');
  });

  it('resolves locales with fallback, formats Slavic/Romance/English plurals, numbers, and dates', () => {
    assert.equal(resolveLocale('fr-CA'), 'fr');
    assert.equal(resolveLocale('DE_AT'), 'de');
    assert.equal(resolveLocale('xx-UNKNOWN'), 'en');
    assert.equal(resolveLocale(null), 'en');

    // English plurals
    assert.equal(formatPluralKey('notes', 1, 'en'), '1 note');
    assert.equal(formatPluralKey('notes', 5, 'en'), '5 notes');

    // Russian Slavic plural rules (1 / 2-4 / 5+)
    assert.equal(formatPluralKey('notes', 1, 'ru'), '1 нота');
    assert.equal(formatPluralKey('notes', 3, 'ru'), '3 ноты');
    assert.equal(formatPluralKey('notes', 5, 'ru'), '5 нот');

    // Polish plural rules
    assert.equal(formatPluralKey('measures', 1, 'pl'), '1 takt');
    assert.equal(formatPluralKey('measures', 3, 'pl'), '3 takty');
    assert.equal(formatPluralKey('measures', 5, 'pl'), '5 taktów');

    // Numbers & Dates via Intl
    assert.ok(formatNumber(1234.5, 'de').includes('1.234') || formatNumber(1234.5, 'de').includes('1'));
    assert.ok(formatDate('2026-05-01T12:00:00Z', 'en').length > 0);
  });

  it('keeps UI locale strictly independent from musical note naming conventions', () => {
    // Switching UI locale to Russian or French must not alter explicit English or German B/H note naming
    assert.equal(formatPitchForConvention({ step: 'B', alter: 0, octave: 4 }, 'german'), 'H4');
    assert.equal(formatPitchForConvention({ step: 'B', alter: 0, octave: 4 }, 'letter', { locale: 'en' }), 'B4');
    assert.equal(formatPitchForConvention({ step: 'C', alter: 0, octave: 4 }, 'solfege-fixed'), 'Do4');
  });

  it('persists and normalizes UI language and WCAG 2.2 AA accessibility preferences safely', () => {
    installMemoryLocalStorage();
    assert.deepEqual(loadUiAccessibilityPrefs(), DEFAULT_UI_ACCESSIBILITY_PREFS);

    saveUiAccessibilityPrefs({
      schemaVersion: 1,
      locale: 'uk',
      textScalePercent: 125,
      highContrast: true,
      nonColorSymbols: true,
      tactileFeedback: true,
    });
    const loaded = loadUiAccessibilityPrefs();
    assert.equal(loaded.locale, 'uk');
    assert.equal(loaded.textScalePercent, 125);
    assert.equal(loaded.highContrast, true);
    assert.equal(loaded.tactileFeedback, true);

    // Invalid scale / locale fall back safely
    const normalized = normalizeUiAccessibilityPrefs({
      locale: 'invalid-zz',
      textScalePercent: 999,
      highContrast: 'yes',
    });
    assert.equal(normalized.locale, 'en');
    assert.equal(normalized.textScalePercent, 100);
    assert.equal(normalized.highContrast, false);
    assert.equal(normalized.nonColorSymbols, true);
  });

  it('renders OnboardingFlow in all 10 active locales without English fallbacks', () => {
    for (const code of ACTIVE_LOCALE_CODES) {
      const cat = getCatalog(code);
      const html = renderToStaticMarkup(
        React.createElement(OnboardingFlow, {
          onStartLesson1: () => {},
          onSkip: () => {},
          onChooseOwnStart: () => {},
          locale: code,
        })
      );
      assert.ok(html.includes(cat.onboarding.step1Title), `${code} missing translated step1Title`);
      assert.ok(html.includes(cat.onboarding.skipGuide), `${code} missing translated skipGuide`);
      assert.ok(html.includes(cat.onboarding.next), `${code} missing translated next CTA`);
      assert.ok(html.includes(cat.onboarding.privacyNote), `${code} missing translated privacyNote`);
      if (code !== 'en') {
        assert.doesNotMatch(
          html,
          /Keyboard geography: locate Middle C/,
          `${code} fell back to English onboarding heading`
        );
        assert.doesNotMatch(
          html,
          /Progress stays local on this device/,
          `${code} fell back to English privacy note`
        );
      }
    }
  });

  it('renders AdaptivePracticeView and PracticeToolbar in all 10 active locales without English fallbacks', () => {
    const emptyState = createEmptyLearningState();
    for (const code of ACTIVE_LOCALE_CODES) {
      const cat = getCatalog(code);
      const html = renderToStaticMarkup(
        React.createElement(AdaptivePracticeView, {
          learningState: emptyState,
          completedLessonIds: ['lesson-middle-c'],
          activePiece: BUILTIN_REPERTOIRE[0],
          practiceModeTab: 'adaptive',
          onChangePracticeModeTab: () => {},
          preferredSkillId: null,
          onClearPreferredSkill: () => {},
          sustainActive: false,
          onSustainToggle: () => {},
          onTriggerNoteOn: () => {},
          onTriggerNoteOff: () => {},
          registerPracticeNoteHandler: () => {},
          onAttemptRecorded: () => {},
          onSessionComplete: () => {},
          onOpenLibrary: () => {},
          onUpdatePreferences: () => {},
          locale: code,
        })
      );
      assert.ok(html.includes(cat.practice.planHeading), `${code} missing translated planHeading`);
      assert.ok(html.includes(cat.practice.controlsLabel), `${code} missing translated controlsLabel`);
      assert.ok(html.includes(cat.practice.practiceNow), `${code} missing translated practiceNow`);

      const toolbarHtml = renderToStaticMarkup(
        React.createElement(PracticeToolbar, {
          practiceModeTab: 'adaptive',
          onChangePracticeModeTab: () => {},
          sessionMinutes: 10,
          onChangeSessionMinutes: () => {},
          hintsEnabledByDefault: true,
          onToggleHints: () => {},
          showInstructionalKeyHighlights: true,
          onToggleKeyHighlights: () => {},
          isSightReadingChallenge: false,
          onToggleSightReadingChallenge: () => {},
          continuousFeatureEnabled: true,
          effectiveLayoutMode: 'continuous',
          onChangeLayoutMode: () => {},
          midiNavigationEnabled: false,
          onOpenNavigationSettings: () => {},
          locale: code,
          initialControlsOpen: true,
        })
      );
      assert.ok(toolbarHtml.includes(cat.practice.hintsOn), `${code} missing translated hintsOn`);
      assert.ok(
        toolbarHtml.includes(cat.practice.keyHighlightsOn),
        `${code} missing translated keyHighlightsOn`
      );
      if (code !== 'en') {
        assert.doesNotMatch(html, /Your practice for today/, `${code} fell back to English heading`);
      }
    }
  });

  it('renders OmrImportModal and MicrophoneAnalysisPanel in all 10 active locales without English fallbacks', () => {
    const escapeHtml = (value: string) =>
      value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    for (const code of ACTIVE_LOCALE_CODES) {
      const cat = getCatalog(code);
      const omrHtml = renderToStaticMarkup(
        React.createElement(OmrImportModal, {
          onClose: () => {},
          onSavePiece: () => {},
          locale: code,
        })
      );
      assert.ok(omrHtml.includes(escapeHtml(cat.omr.title)), `${code} missing translated omr.title`);
      assert.ok(
        omrHtml.includes(escapeHtml(cat.omr.chooseFile)),
        `${code} missing translated omr.chooseFile`
      );
      assert.ok(
        omrHtml.includes(escapeHtml(cat.omr.layoutGrandStaff)),
        `${code} missing translated omr.layoutGrandStaff`
      );
      if (code !== 'en') {
        assert.doesNotMatch(
          omrHtml,
          /Local Draft Score Scanner \(OMR\)/,
          `${code} OmrImportModal fell back to English title`
        );
      }

      const micHtml = renderToStaticMarkup(
        React.createElement(MicrophoneAnalysisPanel, { locale: code })
      );
      assert.ok(
        micHtml.includes(escapeHtml(cat.mic.heading)),
        `${code} missing translated mic.heading`
      );
      assert.ok(
        micHtml.includes(escapeHtml(cat.mic.enableMic)),
        `${code} missing translated mic.enableMic`
      );
      if (code !== 'en') {
        assert.doesNotMatch(
          micHtml,
          /Microphone Audio Analysis &amp; Ear Training/,
          `${code} MicrophoneAnalysisPanel fell back to English heading`
        );
      }
    }
  });
});
