"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { RunStatus, SimulationConfig, SimulationSnapshot } from "@/lib/simulation/types";

interface SystemDiagramProps {
  snapshot: SimulationSnapshot;
  config: SimulationConfig;
  status: RunStatus;
}

type FlowToken = { id: number; lane: "intake" | "outcome"; kind: "arrived" | "completed" | "failed" | "dropped" | "retried"; createdAt: number };

const TOKEN_LIFETIME_MS = 900;
const MAX_TOKENS = 18;

export default function SystemDiagram({ snapshot, config, status }: SystemDiagramProps) {
  const running = status === "running";
  const statusWord = status === "running" ? "Running" : status === "paused" ? "Paused" : "Idle";
  const [tokens, setTokens] = useState<FlowToken[]>([]);
  const nextTokenId = useRef(1);
  const lastSeenTime = useRef(-1);

  useEffect(() => {
    if (snapshot.time === lastSeenTime.current) return;
    lastSeenTime.current = snapshot.time;

    const spawned: FlowToken[] = [];
    const now = performance.now();
    if (snapshot.events.arrived.length > 0) {
      spawned.push({ id: nextTokenId.current++, lane: "intake", kind: "arrived", createdAt: now });
    }
    if (snapshot.events.completed.length > 0) {
      spawned.push({ id: nextTokenId.current++, lane: "outcome", kind: "completed", createdAt: now });
    }
    if (snapshot.events.failed.length > 0) {
      spawned.push({ id: nextTokenId.current++, lane: "outcome", kind: "failed", createdAt: now });
    }
    if (snapshot.events.dropped.length > 0) {
      spawned.push({ id: nextTokenId.current++, lane: "outcome", kind: "dropped", createdAt: now });
    }
    if (spawned.length === 0) return;

    // Spawning decorative tokens tied to engine steps, with a timer-based cleanup below,
    // is genuinely imperative bookkeeping - not state derivable during render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTokens((prev) => {
      const combined = [...prev, ...spawned];
      return combined.slice(Math.max(0, combined.length - MAX_TOKENS));
    });

    const timeout = setTimeout(() => {
      setTokens((prev) => prev.filter((t) => !spawned.some((s) => s.id === t.id)));
    }, TOKEN_LIFETIME_MS);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.time]);

  const queueFill = config.queueCapacity > 0 ? snapshot.metrics.queued / config.queueCapacity : 0;
  const queueNearFull = queueFill >= 0.85;

  return (
    <div className="w-full">
      <p className="sr-only" role="status" aria-live="polite">
        {statusWord}.{" "}
        {snapshot.metrics.queued} requests queued, {snapshot.metrics.inProgress} in progress,{" "}
        {snapshot.totals.completed} completed, {snapshot.totals.failed} failed,{" "}
        {snapshot.totals.dropped} dropped so far.
      </p>

      <div className="flex flex-col gap-3 md:flex-row md:items-stretch md:gap-3">
        <DiagramNode
          color="var(--series-traffic)"
          title="Traffic"
          status={`${config.arrivalRate} req/s target`}
        >
          <Pulse active={running} color="var(--series-traffic)" label="arrivals" />
        </DiagramNode>

        <Connector tokens={tokens.filter((t) => t.lane === "intake")} />

        <DiagramNode color="var(--series-lb)" title="Load Balancer" status="routes to the queue">
          <Pulse active={running} color="var(--series-lb)" label="routing" />
        </DiagramNode>

        <Connector tokens={tokens.filter((t) => t.lane === "intake")} />

        <DiagramNode
          color="var(--series-queue)"
          title="Queue"
          status={`${snapshot.metrics.queued} / ${config.queueCapacity} waiting`}
          warn={queueNearFull}
        >
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken"
            role="progressbar"
            aria-label="Queue fill"
            aria-valuemin={0}
            aria-valuemax={config.queueCapacity}
            aria-valuenow={snapshot.metrics.queued}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${Math.min(100, queueFill * 100)}%`,
                background: queueNearFull ? "var(--status-serious)" : "var(--series-queue)",
              }}
            />
          </div>
        </DiagramNode>

        <Connector tokens={[]} />

        <DiagramNode
          color="var(--series-workers)"
          title="Workers"
          status={`${snapshot.metrics.inProgress} / ${config.workerCount} busy`}
        >
          <div className="flex flex-wrap gap-1.5" aria-hidden="true">
            {snapshot.workers.map((w) => (
              <WorkerChip key={w.index} worker={w} />
            ))}
            {snapshot.workers.length === 0 && (
              <span className="text-xs text-text-muted">No workers configured</span>
            )}
          </div>
        </DiagramNode>

        <Connector tokens={tokens.filter((t) => t.lane === "outcome")} outcome />

        <DiagramNode
          color="var(--series-cache)"
          title="Cache / Database"
          status={`${Math.round(snapshot.metrics.cacheHitRate * 100)}% served from cache`}
        >
          <div className="flex gap-3 text-xs text-text-secondary" aria-hidden="true">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: "var(--series-cache)" }} />
              cache
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full border border-text-muted" />
              database
            </span>
          </div>
        </DiagramNode>
      </div>

      <div className="mt-3 flex flex-wrap gap-3 text-xs text-text-secondary">
        <Legend color="var(--status-good)" label="Completed" icon="check" />
        <Legend color="var(--status-critical)" label="Failed" icon="cross" />
        <Legend color="var(--status-serious)" label="Dropped" icon="slash" />
        <Legend color="var(--status-warning)" label="Retried" icon="arrow" />
      </div>
    </div>
  );
}

function DiagramNode({
  color,
  title,
  status,
  warn,
  children,
}: {
  color: string;
  title: string;
  status: string;
  warn?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className="flex-1 rounded-lg border border-border bg-surface-raised p-3"
      style={{ borderTopColor: color, borderTopWidth: 3 }}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-text-primary">{title}</h4>
        {warn && (
          <span className="rounded-full bg-status-serious/15 px-1.5 py-0.5 text-[10px] font-medium text-status-serious">
            near full
          </span>
        )}
      </div>
      <p className="mt-0.5 text-xs text-text-secondary">{status}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Connector({ tokens, outcome }: { tokens: FlowToken[]; outcome?: boolean }) {
  return (
    <div className="relative flex h-8 w-full items-center justify-center md:h-auto md:w-10" aria-hidden="true">
      {/* Connecting rail */}
      <div className="h-px w-full bg-border-strong md:h-full md:w-px" />
      {/* Arrowhead */}
      <svg
        className="absolute hidden md:block"
        style={{ right: -1 }}
        width="8"
        height="8"
        viewBox="0 0 8 8"
        fill="none"
      >
        <path d="M0 0.5 7 4 0 7.5" stroke="var(--border-strong)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg
        className="absolute block md:hidden"
        style={{ bottom: -1 }}
        width="8"
        height="8"
        viewBox="0 0 8 8"
        fill="none"
      >
        <path d="M0.5 0 4 7 7.5 0" stroke="var(--border-strong)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {/* Flowing request tokens */}
      <div className="absolute inset-0 overflow-hidden">
        {tokens.map((t) => (
          <span
            key={t.id}
            className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background: tokenColor(t.kind),
              animation: `${outcome ? "queuelab-pop" : "queuelab-flow"} 700ms ease-out forwards`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function tokenColor(kind: FlowToken["kind"]): string {
  switch (kind) {
    case "completed":
      return "var(--status-good)";
    case "failed":
      return "var(--status-critical)";
    case "dropped":
      return "var(--status-serious)";
    case "retried":
      return "var(--status-warning)";
    default:
      return "var(--series-traffic)";
  }
}

function Pulse({ active, color, label }: { active: boolean; color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-text-secondary">
      <span
        className="h-2 w-2 rounded-full"
        style={{ background: color, opacity: active ? 1 : 0.35 }}
      />
      {active ? label : "idle"}
    </div>
  );
}

function WorkerChip({
  worker,
}: {
  worker: SimulationSnapshot["workers"][number];
}) {
  let background = "var(--surface-sunken)";
  let border = "var(--border)";
  if (worker.offline) {
    border = "var(--status-critical)";
  } else if (worker.busy) {
    background = worker.cacheHit ? "var(--series-cache)" : "var(--series-workers)";
    border = background;
  }
  return (
    <div
      className="relative h-6 w-6 overflow-hidden rounded-md border"
      style={{ background: worker.offline ? "transparent" : background, borderColor: border, borderStyle: worker.offline ? "dashed" : "solid" }}
      title={
        worker.offline
          ? "Worker offline"
          : worker.busy
            ? `Processing (${worker.cacheHit ? "cache" : "database"})`
            : "Idle"
      }
    >
      {worker.busy && (
        <div
          className="absolute bottom-0 left-0 h-full bg-white/25 transition-[width] duration-150"
          style={{ width: `${worker.progress * 100}%` }}
        />
      )}
    </div>
  );
}

function Legend({ color, label, icon }: { color: string; label: string; icon: "check" | "cross" | "slash" | "arrow" }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        {icon === "check" && <path d="M2 6.5 4.5 9 10 3" stroke={color} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        {icon === "cross" && <path d="M2.5 2.5 9.5 9.5M9.5 2.5 2.5 9.5" stroke={color} strokeWidth="1.6" strokeLinecap="round" />}
        {icon === "slash" && <circle cx="6" cy="6" r="4.2" stroke={color} strokeWidth="1.4" fill="none" />}
        {icon === "arrow" && <path d="M3 6a3 3 0 0 1 5.2-2M9 6a3 3 0 0 1-5.2 2" stroke={color} strokeWidth="1.4" fill="none" strokeLinecap="round" />}
      </svg>
      {label}
    </span>
  );
}
