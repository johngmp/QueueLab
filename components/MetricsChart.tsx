"use client";

import { useMemo, useRef, useState } from "react";
import { MetricsPoint } from "@/lib/simulation/types";

export interface ChartSeries {
  key: keyof MetricsPoint;
  label: string;
  color: string;
}

interface MetricsChartProps {
  title: string;
  data: MetricsPoint[];
  series: ChartSeries[];
  unit: string;
  formatValue?: (value: number) => string;
}

const WIDTH = 600;
const HEIGHT = 160;
const PADDING = { top: 10, right: 10, bottom: 18, left: 32 };

export default function MetricsChart({ title, data, series, unit, formatValue }: MetricsChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const { paths, maxValue, minT, maxT } = useMemo(() => {
    const plotW = WIDTH - PADDING.left - PADDING.right;
    const plotH = HEIGHT - PADDING.top - PADDING.bottom;

    if (data.length < 2) {
      return { paths: [], maxValue: 1, minT: 0, maxT: 1 };
    }

    const minT = data[0].t;
    const maxT = data[data.length - 1].t;
    const tRange = Math.max(maxT - minT, 0.001);

    let maxValue = 0;
    for (const point of data) {
      for (const s of series) {
        const v = Number(point[s.key]) || 0;
        if (v > maxValue) maxValue = v;
      }
    }
    if (maxValue === 0) maxValue = 1;

    const paths = series.map((s) => {
      const d = data
        .map((point, i) => {
          const x = PADDING.left + ((point.t - minT) / tRange) * plotW;
          const v = Number(point[s.key]) || 0;
          const y = PADDING.top + plotH - (v / maxValue) * plotH;
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      return { key: s.key, color: s.color, d };
    });

    return { paths, maxValue, minT, maxT };
  }, [data, series]);

  function handleMove(clientX: number) {
    const svg = svgRef.current;
    if (!svg || data.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * WIDTH;
    const plotW = WIDTH - PADDING.left - PADDING.right;
    const ratio = Math.min(1, Math.max(0, (relX - PADDING.left) / plotW));
    const index = Math.round(ratio * (data.length - 1));
    setHoverIndex(Math.min(data.length - 1, Math.max(0, index)));
  }

  const hoverPoint = hoverIndex !== null ? data[hoverIndex] : null;
  const plotW = WIDTH - PADDING.left - PADDING.right;
  const tRange = Math.max(maxT - minT, 0.001);
  const hoverX =
    hoverPoint !== null ? PADDING.left + ((hoverPoint.t - minT) / tRange) * plotW : null;

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h4 className="text-sm font-medium text-text-primary">{title}</h4>
        <span className="text-xs text-text-muted">{unit}</span>
      </div>
      <div className="relative mt-1">
        {data.length < 2 ? (
          <div className="flex h-[140px] items-center justify-center text-xs text-text-muted">
            Run the simulation to see data appear here.
          </div>
        ) : (
          <>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              className="w-full touch-none"
              role="img"
              aria-label={`${title} over time, ${series.map((s) => s.label).join(", ")}`}
              onMouseMove={(e) => handleMove(e.clientX)}
              onMouseLeave={() => setHoverIndex(null)}
              onTouchMove={(e) => handleMove(e.touches[0].clientX)}
              onTouchEnd={() => setHoverIndex(null)}
            >
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <line
                  key={f}
                  x1={PADDING.left}
                  x2={WIDTH - PADDING.right}
                  y1={PADDING.top + (HEIGHT - PADDING.top - PADDING.bottom) * (1 - f)}
                  y2={PADDING.top + (HEIGHT - PADDING.top - PADDING.bottom) * (1 - f)}
                  stroke="var(--border)"
                  strokeWidth={1}
                />
              ))}
              <text x={4} y={PADDING.top + 4} fontSize="9" fill="var(--text-muted)">
                {formatValue ? formatValue(maxValue) : Math.round(maxValue)}
              </text>
              <text x={4} y={HEIGHT - PADDING.bottom} fontSize="9" fill="var(--text-muted)">
                0
              </text>
              {paths.map((p) => (
                <path key={String(p.key)} d={p.d} fill="none" stroke={p.color} strokeWidth={2} strokeLinejoin="round" />
              ))}
              {hoverX !== null && (
                <line
                  x1={hoverX}
                  x2={hoverX}
                  y1={PADDING.top}
                  y2={HEIGHT - PADDING.bottom}
                  stroke="var(--text-muted)"
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
              )}
            </svg>
            {hoverPoint && (
              <div
                className="pointer-events-none absolute top-0 rounded-md border border-border bg-surface-raised px-2 py-1 text-xs shadow-sm"
                style={{
                  left: `${Math.min(85, Math.max(0, (hoverX! / WIDTH) * 100))}%`,
                }}
              >
                <div className="text-text-muted">t={hoverPoint.t.toFixed(1)}s</div>
                {series.map((s) => (
                  <div key={String(s.key)} className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                    <span className="text-text-secondary">{s.label}:</span>
                    <span className="font-mono text-text-primary">
                      {formatValue
                        ? formatValue(Number(hoverPoint[s.key]))
                        : Math.round(Number(hoverPoint[s.key]) * 100) / 100}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-text-secondary">
        {series.map((s) => (
          <span key={String(s.key)} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
