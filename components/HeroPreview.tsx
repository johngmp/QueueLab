"use client";

import { useEffect, useRef, useState } from "react";
import { SimulationEngine } from "@/lib/simulation/engine";
import { getScenario } from "@/lib/simulation/scenarios";
import { FIXED_DT, SimulationConfig, SimulationSnapshot } from "@/lib/simulation/types";

/**
 * Real-engine miniature of the simulator, for the hero section. Runs the actual
 * "spike" preset on a slow interval (not requestAnimationFrame - this is decorative
 * background motion, not the main run loop, so a low step rate keeps it cheap),
 * looping back to a fresh run once the scenario has fully played out. Paused
 * while scrolled off-screen or under prefers-reduced-motion, which instead shows
 * one static representative frame (mid-spike) rendered once.
 */

const SCENARIO_ID = "spike";
const STEP_INTERVAL_MS = 220;
const STEPS_PER_TICK = 3;
const LOOP_RESET_AFTER_SEC = 30;

const NODES = [
  { key: "traffic", label: "Traffic", color: "var(--series-traffic)" },
  { key: "lb", label: "LB", color: "var(--series-lb)" },
  { key: "queue", label: "Queue", color: "var(--series-queue)" },
  { key: "workers", label: "Workers", color: "var(--series-workers)" },
  { key: "cache", label: "Cache/DB", color: "var(--series-cache)" },
] as const;

function buildEngine(): SimulationEngine {
  const scenario = getScenario(SCENARIO_ID);
  return new SimulationEngine(scenario?.config);
}

export default function HeroPreview() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [engine] = useState(buildEngine);

  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [visible, setVisible] = useState(true);

  // Detect prefers-reduced-motion. Syncing from a MediaQueryList is exactly the
  // kind of external-source subscription an effect is for.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mql.matches);
    const onChange = () => setReducedMotion(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.1,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reduced motion: render one representative mid-spike frame and stop there.
  // Stepping an imperative engine and syncing its snapshot into React state is
  // exactly the external-system synchronization effects are for.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!reducedMotion) return;
    engine.reset();
    const scenario = getScenario(SCENARIO_ID);
    const spike = scenario?.config.trafficSpike;
    const targetSec = spike ? spike.startSec + spike.durationSec / 2 : 15;
    const steps = Math.round(targetSec / FIXED_DT);
    for (let i = 0; i < steps; i++) engine.step();
    setSnapshot(engine.getSnapshot());
  }, [engine, reducedMotion]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Live loop: paused when reduced motion is requested or the preview is off-screen.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setSnapshot((prev) => prev ?? engine.getSnapshot());
    if (reducedMotion || !visible) return;

    const id = setInterval(() => {
      for (let i = 0; i < STEPS_PER_TICK; i++) engine.step();
      let snap = engine.getSnapshot();
      if (snap.time > LOOP_RESET_AFTER_SEC) {
        engine.reset();
        snap = engine.getSnapshot();
      }
      setSnapshot(snap);
    }, STEP_INTERVAL_MS);
    return () => clearInterval(id);
  }, [engine, reducedMotion, visible]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const scenario = getScenario(SCENARIO_ID);
  const config = scenario?.config;

  // A single stable wrapper element, always present, carries the IntersectionObserver
  // ref - the observer is set up once on mount, so swapping in a different host
  // element once data arrives would silently detach it from the page forever.
  return (
    <div ref={containerRef} className="rounded-lg border border-border bg-surface-raised p-4" aria-hidden="true">
      {!snapshot || !config ? (
        <div className="h-[132px]" />
      ) : (
        <HeroPreviewContent snapshot={snapshot} config={config} reducedMotion={reducedMotion} />
      )}
    </div>
  );
}

function HeroPreviewContent({
  snapshot,
  config,
  reducedMotion,
}: {
  snapshot: SimulationSnapshot;
  config: SimulationConfig;
  reducedMotion: boolean;
}) {
  const queueFill = config.queueCapacity > 0 ? snapshot.metrics.queued / config.queueCapacity : 0;
  const queueNearFull = queueFill >= 0.85;

  return (
    <>
      <div className="flex items-stretch justify-between gap-1.5 sm:gap-2">
        {NODES.map((node) => (
          <div
            key={node.key}
            className="flex flex-1 flex-col items-center gap-1.5 rounded-md border border-border bg-surface-sunken px-1.5 py-2.5"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: node.color }} />
            <span className="text-center text-[10px] font-medium text-text-secondary">{node.label}</span>
            {node.key === "queue" && (
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, queueFill * 100)}%`,
                    background: queueNearFull ? "var(--status-serious)" : "var(--series-queue)",
                  }}
                />
              </div>
            )}
            {node.key === "workers" && (
              <span className="text-[9px] text-text-muted">
                {snapshot.metrics.inProgress}/{config.workerCount}
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-text-muted">
        {reducedMotion
          ? "A snapshot of a live traffic spike, rendered by the same engine as the simulator below."
          : "A live miniature of the simulator below, running the same engine - requests flow left to right."}
      </p>
    </>
  );
}
