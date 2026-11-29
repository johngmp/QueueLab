/**
 * Dynamic OG image for a shared scenario.
 *
 * Reuses the same URL decode/validate/clamp logic as the sharing feature
 * (lib/url.ts) so a shared link and its preview image can never disagree
 * about what configuration they represent. Numbers shown are produced by
 * actually running the engine for a representative stretch of simulated
 * time, not fabricated - see representativeSeconds() below for how that
 * stretch is chosen per scenario.
 */

import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { SimulationEngine } from "@/lib/simulation/engine";
import { getScenario } from "@/lib/simulation/scenarios";
import { FIXED_DT, SimulationConfig, SimulationSnapshot } from "@/lib/simulation/types";
import { buildConfigFromShareable, decodeShareableState } from "@/lib/url";

const WIDTH = 1200;
const HEIGHT = 630;

const COLORS = {
  surface: "#0d0d0d",
  surfaceRaised: "#1a1a19",
  surfaceSunken: "#141413",
  textPrimary: "#ffffff",
  textSecondary: "#c3c2b7",
  textMuted: "#898781",
  border: "#2c2c2a",
  borderStrong: "#383835",
  traffic: "#3987e5",
  lb: "#d95926",
  queue: "#199e70",
  workers: "#c98500",
  cache: "#d55181",
  critical: "#e66767",
  serious: "#ec835a",
};

/**
 * How long to run the engine before rendering, chosen to land on a moment that
 * actually represents the scenario: the midpoint of a traffic spike or worker
 * outage window, or a fixed settle time for scenarios with no such window.
 */
function representativeSeconds(presetId: string | null): number {
  const scenario = presetId ? getScenario(presetId) : undefined;
  const spike = scenario?.config.trafficSpike;
  const outage = scenario?.config.workerOutage;
  if (spike) return spike.startSec + spike.durationSec / 2;
  if (outage) return outage.startSec + outage.durationSec / 2;
  return 20;
}

export async function GET(request: NextRequest) {
  const { state } = decodeShareableState(request.nextUrl.searchParams);
  const config = buildConfigFromShareable(state);
  const engine = new SimulationEngine(config);
  const steps = Math.round(representativeSeconds(state.presetId) / FIXED_DT);
  for (let i = 0; i < steps; i++) engine.step();
  const snapshot = engine.getSnapshot();

  const scenario = state.presetId ? getScenario(state.presetId) : undefined;
  const title = scenario ? scenario.name : "Custom configuration";

  return new ImageResponse(
    <OgImage title={title} config={config} snapshot={snapshot} />,
    { width: WIDTH, height: HEIGHT }
  );
}

function OgImage({
  title,
  config,
  snapshot,
}: {
  title: string;
  config: SimulationConfig;
  snapshot: SimulationSnapshot;
}) {
  const queueFill = config.queueCapacity > 0 ? snapshot.metrics.queued / config.queueCapacity : 0;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: COLORS.surface,
        padding: "48px 56px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4 }}>
            <div style={{ display: "flex", width: 10, height: 20, borderRadius: 4, backgroundColor: COLORS.traffic }} />
            <div style={{ display: "flex", width: 10, height: 30, borderRadius: 4, backgroundColor: COLORS.queue }} />
            <div style={{ display: "flex", width: 10, height: 40, borderRadius: 4, backgroundColor: COLORS.workers }} />
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color: COLORS.textPrimary }}>
            QueueLab
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 22, color: COLORS.textSecondary }}>{title}</div>
      </div>

      <div style={{ display: "flex", alignItems: "stretch", marginTop: 44 }}>
        <OgNode label="Traffic" color={COLORS.traffic} status={`${config.arrivalRate} req/s target`} />
        <OgConnector />
        <OgNode label="LB" color={COLORS.lb} status="routes to queue" />
        <OgConnector />
        <OgNode
          label="Queue"
          color={COLORS.queue}
          status={`${snapshot.metrics.queued} / ${config.queueCapacity} waiting`}
          barFill={queueFill}
        />
        <OgConnector />
        <OgNode
          label="Workers"
          color={COLORS.workers}
          status={`${snapshot.metrics.inProgress} / ${config.workerCount} busy`}
        />
        <OgConnector />
        <OgNode
          label="Cache/DB"
          color={COLORS.cache}
          status={`${Math.round(snapshot.metrics.cacheHitRate * 100)}% from cache`}
        />
      </div>

      <div style={{ display: "flex", gap: 20, marginTop: 40 }}>
        <OgStat label="Throughput" value={`${snapshot.metrics.throughput.toFixed(1)} req/s`} color={COLORS.traffic} />
        <OgStat label="Queued" value={String(snapshot.metrics.queued)} color={COLORS.queue} />
        <OgStat label="Failed" value={String(snapshot.totals.failed)} color={COLORS.critical} />
      </div>

      <div
        style={{
          display: "flex",
          marginTop: "auto",
          paddingTop: 32,
          justifyContent: "space-between",
          fontSize: 16,
          color: COLORS.textMuted,
        }}
      >
        <div style={{ display: "flex" }}>Interactive distributed systems simulator</div>
        <div style={{ display: "flex" }}>{`t = ${Math.round(snapshot.time)}s · seed ${config.seed}`}</div>
      </div>
    </div>
  );
}

function OgNode({
  label,
  color,
  status,
  barFill,
}: {
  label: string;
  color: string;
  status: string;
  barFill?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        gap: 8,
        backgroundColor: COLORS.surfaceRaised,
        border: `1px solid ${COLORS.border}`,
        borderTop: `4px solid ${color}`,
        borderRadius: 10,
        padding: "14px 16px",
      }}
    >
      <div style={{ display: "flex", fontSize: 19, fontWeight: 600, color: COLORS.textPrimary }}>{label}</div>
      <div style={{ display: "flex", fontSize: 14, color: COLORS.textSecondary }}>{status}</div>
      {barFill !== undefined && (
        <div
          style={{
            display: "flex",
            width: "100%",
            height: 10,
            backgroundColor: COLORS.surfaceSunken,
            borderRadius: 6,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              width: `${Math.min(100, Math.max(0, barFill * 100))}%`,
              height: "100%",
              backgroundColor: barFill >= 0.85 ? COLORS.serious : color,
            }}
          />
        </div>
      )}
    </div>
  );
}

function OgConnector() {
  return (
    <div style={{ display: "flex", alignItems: "center", width: 28 }}>
      <div style={{ display: "flex", width: "100%", height: 2, backgroundColor: COLORS.borderStrong }} />
    </div>
  );
}

function OgStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        gap: 4,
        backgroundColor: COLORS.surfaceRaised,
        border: `1px solid ${COLORS.border}`,
        borderRadius: 10,
        padding: "16px 18px",
      }}
    >
      <div style={{ display: "flex", fontSize: 14, color: COLORS.textMuted }}>{label}</div>
      <div style={{ display: "flex", fontSize: 32, fontWeight: 700, color }}>{value}</div>
    </div>
  );
}
