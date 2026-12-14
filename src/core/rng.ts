/**
 * Pure deterministic PRNG (Mulberry32).
 * Zero dependency on Math.random() or system clock.
 */
export interface SeededRng {
  readonly seed: number;
  /** Returns a float in [0, 1) */
  next: () => number;
  /** Returns an integer in [min, max] inclusive */
  nextInt: (min: number, max: number) => number;
  /** Returns a float in [min, max) */
  nextFloat: (min: number, max: number) => number;
  /** Returns true with probability p in [0, 1] */
  chance: (p: number) => boolean;
}

export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (min: number, max: number): number => {
    if (max <= min) return min;
    return min + Math.floor(next() * (max - min + 1));
  };

  const nextFloat = (min: number, max: number): number => {
    return min + next() * (max - min);
  };

  const chance = (p: number): boolean => {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return next() < p;
  };

  return {
    seed: seed >>> 0,
    next,
    nextInt,
    nextFloat,
    chance,
  };
}

/**
 * Deterministically derives a sub-seed from a match seed and round index / salt.
 */
export function deriveSeed(baseSeed: number, salt: number): number {
  let h = (baseSeed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
