"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ScenarioPicker from "./ScenarioPicker";
import ControlsPanel from "./ControlsPanel";
import SystemDiagram from "./SystemDiagram";
import MetricsPanel from "./MetricsPanel";
import { SimulationEngine } from "@/lib/simulation/engine";
import { SCENARIOS, Scenario, getScenario } from "@/lib/simulation/scenarios";
import { BaseControls, FIXED_DT, RunStatus, SimulationConfig, SimulationSnapshot } from "@/lib/simulation/types";
import { CONTROL_LIMITS, clamp } from "@/lib/simulation/limits";
import {
  ShareableState,
  buildConfigFromShareable,
  decodeShareableState,
  encodeShareableState,
} from "@/lib/url";
import {
  TOUR_SCENARIO_ID,
  TOUR_SEEN_KEY,
  TourStage,
  captionForStage,
  computeTourStage,
  isTourComplete,
} from "@/lib/tour";

export type { RunStatus } from "@/lib/simulation/types";

const MAX_STEPS_PER_FRAME = 60;

function randomSeed(): number {
  return clamp(Math.floor(Date.now() % 1_000_000), CONTROL_LIMITS.seed);
}

function dynamicFieldsFor(presetId: string | null): Pick<SimulationConfig, "trafficSpike" | "workerOutage" | "dbSlowdownMultiplier"> {
  const scenario = presetId ? getScenario(presetId) : undefined;
  return {
    trafficSpike: scenario?.config.trafficSpike ?? null,
    workerOutage: scenario?.config.workerOutage ?? null,
    dbSlowdownMultiplier: scenario?.config.dbSlowdownMultiplier ?? 1,
  };
}

