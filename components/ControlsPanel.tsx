"use client";

import { CONTROL_LIMITS } from "@/lib/simulation/limits";
import { BaseControls, RunStatus } from "@/lib/simulation/types";

interface ControlsPanelProps {
  controls: BaseControls;
  onControlsChange: (partial: Partial<BaseControls>) => void;
  seed: number;
  onSeedChange: (seed: number) => void;
  repeatable: boolean;
  onRepeatableChange: (value: boolean) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  status: RunStatus;
  onRun: () => void;
  onPause: () => void;
  onReset: () => void;
  onCopyLink: () => void;
  copyFeedback: string | null;
}

interface SliderFieldProps {
  id: string;
  label: string;
  explanation: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

function SliderField({
  id,
  label,
  explanation,
  value,
  min,
  max,
  step,
  unit,
  format,
  onChange,
}: SliderFieldProps) {
  const display = format ? format(value) : `${value}${unit ?? ""}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-text-primary">
          {label}
        </label>
        <span className="font-mono text-sm text-text-secondary" aria-hidden="true">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={display}
        className="mt-1.5 w-full accent-[var(--accent)]"
      />
      <p className="mt-1 text-xs text-text-muted">{explanation}</p>
    </div>
  );
}

export default function ControlsPanel({
  controls,
  onControlsChange,
  seed,
  onSeedChange,
  repeatable,
  onRepeatableChange,
  speed,
  onSpeedChange,
  status,
  onRun,
  onPause,
  onReset,
  onCopyLink,
  copyFeedback,
}: ControlsPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="run-controls-heading">
        <h3 id="run-controls-heading" className="text-sm font-semibold text-text-primary">
          Run controls
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {status === "running" ? (
            <button
              type="button"
              onClick={onPause}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
            >
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={onRun}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
            >
              {status === "paused" ? "Resume" : "Run"}
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="rounded-md border border-border px-4 py-2 text-sm text-text-secondary hover:border-border-strong hover:text-text-primary"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onCopyLink}
            className="rounded-md border border-border px-4 py-2 text-sm text-text-secondary hover:border-border-strong hover:text-text-primary"
          >
            Copy simulation link
          </button>
          {copyFeedback && (
            <span role="status" className="text-xs text-status-good">
              {copyFeedback}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SliderField
            id="speed"
            label="Simulation speed"
            explanation="How fast simulated time passes on screen. Does not change the result, only how quickly you see it."
            value={speed}
            min={CONTROL_LIMITS.speed.min}
            max={CONTROL_LIMITS.speed.max}
            step={CONTROL_LIMITS.speed.step}
            format={(v) => `${v}x`}
            onChange={onSpeedChange}
          />
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="seed" className="text-sm font-medium text-text-primary">
                Random seed
              </label>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="seed"
                type="number"
                min={CONTROL_LIMITS.seed.min}
                max={CONTROL_LIMITS.seed.max}
                step={CONTROL_LIMITS.seed.step}
                value={seed}
                disabled={!repeatable}
                onChange={(e) => onSeedChange(Number(e.target.value))}
                className="w-24 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text-primary disabled:opacity-50"
              />
              <label className="flex items-center gap-1.5 text-xs text-text-secondary">
                <input
                  type="checkbox"
                  checked={repeatable}
                  onChange={(e) => onRepeatableChange(e.target.checked)}
                />
                Repeatable run
              </label>
            </div>
            <p className="mt-1 text-xs text-text-muted">
              Same seed and settings always produce the same run. Turn this off to get a new random
              seed each time you run or reset.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="simulation-controls-heading">
        <h3 id="simulation-controls-heading" className="text-sm font-semibold text-text-primary">
          Simulation controls
        </h3>
        <div className="mt-3 flex flex-col gap-4">
          <SliderField
            id="arrivalRate"
            label="Incoming traffic"
            explanation="How many new requests arrive per second, on average."
            value={controls.arrivalRate}
            min={CONTROL_LIMITS.arrivalRate.min}
            max={CONTROL_LIMITS.arrivalRate.max}
            step={CONTROL_LIMITS.arrivalRate.step}
            unit=" req/s"
            onChange={(v) => onControlsChange({ arrivalRate: v })}
          />
          <SliderField
            id="workerCount"
            label="Worker count"
            explanation="Number of workers processing requests at the same time. More workers means more capacity."
            value={controls.workerCount}
            min={CONTROL_LIMITS.workerCount.min}
            max={CONTROL_LIMITS.workerCount.max}
            step={CONTROL_LIMITS.workerCount.step}
            onChange={(v) => onControlsChange({ workerCount: v })}
          />
          <SliderField
            id="workerRate"
            label="Worker processing rate"
            explanation="How many requests a single worker can finish per second."
            value={controls.workerRate}
            min={CONTROL_LIMITS.workerRate.min}
            max={CONTROL_LIMITS.workerRate.max}
            step={CONTROL_LIMITS.workerRate.step}
            unit=" req/s/worker"
            onChange={(v) => onControlsChange({ workerRate: v })}
          />
          <SliderField
            id="queueCapacity"
            label="Queue capacity"
            explanation="How many requests can wait in the queue at once. Once full, new requests are dropped."
            value={controls.queueCapacity}
            min={CONTROL_LIMITS.queueCapacity.min}
            max={CONTROL_LIMITS.queueCapacity.max}
            step={CONTROL_LIMITS.queueCapacity.step}
            onChange={(v) => onControlsChange({ queueCapacity: v })}
          />
          <SliderField
            id="cacheHitRate"
            label="Cache hit rate"
            explanation="Share of requests served quickly from cache instead of hitting the database."
            value={Math.round(controls.cacheHitRate * 100)}
            min={CONTROL_LIMITS.cacheHitRate.min * 100}
            max={CONTROL_LIMITS.cacheHitRate.max * 100}
            step={CONTROL_LIMITS.cacheHitRate.step * 100}
            unit="%"
            onChange={(v) => onControlsChange({ cacheHitRate: v / 100 })}
          />
          <SliderField
            id="failureRate"
            label="Failure rate"
            explanation="Share of processing attempts that fail and may be retried."
            value={Math.round(controls.failureRate * 100)}
            min={CONTROL_LIMITS.failureRate.min * 100}
            max={CONTROL_LIMITS.failureRate.max * 100}
            step={CONTROL_LIMITS.failureRate.step * 100}
            unit="%"
            onChange={(v) => onControlsChange({ failureRate: v / 100 })}
          />
          <SliderField
            id="retryLimit"
            label="Retry limit"
            explanation="Maximum number of times a failed request will retry before it's recorded as a failure."
            value={controls.retryLimit}
            min={CONTROL_LIMITS.retryLimit.min}
            max={CONTROL_LIMITS.retryLimit.max}
            step={CONTROL_LIMITS.retryLimit.step}
            onChange={(v) => onControlsChange({ retryLimit: v })}
          />
        </div>
      </section>
    </div>
  );
}
