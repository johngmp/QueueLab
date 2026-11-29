/**
 * Guided first-run "tour" logic: which caption to show, and when the tour is
 * done, derived from actual simulation state (queue fill, worker saturation,
 * drops, elapsed time against the scenario's spike window) rather than fixed
 * timers. That keeps the narrative honest if the run speed changes.
 */

import { SimulationSnapshot, TrafficSpike } from "./simulation/types";

export const TOUR_SEEN_KEY = "queuelab:tour-seen";
export const TOUR_SCENARIO_ID = "spike";

/** -1 = tour started but the spike hasn't begun yet; 0-3 = one of TOUR_CAPTIONS below. */
export type TourStage = -1 | 0 | 1 | 2 | 3;

export const TOUR_CAPTIONS: Record<Exclude<TourStage, -1>, string> = {
  0: "Traffic is spiking…",
  1: "The queue is filling up…",
  2: "Workers are saturated…",
  3: "Requests start dropping… and now recovering.",
};

export const TOUR_INTRO_CAPTION = "Watch what happens as traffic ramps up…";

export interface TourThresholds {
  queueFillStage1: number;
  workerFillStage2: number;
}

export const DEFAULT_TOUR_THRESHOLDS: TourThresholds = {
  queueFillStage1: 0.4,
  workerFillStage2: 0.9,
};

/**
 * The highest stage the current snapshot justifies. Callers should keep a
 * running maximum against previous calls so the caption never regresses,
 * even if, say, the queue later drains back down.
 */
export function computeTourStage(
  snapshot: SimulationSnapshot,
  spike: TrafficSpike,
  queueCapacity: number,
  workerCount: number,
  thresholds: TourThresholds = DEFAULT_TOUR_THRESHOLDS
): TourStage {
  const spikeEnded = snapshot.time >= spike.startSec + spike.durationSec;
  if (snapshot.totals.dropped > 0 || spikeEnded) return 3;

  const workerFrac = workerCount > 0 ? snapshot.metrics.inProgress / workerCount : 0;
  if (workerFrac >= thresholds.workerFillStage2) return 2;

  const queueFrac = queueCapacity > 0 ? snapshot.metrics.queued / queueCapacity : 0;
  if (queueFrac >= thresholds.queueFillStage1) return 1;

  if (snapshot.time >= spike.startSec) return 0;
  return -1;
}

/** The tour wraps up once the spike has fully passed and the queue has drained back down. */
export function isTourComplete(snapshot: SimulationSnapshot, spike: TrafficSpike, queueCapacity: number): boolean {
  const queueFrac = queueCapacity > 0 ? snapshot.metrics.queued / queueCapacity : 0;
  return snapshot.time >= spike.startSec + spike.durationSec + 2 && queueFrac <= 0.1;
}

export function captionForStage(stage: TourStage): string {
  return stage === -1 ? TOUR_INTRO_CAPTION : TOUR_CAPTIONS[stage];
}
