import type { AppNavView, AppOnboardingMode } from '../utils/navigationHistory';
import { getNormalizedInputTimestampMs, type SustainChangeEvent } from './midiEventNormalizer';

export function buildUiSustainEvent(
  active: boolean,
  threshold: number,
  timestampMs?: number
): SustainChangeEvent {
  return {
    eventType: 'sustain-change',
    active,
    state: active ? 'down' : 'up',
    value: active ? 127 : 0,
    threshold,
    channel: 0,
    deviceId: 'ui-button',
    timestampMs: timestampMs ?? getNormalizedInputTimestampMs(),
    source: 'ui-button',
  };
}

export function buildKeyboardSpaceSustainEvent(
  active: boolean,
  threshold: number,
  eventTimeStamp?: number
): SustainChangeEvent {
  return {
    eventType: 'sustain-change',
    active,
    state: active ? 'down' : 'up',
    value: active ? 127 : 0,
    threshold,
    channel: 0,
    deviceId: 'qwerty-space',
    timestampMs: getNormalizedInputTimestampMs(eventTimeStamp),
    source: 'keyboard-space',
  };
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}

export function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { closest?: (selector: string) => unknown };
  if (typeof el.closest !== 'function') return false;
  return Boolean(el.closest('button, a, [role=button], summary, [role=tab]'));
}

export function shouldHandleSpaceSustainKey(params: {
  code: string;
  view: AppNavView;
  practiceModeTab: 'adaptive' | 'repertoire';
  hasActiveSustainConsumer: boolean;
  target: EventTarget | null;
}): boolean {
  if (params.code !== 'Space') return false;
  const contextEligible =
    params.view === 'lessons' ||
    (params.view === 'practice' && params.practiceModeTab === 'repertoire') ||
    params.hasActiveSustainConsumer;
  if (!contextEligible) return false;
  return !isInteractiveControlTarget(params.target);
}

export function shouldDispatchPracticeCommand(params: {
  view: AppNavView;
  helpOpen: boolean;
  onboardingMode: AppOnboardingMode;
  hasCommandHandler: boolean;
}): boolean {
  return (
    params.view === 'practice' &&
    !params.helpOpen &&
    params.onboardingMode === 'none' &&
    params.hasCommandHandler
  );
}
