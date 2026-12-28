// Pure validation and plain-language helpers for the admin control room.
// No server/database imports, so Node's test runner can import this file
// directly. The status lists mirror the database enums in
// lib/database.types.ts; keep them in step if a migration changes an enum.

export const SAFETY_REPORT_STATUSES = [
  "open",
  "reviewing",
  "allowed",
  "blocked",
  "warned",
  "closed",
] as const;
export type SafetyReportStatus = (typeof SAFETY_REPORT_STATUSES)[number];

export const SAFETY_DECISIONS = [
  "allow",
  "block",
  "warn",
  "close_account",
  "no_action",
] as const;
export type SafetyDecision = (typeof SAFETY_DECISIONS)[number];

export const HELP_TICKET_STATUSES = [
  "open",
  "waiting_user",
  "waiting_admin",
  "resolved",
  "closed",
] as const;
export type HelpTicketStatus = (typeof HELP_TICKET_STATUSES)[number];

export const HELP_PRIORITIES = ["low", "normal", "high"] as const;
export type HelpPriority = (typeof HELP_PRIORITIES)[number];

export const IDEA_STATUSES = [
  "open",
  "planned",
  "building",
  "done",
  "declined",
] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const JOB_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function parseSafetyReportStatus(value: unknown): SafetyReportStatus | null {
  return oneOf(value, SAFETY_REPORT_STATUSES);
}

export function parseSafetyDecision(value: unknown): SafetyDecision | null {
  // An empty choice means "no decision yet", which is a real state.
  if (value === "" || value === null || value === undefined) return null;
  return oneOf(value, SAFETY_DECISIONS);
}

export function isSafetyDecisionValue(value: unknown): boolean {
  return value === "" || oneOf(value, SAFETY_DECISIONS) !== null;
}

export function parseHelpTicketStatus(value: unknown): HelpTicketStatus | null {
  return oneOf(value, HELP_TICKET_STATUSES);
}

export function parseHelpPriority(value: unknown): HelpPriority | null {
  return oneOf(value, HELP_PRIORITIES);
}

export function parseIdeaStatus(value: unknown): IdeaStatus | null {
  return oneOf(value, IDEA_STATUSES);
}

/** "waiting_user" -> "Waiting user". Fallback for codes with no plain label. */
export function humanizeCode(value: string | null | undefined): string {
  if (!value) return "Not set";
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const PLAIN_ERROR_LABELS: Record<string, string> = {
  runpod_unauthorized:
    "RunPod said no. The user's RunPod key is wrong or no longer works.",
  runpod_endpoint_not_found:
    "RunPod could not find that endpoint. The endpoint ID may be wrong or deleted.",
  runpod_health_failed: "RunPod answered, but the endpoint is not healthy.",
  runpod_timeout: "RunPod took too long to answer.",
  runpod_unreachable: "ReelWright could not reach RunPod.",
  helper_failed: "The PC Helper could not finish this job.",
  helper_offline: "The user's PC Helper was offline.",
  helper_unauthorized: "The PC Helper is not paired any more.",
  helper_unavailable: "ReelWright could not check the PC Helper.",
  job_not_leased: "The job was not leased to that PC, or it already finished.",
  cancelled_by_admin: "Cancelled by the admin.",
  cancelled_by_user: "Cancelled by the user.",
  timeout: "The job took too long and was stopped.",
  timed_out: "The job took too long and was stopped.",
  out_of_memory: "The graphics card ran out of memory.",
  model_missing: "A model file the recipe needs is missing on that machine.",
  recipe_missing: "The recipe for this job could not be found.",
  no_power: "No ready power was connected for this job.",
  pairing_code_invalid: "That pairing code was wrong, used, or expired.",
};

/**
 * A plain-English label for a stored error code. Unknown codes are shown
 * humanised rather than hidden, so a new code is still readable.
 */
export function plainErrorLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return PLAIN_ERROR_LABELS[code] ?? humanizeCode(code);
}

const SAFETY_REASON_LABELS: Record<string, string> = {
  adult_content: "Adult content",
  underage: "Possible underage person",
  non_consensual: "Possible non-consensual content",
  impersonation: "Possible impersonation",
  copyright: "Possible copyright problem",
  spam: "Spam",
  harassment: "Harassment",
  other: "Other",
};

/** A plain-English label for a safety report reason code. */
export function plainSafetyReasonLabel(code: string | null | undefined): string {
  if (!code) return "No reason given";
  return SAFETY_REASON_LABELS[code] ?? humanizeCode(code);
}

export function helpKindLabel(kind: string | null | undefined): string {
  switch (kind) {
    case "help":
      return "Help";
    case "money":
      return "Money";
    case "other":
      return "Other";
    default:
      return humanizeCode(kind);
  }
}

