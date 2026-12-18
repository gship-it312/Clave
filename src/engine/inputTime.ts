export function resolveInputTimeMs(
  eventTimeMs: number | undefined,
  nowMs: number
): number {
  if (
    typeof eventTimeMs === 'number' &&
    Number.isFinite(eventTimeMs) &&
    eventTimeMs > 0 &&
    eventTimeMs <= nowMs + 5 &&
    eventTimeMs >= nowMs - 250
  ) {
    return eventTimeMs;
  }
  return nowMs;
}
