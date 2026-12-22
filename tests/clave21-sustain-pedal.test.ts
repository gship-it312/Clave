import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MidiInputTracker,
  clampSustainThreshold,
  isSustainValueActive,
  parseMidiMessage,
  type SustainChangeEvent,
} from '../src/midi/midiEventNormalizer.ts';
import { createActiveSustainInputRegistry } from '../src/learning/activeNoteInput.ts';
import { evaluatePedalingPerformance } from '../src/learning/exercise/exerciseEvaluator.ts';
import {
  PEDALING_GENERATOR_ID,
  pedalingExerciseGenerator,
} from '../src/learning/exercise/generators/pedalingExerciseGenerator.ts';
import { MidiSetupPanel } from '../src/components/MidiSetupPanel.tsx';
import { PedalingExerciseView } from '../src/components/PedalingExerciseView.tsx';

function trackerSnapshotDefaults() {
  return {
    active: false,
    lastRawValue: null,
    lastChannel: null,
    lastDeviceId: null,
    lastEventTimestampMs: null,
    eventCount: 0,
    threshold: 64,
  };
}

describe('WP 21.5: Sustain pedal (CC64) software pipeline, boundary & disconnect safety', () => {
  it('enforces exact CC64 threshold boundaries (below, at, above) and dynamic threshold updates without generating note events', () => {
    assert.equal(clampSustainThreshold(undefined), 64);
    assert.equal(clampSustainThreshold(0), 1);
    assert.equal(clampSustainThreshold(140), 127);

    // Default threshold 64: 63 is up, 64 is down, 65 is down
    assert.equal(isSustainValueActive(63, 64), false);
    assert.equal(isSustainValueActive(64, 64), true);
    assert.equal(isSustainValueActive(65, 64), true);

    const tracker = new MidiInputTracker(64);
    const below = tracker.handleMessage('dev-1', [0xb0, 64, 63], 'all', 100);
    assert.equal(below.event?.type, 'cc64');
    assert.equal(below.noteOn, null);
    assert.deepEqual(below.noteOffs, []);
    assert.equal(tracker.isSustainActive(), false);
    assert.equal(tracker.getActiveNoteCount(), 0);

    const exact = tracker.handleMessage('dev-1', [0xb0, 64, 64], 'all', 200);
    assert.equal(exact.sustainChange, true);
    assert.equal(exact.noteOn, null);
    assert.deepEqual(exact.noteOffs, []);
    assert.equal(tracker.isSustainActive(), true);
    assert.equal(tracker.getActiveNoteCount(), 0);

    const sustained = tracker.handleMessage('dev-1', [0xb0, 64, 127], 'all', 250);
    assert.equal(sustained.sustainChange, null);
    assert.equal(tracker.isSustainActive(), true);
    assert.equal(tracker.getSustainDiagnostics().lastRawValue, 127);

    // Release below threshold then press just above threshold (65)
    const release = tracker.handleMessage('dev-1', [0xb0, 64, 0], 'all', 280);
    assert.equal(release.sustainChange, false);
    assert.equal(tracker.isSustainActive(), false);
    const above = tracker.handleMessage('dev-1', [0xb0, 64, 65], 'all', 300);
    assert.equal(above.sustainEvent?.active, true);
    assert.equal(tracker.isSustainActive(), true);

    // Raise threshold to 100 while raw CC value is 64 -> must re-evaluate sustain safely
    const tracker2 = new MidiInputTracker(64);
    tracker2.handleMessage('dev-2', [0xb0, 64, 64], 'all', 100);
    assert.equal(tracker2.isSustainActive(), true);
    const changed = tracker2.setSustainThreshold(100, 150);
    assert.equal(changed.sustainChange, false);
    assert.equal(tracker2.isSustainActive(), false);
    assert.equal(parseMidiMessage([0xb0, 64, 63], 64)?.type, 'cc64');
  });

  it('prevents stuck sustain on device disconnect, all-device loss, input switching, and unmount/session reset', () => {
    const tracker = new MidiInputTracker(64);
    const registry = createActiveSustainInputRegistry();
    const observed: Array<{ active: boolean; source: string }> = [];
    const unsub = registry.registerSustainConsumer((ev) => {
      observed.push({ active: ev.active, source: ev.source });
    });

    try {
      // Depress pedal & hold a note on dev-a
      tracker.handleMessage('dev-a', [0x90, 60, 90], 'all', 100);
      const down = tracker.handleMessage('dev-a', [0xb0, 64, 127], 'all', 120);
      if (down.sustainEvent) registry.dispatch(down.sustainEvent);
      assert.equal(tracker.isSustainActive(), true);

      // Disconnect dev-a while pedal is down
      const disconnected = tracker.syncConnectedDevices(new Set(), 'all', 200, 'system-disconnect');
      assert.equal(disconnected.sustainChange, false);
      assert.equal(disconnected.sustainEvent?.source, 'system-disconnect');
      assert.deepEqual(disconnected.noteOffs, [60]);
      assert.equal(tracker.isSustainActive(), false);
      if (disconnected.sustainEvent) registry.dispatch(disconnected.sustainEvent);

      // Reconnect, depress on dev-a, then switch selected input to dev-b
      tracker.handleMessage('dev-a', [0xb0, 64, 127], 'dev-a', 300);
      const switched = tracker.syncConnectedDevices(
        new Set(['dev-a', 'dev-b']),
        'dev-b',
        360,
        'system-source-switch'
      );
      assert.equal(switched.sustainChange, false);
      assert.equal(switched.sustainEvent?.source, 'system-source-switch');
      assert.equal(tracker.isSustainActive(), false);

      // Simulate unmount / permission-loss releaseAll
      tracker.handleMessage('dev-b', [0x90, 64, 88], 'dev-b', 400);
      tracker.handleMessage('dev-b', [0xb0, 64, 127], 'dev-b', 410);
      const released = tracker.releaseAll(480, 'system-disconnect');
      assert.equal(released.sustainChange, false);
      assert.deepEqual(released.noteOffs, [64]);
      assert.equal(tracker.isSustainActive(), false);

      assert.deepEqual(observed[0], { active: true, source: 'midi' });
      assert.deepEqual(observed[1], { active: false, source: 'system-disconnect' });
    } finally {
      unsub();
    }
  });

  it('delivers CC64 transitions cleanly to pedaling evaluation and communicates missing hardware without false failure', () => {
    const exercise = pedalingExerciseGenerator.generate(
      {
        generatorId: PEDALING_GENERATOR_ID,
        exerciseType: 'hand-coordination',
        targetSkillIds: ['pedaling-syncopated-legato'],
        difficulty: 6,
        seed: 101,
        constraints: {
          ...pedalingExerciseGenerator.defaultConstraints,
          tempoBpm: 60,
          bars: 4,
        },
      },
      1_700_000_000_000
    );

    const t0 = 10_000;
    const missingInputRes = evaluatePedalingPerformance(exWithDefault(exercise), {
      timelineStartMs: t0,
      tempoBpm: 60,
      sustainEvents: [],
    });
    assert.equal(missingInputRes.completed, false);
    assert.equal(missingInputRes.correct, false);
    assert.match(missingInputRes.feedback, /unobserved actions are not graded as failures/i);
    assert.equal(
      missingInputRes.performanceReport?.dimensions.find((d) => d.dimension === 'pedal-behavior')?.availability,
      'unavailable'
    );

    const makeEv = (
      active: boolean,
      beat: number,
      source: SustainChangeEvent['source'] = 'midi'
    ): SustainChangeEvent => ({
      eventType: 'sustain-change',
      active,
      state: active ? 'down' : 'up',
      value: active ? 127 : 0,
      threshold: 64,
      channel: 0,
      deviceId: 'usb-pedal',
      timestampMs: t0 + beat * 1000,
      source,
    });

    const cleanRes = evaluatePedalingPerformance(exercise, {
      timelineStartMs: t0,
      tempoBpm: 60,
      sustainEvents: [
        makeEv(true, 0.3),
        makeEv(false, 4.0),
        makeEv(true, 4.35),
        makeEv(false, 8.05),
        makeEv(true, 8.3),
        makeEv(false, 12.0),
        makeEv(true, 12.35),
        makeEv(false, 15.8),
      ],
    });
    assert.equal(cleanRes.completed, true);
    assert.equal(cleanRes.correct, true);
    assert.equal(cleanRes.performanceReport?.overallScore, 1);

    // Unsupported Web MIDI & fallback notices render honestly
    const midiPanelHtml = renderToStaticMarkup(
      React.createElement(MidiSetupPanel, {
        status: 'unsupported',
        devices: [],
        selectedDeviceId: 'all',
        onSelectDevice: () => {},
        errorMessage: null,
        sustainActive: false,
        onConnectMidi: () => {},
        sustainThreshold: 64,
        onChangeSustainThreshold: () => {},
        sustainDiagnostics: trackerSnapshotDefaults(),
        activeNoteCount: 0,
        activeNotesDetail: [],
        recentNormalizedEvents: [],
        onReleaseStuckPedal: () => {},
        onClearDiagnostics: () => {},
        onBuildDiagnosticSnapshot: () => ({
          exportedAtIso: '2026-12-01T00:00:00.000Z',
          status: 'unsupported',
          selectedDeviceId: 'all',
          activeNoteCount: 0,
          activeNotes: [],
          sustain: trackerSnapshotDefaults(),
          recentEvents: [],
        }),
      })
    );
    assert.match(midiPanelHtml, /QWERTY|MIDI/i);

    assert.equal(exercise.answerPayload.kind, 'pedaling');
    if (exercise.answerPayload.kind === 'pedaling') {
      const pedalingHtml = renderToStaticMarkup(
        React.createElement(PedalingExerciseView, {
          exercise,
          payload: exercise.answerPayload,
          sustainActive: false,
          onSustainToggle: () => {},
        })
      );
      assert.match(pedalingHtml, /MIDI CC64 Hardware Tested \(Half-Pedal &amp; Foot Technique Not Measured\)/);
    }
  });

  it('[SIMULATED] handles rapid CC64 toggling around threshold, disconnect-while-held mid-sequence, and mid-stream device switches deterministically', () => {
    const tracker = new MidiInputTracker(64);
    const registry = createActiveSustainInputRegistry();
    const observed: Array<{ active: boolean; source: string; timestampMs: number }> = [];
    const unsub = registry.registerSustainConsumer((ev) => {
      observed.push({ active: ev.active, source: ev.source, timestampMs: ev.timestampMs });
    });

    try {
      // Rapid alternating half-pedal jitter around threshold 64 (63 -> 64 -> 63 -> 65 -> 62 -> 127)
      const jitterSequence = [63, 64, 63, 65, 62, 127];
      const expectedStates = [false, true, false, true, false, true];
      jitterSequence.forEach((ccVal, idx) => {
        const res = tracker.handleMessage('usb-kbd-a', [0xb0, 64, ccVal], 'all', 1000 + idx * 12);
        if (res.sustainEvent) registry.dispatch(res.sustainEvent);
        assert.equal(tracker.isSustainActive(), expectedStates[idx]);
      });

      // Hold notes on device A while sustain is active, then abruptly disconnect device A mid-phrase
      tracker.handleMessage('usb-kbd-a', [0x90, 60, 84], 'all', 1100);
      tracker.handleMessage('usb-kbd-a', [0x90, 64, 88], 'all', 1110);
      const disconnectWhileHeld = tracker.syncConnectedDevices(
        new Set(['usb-kbd-b']),
        'all',
        1150,
        'system-disconnect'
      );
      assert.equal(tracker.isSustainActive(), false);
      assert.equal(tracker.getActiveNoteCount(), 0);
      assert.deepEqual(disconnectWhileHeld.noteOffs.sort((a, b) => a - b), [60, 64]);
      assert.equal(disconnectWhileHeld.sustainChange, false);
      if (disconnectWhileHeld.sustainEvent) registry.dispatch(disconnectWhileHeld.sustainEvent);

      // Re-engage sustain on device B, then switch active input exclusively to device A mid-stream
      const downB = tracker.handleMessage('usb-kbd-b', [0xb0, 64, 96], 'usb-kbd-b', 1200);
      assert.equal(tracker.isSustainActive(), true);
      if (downB.sustainEvent) registry.dispatch(downB.sustainEvent);

      const midStreamSwitch = tracker.syncConnectedDevices(
        new Set(['usb-kbd-a', 'usb-kbd-b']),
        'usb-kbd-a',
        1250,
        'system-source-switch'
      );
      assert.equal(tracker.isSustainActive(), false);
      assert.equal(midStreamSwitch.sustainChange, false);
      assert.equal(midStreamSwitch.sustainEvent?.source, 'system-source-switch');
      if (midStreamSwitch.sustainEvent) registry.dispatch(midStreamSwitch.sustainEvent);

      assert.equal(observed[observed.length - 1]?.active, false);
      assert.equal(observed[observed.length - 1]?.source, 'system-source-switch');
    } finally {
      unsub();
    }
  });

  it('verifies useWebMidi cleanup hooks and README PASS hardware verification status', () => {
    const webMidiSrc = fs.readFileSync(path.resolve('src/midi/useWebMidi.ts'), 'utf8');
    // Unmount and permission revocation both invoke detachAllInputs()
    assert.match(webMidiSrc, /return \(\) => \{\s*mountedRef\.current = false;\s*detachAllInputs\(\);/);
    assert.match(webMidiSrc, /catch \(err\) \{\s*if \(!mountedRef\.current\) return;\s*detachAllInputs\(\);/);

    const readme = fs.readFileSync(path.resolve('README.md'), 'utf8');
    assert.match(readme, /Sustain Pedal \(CC64\) Manual Hardware Verification/);
    assert.match(readme, /`PASS`/);
    assert.doesNotMatch(readme, /NOT RUN/);
  });
});

function exWithDefault<T>(val: T): T {
  return val;
}
