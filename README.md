# QueueLab

**QueueLab** is an interactive distributed systems simulator: a small, visual
system - Traffic → Load Balancer → Queue → Workers → Cache/Database - that you
can tune in real time. Turn up traffic, drop worker capacity, slow down the
database, or crank up the failure rate, and watch the queue, latency, and
error metrics respond live.

It's a client-side showcase project: there's no backend, no login, no
database, and no paid APIs. Everything - the simulation engine, the
animation, the metrics - runs in your browser.

**Live demo:** TODO - deploy to Vercel and link it here.

## Demo

The traffic-spike preset: a steady baseline, the queue backing up as the spike
hits (requests start dropping once it's full), and recovery once the spike
window ends.

| Baseline | Spike peak (queue full, dropping) | Recovered |
| --- | --- | --- |
| ![Baseline: queue empty, steady traffic](docs/demo-1-baseline.png) | ![Spike peak: queue at 29/30, 31 dropped](docs/demo-2-spike-peak.png) | ![Recovered: queue back to 0/30](docs/demo-3-recovered.png) |

## Why

Queues, backpressure, retries, and caching are easy to describe in the
abstract and hard to build intuition for without seeing them in motion. The
goal here is a fast feedback loop: change a setting, watch the system
respond, and see *why* it responded that way.

## Getting started

Requires Node.js 20.9+ and npm.

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

Other scripts:

```bash
npm run build   # production build
npm run start   # run the production build
npm run lint    # ESLint
npm test        # run the Vitest suite once
npm run test:watch
```

## How the simulation works

The simulation engine (`lib/simulation/`) is a **pure, deterministic,
discrete-time** model, kept completely separate from React:

- It advances only when `step()` is called, always by the same fixed time
  slice (`FIXED_DT = 0.1s`). There is no wall-clock dependence anywhere in the
  engine - the UI's animation loop decides *how many* fixed steps to take per
  frame (based on simulation speed and elapsed real time), but the steps
  themselves, and therefore every outcome, are driven entirely by the
  engine's own clock. Rendering is just a view of engine state, never a
  driver of it.
- Every source of randomness (arrivals, cache hit/miss, failure, processing
  jitter) draws from a single seeded PRNG (`lib/simulation/random.ts`,
  mulberry32), never `Math.random()`. The same seed plus the same sequence of
  `step()` calls always produces an identical result - this is covered
  directly by the test suite and is what makes shareable links meaningful.

### The model

- **Traffic** arrives as a Poisson process at a configurable rate
  (requests/second), optionally multiplied for a time-boxed window to model a
  traffic spike.
- **Load Balancer** is a visual waypoint only in v1 - there's a single shared
  queue, not per-backend routing.
- **Queue** is a single bounded FIFO shared by all workers. When it's full,
  new arrivals (and retries) are dropped and counted separately from
  failures.
- **Workers** process one request at a time each, at a configurable rate. A
  request's processing time is `base time x (cache hit factor | DB slowdown
  factor) x jitter` - a simplified multiplicative model, not a real latency
  distribution.
- **Cache hit vs. miss** is decided independently per processing attempt,
  at the configured hit rate. Hits take a fixed fraction of the base
  processing time; misses take the full time, optionally multiplied further
  for the "slow database" scenario.
- **Failures and retries**: whether an attempt fails is also decided
  independently per attempt, at the configured failure rate. A failed
  request re-enters the same queue (subject to the same capacity limit) and
  retries, up to the configured retry limit; exceeding the limit records a
  final failure rather than retrying forever.

These are deliberate simplifications, documented in code (`lib/simulation/types.ts`
and `engine.ts`) - this is an educational model of *the shape* of these
problems, not a simulation of any specific real system.

### Metrics

Requests received/completed/queued/in-progress/failed/dropped, throughput,
and cache hit rate are exact counts or rates over a recent window. **Average
and p95 latency are estimates** computed over a bounded rolling window of the
most recently completed requests (200, by default) - the UI labels them as
estimates and shows the sample size behind them, since a p95 over a small,
recent sample can jump around and shouldn't be read as a precise figure.

## Features

- **5 preset scenarios** (steady traffic, traffic spike, slow database,
  worker failure, retries amplify load), each with a short "what to watch
  for" note.
- **7 tunable controls**: incoming traffic, worker count, worker processing
  rate, queue capacity, cache hit rate, failure rate, retry limit - plus run
  controls (run/pause/resume/reset, simulation speed, a seed with a
  repeatable-run toggle).
- **Animated system diagram** (SVG + CSS, no canvas/WebGL) showing requests
  flowing between components, per-worker busy/idle/offline state and
  progress, and queue fill - responsive down to narrow screens, and
  `prefers-reduced-motion`-aware.
- **Live metrics panel** with the full metrics list above, plus two small
  custom SVG charts (queue/activity, latency) with a hover crosshair and
  tooltip. No charting library - the charts are small enough that a custom
  SVG component kept dependencies minimal without giving up interactivity.
- **Shareable runs**: the selected preset (or "custom") and all 7 controls,
  plus seed and speed, are encodable as URL query params. "Copy simulation
  link" builds one from the current state; loading a link validates and
  clamps every value into its supported range and shows which configuration
  was loaded. Transient run state (queue contents, in-flight requests,
  elapsed time) is intentionally **not** encoded, since it can't be restored
  reliably - a shared link always restores a fresh, idle run of the given
  configuration.
- **Light and dark themes**, both built to the same contrast/color
  guidelines, switchable in the header (persisted to `localStorage`,
  defaulting to the OS preference).
- **Dynamic OG image**: `app/api/og/route.tsx` renders a per-scenario preview
  image (diagram + queue fill + three key metrics) by decoding the same
  shared-run URL params and actually running the engine forward to a
  representative moment - so a link posted elsewhere shows real numbers for
  that exact configuration, not a generic screenshot.
- **Guided first-run tour**: on a visitor's first visit (or any time via "Take
  the tour"), auto-plays the traffic-spike preset with captions synced to
  actual simulation state transitions (queue fill, worker saturation, drops,
  recovery) rather than fixed timers. Skippable, and only auto-plays once
  (tracked in `localStorage`).
- **Real-engine hero preview**: the hero section runs a small, slowed-down
  instance of the same engine (not a CSS loop), paused off-screen and under
  `prefers-reduced-motion`.

## Project structure

```
app/
  layout.tsx          Root layout, fonts, theme bootstrap script
  page.tsx            The single page: hero, simulator, how-it-works, about, footer; per-scenario metadata/OG wiring
  api/og/route.tsx    Dynamic OG image for a shared scenario (next/og ImageResponse)
