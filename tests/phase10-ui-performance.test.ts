import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeStaffScrollWindow,
  getLedgerYs,
  getNoteY,
  STAFF_NOTE_X_OFFSET,
  STAFF_PX_PER_BEAT,
} from '../src/components/GrandStaffView';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire';
import {
  getBeatsPerMeasure,
  getStaffDiatonicInfo,
  isBlackKey,
  midiToNoteName,
} from '../src/utils/musicTheory';

test('Phase 10 Grand Staff geometry & scroll alignment', () => {
  const leftMargin = 88;

  // Beat-0 playhead alignment matches note placement offset (+STAFF_NOTE_X_OFFSET)
  const atZero = computeStaffScrollWindow({
    currentBeat: 0,
    leftMargin,
    totalBeats: 32,
  });
  assert.equal(atZero.playheadX, leftMargin + STAFF_NOTE_X_OFFSET);
  assert.equal(atZero.scrollOffset, 0);
  assert.equal(atZero.minVisibleBeat, 0);

  // Mid-piece playhead tracking scrolls smoothly once past anchor threshold
  const atBeat20 = computeStaffScrollWindow({
    currentBeat: 20,
    leftMargin,
    totalBeats: 200,
  });
  assert.equal(atBeat20.playheadX, leftMargin + 20 * STAFF_PX_PER_BEAT + STAFF_NOTE_X_OFFSET);
  assert.ok(atBeat20.scrollOffset > 0);
  assert.ok(atBeat20.minVisibleBeat <= 20 && atBeat20.maxVisibleBeat >= 20);

  // Window culling bounds on a synthetic 5,000-note piece stay O(visible)
  const hugeNotes = Array.from({ length: 5000 }, (_, i) => ({
    startBeat: i * 0.5,
    durationBeats: 0.5,
  }));
  const win = computeStaffScrollWindow({
    currentBeat: 1200,
    leftMargin,
    totalBeats: 2500,
    viewportBeats: 20,
  });
  const culled = hugeNotes.filter(
    (n) => n.startBeat + n.durationBeats >= win.minVisibleBeat && n.startBeat <= win.maxVisibleBeat
  );
  assert.ok(culled.length > 0 && culled.length < 100, `Expected bounded window, got ${culled.length}`);
});

test('Phase 10 Grand Staff pitch Y positions & ledger lines', () => {
  // Treble bottom line E4 (diatonicFromC4 = 2) -> Y = 88; Middle C (0) -> Y = 99 with 1 ledger
  assert.equal(getNoteY(2, 'right'), 88);
  assert.equal(getNoteY(0, 'right'), 99);
  assert.deepEqual(getLedgerYs(0, 'right'), [99]);

  // Treble top line F5 (diatonicFromC4 = 10) has no ledger; A5 (12) has 1 ledger above
  assert.deepEqual(getLedgerYs(10, 'right'), []);
  assert.deepEqual(getLedgerYs(12, 'right'), [33]);

  // Bass top line A3 (diatonicFromC4 = -2) -> Y = 142; Middle C (0) -> Y = 131 with 1 ledger
  assert.equal(getNoteY(-2, 'left'), 142);
  assert.equal(getNoteY(0, 'left'), 131);
  assert.deepEqual(getLedgerYs(0, 'left'), [131]);

  // Bass E2 (diatonicFromC4 = -12) has 1 ledger below
  assert.deepEqual(getLedgerYs(-12, 'left'), [197]);
});

test('Phase 10 Notation-view consistency across built-in repertoire', () => {
  for (const piece of BUILTIN_REPERTOIRE) {
    const preferFlats = piece.sharpsOrFlats < 0;
    const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
    assert.ok(beatsPerMeasure > 0, `Invalid beatsPerMeasure for ${piece.id}`);

    for (const note of piece.notes) {
      const name = midiToNoteName(note.midi, preferFlats);
      const { diatonicFromC4, accidental } = getStaffDiatonicInfo(note.midi, preferFlats);
      assert.ok(Number.isInteger(diatonicFromC4));
      assert.ok(accidental === '' || accidental === '#' || accidental === 'b');
      if (preferFlats) {
        assert.notEqual(accidental, '#', `Flat key ${piece.id} produced sharp accidental on ${name}`);
      } else {
        assert.notEqual(accidental, 'b', `Sharp/natural key ${piece.id} produced flat accidental on ${name}`);
      }
    }
  }
});

test('Phase 10 Keyboard white/black key partitioning & reduced-motion CSS', () => {
  // 2-octave C4..B5 (MIDI 60..83) -> 14 white keys, 10 black keys
  const whites: number[] = [];
  const blacks: Array<{ midi: number; leftIndex: number }> = [];
  for (let m = 60; m <= 83; m++) {
    if (!isBlackKey(m)) {
      whites.push(m);
    } else {
      blacks.push({ midi: m, leftIndex: whites.length });
    }
  }
  assert.equal(whites.length, 14);
  assert.equal(blacks.length, 10);
  assert.ok(blacks.every((b) => b.leftIndex > 0 && b.leftIndex < whites.length));

  // Verify reduced-motion CSS rule is present in src/index.css
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});
