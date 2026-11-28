import { describe, expect, it } from "vitest";
import { SimulationEngine } from "@/lib/simulation/engine";
import { SimulationConfig } from "@/lib/simulation/types";

function run(engine: SimulationEngine, steps: number) {
  for (let i = 0; i < steps; i++) engine.step();
}

const baseConfig: Partial<SimulationConfig> = {
  arrivalRate: 8,
  workerCount: 4,
  workerRate: 3,
  queueCapacity: 30,
  cacheHitRate: 0.4,
  failureRate: 0.02,
  retryLimit: 2,
  seed: 42,
  dbSlowdownMultiplier: 1,
};

describe("SimulationEngine determinism", () => {
  it("produces identical results for the same seed and the same sequence of steps", () => {
    const a = new SimulationEngine(baseConfig);
    const b = new SimulationEngine(baseConfig);
    run(a, 200);
    run(b, 200);
    const snapA = a.getSnapshot();
    const snapB = b.getSnapshot();

    expect(snapA.totals).toEqual(snapB.totals);
    expect(snapA.time).toBe(snapB.time);
    expect(snapA.queue).toEqual(snapB.queue);
    expect(snapA.workers).toEqual(snapB.workers);
    expect(snapA.history).toEqual(snapB.history);
  });

  it("diverges when the seed changes", () => {
    const a = new SimulationEngine({ ...baseConfig, seed: 1 });
    const b = new SimulationEngine({ ...baseConfig, seed: 2 });
    run(a, 200);
    run(b, 200);
    expect(a.getSnapshot().totals).not.toEqual(b.getSnapshot().totals);
  });
});

describe("Capacity vs arrival rate", () => {
  it("completes requests normally when worker capacity exceeds arrival rate", () => {
    const engine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 2,
      workerCount: 6,
      workerRate: 5,
      queueCapacity: 50,
      failureRate: 0,
    });
    run(engine, 400); // 40s of sim time
    const snap = engine.getSnapshot();

    expect(snap.totals.received).toBeGreaterThan(0);
    expect(snap.totals.completed).toBeGreaterThan(0);
    expect(snap.totals.dropped).toBe(0);
    // Capacity comfortably exceeds arrivals, so the queue should stay short.
    expect(snap.metrics.queued).toBeLessThan(5);
  });

  it("grows queue depth when arrival rate exceeds worker capacity", () => {
    const engine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 20,
      workerCount: 1,
      workerRate: 1,
      queueCapacity: 1000,
      failureRate: 0,
    });

    run(engine, 20);
    const early = engine.getSnapshot().metrics.queued;
    run(engine, 150);
    const later = engine.getSnapshot().metrics.queued;

    expect(later).toBeGreaterThan(early);
  });
});

describe("Queue overflow", () => {
  it("increments dropped count once the queue is full", () => {
    const engine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 30,
      workerCount: 0,
      queueCapacity: 5,
      failureRate: 0,
    });
    run(engine, 50);
    const snap = engine.getSnapshot();

    expect(snap.metrics.queued).toBeLessThanOrEqual(5);
    expect(snap.totals.dropped).toBeGreaterThan(0);
    expect(snap.totals.received).toBe(
      snap.totals.dropped + snap.metrics.queued + snap.totals.completed + snap.totals.failed
    );
  });
});

describe("Cache hits vs misses", () => {
  it("completes cache hits faster than cache misses on average", () => {
    const hitEngine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 3,
      workerCount: 2,
      workerRate: 2,
      cacheHitRate: 1,
      failureRate: 0,
      dbSlowdownMultiplier: 1,
    });
    const missEngine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 3,
      workerCount: 2,
      workerRate: 2,
      cacheHitRate: 0,
      failureRate: 0,
      dbSlowdownMultiplier: 1,
    });

    run(hitEngine, 300);
    run(missEngine, 300);

    const hitSnap = hitEngine.getSnapshot();
    const missSnap = missEngine.getSnapshot();

    expect(hitSnap.totals.completed).toBeGreaterThan(0);
    expect(missSnap.totals.completed).toBeGreaterThan(0);
    expect(hitSnap.metrics.avgLatencyMs).toBeLessThan(missSnap.metrics.avgLatencyMs);
  });
});

describe("Retries", () => {
  it("retries failed requests up to the retry limit, then records a final failure", () => {
    const retryLimit = 2;
    const engine = new SimulationEngine({
      ...baseConfig,
      arrivalRate: 1,
      workerCount: 1,
      workerRate: 5,
      queueCapacity: 100,
      failureRate: 1, // every attempt fails
      retryLimit,
    });

    run(engine, 500);
    const snap = engine.getSnapshot();

    expect(snap.totals.completed).toBe(0);
    expect(snap.totals.dropped).toBe(0);
    expect(snap.totals.failed).toBeGreaterThan(0);
    // Every failed request was retried exactly `retryLimit` times before the final failure -
    // this is also the "no infinite retry loop" guarantee: retries stay bounded per request.
    expect(snap.totals.retries).toBe(snap.totals.failed * retryLimit);
    // Every arrived request is either finally failed, or still mid-retry (queued/in progress).
    expect(snap.totals.received).toBe(
      snap.totals.failed + snap.metrics.queued + snap.metrics.inProgress
    );
  });
});

describe("Reset", () => {
  it("returns to the exact initial state after running", () => {
    const engine = new SimulationEngine(baseConfig);
    const freshSnapshot = engine.getSnapshot();
    const freshConfig = engine.getConfig();

    run(engine, 150);
    engine.updateConfig({ workerCount: 10, arrivalRate: 99 });
    run(engine, 50);

    // Sanity check that the run actually changed state before reset.
    expect(engine.getSnapshot().time).toBeGreaterThan(0);

    engine.reset();

    expect(engine.getSnapshot()).toEqual(freshSnapshot);
    expect(engine.getConfig()).toEqual(freshConfig);
  });
});
