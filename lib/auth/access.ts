// The .ts extension lets Node's built-in test runner import this file
// directly (see tests/auth-safety.test.mts).
import { DASHBOARD_PATHS, type UserRole } from "./roles.ts";
import type { AccountStatus } from "../safety/validation.ts";

/**
 * The rules for who can open what. This one function is used twice for
 * every protected page: first by proxy.ts before the request reaches the
 * page, then again on the server inside the page's layout.
 * The rules are written out in the "Auth and access" section of CLAUDE.md.
 */

/** What the rules need to know about the visitor. null = not logged in. */
export type AccessViewer = {
  role: UserRole | null;
  isAdmin: boolean;
  /**
   * Admin-set account status (migration 0011). Optional so callers that
   * have not loaded it yet keep working; blocked/closed rules only apply
   * when it is supplied. Admins are never locked out by it.
   */
  accountStatus?: AccountStatus | null;
} | null;

export type AccessDecision =
  | { type: "allow" }
  | { type: "redirect"; to: string }
  | { type: "not-found" };

export const LOGIN_PATH = "/login";
export const ONBOARDING_PATH = "/onboarding";

/** Pages for people who are not logged in yet. */
const GUEST_ONLY_PATHS = ["/login", "/signup", "/forgot-password", "/check-email"];

function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Where a logged-in user belongs: their dashboard, the admin room for an
 * admin who has not picked a role, or onboarding.
 */
export function homePathFor(viewer: NonNullable<AccessViewer>): string {
  if (viewer.role) {
    // Blocked/closed accounts land on Settings, the page they may open.
    if (
      !viewer.isAdmin &&
      (viewer.accountStatus === "blocked" || viewer.accountStatus === "closed")
    ) {
      return `${DASHBOARD_PATHS[viewer.role]}/settings`;
    }
    return DASHBOARD_PATHS[viewer.role];
  }
  return viewer.isAdmin ? "/admin" : ONBOARDING_PATH;
}

/**
 * Pages a blocked or closed account may still open, so the user can see
 * why and appeal: their Settings and Help pages.
 */
function isAppealPath(pathname: string, role: UserRole): boolean {
  const base = DASHBOARD_PATHS[role];
  return isUnder(pathname, `${base}/settings`) || isUnder(pathname, `${base}/help`);
}

function loginRedirect(pathname: string, search: string): AccessDecision {
  const next = encodeURIComponent(pathname + search);
  return { type: "redirect", to: `${LOGIN_PATH}?next=${next}` };
}

/** True when the rules below have something to say about this path. */
export function isAccessControlled(pathname: string): boolean {
  return resolveArea(pathname) !== "public";
}

type Area =
  | "public"
  | "guest-only"
  | "reset-password"
  | "onboarding"
  | "admin"
  | UserRole;

function resolveArea(pathname: string): Area {
  if (GUEST_ONLY_PATHS.some((path) => isUnder(pathname, path))) return "guest-only";
  if (isUnder(pathname, "/reset-password")) return "reset-password";
  if (isUnder(pathname, ONBOARDING_PATH)) return "onboarding";
  if (isUnder(pathname, "/admin")) return "admin";
  for (const role of Object.keys(DASHBOARD_PATHS) as UserRole[]) {
    if (isUnder(pathname, DASHBOARD_PATHS[role])) return role;
  }
  return "public";
}

export function resolveAccess(
  pathname: string,
  viewer: AccessViewer,
  search = "",
): AccessDecision {
  const area = resolveArea(pathname);
  const allow: AccessDecision = { type: "allow" };

  if (area === "public") return allow;

  // Login, sign up, forgot password, check your email.
  if (area === "guest-only") {
    return viewer ? { type: "redirect", to: homePathFor(viewer) } : allow;
  }

  // Everything below needs a logged-in user.
  if (!viewer) return loginRedirect(pathname, search);

  // Choosing a new password: reached from the emailed link, which logs the
  // user in, so it must stay open to logged-in users with or without a role.
  if (area === "reset-password") return allow;

  // Blocked or closed accounts (never admins) may only open Settings and
  // Help, so they can see the reason and appeal. Everything else sends
  // them to Settings. With no role yet they land on onboarding, which
  // shows the account status and a log-out button.
  if (
    !viewer.isAdmin &&
    (viewer.accountStatus === "blocked" || viewer.accountStatus === "closed")
  ) {
    if (!viewer.role) {
      return area === "onboarding"
        ? allow
        : { type: "redirect", to: ONBOARDING_PATH };
    }
    return isAppealPath(pathname, viewer.role)
      ? allow
      : { type: "redirect", to: `${DASHBOARD_PATHS[viewer.role]}/settings` };
  }

  // Logged in with no role: go to onboarding, unless they are an admin.
  // An admin with no role can open the admin room (and any dashboard)
  // without being forced through onboarding first; onboarding itself
  // stays open if they want to pick a role.
  if (!viewer.role) {
    if (viewer.isAdmin) return allow;
    return area === "onboarding"
      ? allow
      : { type: "redirect", to: ONBOARDING_PATH };
  }

  // From here on the user has a role.
  if (area === "onboarding") {
    return { type: "redirect", to: homePathFor(viewer) };
  }

  // The admin area: everyone else gets "not found", so it is not revealed.
  if (area === "admin") {
    return viewer.isAdmin ? allow : { type: "not-found" };
  }

  // A role dashboard: the owner of that role, or an admin.
  if (viewer.isAdmin || viewer.role === area) return allow;
  return { type: "redirect", to: homePathFor(viewer) };
}
