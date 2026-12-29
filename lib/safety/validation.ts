// Pure safety rules for Step 10: account status, the Fanvue adult lock,
// report categories and admin account actions. No server/database imports,
// so Node's test runner can import this file directly. The literal unions
// mirror the enums in lib/database.types.ts / migrations 0001 and 0011.

import {
  validatePlatformsForRole,
  type DestinationKind,
  type EngagementRole,
  type Platform,
} from "../engagement/validation.ts";

export type AccountStatus = "active" | "warned" | "blocked" | "closed";
export type IdCheckStatus = "not_started" | "pending" | "passed" | "failed";
export type PersonaApprovalStatus = "pending" | "approved" | "rejected";

export const ACCOUNT_STATUSES: readonly AccountStatus[] = [
  "active",
  "warned",
  "blocked",
  "closed",
];
export const ID_CHECK_STATUSES: readonly IdCheckStatus[] = [
  "not_started",
  "pending",
  "passed",
  "failed",
];

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function parseAccountStatus(value: unknown): AccountStatus | null {
  return oneOf(value, ACCOUNT_STATUSES);
}

export function parseIdCheckStatus(value: unknown): IdCheckStatus | null {
  return oneOf(value, ID_CHECK_STATUSES);
}

export function parsePersonaApproval(
  value: unknown,
): PersonaApprovalStatus | null {
  return oneOf(value, ["pending", "approved", "rejected"] as const);
}

// ------------------------------------------------------------ account use

export const ACCOUNT_BLOCKED_MESSAGE =
  "This account is blocked, so making and posting are paused. You can still open Settings and Help to contact the owner.";
export const ACCOUNT_CLOSED_MESSAGE =
  "This account is closed, so making and posting are paused. You can still open Settings and Help to contact the owner.";

/**
 * Can this account use the platform (make videos, plan posts, edit
 * stories)? Warned accounts still can. Blocked and closed accounts
 * cannot, but they keep Settings and Help so they can appeal. Admins are
 * never locked out by an account status. An unknown status (for example
 * before migration 0011 is run) is treated as active, so a missing
 * column never locks everybody out.
 */
export function accountCanUsePlatform(input: {
  accountStatus: AccountStatus | string | null | undefined;
  isAdmin?: boolean;
}): { ok: true } | { ok: false; message: string } {
  if (input.isAdmin) return { ok: true };
  if (input.accountStatus === "blocked") {
    return { ok: false, message: ACCOUNT_BLOCKED_MESSAGE };
  }
  if (input.accountStatus === "closed") {
    return { ok: false, message: ACCOUNT_CLOSED_MESSAGE };
  }
  return { ok: true };
}

export function accountStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "warned":
      return "Warned";
    case "blocked":
      return "Blocked";
    case "closed":
      return "Closed";
    default:
      return "Active";
  }
}

export function accountStatusTone(
  status: string | null | undefined,
): "neutral" | "info" | "success" | "warning" | "danger" {
  switch (status) {
    case "warned":
      return "warning";
    case "blocked":
    case "closed":
      return "danger";
    default:
      return "success";
  }
}

export function idCheckLabel(status: string | null | undefined): string {
  switch (status) {
    case "pending":
      return "Age check waiting";
    case "passed":
      return "Age check passed";
    case "failed":
      return "Age check did not pass";
    default:
      return "Age check not started";
  }
}

export function personaApprovalLabel(
  status: string | null | undefined,
): string {
  switch (status) {
    case "approved":
      return "Persona approved";
    case "rejected":
      return "Persona not approved";
    default:
      return "Persona waiting for approval";
  }
}

// ---------------------------------------------------------- Fanvue lock

export type FanvueLockInput = {
  /** The 18+ self-declaration from onboarding. Not an ID check. */
  ageConfirmed: boolean | null | undefined;
  idCheckStatus: IdCheckStatus | string | null | undefined;
  personaApprovalStatus: PersonaApprovalStatus | string | null | undefined;
};

export type FanvueLockResult =
  | { ok: true; missing: [] }
  | { ok: false; missing: string[]; message: string };

/**
 * The Fanvue adult lock. All three must pass before any Fanvue-only
 * making or posting: the 18+ declaration, a passed age/ID check (only
 * the status is stored, never documents), and an approved persona.
 * Public promo planning does not need this lock; see
 * fanvuePostNeedsAdultLock.
 */
export function checkFanvueAdultLock(input: FanvueLockInput): FanvueLockResult {
  const missing: string[] = [];
  if (!input.ageConfirmed) missing.push("confirm you are 18 or older");
  if (input.idCheckStatus !== "passed") missing.push("pass the age check");
  if (input.personaApprovalStatus !== "approved") {
    missing.push("get your persona approved");
  }
  if (missing.length === 0) return { ok: true, missing: [] };
  return {
    ok: false,
    missing,
    message: `Fanvue-only making and posting stay locked until you ${missing.join(
      ", ",
    )}. Public promo planning still works. Nothing was saved.`,
  };
}

/**
 * True when a planned post is Fanvue-only work and so needs the adult
 * lock. Public promo posts (public apps only) never need it.
 */
export function fanvuePostNeedsAdultLock(
  role: EngagementRole,
  platforms: readonly Platform[],
  destinationKind?: DestinationKind,
): boolean {
  if (role !== "fanvue") return false;
  return destinationKind === "fanvue_only" || platforms.includes("fanvue");
}

