import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * Polished CSS/SVG demo visual for the homepage and auth pages.
 * Everything is drawn in code: no external images, no fake customer
 * claims. Every number is labelled as sample/demo.
 */

const storyDays = [
  { day: 1, title: "The letter arrives", status: "Approved", tone: "success" as const },
  { day: 2, title: "She opens the door", status: "Ready to check", tone: "info" as const },
  { day: 3, title: "The secret room", status: "Making…", tone: "warning" as const },
  { day: 4, title: "A name from the past", status: "Planned", tone: "neutral" as const },
];

function CharacterArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 260" role="img" aria-label="Sample character illustration" className={className}>
      <defs>
        <linearGradient id="rw-demo-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--gradient-a)" />
          <stop offset="55%" stopColor="var(--gradient-b)" />
          <stop offset="100%" stopColor="var(--gradient-c)" />
        </linearGradient>
      </defs>
      <rect width="200" height="260" fill="url(#rw-demo-sky)" />
      <circle cx="158" cy="44" r="20" fill="var(--demo-screen-text)" opacity="0.85" />
      <path d="M0 210 L60 140 L105 185 L145 130 L200 190 L200 260 L0 260 Z" fill="var(--demo-screen)" opacity="0.55" />
      <circle cx="100" cy="104" r="26" fill="var(--demo-screen-text)" />
      <path d="M74 104 a26 26 0 0 1 52 0 l0 14 a26 12 0 0 1 -52 0 Z" fill="var(--demo-screen)" opacity="0.8" />
      <path d="M100 132 c-22 0 -34 16 -36 44 l-3 44 78 0 -3 -44 c-2 -28 -14 -44 -36 -44 Z" fill="var(--demo-screen)" />
      <rect x="126" y="150" width="34" height="46" rx="4" transform="rotate(8 143 173)" fill="var(--demo-screen-text)" />
      <rect x="132" y="160" width="22" height="4" rx="2" transform="rotate(8 143 173)" fill="var(--gradient-a)" />
      <rect x="132" y="170" width="18" height="4" rx="2" transform="rotate(8 143 173)" fill="var(--gradient-b)" />
    </svg>
  );
}

export function DemoVisual({ compact = false }: { compact?: boolean }) {
  return (
    <div className="relative" aria-label="Demo preview of ReelWright. All numbers are sample data.">
      <div aria-hidden="true" className="rw-orb rw-float-slow absolute -top-10 -right-6 size-36 rounded-pill" />
      <div aria-hidden="true" className="rw-orb rw-float absolute -bottom-12 -left-8 size-28 rounded-pill" />

      <div className="relative grid items-start gap-5 sm:grid-cols-[minmax(0,15rem)_1fr]">
        {/* Phone mockup */}
        <div className="rw-phone rw-glow mx-auto w-full max-w-60 overflow-hidden rounded-[2rem] border-4 border-demo-screen bg-demo-screen text-demo-screen-text">
          <div className="relative">
            <CharacterArt className="block aspect-[9/13] w-full" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-demo-screen to-transparent p-4 pt-14">
              <p className="text-xs opacity-80">Day 1 of 14 · Sample story</p>
              <p className="font-heading text-lg font-semibold">The letter arrives</p>
              <p className="mt-1 text-xs opacity-80">Same character. New scene. Every day.</p>
            </div>
            <span className="absolute top-3 left-3 rounded-pill bg-demo-screen/70 px-2.5 py-1 text-xs font-medium">
              Demo
            </span>
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-pill bg-demo-screen-text/90 text-demo-screen"
            >
              <svg viewBox="0 0 24 24" className="ml-1 size-6" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </div>
          <div className="space-y-2 p-4">
            <div className="h-1.5 overflow-hidden rounded-pill bg-demo-screen-text/20">
              <div className="rw-shimmer h-full w-2/3 rounded-pill" />
            </div>
            <p className="flex items-center justify-between text-xs opacity-80">
              <span>Tracked link</span>
              <span>Sample: 128 clicks</span>
            </p>
          </div>
        </div>

        {/* Dashboard / story-plan panel */}
        <div className={cn("rw-lift rounded-card border bg-surface p-5 shadow-float", compact && "hidden sm:block")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-heading text-base font-semibold">14-day story plan</p>
              <p className="text-sm text-muted">One character, linked days, one goal.</p>
            </div>
            <Badge variant="warning">Sample data</Badge>
          </div>

          <ol className="mt-4 flex flex-col gap-2.5">
            {storyDays.map((item, index) => (
              <li
                key={item.day}
                className="rw-rise flex items-center justify-between gap-3 rounded-control border bg-background px-3 py-2.5"
                style={{ animationDelay: `${index * 140}ms` }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-accent-soft font-heading text-sm font-semibold text-accent-soft-text">
                    {item.day}
                  </span>
                  <span className="truncate font-medium">{item.title}</span>
                </span>
                <Badge variant={item.tone}>{item.status}</Badge>
              </li>
            ))}
          </ol>

          <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
            {[
              { label: "Clicks", value: "128" },
              { label: "Sales", value: "9" },
              { label: "Best day", value: "Day 2" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-control bg-accent-soft px-2 py-3">
                <p className="font-heading text-lg font-semibold text-accent-soft-text">{stat.value}</p>
                <p className="text-xs text-accent-soft-text">{stat.label} · sample</p>
              </div>
            ))}
          </div>

          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <span aria-hidden="true" className="rw-pulse-dot size-2.5 rounded-pill bg-success-text" />
            Your power: ready (sample). Nothing posts until you approve it.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Small floating sample cards used around the hero. */
export function FloatingSampleCards() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block">
      <div className="rw-float absolute top-16 -left-4 rounded-card border bg-surface px-4 py-3 shadow-float">
        <p className="text-xs text-muted">Sample result</p>
        <p className="font-heading font-semibold">Day 2 brought the most clicks</p>
        <p className="text-xs text-muted">Make more like this one</p>
      </div>
      <div className="rw-float-slow absolute -right-2 bottom-10 rounded-card border bg-surface px-4 py-3 shadow-float">
        <p className="text-xs text-muted">Your power</p>
        <p className="flex items-center gap-2 font-heading font-semibold">
          <span className="size-2.5 rounded-pill bg-success-text" /> PC ready · sample
        </p>
        <p className="text-xs text-muted">You control the cost</p>
      </div>
    </div>
  );
}
