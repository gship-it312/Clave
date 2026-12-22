import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MidiInputTracker,
  clampSustainThreshold,
  parseMidiMessage,
  type SustainChangeEvent,
} from '../src/midi/midiEventNormalizer.ts';
import { createActiveSustainInputRegistry } from '../src/learning/activeNoteInput.ts';
import { defaultExerciseRegistry } from '../src/learning/exercise/exerciseRegistry.ts';
import { validateGeneratedExercise } from '../src/learning/exercise/exerciseValidator.ts';
import { evaluatePedalingPerformance } from '../src/learning/exercise/exerciseEvaluator.ts';
import {
  PEDALING_GENERATOR_ID,
  pedalingExerciseGenerator,
} from '../src/learning/exercise/generators/pedalingExerciseGenerator.ts';
import { getSkillCapability } from '../src/learning/skillCapabilityMatrix.ts';

describe('WP-B: MIDI Sustain Pedal (CC64) Pipeline & Diagnostics', () => {
  it('supports configurable CC64 thresholds across parseMidiMessage and MidiInputTracker', () => {
    assert.equal(clampSustainThreshold(undefined), 64);
    assert.equal(clampSustainThreshold(0), 1);
    assert.equal(clampSustainThreshold(200), 127);

    // Raw 48 is inactive at threshold 64, active at threshold 32
    assert.equal(parseMidiMessage([0xb0, 64, 48], 64)?.type, 'cc64');
    assert.deepEqual(parseMidiMessage([0xb0, 64, 48], 64), {
      type: 'cc64',
      channel: 0,
      value: 48,
      active: false,
    });
    assert.deepEqual(parseMidiMessage([0xb0, 64, 48], 32), {
      type: 'cc64',
      channel: 0,
      value: 48,
      active: true,
    });

    const tracker = new MidiInputTracker(64);
    const ev1 = tracker.handleMessage('dev-usb', [0xb2, 64, 48], 'all', 1200);
    assert.equal(ev1.accepted, true);
    assert.equal(ev1.sustainChange, null);
    assert.equal(ev1.sustainEvent, null);

    const diag = tracker.getSustainDiagnostics();
    assert.equal(diag.active, false);
    assert.equal(diag.lastRawValue, 48);
    assert.equal(diag.lastChannel, 2);
    assert.equal(diag.lastDeviceId, 'dev-usb');
    assert.equal(diag.lastEventTimestampMs, 1200);
    assert.equal(diag.eventCount, 1);

    // Lowering threshold below raw 48 transitions sustain to active with normalized SustainChangeEvent
    const thresholdChange = tracker.setSustainThreshold(32, 1300);
    assert.equal(thresholdChange.sustainChange, true);
    assert.equal(thresholdChange.sustainEvent?.active, true);
    assert.equal(thresholdChange.sustainEvent?.state, 'down');
    assert.equal(thresholdChange.sustainEvent?.value, 48);
    assert.equal(thresholdChange.sustainEvent?.threshold, 32);
    assert.equal(thresholdChange.sustainEvent?.channel, 2);
    assert.equal(thresholdChange.sustainEvent?.timestampMs, 1300);
  });

  it('prevents stuck pedal on disconnect and emits system-disconnect SustainChangeEvent', () => {
    const tracker = new MidiInputTracker(64);
    const down = tracker.handleMessage('dev-1', [0xb0, 64, 127], 'all', 500);
    assert.equal(down.sustainEvent?.state, 'down');
    assert.equal(down.sustainEvent?.source, 'midi');

    const released = tracker.syncConnectedDevices(new Set(), 'all', 900);
    assert.equal(released.sustainChange, false);
    assert.equal(released.sustainEvent?.state, 'up');
    assert.equal(released.sustainEvent?.source, 'system-disconnect');
    assert.equal(tracker.isSustainActive(), false);
  });

  it('routes normalized SustainChangeEvents cleanly through createActiveSustainInputRegistry', () => {
    const registry = createActiveSustainInputRegistry();
    const received: SustainChangeEvent[] = [];
    const unregister = registry.registerSustainConsumer((ev) => received.push(ev));
    assert.equal(registry.hasActiveConsumer(), true);

    const dispatched = registry.dispatch({
      eventType: 'sustain-change',
      active: true,
      state: 'down',
      value: 127,
      threshold: 64,
      channel: 0,
      deviceId: 'qwerty-space',
      timestampMs: 250,
      source: 'keyboard-space',
    });
    assert.equal(dispatched, true);
    assert.equal(received.length, 1);
    assert.equal(received[0].source, 'keyboard-space');

    unregister();
    assert.equal(registry.hasActiveConsumer(), false);
  });
});

