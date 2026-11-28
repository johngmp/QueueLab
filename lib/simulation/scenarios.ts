import { DEFAULT_CONFIG, SimulationConfig } from "./types";

export interface Scenario {
  id: string;
  name: string;
  summary: string;
  /** Plain-language note on what to watch for while this scenario runs. */
  watchFor: string;
  config: SimulationConfig;
}

function build(overrides: Partial<SimulationConfig>): SimulationConfig {
  return {
    ...DEFAULT_CONFIG,
    trafficSpike: null,
    workerOutage: null,
    ...overrides,
  };
}

export const SCENARIOS: Scenario[] = [
  {
    id: "steady",
    name: "Steady traffic",
    summary: "Arrivals stay comfortably below what the workers can process.",
    watchFor:
      "The queue should stay short and latency should stay flat. This is the baseline healthy state.",
    config: build({
      arrivalRate: 8,
      workerCount: 4,
      workerRate: 3,
      queueCapacity: 30,
      cacheHitRate: 0.4,
      failureRate: 0.02,
      retryLimit: 2,
      seed: 1,
    }),
  },
  {
    id: "spike",
    name: "Traffic spike",
    summary: "Incoming requests briefly jump well past what workers can keep up with.",
    watchFor:
      "Watch the queue build up fast once arrivals exceed capacity, and latency climb with it. If the spike outlasts the queue capacity, drops appear too.",
    config: build({
      arrivalRate: 6,
      workerCount: 4,
      workerRate: 3,
      queueCapacity: 30,
      cacheHitRate: 0.4,
      failureRate: 0.02,
      retryLimit: 2,
      seed: 2,
      trafficSpike: { startSec: 6, durationSec: 12, multiplier: 4 },
    }),
  },
  {
    id: "slow-db",
    name: "Slow database",
    summary: "Cache misses now take much longer to complete than usual.",
    watchFor:
      "Cache hits still finish quickly, but misses drag on - so average latency rises and workers stay busy longer per request, even though arrivals haven't changed.",
    config: build({
      arrivalRate: 7,
      workerCount: 4,
      workerRate: 3,
      queueCapacity: 30,
      cacheHitRate: 0.35,
      failureRate: 0.02,
      retryLimit: 2,
      seed: 3,
      dbSlowdownMultiplier: 6,
    }),
  },
  {
    id: "worker-failure",
    name: "Worker failure",
    summary: "Several workers go offline partway through the run.",
    watchFor:
      "Throughput drops the moment capacity falls, even though traffic hasn't changed - the queue absorbs the difference until workers come back online.",
    config: build({
      arrivalRate: 8,
      workerCount: 5,
      workerRate: 3,
      queueCapacity: 30,
      cacheHitRate: 0.4,
      failureRate: 0.02,
      retryLimit: 2,
      seed: 4,
      workerOutage: { startSec: 8, durationSec: 12, workersOffline: 3 },
    }),
  },
  {
    id: "retry-storm",
    name: "Retries amplify load",
    summary: "A high failure rate means many requests retry, adding extra work on top of new arrivals.",
    watchFor:
      "Retried requests go back into the same queue as new work, so a failure rate that looks modest on its own can still push the queue and latency up noticeably.",
    config: build({
      arrivalRate: 7,
      workerCount: 4,
      workerRate: 3,
      queueCapacity: 30,
      cacheHitRate: 0.3,
      failureRate: 0.35,
      retryLimit: 3,
      seed: 5,
    }),
  },
];

export function getScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export const DEFAULT_SCENARIO_ID = "steady";
