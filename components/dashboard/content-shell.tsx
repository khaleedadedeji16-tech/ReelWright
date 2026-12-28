import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { AiHelperPanel } from "./ai-helper-panel";
import { AppShell } from "./app-shell";
import { LogoutButton } from "./logout-button";
import { roleLabel, roleNavLinks, type DashboardRole } from "./role-nav";

export function ContentShell({
  role,
  activeHref,
  title,
  subtitle,
  actions,
  children,
}: {
  role: DashboardRole;
  activeHref: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell
      siteName="ReelWright"
      roleLabel={roleLabel(role)}
      navLinks={roleNavLinks(role)}
      activeHref={activeHref}
      title={title}
      subtitle={subtitle}
      actions={actions}
      sidebarAccount={<LogoutButton />}
      assistantLabel={null}
    >
      <div className="flex max-w-6xl flex-col gap-6">{children}</div>
      <AiHelperPanel role={role} />
    </AppShell>
  );
}

export function SetupNeededCard() {
  return (
    <Card title="Story plans need one setup step">
      <p className="text-muted">
        Story plans are not set up in this database yet. The owner needs to run migration
        0009 in the test Supabase project, then refresh this page. Your books, characters,
        personas and projects still work.
      </p>
    </Card>
  );
}

export function LoadFailedCard({ what }: { what: string }) {
  return (
    <Card title={`We could not load ${what}`}>
      <p className="text-muted">
        Something went wrong while loading. Please refresh the page. If it keeps happening,
        contact the owner through Help.
      </p>
    </Card>
  );
}
