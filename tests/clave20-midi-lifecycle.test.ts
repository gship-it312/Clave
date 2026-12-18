import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_NORMALIZED_EVENTS,
  MidiInputTracker,
  parseMidiMessage,
} from '../src/midi/midiEventNormalizer.ts';
import { createActiveSustainInputRegistry } from '../src/learning/activeNoteInput.ts';
import { summarizeSession } from '../src/engine/practiceEngine.ts';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';

describe('WP-20B: MIDI normalization, overlapping notes, stale recovery, and CC64 lifecycle', () => {
  it('handles CC64 press, hold, release, and repeated pedal cycles with monotonic timestamps', () => {
    const tracker = new MidiInputTracker(64);
    const registry = createActiveSustainInputRegistry();
    const received: Array<{ active: boolean; source: string; timestampMs: number }> = [];
    const unregister = registry.registerSustainConsumer((ev) => {
      received.push({ active: ev.active, source: ev.source, timestampMs: ev.timestampMs });
    });

    const cycleTimestamps = [100, 320, 610, 840];
    const ccValues = [127, 0, 96, 12];
    for (let i = 0; i < cycleTimestamps.length; i++) {
      const dispatch = tracker.handleMessage('dev-a', [0xb0, 64, ccValues[i]], 'all', cycleTimestamps[i]);
      assert.equal(dispatch.accepted, true);
      assert.ok(dispatch.sustainEvent);
      assert.equal(registry.dispatch(dispatch.sustainEvent!), true);
    }

    assert.deepEqual(
      received.map((r) => r.active),
      [true, false, true, false]
    );
    assert.deepEqual(
      received.map((r) => r.timestampMs),
      cycleTimestamps
    );
    unregister();
  });

  it('preserves overlapping multi-channel same-pitch notes and rapid repeated same-pitch strikes', () => {
    const tracker = new MidiInputTracker();

    // Channel 0 presses C4, Channel 1 also presses C4 (split/layered keyboard)
    const ch0On = tracker.handleMessage('dev-1', [0x90, 60, 92], 'all', 100);
    assert.equal(ch0On.accepted, true);
    const ch1On = tracker.handleMessage('dev-1', [0x91, 60, 88], 'all', 110);
    assert.equal(ch1On.accepted, true);
    assert.equal(tracker.getActiveNoteCount(), 1);

    // Releasing Channel 0 must NOT emit global noteOff because Channel 1 still holds C4
    const ch0Off = tracker.handleMessage('dev-1', [0x80, 60, 0], 'all', 200);
    assert.equal(ch0Off.accepted, true);
    assert.deepEqual(ch0Off.noteOffs, []);
    assert.equal(tracker.getHeldNotes().has(60), true);

    // Releasing Channel 1 via velocity-0 Note On emits noteOff for C4
    const ch1Off = tracker.handleMessage('dev-1', [0x91, 60, 0], 'all', 260);
    assert.equal(ch1Off.accepted, true);
    assert.deepEqual(ch1Off.noteOffs, [60]);
    assert.equal(tracker.getActiveNoteCount(), 0);

    // Rapid repeated strike 30ms later and overlapping retrigger at +35ms both accepted cleanly
    const rep1 = tracker.handleMessage('dev-1', [0x90, 60, 80], 'all', 290);
    const rep2 = tracker.handleMessage('dev-1', [0x90, 60, 95], 'all', 325);
    assert.equal(rep1.accepted, true);
    assert.equal(rep2.accepted, true);
    assert.equal(rep2.noteOn?.velocity, 95);
  });

  it('isolates input devices unless "all" is selected and clears notes/pedal on source switch and session end', () => {
    const tracker = new MidiInputTracker();

    // Active device dev-1 holds D4 + CC64 pedal down
    tracker.handleMessage('dev-1', [0x90, 62, 100], 'dev-1', 100);
    const pedDown = tracker.handleMessage('dev-1', [0xb0, 64, 127], 'dev-1', 120);
    assert.equal(pedDown.sustainChange, true);

    // dev-2 is ignored while selectedDeviceId === 'dev-1'
    const ignored = tracker.handleMessage('dev-2', [0x90, 64, 90], 'dev-1', 140);
    assert.equal(ignored.accepted, false);
    assert.equal(ignored.noteOn, null);

    // Switching selected device from dev-1 to dev-2 clears dev-1 held notes & sustain cleanly
    const switched = tracker.syncConnectedDevices(
      new Set(['dev-1', 'dev-2']),
      'dev-2',
      200,
      'system-source-switch'
    );
    assert.deepEqual(switched.noteOffs, [62]);
    assert.equal(switched.sustainChange, false);
    assert.equal(switched.sustainEvent?.source, 'system-source-switch');
    assert.equal(tracker.isSustainActive(), false);

    // Hold a note & pedal on dev-2, then simulate session end
    tracker.handleMessage('dev-2', [0x90, 65, 84], 'dev-2', 300);
    tracker.handleMessage('dev-2', [0xb0, 64, 127], 'dev-2', 310);
    const sessionReset = tracker.releaseAll(500, 'system-session-end');
    assert.deepEqual(sessionReset.noteOffs, [65]);
    assert.equal(sessionReset.sustainChange, false);
    assert.equal(sessionReset.sustainEvent?.source, 'system-session-end');
    assert.equal(tracker.getActiveNoteCount(), 0);
  });

  it('recovers stale active notes when hardware Note Off is missing and bounds in-memory diagnostic logs', () => {
    const tracker = new MidiInputTracker(64, 25);

    tracker.handleMessage('dev-1', [0x90, 60, 90], 'all', 1000);
    tracker.handleMessage('dev-1', [0x90, 64, 90], 'all', 14000);

    // At 16500ms with 15000ms threshold, 60 is stale (15500ms old) while 64 is still fresh (2500ms old)
    const recovered = tracker.recoverStaleNotes(16500, 15000);
    assert.deepEqual(recovered.noteOffs, [60]);
    assert.equal(tracker.getHeldNotes().has(60), false);
    assert.equal(tracker.getHeldNotes().has(64), true);

    // Pump 60 events and verify diagnostic buffer stays strictly bounded
    for (let i = 0; i < 60; i++) {
      tracker.handleMessage('dev-1', [0x90, 48 + (i % 12), 80], 'all', 20000 + i * 30);
    }
    const snapshot = tracker.buildDiagnosticSnapshot({
      status: 'connected',
      selectedDeviceId: 'all',
    });
    assert.ok(snapshot.recentEvents.length <= DEFAULT_MAX_NORMALIZED_EVENTS);
    assert.equal(snapshot.recentEvents.length, 25);
  });

  it('preserves session inputSources, velocity, and sustain transitions cleanly in summarizeSession', () => {
    const piece = BUILTIN_REPERTOIRE[0];
    const summary = summarizeSession({
      piece,
      mode: 'flow',
      handFilter: 'both',
      tempoBpm: piece.defaultTempo,
      attempts: [
        {
          noteId: piece.notes[0].id,
          expectedMidi: piece.notes[0].midi,
          playedMidi: piece.notes[0].midi,
          judgment: 'perfect',
          timingOffsetMs: -8,
          timestamp: 1000,
          velocity: 92,
          inputSource: 'midi',
        },
      ],
      maxStreak: 1,
      durationSec: 12,
      weakNotes: {},
      sustainTransitions: [
        { active: true, timestampMs: 950, source: 'midi', value: 127 },
        { active: false, timestampMs: 1400, source: 'midi', value: 0 },
      ],
    });
    assert.deepEqual(summary.inputSources, ['midi']);
    assert.equal(summary.sustainEventCount, 2);
    assert.equal(summary.sustainTransitions?.length, 2);
    assert.equal(parseMidiMessage([0x90, 60, 0])?.type, 'noteoff');
  });
});
