/**
 * Deterministic, seeded pseudo-random number generator.
 *
 * Every source of randomness in the simulation (arrivals, cache hit/miss, failure,
 * processing-time jitter) must draw from one of these - never from Math.random() -
 * so that the same seed plus the same sequence of step() calls always produces the
 * same result.
 */

export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    // Avoid a zero state, which would make mulberry32 degenerate.
    this.state = (seed >>> 0) || 1;
  }

  /** Uniform float in [0, 1). mulberry32 algorithm. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** True with the given probability (0-1). */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /**
   * Poisson-distributed integer with the given mean, via Knuth's algorithm.
   * Used for the number of arrivals in a fixed time slice (mean = rate * dt).
   */
  poisson(mean: number): number {
    if (mean <= 0) return 0;
    const L = Math.exp(-mean);
    let k = 0;
    let p = 1;
    do {
      k += 1;
      p *= this.next();
    } while (p > L);
    return k - 1;
  }
}