components/
  Header.tsx           Nav, GitHub link, theme toggle, CTA
  Simulator.tsx         Orchestrates engine lifecycle, the RAF step loop, URL state, the guided tour
  SystemDiagram.tsx     Animated SVG/CSS system diagram
  ControlsPanel.tsx     Sliders + run controls, wired to validated/clamped state
  ScenarioPicker.tsx    Preset picker
  MetricsPanel.tsx       Stat tiles + charts
  MetricsChart.tsx       Small custom SVG line chart with hover tooltip
  HeroPreview.tsx        Real-engine miniature for the hero section (not decorative CSS)
  ThemeToggle.tsx        Light/dark theme switch
lib/
  simulation/
    engine.ts     The simulation engine (pure, deterministic, framework-free)
    types.ts      Shared types + the documented simplifying assumptions
    scenarios.ts  The 5 preset scenarios
    random.ts     Seeded PRNG (mulberry32) + Poisson/uniform helpers
    metrics.ts    Rolling latency window + throughput tracking
    limits.ts     Min/max/step bounds for every control, shared by UI + URL parsing
  url.ts          Shareable-run URL encode/decode/validate/clamp
  tour.ts         Guided-tour stage/caption logic, derived from simulation state
tests/
  simulation/engine.test.ts   Vitest suite against the engine, no React involved
  tour.test.ts                Vitest suite against the tour stage/completion logic
```

This follows standard Next.js App Router conventions, with one deviation:
`app/`, `components/`, and `lib/` live at the repo root rather than under
`src/`, matching the project layout requested for this build.

## Testing

```bash
npm test
```

The suite runs entirely against pure logic - no React, no DOM rendering of the
app itself (jsdom is configured for future component tests, but isn't required
by the current suite).

`tests/simulation/engine.test.ts` covers the engine:

- A fixed seed produces exactly repeatable results across independent runs.
- Requests complete normally when worker capacity exceeds the arrival rate.
- Queue depth grows when the arrival rate exceeds capacity.
- Queue overflow increments the dropped count once the queue is full.
- Cache hits complete faster than cache misses, on average.
- Failures retry up to the configured limit, and exhausting retries records
  a final failure rather than retrying forever.
- `reset()` returns the engine to its exact initial state, byte-for-byte,
  even after the config was changed mid-run.

`tests/tour.test.ts` covers the guided-tour logic: stage progression starting
below stage 0 before the spike window opens, never regressing once it's
advanced, and completion only being reported after the spike window ends and
the queue has drained.

## Accessibility

Semantic headings throughout, descriptive (non-placeholder-only) labels on
every control, visible focus rings, keyboard-operable controls (native
`<input type="range">`/`<input type="number">`/buttons - no custom
keyboard-trap widgets), an `aria-live` summary of system state for screen
reader users (who don't get the visual animation), and `prefers-reduced-motion`
support that collapses all animation/transition durations app-wide. The guided
tour is skippable with a visible control, never auto-plays more than once, and
its captions are driven by state changes rather than motion. The hero preview
shows a static representative frame instead of animating when reduced motion
is requested.

## Deploying to Vercel

This is a standard Next.js app with no environment variables required, so
deployment is the default Vercel flow:

1. Push this repository to GitHub (already done, if you're reading this from
   the repo).
2. In the Vercel dashboard, "Add New Project" → import this repository →
   accept the detected Next.js settings → Deploy.
3. Update the "Live demo" link at the top of this README with the resulting
   URL.

Connecting the Vercel project itself needs your own Vercel account and isn't
something this build includes.

## Known limitations / follow-ups

- The "Load Balancer" node is a visual waypoint only - there's a single
  shared queue rather than per-backend routing or load-balancing strategies.
- Shareable links cover the preset and the 7 slider controls, seed, and
  speed - not the scenario-only dynamic effects (traffic spike timing,
  worker outage timing, DB slowdown), which are only ever set by selecting a
  preset.

## License

MIT - see [LICENSE](./LICENSE).
