import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInputTimeMs } from '../src/engine/inputTime.ts';

describe('Phase 12 WP 12.5: Hardware input timestamp validation', () => {
  it('keeps valid hardware timestamps within [nowMs - 250, nowMs + 5] and > 0', () => {
    assert.equal(resolveInputTimeMs(992, 1000), 992);
    assert.equal(resolveInputTimeMs(750, 1000), 750);
    assert.equal(resolveInputTimeMs(1005, 1000), 1005);
    assert.equal(resolveInputTimeMs(1, 200), 1);
  });

  it('falls back to nowMs for future, stale, zero, negative, NaN, or undefined timestamps', () => {
    assert.equal(resolveInputTimeMs(undefined, 1000), 1000);
    assert.equal(resolveInputTimeMs(0, 1000), 1000);
    assert.equal(resolveInputTimeMs(-15, 1000), 1000);
    assert.equal(resolveInputTimeMs(Number.NaN, 1000), 1000);
    assert.equal(resolveInputTimeMs(Number.POSITIVE_INFINITY, 1000), 1000);
    assert.equal(resolveInputTimeMs(1006, 1000), 1000);
    assert.equal(resolveInputTimeMs(749, 1000), 1000);
  });
});
