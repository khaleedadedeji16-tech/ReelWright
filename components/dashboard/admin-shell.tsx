import type { ReactNode } from "react";
import { AppShell } from "./app-shell";
import { adminActiveHref, adminNavLinks } from "./admin-nav";
import { LogoutButton } from "./logout-button";

/**
 * The frame for every admin control-room page: AppShell with the shared
 * admin side menu, log out button, and no floating assistant button.
 * Pages still run requireAccess + the isAdmin check themselves.
 */
export function AdminShell({
  activeHref,
  title,
  subtitle,
  actions,
  children,
}: {
  /** The page's own path, for example "/admin/users". */
  activeHref: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell
      siteName="ReelWright"
      roleLabel="Admin"
      navLinks={adminNavLinks(activeHref)}
      activeHref={adminActiveHref(activeHref)}
      title={title}
      subtitle={subtitle}
      actions={actions}
      sidebarAccount={<LogoutButton />}
      assistantLabel={null}
    >
      <div className="flex max-w-6xl flex-col gap-6">{children}</div>
    </AppShell>
  );
}
