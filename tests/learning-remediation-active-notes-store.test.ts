import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addActiveNote,
  clearActiveNotes,
  getActiveNotesSnapshot,
  removeActiveNote,
  subscribeActiveNotes,
} from '../src/midi/activeNotesCore';
import {
  getLastMidiMessageSnapshot,
  setLastMidiMessage,
  subscribeLastMidiMessage,
} from '../src/midi/lastMessageCore';

test('WP 12.5 Part B: activeNotesStore maintains immutable Set snapshots and notifies only on change', () => {
  clearActiveNotes();
  let calls = 0;
  const unsub = subscribeActiveNotes(() => {
    calls += 1;
  });

  const initialSnap = getActiveNotesSnapshot();
  assert.equal(initialSnap.size, 0);

  addActiveNote(60);
  const afterC4 = getActiveNotesSnapshot();
  assert.notEqual(afterC4, initialSnap);
  assert.equal(afterC4.has(60), true);
  assert.equal(calls, 1);

  // Duplicate add is a no-op
  addActiveNote(60);
  assert.equal(getActiveNotesSnapshot(), afterC4);
  assert.equal(calls, 1);

  addActiveNote(64);
  const afterE4 = getActiveNotesSnapshot();
  assert.equal(afterE4.has(60), true);
  assert.equal(afterE4.has(64), true);
  assert.equal(calls, 2);

  removeActiveNote(60);
  const afterRelease = getActiveNotesSnapshot();
  assert.equal(afterRelease.has(60), false);
  assert.equal(afterRelease.has(64), true);
  assert.equal(calls, 3);

  // Removing absent note is a no-op
  removeActiveNote(60);
  assert.equal(getActiveNotesSnapshot(), afterRelease);
  assert.equal(calls, 3);

  clearActiveNotes();
  assert.equal(getActiveNotesSnapshot().size, 0);
  assert.equal(calls, 4);

  // Clearing empty store is a no-op
  clearActiveNotes();
  assert.equal(calls, 4);

  unsub();
});

test('WP 12.5 Part B: lastMessageStore notifies subscribers on update', () => {
  setLastMidiMessage(null);
  let calls = 0;
  const unsub = subscribeLastMidiMessage(() => {
    calls += 1;
  });

  assert.equal(getLastMidiMessageSnapshot(), null);
  const msg = {
    noteName: 'C4',
    midi: 60,
    velocity: 96,
    type: 'noteon' as const,
    timestamp: 1000,
  };
  setLastMidiMessage(msg);
  assert.deepEqual(getLastMidiMessageSnapshot(), msg);
  assert.equal(calls, 1);

  setLastMidiMessage(null);
  assert.equal(getLastMidiMessageSnapshot(), null);
  assert.equal(calls, 2);
  unsub();
});
