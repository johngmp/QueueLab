/**
 * Metrics aggregation helpers, kept separate from the engine's state transitions.
 *
 * Latency percentiles (p95) are estimated from a bounded rolling window of the most
 * recently completed requests, not the full run history. That keeps memory bounded
 * and is also why the UI should present p95 as an estimate rather than an exact figure -
 * it reflects "recent" behavior, and with a small sample the number can jump around.
 */

export const LATENCY_WINDOW_SIZE = 200;
export const HISTORY_MAX_POINTS = 600;

export class RollingLatencyWindow {
  private samples: number[] = [];

  push(latencyMs: number): void {
    this.samples.push(latencyMs);
    if (this.samples.length > LATENCY_WINDOW_SIZE) {
      this.samples.shift();
    }
  }

  get size(): number {
    return this.samples.length;
  }

  average(): number {
    if (this.samples.length === 0) return 0;
    const sum = this.samples.reduce((a, b) => a + b, 0);
    return sum / this.samples.length;
  }

  /** Nearest-rank percentile estimate over the current window. */
  percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const rank = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.min(Math.max(rank, 0), sorted.length - 1)];
  }

  clone(): RollingLatencyWindow {
    const copy = new RollingLatencyWindow();
    copy.samples = [...this.samples];
    return copy;
  }
}

/**
 * Throughput over a short trailing window of completions, expressed in requests/sec.
 * Tracks (time, count) pairs for completions and divides by the elapsed window.
 */
export class ThroughputTracker {
  private completionsAt: number[] = [];
  private readonly windowSec: number;

  constructor(windowSec = 2) {
    this.windowSec = windowSec;
  }

  recordCompletion(t: number): void {
    this.completionsAt.push(t);
  }

  rate(now: number): number {
    const cutoff = now - this.windowSec;
    while (this.completionsAt.length > 0 && this.completionsAt[0] < cutoff) {
      this.completionsAt.shift();
    }
    const windowUsed = Math.min(now, this.windowSec);
    if (windowUsed <= 0) return 0;
    return this.completionsAt.length / windowUsed;
  }

  clone(): ThroughputTracker {
    const copy = new ThroughputTracker(this.windowSec);
    copy.completionsAt = [...this.completionsAt];
    return copy;
  }
}
