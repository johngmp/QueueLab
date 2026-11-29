import type { Metadata } from "next";
import Link from "next/link";
import Header, { GITHUB_REPO_URL } from "@/components/Header";
import Simulator from "@/components/Simulator";
import HeroPreview from "@/components/HeroPreview";
import { getScenario } from "@/lib/simulation/scenarios";
import { decodeShareableState } from "@/lib/url";

type SearchParamValue = string | string[] | undefined;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}): Promise<Metadata> {
  const resolved = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolved)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) params.set(key, first);
  }

  const query = params.toString();
  const ogImageUrl = query ? `/api/og?${query}` : "/api/og";

  const { state } = decodeShareableState(params);
  const scenario = state.presetId ? getScenario(state.presetId) : undefined;
  const title = scenario
    ? `QueueLab — ${scenario.name}`
    : "QueueLab — Interactive Distributed Systems Simulator";
  const description = scenario
    ? scenario.summary
    : "See what happens when your system gets busy. Experiment with traffic, workers, caching and failures, and watch a small distributed system respond in real time.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: ogImageUrl, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default function Home() {
  return (
    <>
      <Header />
      <main id="top" className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
                See what happens when your system gets busy.
              </h1>
              <p className="mt-4 max-w-xl text-text-secondary">
                QueueLab is a small, interactive distributed system - traffic, a load balancer, a
                queue, workers, and a cache in front of a database. Turn the dials and watch queues
                build, latency rise, and failures cascade, live.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/?preset=spike&autorun=1#simulator"
                  className="inline-flex items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
                >
                  Try a traffic spike
                </Link>
                <a
                  href="#simulator"
                  className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm text-text-secondary hover:border-border-strong hover:text-text-primary"
                >
                  Explore the simulator
                </a>
              </div>
            </div>
            <HeroPreview />
          </div>
        </section>

        <section id="simulator" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:px-6">
          <h2 className="text-2xl font-semibold text-text-primary">Simulator</h2>
          <p className="mt-2 max-w-2xl text-sm text-text-secondary">
            Pick a scenario or tune the controls yourself, then press Run. Everything here is
            computed locally in your browser - nothing is sent anywhere.
          </p>
          <div className="mt-6">
            <Simulator />
          </div>
        </section>

        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6">
          <h2 className="text-2xl font-semibold text-text-primary">How it works</h2>
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <HowItWorksCard
              title="Queue"
              color="var(--series-queue)"
              body="Work that can't be processed right away waits in a queue until a worker is free. A bigger queue absorbs bursts, but makes requests wait longer."
            />
            <HowItWorksCard
              title="Workers"
              color="var(--series-workers)"
              body="Workers process requests, one at a time each. More workers (or faster ones) mean more total capacity - but only up to the point where something else becomes the bottleneck."
            />
            <HowItWorksCard
              title="Cache"
              color="var(--series-cache)"
              body="Some requests can be served quickly from cache, skipping the database entirely. A higher cache hit rate means lower average latency, for free."
            />
            <HowItWorksCard
              title="Failures and retries"
              color="var(--status-critical)"
              body="Some requests fail. Failed requests can retry, up to a limit - which means a failure also creates more work for the system, not less."
            />
            <HowItWorksCard
              title="Backpressure"
              color="var(--status-serious)"
              body="When the queue is full, it has to do something with new work: here, it's rejected and counted as dropped, rather than growing without bound."
            />
          </div>
          <p className="mt-6 max-w-2xl rounded-md border border-border bg-surface-sunken px-4 py-3 text-sm text-text-secondary">
            This is an educational, simplified model of a distributed system - not a simulation of
            any specific real technology. See the README for the exact assumptions behind it.
          </p>
        </section>

        <section id="about" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6">
          <h2 className="text-2xl font-semibold text-text-primary">About</h2>
          <p className="mt-4 max-w-2xl text-sm text-text-secondary">
            QueueLab is an open-source showcase project built to make the cause-and-effect behind
            distributed systems concepts - queues, backpressure, retries, caching - tangible and
            interactive. The simulation runs entirely in your browser: there is no backend, no
            login, and no data collected.
          </p>
          <p className="mt-3 max-w-2xl text-sm text-text-secondary">
            Every run is driven by a deterministic engine: the same preset, settings, and seed
            always produce the same result, which makes it possible to share an exact scenario
            with a link.
          </p>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-text-secondary sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p>QueueLab - an interactive distributed systems simulator, for learning.</p>
            <div className="flex items-center gap-4">
              <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer" className="hover:text-text-primary">
                GitHub
              </a>
              <a
                href={`${GITHUB_REPO_URL}/issues/new`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-text-primary"
              >
                Report an issue
              </a>
            </div>
          </div>
          <p className="mt-4 text-xs text-text-muted">
            Built with Next.js, React, and Tailwind CSS. Uses the Geist typeface via next/font.
            Released under the MIT License.
          </p>
        </div>
      </footer>
    </>
  );
}

function HowItWorksCard({ title, color, body }: { title: string; color: string; body: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-raised p-4" style={{ borderLeftColor: color, borderLeftWidth: 3 }}>
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <p className="mt-1.5 text-sm text-text-secondary">{body}</p>
    </div>
  );
}
