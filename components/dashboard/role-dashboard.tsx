import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  checklistProgress,
  type AdminHomeViewModel,
  type DashboardChecklistItem,
  type DashboardListItem,
  type DashboardStat,
  type DashboardTone,
  type PowerSummary,
  type RoleDashboardViewModel,
} from "@/lib/dashboard/view-models";
import { AdminShell } from "./admin-shell";
import { AiHelperPanel } from "./ai-helper-panel";
import { AppShell, type AppShellNavLink } from "./app-shell";
import { LogoutButton } from "./logout-button";
import { roleNavLinks } from "./role-nav";

function toneVariant(tone: DashboardTone | undefined) {
  return tone ?? "neutral";
}

export function DashboardStatCard({ stat }: { stat: DashboardStat }) {
  return (
    <Card className="relative overflow-hidden">
      <span aria-hidden="true" className="rw-orb absolute -top-8 -right-8 size-20 rounded-pill opacity-40" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-muted">{stat.label}</p>
        {stat.tone ? <Badge variant={toneVariant(stat.tone)}>{stat.label}</Badge> : null}
      </div>
      <p className="rw-rise mt-2 font-heading text-3xl font-semibold">{stat.value}</p>
      {stat.detail ? <p className="mt-1 text-muted">{stat.detail}</p> : null}
    </Card>
  );
}

