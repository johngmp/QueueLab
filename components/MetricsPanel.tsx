"use client";

import MetricsChart from "./MetricsChart";
import { SimulationSnapshot } from "@/lib/simulation/types";
import { LATENCY_WINDOW_SIZE } from "@/lib/simulation/metrics";

interface MetricsPanelProps {
  snapshot: SimulationSnapshot;
}

function StatTile({
  label,
  value,
  caption,
}: {
  label: string;
  value: string;
  caption: string;
}) {
  return (
    <div className="rounded-md border border-border bg-surface-raised p-3">
      <div className="text-xs font-medium text-text-secondary">{label}</div>
      <div className="mt-1 font-mono text-xl text-text-primary">{value}</div>
      <p className="mt-1 text-xs text-text-muted">{caption}</p>
    </div>
  );
}

export default function MetricsPanel({ snapshot }: MetricsPanelProps) {
  const { totals, metrics, history } = snapshot;
  const estimateNote =
    metrics.latencySampleSize > 0
      ? `estimate from the last ${Math.min(metrics.latencySampleSize, LATENCY_WINDOW_SIZE)} completed requests`
      : "no completed requests yet";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="text-sm font-semibold text-text-primary">Metrics</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <StatTile label="Received" value={String(totals.received)} caption="Total requests that have arrived." />
          <StatTile label="Completed" value={String(totals.completed)} caption="Finished successfully." />
          <StatTile label="Queued" value={String(metrics.queued)} caption="Waiting for a free worker right now." />
          <StatTile label="In progress" value={String(metrics.inProgress)} caption="Being processed right now." />
          <StatTile label="Failed" value={String(totals.failed)} caption="Exhausted retries and gave up." />
          <StatTile label="Dropped" value={String(totals.dropped)} caption="Rejected because the queue was full." />
          <StatTile
            label="Throughput"
            value={`${metrics.throughput.toFixed(1)} req/s`}
            caption="Completions per second, recent window."
          />
          <StatTile
            label="Avg latency"
            value={`${Math.round(metrics.avgLatencyMs)} ms`}
            caption={`Average end-to-end time, ${estimateNote}.`}
          />
          <StatTile
            label="p95 latency"
            value={`${Math.round(metrics.p95LatencyMs)} ms`}
            caption={`Estimated 95th percentile, ${estimateNote}. Small samples can jump around.`}
          />
          <StatTile
            label="Cache hit rate"
            value={`${Math.round(metrics.cacheHitRate * 100)}%`}
            caption="Share of recent completions served from cache."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <MetricsChart
          title="Queue & activity"
          data={history}
          unit="requests"
          series={[
            { key: "queued", label: "Queued", color: "var(--series-queue)" },
            { key: "inProgress", label: "In progress", color: "var(--series-workers)" },
          ]}
        />
        <MetricsChart
          title="Latency"
          data={history}
          unit="ms"
          formatValue={(v) => `${Math.round(v)} ms`}
          series={[
            { key: "avgLatencyMs", label: "Average", color: "var(--series-traffic)" },
            { key: "p95LatencyMs", label: "p95 (estimate)", color: "var(--status-serious)" },
          ]}
        />
      </div>
    </div>
  );
}
