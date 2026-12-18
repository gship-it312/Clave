import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CODE_TO_BASE_MIDI,
  QWERTY_TO_MIDI,
  midiFromKeyboardEvent,
} from '../src/utils/musicTheory.ts';

function keyToCodeAndShift(key: string): { code: string; shiftKey: boolean } {
  if (key === ';') return { code: 'Semicolon', shiftKey: false };
  if (key === ':') return { code: 'Semicolon', shiftKey: true };
  if (key === "'") return { code: 'Quote', shiftKey: false };
  if (key === '"') return { code: 'Quote', shiftKey: true };
  const isUpper = key >= 'A' && key <= 'Z';
  return {
    code: `Key${key.toUpperCase()}`,
    shiftKey: isUpper,
  };
}

describe('Phase 12 WP 12.4: Layout-independent keyboard mapping', () => {
  it('reproduces every entry in QWERTY_TO_MIDI via physical KeyboardEvent.code + shiftKey', () => {
    const entries = Object.entries(QWERTY_TO_MIDI);
    assert.equal(entries.length, Object.keys(CODE_TO_BASE_MIDI).length * 2);

    for (const [key, expectedMidi] of entries) {
      const event = keyToCodeAndShift(key);
      assert.equal(
        midiFromKeyboardEvent(event),
        expectedMidi,
        `Expected ${key} (${event.code}, shift=${event.shiftKey}) to map to MIDI ${expectedMidi}`
      );
    }
  });

  it('returns undefined for unmapped physical codes and prototype property names', () => {
    assert.equal(midiFromKeyboardEvent({ code: 'Space', shiftKey: false }), undefined);
    assert.equal(midiFromKeyboardEvent({ code: 'KeyQ', shiftKey: false }), undefined);
    assert.equal(midiFromKeyboardEvent({ code: 'Digit1', shiftKey: true }), undefined);
    assert.equal(midiFromKeyboardEvent({ code: 'toString', shiftKey: false }), undefined);
  });
});