/**
 * Mask an identifier for display: first 4 and last 2 characters only.
 * Short values are hidden completely. Never returns the full value.
 */
export function maskId(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  if (text.length <= 8) return "••••";
  return `${text.slice(0, 4)}…${text.slice(-2)}`;
}

/** Short form of an id for lists, for example the first 8 characters. */
export function shortId(value: string | null | undefined): string {
  if (!value) return "—";
  return value.length > 8 ? value.slice(0, 8) : value;
}

/**
 * True when a database error means the table (or column) is not in this
 * database yet — usually migration 0009 or 0010 has not been run there.
 */
export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return (
    code === "42P01" || // undefined_table
    code === "42703" || // undefined_column
    code === "PGRST204" || // column not in schema cache
    code === "PGRST205" || // table not in schema cache
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    (message.includes("could not find the") && message.includes("column"))
  );
}

/** How a failed admin section load should be presented. */
export type AdminLoadState = "ok" | "setupNeeded" | "failed";

export function classifyLoadError(error: unknown): Exclude<AdminLoadState, "ok"> {
  return isMissingTableError(error) ? "setupNeeded" : "failed";
}

/** Clean a search box value so it is safe inside a PostgREST ilike filter. */
export function cleanSearchText(value: unknown, maxLength = 80): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[%_,()\\"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Validate a free-text admin field. Returns an error message or undefined. */
export function validateAdminText(
  value: string,
  label: string,
  options: { required?: boolean; max: number },
): string | undefined {
  if (options.required && !value.trim()) return `${label} is needed.`;
  if (value.length > options.max) {
    return `${label} must be ${options.max} characters or fewer.`;
  }
  return undefined;
}

/**
 * Check a safety status/decision pair makes sense together.
 * Returns an error message or undefined.
 */
export function validateSafetyDecision(
  status: SafetyReportStatus,
  decision: SafetyDecision | null,
): string | undefined {
  if (status === "open" || status === "reviewing") {
    return decision
      ? "Leave the decision empty while the report is still open or being reviewed."
      : undefined;
  }
  if (status === "allowed" && decision !== "allow" && decision !== "no_action") {
    return "An allowed report needs the decision “Allow” or “No action”.";
  }
  if (status === "blocked" && decision !== "block" && decision !== "close_account") {
    return "A blocked report needs the decision “Block” or “Close account”.";
  }
  if (status === "warned" && decision !== "warn") {
    return "A warned report needs the decision “Warn”.";
  }
  return undefined;
}

export function canRetryJob(status: string | null | undefined): boolean {
  return status === "failed" || status === "cancelled";
}

export function canCancelJob(status: string | null | undefined): boolean {
  return status === "queued" || status === "running";
}

export type RetryPlan =
  | { allowed: true; attemptCount: number; resetAttempts: boolean }
  | { allowed: false; reason: string };

/**
 * Decide how an admin retry treats the attempt counter.
 *
 * A normal retry keeps the counter, so the usual attempt limit still
 * applies. Only an explicit admin reset puts the counter back to 0, which
 * is the way to retry a job that already used up its attempts.
 */
export function planJobRetry(
  job: { status: string; attemptCount: number; maxAttempts: number },
  resetAttempts: boolean,
): RetryPlan {
  if (!canRetryJob(job.status)) {
    return {
      allowed: false,
      reason: "Only a failed or cancelled job can be retried.",
    };
  }
  if (resetAttempts) {
    return { allowed: true, attemptCount: 0, resetAttempts: true };
  }
  if (job.attemptCount >= job.maxAttempts) {
    return {
      allowed: false,
      reason:
        "This job has used all its attempts. Tick “Reset attempts” to try it again from the start.",
    };
  }
  return { allowed: true, attemptCount: job.attemptCount, resetAttempts: false };
}

const SECRET_KEY_PATTERN =
  /(key|token|secret|password|passwd|authorization|cookie|credential|endpoint|api[_-]?key)/i;

/**
 * Keep only safe audit metadata: short primitive values under keys that do
 * not look like secrets. Anything else is dropped, never stored.
 */
export function safeAuditMetadata(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, string | number | boolean | null> {
  const safe: Record<string, string | number | boolean | null> = {};
  if (!metadata) return safe;
  for (const [key, value] of Object.entries(metadata).slice(0, 20)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (value === null || typeof value === "boolean") {
      safe[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = value;
    } else if (typeof value === "string") {
      safe[key] = value.slice(0, 200);
    }
    // Objects, arrays and anything else are dropped on purpose.
  }
  return safe;
}
