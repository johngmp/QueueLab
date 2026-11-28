/**
 * Shareable-run URL encoding.
 *
 * Only durable configuration goes in the URL: the preset id (or "custom") plus the
 * seven slider controls, the seed, and the run speed. Transient run state (queue
 * contents, in-flight requests, elapsed time) is deliberately not encoded - it can't
 * be restored reliably, so a shared link always restores a fresh, idle run of the
 * given configuration rather than pretending to resume one.
 */

import { CONTROL_LIMITS, ControlLimit, clamp } from "./simulation/limits";
import { getScenario } from "./simulation/scenarios";
import { BaseControls, DEFAULT_CONFIG, SimulationConfig } from "./simulation/types";

export interface ShareableState {
  presetId: string | null; // null = custom
  controls: BaseControls;
  seed: number;
  speed: number;
}

const DEFAULT_SPEED = 1;

export function defaultShareableState(): ShareableState {
  return {
    presetId: "steady",
    controls: {
      arrivalRate: DEFAULT_CONFIG.arrivalRate,
      workerCount: DEFAULT_CONFIG.workerCount,
      workerRate: DEFAULT_CONFIG.workerRate,
      queueCapacity: DEFAULT_CONFIG.queueCapacity,
      cacheHitRate: DEFAULT_CONFIG.cacheHitRate,
      failureRate: DEFAULT_CONFIG.failureRate,
      retryLimit: DEFAULT_CONFIG.retryLimit,
    },
    seed: DEFAULT_CONFIG.seed,
    speed: DEFAULT_SPEED,
  };
}

const PARAM_KEYS = {
  preset: "preset",
  arrivalRate: "arr",
  workerCount: "wc",
  workerRate: "wr",
  queueCapacity: "qc",
  cacheHitRate: "ch",
  failureRate: "fr",
  retryLimit: "rl",
  seed: "seed",
  speed: "speed",
} as const;

export function encodeShareableState(state: ShareableState): URLSearchParams {
  const params = new URLSearchParams();
  params.set(PARAM_KEYS.preset, state.presetId ?? "custom");
  params.set(PARAM_KEYS.arrivalRate, String(state.controls.arrivalRate));
  params.set(PARAM_KEYS.workerCount, String(state.controls.workerCount));
  params.set(PARAM_KEYS.workerRate, String(state.controls.workerRate));
  params.set(PARAM_KEYS.queueCapacity, String(state.controls.queueCapacity));
  params.set(PARAM_KEYS.cacheHitRate, String(state.controls.cacheHitRate));
  params.set(PARAM_KEYS.failureRate, String(state.controls.failureRate));
  params.set(PARAM_KEYS.retryLimit, String(state.controls.retryLimit));
  params.set(PARAM_KEYS.seed, String(state.seed));
  params.set(PARAM_KEYS.speed, String(state.speed));
  return params;
}

function readNumber(
  params: URLSearchParams,
  key: string,
  limit: ControlLimit,
  fallback: number
): number {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return clamp(value, limit);
}

/**
 * Decode and validate a shared-run URL. Every numeric value is clamped into its
 * supported range; anything missing or invalid falls back to the preset's (or the
 * default's) value rather than producing an error.
 */
export function decodeShareableState(params: URLSearchParams): {
  state: ShareableState;
  hadParams: boolean;
} {
  const hadParams = Array.from(params.keys()).length > 0;
  if (!hadParams) {
    return { state: defaultShareableState(), hadParams };
  }

  const presetRaw = params.get(PARAM_KEYS.preset);
  const scenario = presetRaw ? getScenario(presetRaw) : undefined;
  const presetId = presetRaw === "custom" ? null : scenario?.id ?? null;
  const base = scenario?.config ?? DEFAULT_CONFIG;

  const controls: BaseControls = {
    arrivalRate: readNumber(params, PARAM_KEYS.arrivalRate, CONTROL_LIMITS.arrivalRate, base.arrivalRate),
    workerCount: readNumber(params, PARAM_KEYS.workerCount, CONTROL_LIMITS.workerCount, base.workerCount),
    workerRate: readNumber(params, PARAM_KEYS.workerRate, CONTROL_LIMITS.workerRate, base.workerRate),
    queueCapacity: readNumber(
      params,
      PARAM_KEYS.queueCapacity,
      CONTROL_LIMITS.queueCapacity,
      base.queueCapacity
    ),
    cacheHitRate: readNumber(
      params,
      PARAM_KEYS.cacheHitRate,
      CONTROL_LIMITS.cacheHitRate,
      base.cacheHitRate
    ),
    failureRate: readNumber(params, PARAM_KEYS.failureRate, CONTROL_LIMITS.failureRate, base.failureRate),
    retryLimit: readNumber(params, PARAM_KEYS.retryLimit, CONTROL_LIMITS.retryLimit, base.retryLimit),
  };

  const seed = readNumber(params, PARAM_KEYS.seed, CONTROL_LIMITS.seed, base.seed);
  const speed = readNumber(
    params,
    PARAM_KEYS.speed,
    CONTROL_LIMITS.speed,
    DEFAULT_SPEED
  );

  return { state: { presetId, controls, seed, speed }, hadParams };
}

/**
 * Build a full engine config from shareable state. Dynamic scenario effects
 * (traffic spikes, worker outages, DB slowdown) only ever come from a selected
 * preset - a "custom" configuration never carries them, since they aren't
 * exposed as sliders.
 */
export function buildConfigFromShareable(state: ShareableState): SimulationConfig {
  const scenario = state.presetId ? getScenario(state.presetId) : undefined;
  return {
    ...state.controls,
    seed: state.seed,
    trafficSpike: scenario?.config.trafficSpike ?? null,
    workerOutage: scenario?.config.workerOutage ?? null,
    dbSlowdownMultiplier: scenario?.config.dbSlowdownMultiplier ?? 1,
  };
}