export function DashboardChecklist({ items }: { items: DashboardChecklistItem[] }) {
  const progress = checklistProgress(items);
  return (
    <Card title="Start here">
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted">
          {progress.done} of {progress.total} steps done
        </p>
        <Badge variant={progress.done === progress.total ? "success" : "info"}>
          {progress.percent}%
        </Badge>
      </div>
      <ProgressBar
        value={progress.done}
        max={Math.max(progress.total, 1)}
        label="Start checklist progress"
        className="mt-3"
      />
      <ol className="mt-5 flex flex-col gap-4">
        {items.map((item, index) => {
          const isNext = !item.done && items.findIndex((entry) => !entry.done) === index;
          return (
          <li
            key={item.label}
            className={
              isNext
                ? "rw-lift flex gap-3 rounded-control border border-accent bg-accent-soft/60 p-3"
                : "flex gap-3 p-3"
            }
          >
            <span
              aria-hidden="true"
              className={
                item.done
                  ? "flex size-7 shrink-0 items-center justify-center rounded-pill bg-success-soft font-semibold text-success-text"
                  : "flex size-7 shrink-0 items-center justify-center rounded-pill bg-border font-semibold text-foreground"
              }
            >
              {item.done ? "✓" : index + 1}
            </span>
            <div>
              <p className="font-medium">
                {item.href ? (
                  <Link href={item.href} className="underline-offset-4 hover:underline">
                    {item.label}
                  </Link>
                ) : (
                  item.label
                )}
                <span className="sr-only">{item.done ? " (done)" : " (not done)"}</span>
              </p>
              <p className="text-muted">{item.detail}</p>
              {isNext ? <Badge variant="info">Do this next</Badge> : null}
            </div>
          </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function DashboardList({
  items,
  emptyTitle,
  emptyDetail,
}: {
  items: DashboardListItem[];
  emptyTitle: string;
  emptyDetail: string;
}) {
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDetail} />;
  }
  return (
    <ul className="flex flex-col divide-y">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-control px-2 py-4 transition-colors first:pt-0 last:pb-0 hover:bg-accent-soft/50">
          <div className="min-w-0">
            {item.href ? (
              <Link href={item.href} className="font-medium underline-offset-4 hover:underline">
                {item.title}
              </Link>
            ) : (
              <p className="font-medium">{item.title}</p>
            )}
            {item.detail ? <p className="mt-1 text-muted">{item.detail}</p> : null}
            {item.meta ? <p className="mt-1 text-xs text-muted">{item.meta}</p> : null}
          </div>
          {item.status ? <Badge variant={toneVariant(item.tone)}>{item.status}</Badge> : null}
        </li>
      ))}
    </ul>
  );
}

function ListSection({
  id,
  title,
  items,
  emptyTitle,
  emptyDetail,
  children,
}: {
  id?: string;
  title: string;
  items: DashboardListItem[];
  emptyTitle: string;
  emptyDetail: string;
  children?: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6">
      <Card title={title}>
        <DashboardList items={items} emptyTitle={emptyTitle} emptyDetail={emptyDetail} />
        {children}
      </Card>
    </section>
  );
}

export function PowerCard({ power, href }: { power: PowerSummary; href?: string }) {
  const tone: DashboardTone =
    power.state === "ready" ? "success" : power.state === "connected" ? "warning" : "info";
  return (
    <Card
      title="Your power"
      action={<Badge variant={tone}>{power.state === "ready" ? "Ready" : power.state === "connected" ? "Check needed" : "Not connected"}</Badge>}
    >
      <p className="flex items-center gap-2.5 font-heading text-xl font-semibold">
        <span
          aria-hidden="true"
          className={
            power.state === "ready"
              ? "rw-pulse-dot size-3 shrink-0 rounded-pill bg-success-text"
              : "size-3 shrink-0 rounded-pill bg-danger-text"
          }
        />
        {power.headline}
      </p>
      <p className="mt-1 text-muted">{power.detail}</p>
      {power.items.length > 0 ? (
        <div className="mt-5">
          <DashboardList items={power.items} emptyTitle="" emptyDetail="" />
        </div>
      ) : (
        <p className="mt-4 text-muted">
          Use your own RunPod or your own PC. Saved but untested power stays not ready.
        </p>
      )}
      {href ? (
        <div className="mt-5">
          <Link href={href} className={buttonStyles({ variant: "secondary" })}>
            Connect power
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

/**
 * Guided preview for a brand-new real dashboard. Clearly labelled sample
 * data so an empty account feels directed, never mistaken for real rows.
 */
export function SamplePreviewCard() {
  const days = [
    { day: 1, title: "Day 1 — The hook", detail: "Your character appears. The story starts.", status: "Sample" },
    { day: 2, title: "Day 2 — The twist", detail: "Viewers come back to see what happens next.", status: "Sample" },
    { day: 3, title: "Day 3 — The link", detail: "Tracked link shows clicks, sales or new fans.", status: "Sample" },
  ];
  return (
    <Card
      title="What your story will look like"
      action={<Badge variant="warning">Sample preview</Badge>}
      className="rw-hero-bg relative overflow-hidden"
    >
      <div aria-hidden="true" className="rw-orb rw-float-slow absolute -top-10 right-8 size-28 rounded-pill" />
      <p className="relative text-muted">
        This is only an example to show the shape of a 14-day story. Your real books,
        characters, posts and results will replace it as you add them — nothing here is
        saved to your account.
      </p>
      <ol className="relative mt-4 grid gap-3 sm:grid-cols-3">
        {days.map((item, index) => (
          <li
            key={item.day}
            className="rw-rise rw-lift rounded-control border bg-surface p-4"
            style={{ animationDelay: `${index * 140}ms` }}
          >
            <span className="flex size-9 items-center justify-center rounded-pill bg-accent-soft font-heading font-semibold text-accent-soft-text">
              {item.day}
            </span>
            <p className="mt-3 font-medium">{item.title}</p>
            <p className="mt-1 text-muted">{item.detail}</p>
            <Badge variant="neutral">{item.status}</Badge>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function roleNav(model: RoleDashboardViewModel): AppShellNavLink[] {
  if (!model.demo) return roleNavLinks(model.role);
  const base = model.homeHref;
  const middle =
    model.role === "author"
      ? { href: `${base}#books`, label: "Books" }
      : model.role === "creator"
        ? { href: `${base}#series`, label: "Series" }
        : { href: `${base}#persona`, label: "Persona" };
  return [
    { href: base, label: "Home" },
    middle,
    { href: `${base}#posts`, label: "Posts" },
    { href: `${base}#results`, label: "Results" },
    { href: `${base}#power`, label: "Connect power" },
    { href: "/admin", label: "Admin home" },
  ];
}

export function RoleDashboard({ model }: { model: RoleDashboardViewModel }) {
  return (
    <AppShell
      siteName="ReelWright"
      roleLabel={model.demo ? `${model.roleLabel} demo` : model.roleLabel}
      navLinks={roleNav(model)}
      activeHref={model.homeHref}
      title={model.title}
      subtitle={model.subtitle}
      sidebarAccount={<LogoutButton />}
      assistantLabel={null}
      sidebarFooter={
        <Card>
          <p className="flex items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className={
                model.power.state === "ready"
                  ? "rw-pulse-dot size-2.5 shrink-0 rounded-pill bg-success-text"
                  : "size-2.5 shrink-0 rounded-pill bg-danger-text"
              }
            />
            {model.power.headline}
          </p>
          <p className="mt-1 text-xs text-muted">{model.power.detail}</p>
        </Card>
      }
    >
      <div className="flex max-w-6xl flex-col gap-6">
        {model.demo ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Admin demo with mock data</p>
                <p className="mt-1 text-muted">
                  This is the same dashboard component real users see, filled with sample data.
                </p>
              </div>
              <Badge variant="warning">Demo</Badge>
            </div>
          </Card>
        ) : null}

        {model.banner ? (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-heading text-lg font-semibold">{model.banner.title}</p>
                <p className="mt-1 text-muted">{model.banner.detail}</p>
              </div>
              <Badge variant={model.banner.tone}>Safety</Badge>
            </div>
          </Card>
        ) : null}

        <Card className="rw-glow rw-hero-bg relative overflow-hidden">
          <div aria-hidden="true" className="rw-orb rw-float-slow absolute -top-12 right-10 size-32 rounded-pill" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <p className="font-heading text-2xl font-semibold">{model.mainActionLabel}</p>
              <p className="mt-1 text-muted">{model.mainActionDetail}</p>
            </div>
            <Link
              href={model.mainActionHref ?? `${model.homeHref}#start`}
              className={buttonStyles()}
            >
              {model.mainActionHref ? model.mainActionLabel : "See start checklist"}
            </Link>
          </div>
        </Card>

        <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {model.stats.map((stat) => (
            <DashboardStatCard key={stat.label} stat={stat} />
          ))}
        </section>

        {!model.demo && model.primaryItems.length === 0 ? <SamplePreviewCard /> : null}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <section id="start" className="scroll-mt-6">
            <DashboardChecklist items={model.checklist} />
          </section>
          <section id="power" className="scroll-mt-6">
            <PowerCard power={model.power} href={model.demo ? undefined : `/${model.role}/power`} />
          </section>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <ListSection
            id={model.role === "author" ? "books" : model.role === "creator" ? "series" : "persona"}
            title={model.primaryTitle}
            items={model.primaryItems}
            emptyTitle={model.primaryEmptyTitle}
            emptyDetail={model.primaryEmptyDetail}
          />
          <ListSection
            title={model.secondaryTitle}
            items={model.secondaryItems}
            emptyTitle={model.secondaryEmptyTitle}
            emptyDetail={model.secondaryEmptyDetail}
          />
          <ListSection
            title={model.workTitle}
            items={model.workItems}
            emptyTitle={model.workEmptyTitle}
            emptyDetail={model.workEmptyDetail}
          />
          <ListSection
            title={model.accountsTitle}
            items={model.accountItems}
            emptyTitle={model.accountsEmptyTitle}
            emptyDetail={model.accountsEmptyDetail}
          />
        </div>

        {model.role === "fanvue" ? (
          <section id="posts" className="grid scroll-mt-6 grid-cols-1 gap-6 xl:grid-cols-2">
            <Card
              title="Public promo posts"
              action={<Badge variant="info">{model.promoCount ?? model.promoItems?.length ?? 0}</Badge>}
            >
              <p className="mb-4 text-muted">
                These posts go to public apps such as TikTok and Instagram. They must follow those apps&apos; rules.
              </p>
              <DashboardList
                items={model.promoItems ?? []}
                emptyTitle="No public promo posts yet"
                emptyDetail="Plan a promo post on the Posts page, then copy or download it and post by hand."
              />
            </Card>
            <Card
              title="Fanvue-only posts"
              action={<Badge variant="warning">{model.fanvueCount ?? model.fanvueItems?.length ?? 0}</Badge>}
            >
              <p className="mb-4 text-muted">
                These posts go to Fanvue only. They are kept separate so they cannot be sent to a public app by mistake.
              </p>
              <DashboardList
                items={model.fanvueItems ?? []}
                emptyTitle="No Fanvue-only posts yet"
                emptyDetail="Plan a Fanvue-only post on the Posts page. Adult work stays locked until safety checks pass."
              />
            </Card>
          </section>
        ) : (
          <ListSection
            id="posts"
            title={model.postsTitle}
            items={model.postItems}
            emptyTitle={model.postsEmptyTitle}
            emptyDetail={model.postsEmptyDetail}
          />
        )}

        <section id="results" className="scroll-mt-6">
          <Card title={model.resultsTitle}>
            <p className="text-muted">{model.resultsDetail}</p>
            {model.bestPost ? (
              <div className="mt-5">
                <DashboardList items={[model.bestPost]} emptyTitle="" emptyDetail="" />
              </div>
            ) : (
              <p className="mt-4 text-muted">
                No best post yet. When tracked links bring clicks, ReelWright will show which post worked best.
              </p>
            )}
          </Card>
        </section>
      </div>
      {model.demo ? null : <AiHelperPanel role={model.role} pagePath={model.homeHref} />}
    </AppShell>
  );
}

export function AdminHomeDashboard({ model }: { model: AdminHomeViewModel }) {
  const links = [
    { href: "/admin/users", title: "Users", detail: "Roles, plans, age and ID-check status. No secret keys." },
    { href: "/admin/jobs", title: "Jobs", detail: "Waiting, making, done and failed video jobs with plain reasons." },
    { href: "/admin/power", title: "Power health", detail: "User RunPod and PC Helper readiness, without showing keys." },
    { href: "/admin/safety", title: "Safety", detail: "Flagged content, allow/block/warn decisions and notes." },
    { href: "/admin/help", title: "Help", detail: "User problems and money messages. Reply from here." },
    { href: "/admin/ideas", title: "Ideas", detail: "What users asked for, with votes. Mark planned or done." },
    { href: "/admin/recipes", title: "Recipes", detail: "Locked ComfyUI recipes, 20-video tests, live version." },
    { href: "/admin/settings", title: "Settings", detail: "Setup checks: database steps, keys set or missing, plans." },
    { href: "/admin/demo/author", title: "Author demo", detail: "Books, characters, story plans, clicks and sales." },
    { href: "/admin/demo/creator", title: "Creator demo", detail: "Series, posts, accounts, jobs, views and followers." },
    { href: "/admin/demo/fanvue", title: "Fanvue demo", detail: "Persona safety, separate promo and Fanvue-only posts." },
    { href: "/admin/styleguide", title: "Style guide", detail: "Colours, components and dashboard pieces in light and dark mode." },
  ];
  return (
    <AdminShell
      activeHref="/admin"
      title={`Welcome, ${model.displayName}`}
      subtitle="Your private control room. Only admins can open this area."
    >
        <section aria-label="Admin numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {model.stats.map((stat) => (
            <DashboardStatCard key={stat.label} stat={stat} />
          ))}
        </section>

        <Card title="Needs attention">
          <DashboardList
            items={model.attentionItems}
            emptyTitle="Nothing needs attention"
            emptyDetail="Failed jobs, open help messages and safety reports will appear here."
          />
        </Card>

        <section aria-label="Admin tools" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {links.map((link) => (
            <Card key={link.href} className="relative overflow-hidden">
              <span aria-hidden="true" className="rw-orb absolute -top-8 -right-8 size-20 rounded-pill opacity-40" />
              <p className="relative font-heading text-lg font-semibold">{link.title}</p>
              <p className="mt-1 text-muted">{link.detail}</p>
              <Link href={link.href} className={buttonStyles({ variant: "secondary", className: "mt-4" })}>
                Open {link.title}
              </Link>
            </Card>
          ))}
        </section>

        <Card title="Money and launch controls">
          <p className="text-muted">
            Payments, refunds and launch switches are not built yet, so there are no fake
            buttons here. Settings shows honest setup checks. Secret keys are never shown
            in this room.
          </p>
        </Card>
    </AdminShell>
  );
}
