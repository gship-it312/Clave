import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createActiveNoteInputRegistry,
  createActiveSustainInputRegistry,
} from '../src/learning/activeNoteInput.ts';
import {
  createMidiCommandTrackerState,
  matchKeyboardCommand,
  matchMidiCommandMessage,
} from '../src/learning/practiceNavigation.ts';
import {
  resolveMidiNavigationMapping,
  resolvePracticeShortcuts,
} from '../src/learning/skillTracker.ts';
import {
  buildKeyboardSpaceSustainEvent,
  buildUiSustainEvent,
  isEditableKeyboardTarget,
  isInteractiveControlTarget,
  shouldDispatchPracticeCommand,
  shouldHandleSpaceSustainKey,
} from '../src/midi/appInputHelpers.ts';
import { getNormalizedInputTimestampMs, type SustainChangeEvent } from '../src/midi/midiEventNormalizer.ts';

describe('Task 5 Characterization: App input, sustain, and command routing baseline', () => {
  it('routes note input to active consumer when present and falls back to practice handler otherwise', () => {
    const registry = createActiveNoteInputRegistry();
    const fallbackCalls: Array<[number, number, string, number | undefined]> = [];
    const activeCalls: Array<[number, number, string, number | undefined]> = [];

    registry.registerPracticeFallback((midi, velocity, source, eventTimeMs) => {
      fallbackCalls.push([midi, velocity, source, eventTimeMs]);
    });

    registry.dispatch(60, 88, 'qwerty', 120);
    assert.deepEqual(fallbackCalls, [[60, 88, 'qwerty', 120]]);

    const unregisterActive = registry.registerActiveInput((midi, velocity, source, eventTimeMs) => {
      activeCalls.push([midi, velocity, source, eventTimeMs]);
    });

    registry.dispatch(64, 90, 'midi', 240);
    assert.deepEqual(activeCalls, [[64, 90, 'midi', 240]]);
    assert.equal(fallbackCalls.length, 1);

    unregisterActive();
    registry.dispatch(67, 75, 'touch', 360);
    assert.deepEqual(fallbackCalls[1], [67, 75, 'touch', 360]);
  });

  it('tracks sustain consumers and returns delivery status cleanly', () => {
    const sustainRegistry = createActiveSustainInputRegistry();
    const consumerStates: boolean[] = [];
    const deliveredEvents: SustainChangeEvent[] = [];

    const unsubscribe = sustainRegistry.subscribeConsumerChange((active) => {
      consumerStates.push(active);
    });

    const sampleEvent: SustainChangeEvent = {
      eventType: 'sustain-change',
      active: true,
      state: 'down',
      value: 127,
      threshold: 64,
      channel: 0,
      deviceId: 'ui-button',
      timestampMs: getNormalizedInputTimestampMs(500),
      source: 'ui-button',
    };

    assert.equal(sustainRegistry.hasActiveConsumer(), false);
    assert.equal(sustainRegistry.dispatch(sampleEvent), false);

    const releaseConsumer = sustainRegistry.registerSustainConsumer((event) => {
      deliveredEvents.push(event);
    });
    assert.equal(sustainRegistry.hasActiveConsumer(), true);
    assert.equal(sustainRegistry.dispatch(sampleEvent), true);
    assert.equal(deliveredEvents.length, 1);
    assert.deepEqual(consumerStates, [true]);

    releaseConsumer();
    assert.equal(sustainRegistry.hasActiveConsumer(), false);
    assert.deepEqual(consumerStates, [true, false]);
    unsubscribe();
  });

  it('matches default practice keyboard shortcuts and MIDI command chords cleanly', () => {
    const shortcuts = resolvePracticeShortcuts(undefined);
    const nextCmd = matchKeyboardCommand(
      { code: 'ArrowRight', altKey: false, ctrlKey: false, metaKey: false },
      shortcuts
    );
    assert.equal(nextCmd, 'next');

    const mapping = resolveMidiNavigationMapping(undefined);
    const tracker = createMidiCommandTrackerState();
    const lowCmd = matchMidiCommandMessage([0x90, 21, 90], mapping, 1, tracker, 1000);
    assert.equal(typeof lowCmd.consumeMessage, 'boolean');
  });

  it('builds consistent UI and keyboard-space sustain events', () => {
    const uiDown = buildUiSustainEvent(true, 64, 1234);
    assert.deepEqual(uiDown, {
      eventType: 'sustain-change',
      active: true,
      state: 'down',
      value: 127,
      threshold: 64,
      channel: 0,
      deviceId: 'ui-button',
      timestampMs: 1234,
      source: 'ui-button',
    });

    const spaceUp = buildKeyboardSpaceSustainEvent(false, 72, 200);
    assert.equal(spaceUp.active, false);
    assert.equal(spaceUp.state, 'up');
    assert.equal(spaceUp.value, 0);
    assert.equal(spaceUp.threshold, 72);
    assert.equal(spaceUp.deviceId, 'qwerty-space');
    assert.equal(spaceUp.source, 'keyboard-space');
    assert.equal(typeof spaceUp.timestampMs, 'number');
  });

  it('enforces editable-target, interactive-control, space-sustain, and practice-command guards', () => {
    assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
    assert.equal(isEditableKeyboardTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
    assert.equal(isEditableKeyboardTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
    assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
    assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget), false);

    const buttonTarget = { closest: (sel: string) => (sel.includes('button') ? {} : null) } as unknown as EventTarget;
    const plainTarget = { closest: () => null } as unknown as EventTarget;
    assert.equal(isInteractiveControlTarget(buttonTarget), true);
    assert.equal(isInteractiveControlTarget(plainTarget), false);

    assert.equal(
      shouldHandleSpaceSustainKey({
        code: 'Space',
        view: 'practice',
        practiceModeTab: 'repertoire',
        hasActiveSustainConsumer: false,
        target: plainTarget,
      }),
      true
    );
    assert.equal(
      shouldHandleSpaceSustainKey({
        code: 'Space',
        view: 'practice',
        practiceModeTab: 'repertoire',
        hasActiveSustainConsumer: false,
        target: buttonTarget,
      }),
      false
    );
    assert.equal(
      shouldHandleSpaceSustainKey({
        code: 'Space',
        view: 'library',
        practiceModeTab: 'adaptive',
        hasActiveSustainConsumer: false,
        target: plainTarget,
      }),
      false
    );

    assert.equal(
      shouldDispatchPracticeCommand({
        view: 'practice',
        helpOpen: false,
        onboardingMode: 'none',
        hasCommandHandler: true,
      }),
      true
    );
    assert.equal(
      shouldDispatchPracticeCommand({
        view: 'practice',
        helpOpen: true,
        onboardingMode: 'none',
        hasCommandHandler: true,
      }),
      false
    );
    assert.equal(
      shouldDispatchPracticeCommand({
        view: 'lessons',
        helpOpen: false,
        onboardingMode: 'none',
        hasCommandHandler: true,
      }),
      false
    );
  });
});
