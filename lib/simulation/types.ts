/**
 * Core types for the QueueLab simulation engine.
 *
 * The engine models a simplified pipeline:
 *   Traffic -> Load Balancer -> Queue -> Workers -> Cache/Database
 *
 * Simplifying assumptions (documented here because they shape every type below):
 * - A single shared FIFO queue feeds all workers (no per-worker queues, no priority classes).
 * - "Load balancer" has no behavior of its own in v1 - it is a visual waypoint between
 *   traffic and the queue. All routing is a single shared queue.
 * - Per-request processing time is a simple multiplicative model (base time x cache/miss
 *   factor x jitter), not a real-world latency distribution.
 * - Cache hit/miss and failure are decided independently per processing attempt.
 * - Arrivals follow a Poisson process with a configurable rate (and an optional, preset-driven
 *   time-boxed multiplier for traffic spikes). This is a common, simple model for request
 *   arrivals but real traffic is bursty in more complex ways.
 */

/** UI-level run state. Not part of the engine itself - the engine has no notion of "paused". */
export type RunStatus = "idle" | "running" | "paused";

export type RequestStatus =
  | "queued"
  | "in_progress"
  | "completed"
  | "failed"
  | "dropped";

/** A single simulated request. Only the fields the engine needs to track are kept. */
export interface SimRequest {
  id: number;
  /** Simulation time (seconds) the request first arrived. */
  arrivalTime: number;
  /** Number of processing attempts made so far (starts at 0). */
  attempts: number;
  /** Whether the attempt currently in flight (or most recent one) was a cache hit. */
  lastAttemptCacheHit: boolean;
}

/** A time-boxed traffic spike: arrival rate is multiplied for a window of sim time. */
export interface TrafficSpike {
  startSec: number;
  durationSec: number;
  multiplier: number;
}

/** A time-boxed reduction in available worker capacity (simulates worker failure). */
export interface WorkerOutage {
  startSec: number;
  durationSec: number;
  workersOffline: number;
}

export interface SimulationConfig {
  /** Baseline incoming traffic, requests per second. */
  arrivalRate: number;
  /** Number of concurrent workers. */
  workerCount: number;
  /** Processing rate per worker, requests per second (so 1 / workerRate = base time per request). */
  workerRate: number;
  /** Maximum number of requests allowed to wait in the queue at once. */
  queueCapacity: number;
  /** Fraction of requests served from cache instead of the database, 0-1. */
  cacheHitRate: number;
  /** Fraction of processing attempts that end in failure, 0-1. */
  failureRate: number;
  /** Maximum number of retries per request before it is recorded as a final failure. */
  retryLimit: number;
  /** Seed for the deterministic RNG. */
  seed: number;
  /** Multiplier applied to cache-miss (database) processing time; >1 models a slow DB. */
  dbSlowdownMultiplier: number;
  /** Optional preset-driven dynamic effects. Null when not part of the active scenario. */
  trafficSpike: TrafficSpike | null;
  workerOutage: WorkerOutage | null;
}

/** The subset of SimulationConfig exposed as editable sliders in the controls panel. */
export type BaseControls = Pick<
  SimulationConfig,
  | "arrivalRate"
  | "workerCount"
  | "workerRate"
  | "queueCapacity"
  | "cacheHitRate"
  | "failureRate"
  | "retryLimit"
>;

export const DEFAULT_CONFIG: SimulationConfig = {
  arrivalRate: 8,
  workerCount: 4,
  workerRate: 3,
  queueCapacity: 30,
  cacheHitRate: 0.4,
  failureRate: 0.02,
  retryLimit: 2,
  seed: 1,
  dbSlowdownMultiplier: 1,
  trafficSpike: null,
  workerOutage: null,
};

/** Fixed engine time step, in seconds. The engine's clock never varies with frame rate. */
export const FIXED_DT = 0.1;

export interface WorkerSnapshot {
  index: number;
  busy: boolean;
  offline: boolean;
  requestId: number | null;
  /** 0-1 progress through the current request's processing time, for animation only. */
  progress: number;
  cacheHit: boolean | null;
}

export interface MetricsPoint {
  t: number;
  received: number;
  completed: number;
  queued: number;
  inProgress: number;
  failed: number;
  dropped: number;
  throughput: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  cacheHitRate: number;
}

/** Per-step transient events, cleared and repopulated on every step() call. Used for animation. */
export interface StepEvents {
  arrived: number[];
  dropped: number[];
  completed: number[];
  failed: number[];
  retried: number[];
}

export interface SimulationSnapshot {
  time: number;
  running: boolean;
  queue: SimRequest[];
  workers: WorkerSnapshot[];
  totals: {
    received: number;
    completed: number;
    failed: number;
    dropped: number;
    retries: number;
  };
  metrics: {
    queued: number;
    inProgress: number;
    throughput: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    cacheHitRate: number;
    /** Number of samples backing the latency estimate, so the UI can frame precision honestly. */
    latencySampleSize: number;
  };
  history: MetricsPoint[];
  events: StepEvents;
}