function SimulatorInner() {
  const searchParams = useSearchParams();

  const [controls, setControls] = useState<BaseControls>(() => defaultState().controls);
  const [activePresetId, setActivePresetId] = useState<string | null>("steady");
  const [seed, setSeed] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [repeatable, setRepeatable] = useState(true);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [tourActive, setTourActive] = useState(false);
  const [tourStage, setTourStage] = useState<TourStage>(-1);
  // Computed once, read-only, from state that exists before this component ever
  // mounts - stable for the component's lifetime (in particular, across React's
  // dev-mode double-invocation of effects, unlike re-reading localStorage inside
  // an effect that itself also *writes* that same key).
  const [shouldAutoStartTour] = useState(() => {
    if (typeof window === "undefined") return false;
    if (Array.from(searchParams.keys()).length > 0) return false;
    try {
      return localStorage.getItem(TOUR_SEEN_KEY) === null;
    } catch {
      return false;
    }
  });

  const engineRef = useRef<SimulationEngine | null>(null);
  const accumulatorRef = useRef(0);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);

  function freshEngine(config: SimulationConfig) {
    engineRef.current = new SimulationEngine(config);
    accumulatorRef.current = 0;
    setSnapshot(engineRef.current.getSnapshot());
  }

  // Load state from the URL on mount, and whenever it changes (e.g. clicking the
  // "Try a traffic spike" link, which encodes preset + autorun in the query string).
  // On a visitor's first-ever visit with no share-link params, follow up by
  // auto-starting the guided tour - done here, in the same effect, rather than a
  // separate one, so the two can never race against each other.
  // Syncing multiple pieces of state from this external source (the URL) is exactly
  // what an effect is for, so the set-state-in-effect rule is intentionally silenced here.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const { state } = decodeShareableState(searchParams);
    const fullConfig = buildConfigFromShareable(state);
    setControls(state.controls);
    setSeed(state.seed);
    setSpeed(state.speed);
    setActivePresetId(state.presetId);
    freshEngine(fullConfig);
    setStatus(searchParams.get("autorun") === "1" ? "running" : "idle");

    if (shouldAutoStartTour) startTour();
    // startTour is a plain function recreated each render (not useCallback-wrapped);
    // including it would make this effect re-run on every render for no reason -
    // what actually gates its one real invocation is shouldAutoStartTour itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, shouldAutoStartTour]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Track tour progress from actual simulation state (queue fill, worker saturation,
  // drops, elapsed time vs. the spike window) rather than fixed timers, so captions
  // stay honest if the run speed changes. Stage only ever moves forward.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!tourActive || !snapshot || activePresetId !== TOUR_SCENARIO_ID) return;
    const scenario = getScenario(TOUR_SCENARIO_ID);
    const spike = scenario?.config.trafficSpike;
    if (!spike) return;
    const stage = computeTourStage(snapshot, spike, controls.queueCapacity, controls.workerCount);
    if (stage > tourStage) setTourStage(stage);
    if (isTourComplete(snapshot, spike, controls.queueCapacity)) setTourActive(false);
  }, [tourActive, snapshot, activePresetId, controls.queueCapacity, controls.workerCount, tourStage]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Fixed-timestep driver loop. The engine's own clock (FIXED_DT per step) determines
  // outcomes; this loop only decides how many of those fixed steps to take each frame.
  useEffect(() => {
    if (status !== "running") return;
    let rafId: number;
    let last = performance.now();

    const tick = (now: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      const realDt = Math.min((now - last) / 1000, 0.25);
      last = now;
      accumulatorRef.current += realDt * speed;

      let steps = 0;
      while (accumulatorRef.current >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        engine.step();
        accumulatorRef.current -= FIXED_DT;
        steps++;
      }
      if (steps > 0) setSnapshot(engine.getSnapshot());
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [status, speed]);

  function handleRun() {
    if (!engineRef.current) return;
    setStatus("running");
  }

  function handlePause() {
    setStatus("paused");
  }

  function handleReset() {
    const nextSeed = repeatable ? seed : randomSeed();
    if (!repeatable) setSeed(nextSeed);
    const fullConfig: SimulationConfig = {
      ...controls,
      seed: nextSeed,
      ...dynamicFieldsFor(activePresetId),
    };
    freshEngine(fullConfig);
    setStatus("idle");
  }

  function handleControlsChange(partial: Partial<BaseControls>) {
    setActivePresetId(null);
    setControls((prev) => ({ ...prev, ...partial }));
    engineRef.current?.updateConfig({
      ...partial,
      trafficSpike: null,
      workerOutage: null,
      dbSlowdownMultiplier: 1,
    });
    setTourActive(false);
  }

  function startTour() {
    const scenario = getScenario(TOUR_SCENARIO_ID);
    if (!scenario) return;
    try {
      localStorage.setItem(TOUR_SEEN_KEY, "1");
    } catch {
      // localStorage unavailable (e.g. private browsing) - the tour just won't be
      // remembered as seen, which only means it may auto-start again next visit.
    }
    handleSelectScenario(scenario);
    setStatus("running");
    setTourActive(true);
    setTourStage(-1);
  }

  function skipTour() {
    setTourActive(false);
  }

  function handleSelectScenario(scenario: Scenario) {
    const nextSeed = repeatable ? scenario.config.seed : randomSeed();
    setSeed(nextSeed);
    setActivePresetId(scenario.id);
    if (scenario.id !== TOUR_SCENARIO_ID) setTourActive(false);
    const base: BaseControls = {
      arrivalRate: scenario.config.arrivalRate,
      workerCount: scenario.config.workerCount,
      workerRate: scenario.config.workerRate,
      queueCapacity: scenario.config.queueCapacity,
      cacheHitRate: scenario.config.cacheHitRate,
      failureRate: scenario.config.failureRate,
      retryLimit: scenario.config.retryLimit,
    };
    setControls(base);
    freshEngine({ ...scenario.config, seed: nextSeed });
    setStatus("idle");
  }

  async function handleCopyLink() {
    const state: ShareableState = { presetId: activePresetId, controls, seed, speed };
    const params = encodeShareableState(state);
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}#simulator`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyFeedback("Copied!");
    } catch {
      setCopyFeedback(url);
    }
    setTimeout(() => setCopyFeedback(null), 2500);
  }

  if (!snapshot) return null;

  const activeScenario = activePresetId ? getScenario(activePresetId) : undefined;
  const scenarioComplete =
    activeScenario &&
    ((activeScenario.config.trafficSpike &&
      snapshot.time >
        activeScenario.config.trafficSpike.startSec + activeScenario.config.trafficSpike.durationSec) ||
      (activeScenario.config.workerOutage &&
        snapshot.time >
          activeScenario.config.workerOutage.startSec + activeScenario.config.workerOutage.durationSec));

  const configForDiagram: SimulationConfig = {
    ...controls,
    seed,
    ...dynamicFieldsFor(activePresetId),
  };

  return (
    <div className="flex flex-col gap-4">
      <StatusBanner
        status={status}
        time={snapshot.time}
        activePresetId={activePresetId}
        scenarioComplete={Boolean(scenarioComplete)}
        tourActive={tourActive}
        tourCaption={captionForStage(tourStage)}
        onStartTour={startTour}
        onSkipTour={skipTour}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <div className="order-1 rounded-lg border border-border bg-surface-raised p-4 lg:sticky lg:top-20 lg:order-1 lg:self-start">
          <ScenarioPicker scenarios={SCENARIOS} activePresetId={activePresetId} onSelect={handleSelectScenario} />
          <hr className="my-4 border-border" />
          <ControlsPanel
            controls={controls}
            onControlsChange={handleControlsChange}
            seed={seed}
            onSeedChange={setSeed}
            repeatable={repeatable}
            onRepeatableChange={setRepeatable}
            speed={speed}
            onSpeedChange={setSpeed}
            status={status}
            onRun={handleRun}
            onPause={handlePause}
            onReset={handleReset}
            onCopyLink={handleCopyLink}
            copyFeedback={copyFeedback}
          />
        </div>

        <div className="order-2 flex flex-col gap-6 lg:order-2">
          <div className="relative rounded-lg border border-border bg-surface-raised p-4">
            <h3 className="text-sm font-semibold text-text-primary">System</h3>
            <p className="mb-3 text-xs text-text-muted">Traffic → Load Balancer → Queue → Workers → Cache/Database</p>
            <SystemDiagram snapshot={snapshot} config={configForDiagram} status={status} />
            {status === "idle" && snapshot.totals.received === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-surface-raised/85">
                <p className="rounded-md border border-border bg-surface px-4 py-2 text-sm text-text-secondary">
                  Press <span className="font-medium text-text-primary">Run</span> to start the simulation.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface-raised p-4">
            <MetricsPanel snapshot={snapshot} />
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusBanner({
  status,
  time,
  activePresetId,
  scenarioComplete,
  tourActive,
  tourCaption,
  onStartTour,
  onSkipTour,
}: {
  status: RunStatus;
  time: number;
  activePresetId: string | null;
  scenarioComplete: boolean;
  tourActive: boolean;
  tourCaption: string;
  onStartTour: () => void;
  onSkipTour: () => void;
}) {
  const scenarioLabel = activePresetId ? getScenario(activePresetId)?.name ?? "Custom" : "Custom";
  let text: string;
  if (status === "running") {
    text = `Running · t = ${time.toFixed(1)}s${scenarioComplete ? " · scenario window complete" : ""}`;
  } else if (status === "paused") {
    text = `Paused · t = ${time.toFixed(1)}s`;
  } else if (time > 0) {
    text = "Idle (reset) · press Run to start again";
  } else {
    text = "Ready — press Run to start";
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-text-secondary">
      <span role="status">{tourActive ? tourCaption : text}</span>
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Loaded configuration: <span className="font-medium text-text-primary">{scenarioLabel}</span>
        </span>
        {tourActive ? (
          <button
            type="button"
            onClick={onSkipTour}
            className="rounded-md border border-border px-2.5 py-1 text-xs text-text-secondary hover:border-border-strong hover:text-text-primary"
          >
            Skip tour
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartTour}
            className="rounded-md border border-border px-2.5 py-1 text-xs text-text-secondary hover:border-border-strong hover:text-text-primary"
          >
            Take the tour
          </button>
        )}
      </div>
    </div>
  );
}

function defaultState() {
  return decodeShareableState(new URLSearchParams()).state;
}

export default function Simulator() {
  return (
    <Suspense fallback={<div className="h-96" aria-hidden="true" />}>
      <SimulatorInner />
    </Suspense>
  );
}
