/**
 * Deterministic 32-bit seeded PRNG (Mulberry32).
 * Pure TypeScript, zero browser APIs.
 */

export function nextRandom(prngState: number): { value: number; nextState: number } {
  const next = ((prngState | 0) + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) | 0;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return {
    value,
    nextState: next >>> 0,
  };
}

export function randomRange(
  prngState: number,
  min: number,
  max: number,
): { value: number; nextState: number } {
  const { value, nextState } = nextRandom(prngState);
  if (max <= min) {
    return { value: min, nextState };
  }
  return {
    value: min + value * (max - min),
    nextState,
  };
}

export function randomChance(
  prngState: number,
  probability: number,
): { hit: boolean; nextState: number } {
  const { value, nextState } = nextRandom(prngState);
  if (!Number.isFinite(probability) || probability <= 0) {
    return { hit: false, nextState };
  }
  if (probability >= 1) {
    return { hit: true, nextState };
  }
  return {
    hit: value < probability,
    nextState,
  };
}

/**
 * A roll (0..1) that depends only on the game, the quarter and its purpose. It leaves the main
 * sequence untouched, so an additional dice roll does not change everything that follows.
 */
export function rollFor(seed: number, quarterIndex: number, purpose: string): number {
  let hash = (seed ^ Math.imul(quarterIndex + 1, 2654435761)) >>> 0;
  for (let i = 0; i < purpose.length; i += 1) {
    hash = Math.imul(hash ^ purpose.charCodeAt(i), 16777619) >>> 0;
  }
  return nextRandom(hash).value;
}
