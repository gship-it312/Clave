import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MidiInputTracker,
  parseMidiMessage,
} from '../src/midi/midiEventNormalizer.ts';

describe('Phase 4: MIDI message normalization', () => {
  it('parses Note On, Note Off, and velocity-zero Note On while preserving velocity', () => {
    const on = parseMidiMessage(new Uint8Array([0x90, 60, 104]));
    assert.deepEqual(on, { type: 'noteon', channel: 0, midi: 60, velocity: 104 });

    const velZero = parseMidiMessage(new Uint8Array([0x92, 64, 0]));
    assert.deepEqual(velZero, { type: 'noteoff', channel: 2, midi: 64, velocity: 0 });

    const off = parseMidiMessage(new Uint8Array([0x80, 60, 64]));
    assert.deepEqual(off, { type: 'noteoff', channel: 0, midi: 60, velocity: 0 });
  });

  it('parses CC64 sustain pedal threshold and All Notes Off (CC120/123)', () => {
    assert.deepEqual(parseMidiMessage([0xb0, 64, 63]), {
      type: 'cc64',
      channel: 0,
      value: 63,
      active: false,
    });
    assert.deepEqual(parseMidiMessage([0xb0, 64, 64]), {
      type: 'cc64',
      channel: 0,
      value: 64,
      active: true,
    });
    assert.deepEqual(parseMidiMessage([0xb1, 64, 127]), {
      type: 'cc64',
      channel: 1,
      value: 127,
      active: true,
    });
    assert.deepEqual(parseMidiMessage([0xb0, 123, 0]), {
      type: 'allnotesoff',
      channel: 0,
    });
    assert.deepEqual(parseMidiMessage([0xb0, 120, 0]), {
      type: 'allnotesoff',
      channel: 0,
    });
  });

  it('ignores system real-time, unsupported, truncated, and out-of-range MIDI messages safely', () => {
    assert.equal(parseMidiMessage(null), null);
    assert.equal(parseMidiMessage([]), null);
    assert.equal(parseMidiMessage([0xfe]), null); // Active Sensing
    assert.equal(parseMidiMessage([0xf8]), null); // MIDI Clock
    assert.equal(parseMidiMessage([0x90, 60]), null); // Truncated Note On
    assert.equal(parseMidiMessage([0x90, 128, 64]), null); // Out-of-range pitch
    assert.equal(parseMidiMessage([0xe0, 0, 64]), null); // Pitch bend ignored
  });
});

describe('Phase 4: MidiInputTracker duplicate events, sustain, & device lifecycle', () => {
  it('suppresses duplicate NoteOn bounce while held, and allows re-strike after NoteOff', () => {
    const tracker = new MidiInputTracker();

    const first = tracker.handleMessage('dev-1', [0x90, 60, 95], 'all', 1000);
    assert.equal(first.accepted, true);
    assert.deepEqual(first.noteOn, { midi: 60, velocity: 95 });

    // Duplicate bounce while key is already held within 20ms -> suppressed
    const dup = tracker.handleMessage('dev-1', [0x90, 60, 95], 'all', 1012);
    assert.equal(dup.accepted, false);
    assert.equal(dup.noteOn, null);

    // Velocity-zero NoteOn releases note cleanly
    const rel = tracker.handleMessage('dev-1', [0x90, 60, 0], 'all', 1050);
    assert.equal(rel.accepted, true);
    assert.deepEqual(rel.noteOffs, [60]);

    // Immediate re-strike after NoteOff succeeds even at 1055ms
    const restrike = tracker.handleMessage('dev-1', [0x90, 60, 88], 'all', 1055);
    assert.equal(restrike.accepted, true);
    assert.deepEqual(restrike.noteOn, { midi: 60, velocity: 88 });
  });

  it('deduplicates continuous CC64 pedal values and tracks multi-device sustain/note release on disconnect', () => {
    const tracker = new MidiInputTracker();

    // Hold C4 & E4 + sustain on dev-1; also hold E4 on dev-2
    tracker.handleMessage('dev-1', [0x90, 60, 90], 'all', 100);
    tracker.handleMessage('dev-1', [0x90, 64, 90], 'all', 110);
    tracker.handleMessage('dev-2', [0x90, 64, 80], 'all', 120);

    const p1 = tracker.handleMessage('dev-1', [0xb0, 64, 70], 'all', 130);
    assert.equal(p1.sustainChange, true);
    // Repeated half-pedal CC64 values >= 64 do not re-emit state transitions
    const p2 = tracker.handleMessage('dev-1', [0xb0, 64, 127], 'all', 140);
    assert.equal(p2.sustainChange, null);

    // Disconnect dev-1 while dev-2 remains connected holding E4
    const afterDisconnect = tracker.syncConnectedDevices(new Set(['dev-2']), 'all');
    // Only C4 is released because dev-2 is still holding E4; sustain is released because dev-2 wasn't holding pedal
    assert.deepEqual(afterDisconnect.noteOffs, [60]);
    assert.equal(afterDisconnect.sustainChange, false);
    assert.equal(tracker.isSustainActive(), false);
    assert.deepEqual(Array.from(tracker.getHeldNotes()), [64]);

    // Switch device filter away from dev-2 -> releases E4 cleanly
    const afterFilterSwitch = tracker.syncConnectedDevices(new Set(['dev-2']), 'dev-3');
    assert.deepEqual(afterFilterSwitch.noteOffs, [64]);
    assert.equal(tracker.getHeldNotes().size, 0);
  });

  it('releases all held notes and sustain on unmount/releaseAll', () => {
    const tracker = new MidiInputTracker();
    tracker.handleMessage('dev-1', [0x90, 60, 100], 'all', 100);
    tracker.handleMessage('dev-1', [0x90, 67, 100], 'all', 110);
    tracker.handleMessage('dev-1', [0xb0, 64, 127], 'all', 120);

    const released = tracker.releaseAll();
    assert.deepEqual(released.noteOffs.sort((a, b) => a - b), [60, 67]);
    assert.equal(released.sustainChange, false);
    assert.equal(tracker.getHeldNotes().size, 0);
    assert.equal(tracker.isSustainActive(), false);
  });
});
