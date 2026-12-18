/**
 * Deterministic seeded PRNG utilities (FNV-1a string hash + Mulberry32).
 * Completely deterministic and independent of global non-seeded RNG.
 */
export interface SeededRng {
  readonly seed: number;
  /** Returns deterministic float in [0, 1). */
  next: () => number;
  /** Returns deterministic integer in [min, max] inclusive. */
  nextInt: (min: number, max: number) => number;
  /** Picks one deterministic element from a non-empty readonly array. */
  pick: <T>(items: readonly T[]) => T;
  /** Returns a new shuffled copy without mutating the source array. */
  shuffle: <T>(items: readonly T[]) => T[];
  /** Returns true with probability p in [0, 1]. */
  chance: (probability: number) => boolean;
}

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return 1;
  const int = Math.trunc(seed) >>> 0;
  return int === 0 ? 1 : int;
}

export function hashStringToSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return normalizeSeed(hash >>> 0);
}

export function deriveSeed(baseSeed: number, salt: string | number): number {
  return hashStringToSeed(`${normalizeSeed(baseSeed)}::${String(salt)}`);
}

export function createSeededRng(seed: number): SeededRng {
  let state = normalizeSeed(seed);

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (lo === hi) return lo;
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array.');
    }
    return items[nextInt(0, items.length - 1)];
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = nextInt(0, i);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };

  const chance = (probability: number): boolean => {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return next() < probability;
  };

  return {
    seed: normalizeSeed(seed),
    next,
    nextInt,
    pick,
    shuffle,
    chance,
  };
}
