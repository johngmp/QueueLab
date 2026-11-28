/**
 * Pure, deterministic discrete-time simulation engine.
 *
 * Design notes (see also the simplifying assumptions documented in types.ts):
 * - No wall-clock dependence anywhere. The engine only advances when step() is called,
 *   always by a fixed dt. Calling step() 100 times with dt=0.1 always produces the same
 *   result as calling it with any other real-time pacing - rendering is just a view of
 *   this state, never a driver of it.
 * - All randomness flows through a single SeededRandom instance, drawn from in a fixed
 *   order each step (worker completions, then arrivals, then assignment), so the same
 *   seed + the same sequence of step() calls always replays identically.
 * - Cache hit/miss and pass/fail for a processing attempt are decided once, at the moment
 *   a worker picks the request off the queue - not re-rolled while it's "in flight".
 */

import { RollingLatencyWindow, ThroughputTracker, HISTORY_MAX_POINTS } from "./metrics";
import { SeededRandom } from "./random";
import {
  DEFAULT_CONFIG,
  FIXED_DT,
  MetricsPoint,
  SimRequest,
  SimulationConfig,
  SimulationSnapshot,
  StepEvents,
  WorkerSnapshot,
} from "./types";

/** Cache hits take this fraction of the base per-request processing time. */
const CACHE_HIT_FACTOR = 0.2;
/** Processing time jitter range, as a multiplier on the computed base time. */
const JITTER_MIN = 0.85;
const JITTER_MAX = 1.15;
/** How many recent completions to remember for the observed (sampled) cache hit rate. */
const CACHE_SAMPLE_WINDOW = 200;

interface WorkerSlot {
  busy: boolean;
  offline: boolean;
  scheduledForRemoval: boolean;
  request: SimRequest | null;
  startTime: number;
  busyUntil: number;
  processingDuration: number;
  cacheHit: boolean | null;
  willFail: boolean;
}

function cloneConfig(config: SimulationConfig): SimulationConfig {
  return {
    ...config,
    trafficSpike: config.trafficSpike ? { ...config.trafficSpike } : null,
    workerOutage: config.workerOutage ? { ...config.workerOutage } : null,
  };
}

function makeIdleWorker(): WorkerSlot {
  return {
    busy: false,
    offline: false,
    scheduledForRemoval: false,
    request: null,
    startTime: 0,
    busyUntil: 0,
    processingDuration: 0,
    cacheHit: null,
    willFail: false,
  };
}

function emptyEvents(): StepEvents {
  return { arrived: [], dropped: [], completed: [], failed: [], retried: [] };
}

export class SimulationEngine {
  private readonly initialConfig: SimulationConfig;
  private config: SimulationConfig;

  private rng: SeededRandom;
  private time = 0;
  private nextId = 1;
  private queue: SimRequest[] = [];
  private workers: WorkerSlot[] = [];
  private totals = { received: 0, completed: 0, failed: 0, dropped: 0, retries: 0 };
  private latencyWindow = new RollingLatencyWindow();
  private cacheHitSamples: boolean[] = [];
  private throughput = new ThroughputTracker();
  private history: MetricsPoint[] = [];
  private events: StepEvents = emptyEvents();

  constructor(config: Partial<SimulationConfig> = {}) {
    this.initialConfig = cloneConfig({ ...DEFAULT_CONFIG, ...config });
    this.config = cloneConfig(this.initialConfig);
    this.rng = new SeededRandom(this.config.seed);
    for (let i = 0; i < this.config.workerCount; i++) {
      this.workers.push(makeIdleWorker());
    }
  }

  reset(): void {
    this.config = cloneConfig(this.initialConfig);
    this.rng = new SeededRandom(this.config.seed);
    this.time = 0;
    this.nextId = 1;
    this.queue = [];
    this.workers = [];
    for (let i = 0; i < this.config.workerCount; i++) {
      this.workers.push(makeIdleWorker());
    }
    this.totals = { received: 0, completed: 0, failed: 0, dropped: 0, retries: 0 };
    this.latencyWindow = new RollingLatencyWindow();
    this.cacheHitSamples = [];
    this.throughput = new ThroughputTracker();
    this.history = [];
    this.events = emptyEvents();
  }

  /** Apply new control values without resetting run state. Does not affect reset(). */
  updateConfig(partial: Partial<SimulationConfig>): void {
    this.config = cloneConfig({ ...this.config, ...partial });
    this.resizeWorkers(this.config.workerCount);
  }

  getConfig(): SimulationConfig {
    return cloneConfig(this.config);
  }

  private resizeWorkers(newCount: number): void {
    if (newCount > this.workers.length) {
      while (this.workers.length < newCount) {
        this.workers.push(makeIdleWorker());
      }
      return;
    }
    let need = this.workers.length - newCount;
    if (need <= 0) return;
    for (let i = this.workers.length - 1; i >= 0 && need > 0; i--) {
      if (!this.workers[i].busy) {
        this.workers.splice(i, 1);
        need--;
      }
    }
    if (need > 0) {
      let marked = 0;
      for (const w of this.workers) {
        if (marked >= need) break;
        if (w.busy && !w.scheduledForRemoval) {
          w.scheduledForRemoval = true;
          marked++;
        }
      }
    }
  }

  private effectiveArrivalRate(): number {
    const { arrivalRate, trafficSpike } = this.config;
    if (
      trafficSpike &&
      this.time >= trafficSpike.startSec &&
      this.time < trafficSpike.startSec + trafficSpike.durationSec
    ) {
      return arrivalRate * trafficSpike.multiplier;
    }
    return arrivalRate;
  }

