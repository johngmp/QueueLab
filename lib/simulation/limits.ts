/** Shared min/max/step bounds for every editable control, used by both the UI and URL parsing. */

export interface ControlLimit {
  min: number;
  max: number;
  step: number;
}

export const CONTROL_LIMITS = {
  arrivalRate: { min: 0, max: 60, step: 0.5 },
  workerCount: { min: 0, max: 20, step: 1 },
  workerRate: { min: 0.1, max: 20, step: 0.1 },
  queueCapacity: { min: 0, max: 300, step: 1 },
  cacheHitRate: { min: 0, max: 1, step: 0.01 },
  failureRate: { min: 0, max: 1, step: 0.01 },
  retryLimit: { min: 0, max: 10, step: 1 },
  seed: { min: 0, max: 999999, step: 1 },
  speed: { min: 0.25, max: 8, step: 0.25 },
} as const satisfies Record<string, ControlLimit>;

export function clamp(value: number, limit: ControlLimit): number {
  if (!Number.isFinite(value)) return limit.min;
  return Math.min(limit.max, Math.max(limit.min, value));
}
