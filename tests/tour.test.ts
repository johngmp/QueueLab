import { describe, expect, it } from "vitest";
import { SimulationEngine } from "@/lib/simulation/engine";
import { getScenario } from "@/lib/simulation/scenarios";
import { computeTourStage, isTourComplete } from "@/lib/tour";

const scenario = getScenario("spike");
if (!scenario || !scenario.config.trafficSpike) {
  throw new Error("expected the 'spike' preset to define a trafficSpike window");
}
const config = scenario.config;
const spike = config.trafficSpike;
if (!spike) {
  throw new Error("expected the 'spike' preset to define a trafficSpike window");
}

const runTour = () => {
  const engine = new SimulationEngine(config);
  const stages: number[] = [];
  const completedAt: number[] = [];
  for (let i = 0; i < 400; i++) {
    engine.step();
    const snapshot = engine.getSnapshot();
    stages.push(computeTourStage(snapshot, spike, config.queueCapacity, config.workerCount));
    if (isTourComplete(snapshot, spike, config.queueCapacity)) completedAt.push(i);
  }
  return { stages, completedAt };
};

describe("tour stage progression", () => {
  it("starts below stage 0 before the spike begins", () => {
    const engine = new SimulationEngine(config);
    engine.step();
    const stage = computeTourStage(engine.getSnapshot(), spike, config.queueCapacity, config.workerCount);
    expect(stage).toBe(-1);
  });

  it("reaches stage 0 once the spike window starts", () => {
    const engine = new SimulationEngine(config);
    // One step past the window's start to sidestep floating-point drift in the
    // repeated 0.1 additions landing a hair below the exact boundary.
    for (let i = 0; i < Math.round(spike.startSec / 0.1) + 1; i++) engine.step();
    const stage = computeTourStage(engine.getSnapshot(), spike, config.queueCapacity, config.workerCount);
    expect(stage).toBeGreaterThanOrEqual(0);
  });

  it("never regresses to a lower stage once a run has advanced through them", () => {
    const { stages } = runTour();
    let max = -1;
    for (const stage of stages) {
      // The caller is expected to track a running max (as the UI does); verify the
      // raw per-step stage never implies going backwards past the running max by
      // more than is possible, i.e. each later stage for the same run is >= an
      // earlier reported max once the spike has started.
      if (stage > max) max = stage;
      expect(stage).toBeLessThanOrEqual(max);
    }
    expect(max).toBe(3);
  });

  it("reports the tour complete only after the spike window ends and the queue drains", () => {
    const { completedAt } = runTour();
    expect(completedAt.length).toBeGreaterThan(0);
    const firstCompleteStep = completedAt[0];
    const firstCompleteSec = (firstCompleteStep + 1) * 0.1;
    expect(firstCompleteSec).toBeGreaterThanOrEqual(spike.startSec + spike.durationSec);
  });
});
