const NODES = [
  { label: "Traffic", color: "var(--series-traffic)" },
  { label: "LB", color: "var(--series-lb)" },
  { label: "Queue", color: "var(--series-queue)" },
  { label: "Workers", color: "var(--series-workers)" },
  { label: "Cache/DB", color: "var(--series-cache)" },
];

/** Purely decorative, lightweight CSS loop - not powered by the simulation engine. */
export default function IntroPreview() {
  return (
    <div className="rounded-lg border border-border bg-surface-raised p-4" aria-hidden="true">
      <div className="relative flex items-center justify-between">
        {NODES.map((node) => (
          <div key={node.label} className="z-10 flex flex-col items-center gap-1">
            <span
              className="h-3 w-3 rounded-full"
              style={{ background: node.color }}
            />
            <span className="text-[10px] text-text-muted">{node.label}</span>
          </div>
        ))}
        <div className="absolute left-3 right-3 top-1.5 h-px bg-border" />
        {[0, 1.1, 2.2, 3.3].map((delay, i) => (
          <span
            key={i}
            className="absolute top-0.5 h-2 w-2 rounded-full"
            style={{
              background: NODES[i % NODES.length].color,
              animation: `queuelab-intro-travel 4.4s linear infinite`,
              animationDelay: `${delay}s`,
            }}
          />
        ))}
      </div>
      <p className="mt-6 text-center text-xs text-text-muted">
        Requests flow left to right. Run the simulator below to control the pace yourself.
      </p>
    </div>
  );
}
