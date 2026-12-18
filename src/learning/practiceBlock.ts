let practiceBlockCounter = 0;

/**
 * Generates a unique, monotonic practice-block identifier without unseeded randomness.
 */
export function createUniquePracticeBlockId(nowMs = Date.now()): string {
  practiceBlockCounter += 1;
  return `blk-${nowMs}-${practiceBlockCounter}`;
}

export interface PracticeBlockSessionState {
  blockId: string;
  blockEnded: boolean;
}

export function createInitialPracticeBlockState(nowMs = Date.now()): PracticeBlockSessionState {
  return {
    blockId: createUniquePracticeBlockId(nowMs),
    blockEnded: false,
  };
}

/**
 * Ensures starting an exercise after a completed block rotates to a new practice-block ID,
 * while exercises launched within an ongoing block share the same block ID.
 */
export function resolveBlockStateForExerciseStart(
  current: PracticeBlockSessionState,
  nowMs = Date.now()
): { nextState: PracticeBlockSessionState; startedNewBlock: boolean } {
  if (!current.blockEnded) {
    return { nextState: current, startedNewBlock: false };
  }
  return {
    nextState: {
      blockId: createUniquePracticeBlockId(nowMs),
      blockEnded: false,
    },
    startedNewBlock: true,
  };
}

export function markPracticeBlockEnded(
  current: PracticeBlockSessionState
): PracticeBlockSessionState {
  if (current.blockEnded) return current;
  return { ...current, blockEnded: true };
}
