import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DisplaySettingsPopover } from '../src/components/DisplaySettingsPopover.tsx';
import { NocturneSidebar } from '../src/components/NocturneSidebar.tsx';
import { RhythmNotationView } from '../src/components/RhythmNotationView.tsx';
import { getCatalog } from '../src/i18n/index.ts';
import { exportProgressJson, importProgressJson } from '../src/storage/backup.ts';
import { UI_ACCESSIBILITY_KEY } from '../src/storage/storageKeys.ts';
import {
  DEFAULT_UI_ACCESSIBILITY_PREFS,
  loadUiAccessibilityPrefs,
  normalizeUiAccessibilityPrefs,
  normalizeUiStyle,
  saveUiAccessibilityPrefs,
} from '../src/storage/uiPreferencesStore.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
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
      store.set(key, value);
    },
  };
}

function withMockStorage(fn: (storage: Storage) => void): void {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  try {
    fn(storage);
  } finally {
    if (prev) {
      Object.defineProperty(globalThis, 'localStorage', prev);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
}

describe('Nocturne Studio visual style preferences & components', () => {
  test('uiStyle defaults to nocturne when missing or invalid and preserves classic opt-in', () => {
    assert.equal(DEFAULT_UI_ACCESSIBILITY_PREFS.uiStyle, 'nocturne');
    assert.equal(normalizeUiStyle(undefined), 'nocturne');
    assert.equal(normalizeUiStyle('midnight'), 'nocturne');
    assert.equal(normalizeUiStyle('classic'), 'classic');
    assert.equal(normalizeUiStyle('nocturne'), 'nocturne');

    const fromEmpty = normalizeUiAccessibilityPrefs({});
    assert.equal(fromEmpty.uiStyle, 'nocturne');

    const fromInvalid = normalizeUiAccessibilityPrefs({ uiStyle: 'neon' });
    assert.equal(fromInvalid.uiStyle, 'nocturne');

    const fromValid = normalizeUiAccessibilityPrefs({ uiStyle: 'classic', locale: 'es', textScalePercent: 112 });
    assert.equal(fromValid.uiStyle, 'classic');
    assert.equal(fromValid.locale, 'es');
    assert.equal(fromValid.textScalePercent, 112);
  });

  test('saveUiAccessibilityPrefs and loadUiAccessibilityPrefs persist nocturne and classic', () => {
    withMockStorage((storage) => {
      assert.equal(loadUiAccessibilityPrefs().uiStyle, 'nocturne');

      assert.equal(
        saveUiAccessibilityPrefs({
          ...DEFAULT_UI_ACCESSIBILITY_PREFS,
          uiStyle: 'classic',
          highContrast: true,
          tactileFeedback: true,
        }),
        true
      );
      const loadedClassic = loadUiAccessibilityPrefs();
      assert.equal(loadedClassic.uiStyle, 'classic');
      assert.equal(loadedClassic.highContrast, true);
      assert.equal(loadedClassic.tactileFeedback, true);

      // Corrupt uiStyle in stored JSON falls back safely to nocturne default
      const parsed = JSON.parse(storage.getItem(UI_ACCESSIBILITY_KEY) ?? '{}');
      parsed.uiStyle = 'invalid-style';
      storage.setItem(UI_ACCESSIBILITY_KEY, JSON.stringify(parsed));
      assert.equal(loadUiAccessibilityPrefs().uiStyle, 'nocturne');

      assert.equal(
        saveUiAccessibilityPrefs({
          ...loadedClassic,
          uiStyle: 'nocturne',
        }),
        true
      );
      assert.equal(loadUiAccessibilityPrefs().uiStyle, 'nocturne');
    });
  });

  test('backup export/import preserves uiStyle alongside accessibility preferences', () => {
    withMockStorage((storage) => {
      saveUiAccessibilityPrefs({
        schemaVersion: 1,
        locale: 'de',
        textScalePercent: 125,
        highContrast: true,
        nonColorSymbols: false,
        tactileFeedback: true,
        uiStyle: 'classic',
      });

      const exported = exportProgressJson();
      const parsed = JSON.parse(exported) as { uiAccessibility?: { uiStyle?: string; locale?: string } };
      assert.equal(parsed.uiAccessibility?.uiStyle, 'classic');
      assert.equal(parsed.uiAccessibility?.locale, 'de');

      // Reset storage (defaults back to nocturne) and import backup
      storage.clear();
      assert.equal(loadUiAccessibilityPrefs().uiStyle, 'nocturne');

      importProgressJson(exported, { mode: 'replace' });
      const restored = loadUiAccessibilityPrefs();
      assert.equal(restored.uiStyle, 'classic');
      assert.equal(restored.locale, 'de');
      assert.equal(restored.textScalePercent, 125);
      assert.equal(restored.highContrast, true);
      assert.equal(restored.nonColorSymbols, false);
      assert.equal(restored.tactileFeedback, true);
    });
  });

  test('DisplaySettingsPopover renders Nocturne Studio default and Clave Classic options', () => {
    const html = renderToStaticMarkup(
      React.createElement(DisplaySettingsPopover, {
        open: true,
        prefs: { ...DEFAULT_UI_ACCESSIBILITY_PREFS, uiStyle: 'nocturne' },
        onChange: () => {},
        onClose: () => {},
      })
    );
    assert.match(html, /Visual style/);
    assert.match(html, /Nocturne Studio/);
    assert.match(html, /Clave Classic/);
    assert.match(html, /Default warm studio interface\. Practice tools and learning behavior stay the same\./);
    assert.match(html, /The original high-density Clave interface\./);
    assert.match(html, /name="clave-ui-style"[^>]*checked=""[^>]*value="nocturne"/);
  });

  test('NocturneSidebar renders primary destinations, aria-current, and utility controls', () => {
    const catalog = getCatalog('en');
    const html = renderToStaticMarkup(
      React.createElement(NocturneSidebar, {
        activeView: 'skills',
        catalog,
        midiConnected: false,
        midiDeviceName: null,
        midiCtaLabel: 'Connect USB MIDI',
        theme: 'light',
        displaySettingsOpen: false,
        helpOpen: false,
        onNavigate: () => {},
        onConnectMidiClick: () => {},
        onOpenDisplaySettings: () => {},
        onToggleHelp: () => {},
        onToggleTheme: () => {},
      })
    );
    assert.match(html, /aria-label="Studio sidebar"/);
    assert.match(html, /aria-label="Primary navigation"/);
    assert.match(html, /Piano practice studio/);
    assert.match(html, /max-h-dvh/);
    assert.match(html, /overflow-y-auto/);
    assert.match(html, /aria-current="page"[^>]*>.*Skills/s);
    for (const label of ['Practice', 'Academy', 'Review', 'Skills', 'Library', 'Metrics', 'Help', 'Connect USB MIDI']) {
      assert.ok(html.includes(label), `Expected NocturneSidebar to include "${label}"`);
    }
  });

  test('RhythmNotationView marks notation SVG as a protected musical surface', () => {
    const html = renderToStaticMarkup(
      React.createElement(RhythmNotationView, {
        timeSignature: [4, 4],
        beatsPerMeasure: 4,
        events: [
          {
            onsetBeat: 0,
            durationBeats: 1,
            measureIndex: 0,
            beatInMeasure: 0,
            isRest: false,
            symbol: 'quarter',
            division: 'quarter',
            dotted: false,
            tiedFromPrevious: false,
            tiedToNext: false,
          },
        ],
      })
    );
    assert.match(html, /<svg[^>]*data-musical-surface="true"/);
  });
});
