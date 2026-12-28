import type { AppShellNavLink } from "./app-shell";

/** One admin side-menu link. `active` is true for the page being shown. */
export type AdminNavLink = AppShellNavLink & { active: boolean };

const ADMIN_NAV: AppShellNavLink[] = [
  { href: "/admin", label: "Admin home" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/jobs", label: "Jobs" },
  { href: "/admin/power", label: "Power" },
  { href: "/admin/safety", label: "Safety" },
  { href: "/admin/help", label: "Help" },
  { href: "/admin/ideas", label: "Ideas" },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/money", label: "Money" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/demo/author", label: "Author demo" },
  { href: "/admin/demo/creator", label: "Creator demo" },
  { href: "/admin/demo/fanvue", label: "Fanvue demo" },
  { href: "/admin/styleguide", label: "Style guide" },
];

/** The admin control-room links, in side-menu order. */
export const ADMIN_NAV_LINKS: readonly AppShellNavLink[] = ADMIN_NAV;

/**
 * The admin side-menu links, with the current page marked.
 * Pass the result as AppShell `navLinks` and the same path as
 * `activeHref` (AppShell does the highlighting), or use AdminShell.
 *
 * A help ticket page (/admin/help/<id>) counts as Help.
 */
export function adminNavLinks(activeHref?: string): AdminNavLink[] {
  return ADMIN_NAV.map((link) => ({
    ...link,
    active:
      activeHref !== undefined &&
      (link.href === activeHref ||
        (link.href === "/admin/help" && activeHref.startsWith("/admin/help/"))),
  }));
}

/** The nav href to highlight for a path (help tickets highlight Help). */
export function adminActiveHref(pathname: string): string {
  if (pathname.startsWith("/admin/help/")) return "/admin/help";
  return pathname;
}
