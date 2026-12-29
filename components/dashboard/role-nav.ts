import type { AppShellNavLink } from "./app-shell";

export type DashboardRole = "author" | "creator" | "fanvue";

/** Real navigation for a role area. Demo dashboards keep in-page anchors. */
export function roleNavLinks(role: DashboardRole): AppShellNavLink[] {
  const base = `/${role}`;
  if (role === "author") {
    return [
      { href: base, label: "Home" },
      { href: `${base}/books`, label: "Books" },
      { href: `${base}/characters`, label: "Characters" },
      { href: `${base}/story-plans`, label: "Story plans" },
      { href: `${base}/studio`, label: "Studio" },
      { href: `${base}/posts`, label: "Posts" },
      { href: `${base}/results`, label: "Results" },
      { href: `${base}/power`, label: "Connect power" },
      { href: `${base}/plans`, label: "Plans" },
      { href: `${base}/settings`, label: "Settings" },
      { href: `${base}/help`, label: "Help" },
      { href: `${base}/ideas`, label: "Ideas" },
    ];
  }
  if (role === "creator") {
    return [
      { href: base, label: "Home" },
      { href: `${base}/characters`, label: "Characters" },
      { href: `${base}/story-plans`, label: "Series" },
      { href: `${base}/projects`, label: "Projects" },
      { href: `${base}/studio`, label: "Studio" },
      { href: `${base}/posts`, label: "Posts" },
      { href: `${base}/results`, label: "Results" },
      { href: `${base}/power`, label: "Connect power" },
      { href: `${base}/plans`, label: "Plans" },
      { href: `${base}/settings`, label: "Settings" },
      { href: `${base}/help`, label: "Help" },
      { href: `${base}/ideas`, label: "Ideas" },
    ];
  }
  return [
    { href: base, label: "Home" },
    { href: `${base}/personas`, label: "Persona" },
    { href: `${base}/story-plans`, label: "Story plans" },
    { href: `${base}/studio`, label: "Studio" },
    { href: `${base}/posts`, label: "Posts" },
    { href: `${base}/results`, label: "Results" },
    { href: `${base}/power`, label: "Connect power" },
    { href: `${base}/plans`, label: "Plans" },
    { href: `${base}/settings`, label: "Settings" },
    { href: `${base}/help`, label: "Help" },
    { href: `${base}/ideas`, label: "Ideas" },
  ];
}

export function roleLabel(role: DashboardRole): string {
  return role === "author" ? "Author" : role === "creator" ? "Content creator" : "Fanvue creator";
}