  private updateOfflineWorkers(): void {
    const { workerOutage } = this.config;
    let offlineCount = 0;
    if (
      workerOutage &&
      this.time >= workerOutage.startSec &&
      this.time < workerOutage.startSec + workerOutage.durationSec
    ) {
      offlineCount = Math.min(workerOutage.workersOffline, this.workers.length);
    }
    this.workers.forEach((w, i) => {
      w.offline = i < offlineCount;
    });
  }

  private enqueueOrDrop(req: SimRequest): void {
    if (this.queue.length < this.config.queueCapacity) {
      this.queue.push(req);
    } else {
      this.totals.dropped++;
      this.events.dropped.push(req.id);
    }
  }

  private resolveCompletions(): void {
    const toRemove: number[] = [];
    this.workers.forEach((w, index) => {
      if (!w.busy || this.time < w.busyUntil) return;
      const req = w.request as SimRequest;
      if (w.willFail) {
        if (req.attempts <= this.config.retryLimit) {
          this.totals.retries++;
          this.events.retried.push(req.id);
          this.enqueueOrDrop(req);
        } else {
          this.totals.failed++;
          this.events.failed.push(req.id);
        }
      } else {
        const latencyMs = (this.time - req.arrivalTime) * 1000;
        this.latencyWindow.push(latencyMs);
        this.pushCacheSample(w.cacheHit === true);
        this.throughput.recordCompletion(this.time);
        this.totals.completed++;
        this.events.completed.push(req.id);
      }
      w.busy = false;
      w.request = null;
      w.willFail = false;
      w.cacheHit = null;
      if (w.scheduledForRemoval) toRemove.push(index);
    });
    for (let i = toRemove.length - 1; i >= 0; i--) {
      this.workers.splice(toRemove[i], 1);
    }
  }

  private pushCacheSample(hit: boolean): void {
    this.cacheHitSamples.push(hit);
    if (this.cacheHitSamples.length > CACHE_SAMPLE_WINDOW) {
      this.cacheHitSamples.shift();
    }
  }

  private generateArrivals(dt: number): void {
    const mean = this.effectiveArrivalRate() * dt;
    const count = this.rng.poisson(mean);
    for (let i = 0; i < count; i++) {
      const req: SimRequest = {
        id: this.nextId++,
        arrivalTime: this.time,
        attempts: 0,
        lastAttemptCacheHit: false,
      };
      this.totals.received++;
      this.events.arrived.push(req.id);
      this.enqueueOrDrop(req);
    }
  }

  private assignWork(dt: number): void {
    const baseTime = 1 / this.config.workerRate;
    for (const w of this.workers) {
      if (this.queue.length === 0) break;
      if (w.busy || w.offline || w.scheduledForRemoval) continue;
      const req = this.queue.shift() as SimRequest;
      const cacheHit = this.rng.chance(this.config.cacheHitRate);
      const willFail = this.rng.chance(this.config.failureRate);
      const jitter = this.rng.range(JITTER_MIN, JITTER_MAX);
      const missFactor = this.config.dbSlowdownMultiplier;
      const factor = cacheHit ? CACHE_HIT_FACTOR : missFactor;
      const duration = Math.max(dt, baseTime * factor * jitter);

      req.attempts += 1;
      req.lastAttemptCacheHit = cacheHit;

      w.busy = true;
      w.startTime = this.time;
      w.busyUntil = this.time + duration;
      w.processingDuration = duration;
      w.cacheHit = cacheHit;
      w.willFail = willFail;
      w.request = req;
    }
  }

  private recordHistoryPoint(): void {
    const point: MetricsPoint = {
      t: this.time,
      received: this.totals.received,
      completed: this.totals.completed,
      queued: this.queue.length,
      inProgress: this.workers.filter((w) => w.busy).length,
      failed: this.totals.failed,
      dropped: this.totals.dropped,
      throughput: this.throughput.rate(this.time),
      avgLatencyMs: this.latencyWindow.average(),
      p95LatencyMs: this.latencyWindow.percentile(95),
      cacheHitRate: this.observedCacheHitRate(),
    };
    this.history.push(point);
    if (this.history.length > HISTORY_MAX_POINTS) {
      this.history.shift();
    }
  }

  private observedCacheHitRate(): number {
    if (this.cacheHitSamples.length === 0) return 0;
    const hits = this.cacheHitSamples.filter(Boolean).length;
    return hits / this.cacheHitSamples.length;
  }

  /** Advance the simulation by exactly `dt` seconds (defaults to the engine's fixed step). */
  step(dt: number = FIXED_DT): void {
    this.time += dt;
    this.events = emptyEvents();
    this.updateOfflineWorkers();
    this.resolveCompletions();
    this.generateArrivals(dt);
    this.assignWork(dt);
    this.recordHistoryPoint();
  }

  getSnapshot(): SimulationSnapshot {
    const workers: WorkerSnapshot[] = this.workers.map((w, index) => ({
      index,
      busy: w.busy,
      offline: w.offline,
      requestId: w.request?.id ?? null,
      progress:
        w.busy && w.processingDuration > 0
          ? Math.min(1, Math.max(0, (this.time - w.startTime) / w.processingDuration))
          : 0,
      cacheHit: w.cacheHit,
    }));

    return {
      time: this.time,
      running: false,
      queue: [...this.queue],
      workers,
      totals: { ...this.totals },
      metrics: {
        queued: this.queue.length,
        inProgress: workers.filter((w) => w.busy).length,
        throughput: this.throughput.rate(this.time),
        avgLatencyMs: this.latencyWindow.average(),
        p95LatencyMs: this.latencyWindow.percentile(95),
        cacheHitRate: this.observedCacheHitRate(),
        latencySampleSize: this.latencyWindow.size,
      },
      history: [...this.history],
      events: this.events,
    };
  }
}