describe('WP-B: Gated Pedaling Exercise Module & Hardware Release Gate', () => {
  it('keeps pedaling-syncopated-legato gated in capability matrix and unregistered from defaultExerciseRegistry', () => {
    const cap = getSkillCapability('pedaling-syncopated-legato');
    assert.equal(cap?.capabilityState, 'planned');
    assert.equal(cap?.evaluatorSupported, false);
    assert.equal(defaultExerciseRegistry.getById(PEDALING_GENERATOR_ID), undefined);
  });

  it('generates, validates, and evaluates syncopated legato pedaling transitions accurately', () => {
    const cfg = {
      generatorId: PEDALING_GENERATOR_ID,
      exerciseType: 'hand-coordination' as const,
      targetSkillIds: ['pedaling-syncopated-legato'],
      difficulty: 6,
      seed: 101,
      constraints: {
        ...pedalingExerciseGenerator.defaultConstraints,
        tempoBpm: 60, // 1000ms per beat
        bars: 4,
      },
    };
    const cfgCheck = pedalingExerciseGenerator.validateConfig(cfg);
    assert.equal(cfgCheck.valid, true);

    const ex = pedalingExerciseGenerator.generate(cfg, 1_700_000_000_000);
    const val = validateGeneratedExercise(ex);
    assert.equal(val.valid, true, `Validation failed: ${val.errors.join('; ')}`);

    assert.equal(ex.answerPayload.kind, 'pedaling');
    if (ex.answerPayload.kind !== 'pedaling') return;
    assert.equal(ex.answerPayload.cc64HardwareTested, true);
    assert.equal(ex.answerPayload.measuresHalfPedalAndFootTechnique, false);

    const t0 = 10_000; // 1000ms per beat at 60 BPM
    const makeEv = (active: boolean, beat: number, source: SustainChangeEvent['source'] = 'midi'): SustainChangeEvent => ({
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

    // Clean syncopated pedaling: catch beat 0.3, lift on beat 4 / catch beat 4.3, lift 8 / catch 8.3, lift 12 / catch 12.3, release 15.8
    const cleanOutcome = evaluatePedalingPerformance(ex, {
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
    assert.equal(cleanOutcome.correct, true);
    assert.equal(cleanOutcome.cleanTransitionCount, 4);
    assert.equal(cleanOutcome.blurCount, 0);
    assert.equal(cleanOutcome.stuckPedalDetected, false);
    assert.equal(cleanOutcome.cc64HardwareTested, true);
    assert.equal(cleanOutcome.measuresHalfPedalAndFootTechnique, false);

    // Harmonic blur test: release at beat 4.8 (well after chord change at beat 4)
    const blurOutcome = evaluatePedalingPerformance(ex, {
      timelineStartMs: t0,
      tempoBpm: 60,
      sustainEvents: [
        makeEv(true, 0.3),
        makeEv(false, 4.85),
        makeEv(true, 5.05),
        makeEv(false, 8.0),
        makeEv(true, 8.3),
        makeEv(false, 12.0),
        makeEv(true, 12.3),
        makeEv(false, 15.8),
      ],
    });
    assert.equal(blurOutcome.correct, false);
    assert.ok(blurOutcome.blurCount >= 1);

    // Mid-exercise USB disconnect fails cleanly without false mastery
    const disconnectOutcome = evaluatePedalingPerformance(ex, {
      timelineStartMs: t0,
      tempoBpm: 60,
      sustainEvents: [
        makeEv(true, 0.3),
        makeEv(false, 4.0, 'system-disconnect'),
      ],
    });
    assert.equal(disconnectOutcome.correct, false);
    assert.equal(disconnectOutcome.disconnectedMidExercise, true);
  });
});