/**
 * The promo/Fanvue-only separation guard, reused from engagement
 * validation so there is one rule in one place. Returns a plain error
 * message, or undefined when the targets are fine.
 */
export function validateFanvueTargets(
  role: EngagementRole,
  platforms: readonly Platform[],
  destinationKind?: DestinationKind,
): string | undefined {
  return validatePlatformsForRole(role, platforms, destinationKind);
}

// ------------------------------------------------------------- reports

/** safety_reports.reason_code values a user may pick. */
export const REPORT_CATEGORIES = [
  { code: "adult_content", label: "Adult content in the wrong place" },
  { code: "underage", label: "Possible underage person" },
  { code: "non_consensual", label: "Possible non-consensual content" },
  { code: "impersonation", label: "Possible impersonation" },
  { code: "voice_without_permission", label: "Voice cloned without permission" },
  { code: "copyright", label: "Possible copyright problem" },
  { code: "spam", label: "Spam" },
  { code: "harassment", label: "Harassment" },
  { code: "other", label: "Something else" },
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number]["code"];

export const REPORT_DETAILS_MAX = 5000;

export function parseReportCategory(value: unknown): ReportCategory | null {
  return oneOf(
    value,
    REPORT_CATEGORIES.map((category) => category.code),
  );
}

export function validateReportDetails(value: string): string | undefined {
  const text = value.trim();
  if (!text) return "Tell the owner what is wrong, in your own words.";
  if (text.length > REPORT_DETAILS_MAX) {
    return `Use ${REPORT_DETAILS_MAX} characters or fewer.`;
  }
  return undefined;
}

// ------------------------------------------------------- admin actions

export type AccountAdminAction = "warn" | "block" | "close" | "reactivate";

export const ACCOUNT_ADMIN_ACTIONS: readonly AccountAdminAction[] = [
  "warn",
  "block",
  "close",
  "reactivate",
];

export function parseAccountAdminAction(
  value: unknown,
): AccountAdminAction | null {
  return oneOf(value, ACCOUNT_ADMIN_ACTIONS);
}

export type AccountActionPlan =
  | {
      ok: true;
      nextStatus: AccountStatus;
      /** Add 1 to warning_count (warn only). */
      countWarning: boolean;
      /** Clear blocked/closed reason and times (reactivate only). */
      clearBlockFields: boolean;
    }
  | { ok: false; error: string };

/**
 * Decide an admin warn/block/close/reactivate. Admin accounts can never
 * be warned, blocked or closed here, so the owner cannot lock the admin
 * room out. Warning a blocked/closed account makes no sense; reactivate
 * it first.
 */
export function planAccountAction(input: {
  currentStatus: AccountStatus | string | null | undefined;
  action: AccountAdminAction;
  targetIsAdmin: boolean;
}): AccountActionPlan {
  if (input.targetIsAdmin && input.action !== "reactivate") {
    return {
      ok: false,
      error: "Admin accounts cannot be warned, blocked or closed here.",
    };
  }
  const current = parseAccountStatus(input.currentStatus) ?? "active";
  switch (input.action) {
    case "warn":
      if (current === "blocked" || current === "closed") {
        return {
          ok: false,
          error: "This account is already blocked or closed. Reactivate it before warning.",
        };
      }
      return {
        ok: true,
        nextStatus: "warned",
        countWarning: true,
        clearBlockFields: false,
      };
    case "block":
      if (current === "closed") {
        return { ok: false, error: "This account is already closed." };
      }
      if (current === "blocked") {
        return { ok: false, error: "This account is already blocked." };
      }
      return {
        ok: true,
        nextStatus: "blocked",
        countWarning: false,
        clearBlockFields: false,
      };
    case "close":
      if (current === "closed") {
        return { ok: false, error: "This account is already closed." };
      }
      return {
        ok: true,
        nextStatus: "closed",
        countWarning: false,
        clearBlockFields: false,
      };
    case "reactivate":
      if (current === "active") {
        return { ok: false, error: "This account is already active." };
      }
      return {
        ok: true,
        nextStatus: "active",
        countWarning: false,
        clearBlockFields: true,
      };
  }
}

export const ACCOUNT_REASON_MAX = 1000;

export function validateAccountReason(
  value: string,
  action: AccountAdminAction,
): string | undefined {
  const text = value.trim();
  if ((action === "block" || action === "close") && !text) {
    return "Write a short plain reason. The user can see it in Settings.";
  }
  if (text.length > ACCOUNT_REASON_MAX) {
    return `Use ${ACCOUNT_REASON_MAX} characters or fewer.`;
  }
  return undefined;
}

/** True when a database error means migration 0011 columns are missing. */
export function isMissingAccountSafetyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message =
    "message" in error ? String(error.message).toLowerCase() : "";
  if (code === "42703" || code === "PGRST204") return true;
  return (
    (message.includes("account_status") ||
      message.includes("warning_count") ||
      message.includes("blocked_reason") ||
      message.includes("delete_requested_at") ||
      message.includes("story_plan_id") ||
      message.includes("job_id") ||
      message.includes("voice_id") ||
      message.includes("voices")) &&
    (message.includes("does not exist") ||
      message.includes("schema cache") ||
      message.includes("could not find"))
  );
}
