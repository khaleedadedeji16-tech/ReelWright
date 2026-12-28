// Pure validation/helpers for Help and Ideas. No server/database imports,
// so Node's test runner can import this file directly. The literal unions
// below mirror the enums in lib/database.types.ts / migration 0009.

export type SupportRole = "author" | "creator" | "fanvue";

/** help_tickets.kind. "idea" is NOT a ticket kind: ideas live in `ideas`. */
export type HelpTicketKind = "help" | "money" | "other";
/** The two kinds a user may pick when opening a ticket from Help. */
export type UserTicketKind = "help" | "money";
export type HelpTicketStatus =
  | "open"
  | "waiting_user"
  | "waiting_admin"
  | "resolved"
  | "closed";
/** Statuses a user may set on their own ticket (RLS policy + column grant). */
export type OwnTicketStatus = "open" | "resolved" | "closed";
/** Set by server/admin only; users never send this. */
export type HelpPriority = "low" | "normal" | "high";
export type HelpMessageAuthor = "user" | "admin" | "system";
export type IdeaStatus = "open" | "planned" | "building" | "done" | "declined";
export type PowerSource = "site" | "own_runpod" | "own_pc";

/** The three clear choices on the Help page. "idea" routes to Ideas. */
export type HelpChoice = "help" | "money" | "idea";

export const SUPPORT_ROLES: readonly SupportRole[] = ["author", "creator", "fanvue"];
export const HELP_TICKET_KINDS: readonly HelpTicketKind[] = ["help", "money", "other"];
export const USER_TICKET_KINDS: readonly UserTicketKind[] = ["help", "money"];
export const HELP_TICKET_STATUSES: readonly HelpTicketStatus[] = [
  "open",
  "waiting_user",
  "waiting_admin",
  "resolved",
  "closed",
];
export const OWN_TICKET_STATUSES: readonly OwnTicketStatus[] = ["open", "resolved", "closed"];
export const HELP_PRIORITIES: readonly HelpPriority[] = ["low", "normal", "high"];
export const IDEA_STATUSES: readonly IdeaStatus[] = [
  "open",
  "planned",
  "building",
  "done",
  "declined",
];
export const POWER_SOURCES: readonly PowerSource[] = ["site", "own_runpod", "own_pc"];

export const TICKET_SUBJECT_MAX = 200;
export const TICKET_BODY_MAX = 10000;
export const IDEA_TITLE_MAX = 200;
export const IDEA_BODY_MAX = 10000;
export const PAGE_PATH_MAX = 500;

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function isSupportRole(value: unknown): value is SupportRole {
  return oneOf(value, SUPPORT_ROLES) !== null;
}

export function parseHelpChoice(value: unknown): HelpChoice | null {
  return oneOf(value, ["help", "money", "idea"] as const);
}

export function parseUserTicketKind(value: unknown): UserTicketKind | null {
  return oneOf(value, USER_TICKET_KINDS);
}

export function isHelpTicketKind(value: unknown): value is HelpTicketKind {
  return oneOf(value, HELP_TICKET_KINDS) !== null;
}

export function isHelpTicketStatus(value: unknown): value is HelpTicketStatus {
  return oneOf(value, HELP_TICKET_STATUSES) !== null;
}

export function parseOwnTicketStatus(value: unknown): OwnTicketStatus | null {
  return oneOf(value, OWN_TICKET_STATUSES);
}

export function isHelpPriority(value: unknown): value is HelpPriority {
  return oneOf(value, HELP_PRIORITIES) !== null;
}

export function isIdeaStatus(value: unknown): value is IdeaStatus {
  return oneOf(value, IDEA_STATUSES) !== null;
}

export function parsePowerSource(value: unknown): PowerSource | null {
  return oneOf(value, POWER_SOURCES);
}

/** "true" -> true, "false" -> false, anything else -> null (not supplied). */
export function parseOptionalBoolean(value: unknown): boolean | null {
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;
  return null;
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

/**
 * An optional context id from a form/search param: "" / missing -> null,
 * a real uuid -> itself, anything else -> "invalid" so callers can reject
 * it instead of silently linking the wrong thing.
 */
export function parseOptionalId(value: unknown): string | null | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return "invalid";
  const text = value.trim();
  if (!text) return null;
  return isUuid(text) ? text : "invalid";
}

/**
 * Keep only a safe internal page path for ticket context, for example
 * "/author/power". Anything else returns null: full web links, "//host"
 * tricks, backslashes, encoded slashes, spaces/control characters, and
 * query strings or fragments (they can carry one-time codes, so they are
 * stripped rather than stored).
 */
export function sanitizePagePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > PAGE_PATH_MAX) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (/[\s\\<>"'`\u0000-\u001f\u007f]/.test(raw)) return null;
  // Encoded separators/dots could smuggle a different path past the checks.
  if (/%(2f|5c|00|0a|0d)/i.test(raw)) return null;
  const path = raw.split(/[?#]/, 1)[0];
  if (!path || path === "/") return path === "/" ? "/" : null;
  if (!/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%]+(?:\/[A-Za-z0-9\-._~!$&'()*+,;=:@%]+)*\/?$/.test(path)) {
    return null;
  }
  if (path.split("/").some((segment) => segment === "." || segment === "..")) return null;
  return path.length <= PAGE_PATH_MAX ? path : null;
}

export function validateSupportText(
  value: string,
  label: string,
  options: { required?: boolean; max: number },
): string | undefined {
  const text = value.trim();
  if (options.required && !text) return `${label} is needed.`;
  if (text.length > options.max) {
    return `${label} must be ${options.max} characters or fewer.`;
  }
  return undefined;
}

export function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * True when a database error means the Help/Ideas tables are not in this
 * database yet (migration 0009 not run), so pages can show a plain
 * setup-needed card instead of crashing.
 */
export function isMissingSupportTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  if (code === "42P01" || code === "PGRST205") return true;
  const tables = ["help_tickets", "help_messages", "ideas", "idea_votes"];
  return (
    tables.some((table) => message.includes(table)) &&
    (message.includes("does not exist") ||
      message.includes("not find") ||
      message.includes("schema cache"))
  );
}

// ------------------------------------------------------------ plain labels

export function ticketKindLabel(kind: string): string {
  switch (kind) {
    case "help":
      return "I need help";
    case "money":
      return "Money problem";
    case "other":
      return "Other";
    default:
      return "Help";
  }
}

export function ticketStatusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Open";
    case "waiting_user":
      return "Waiting for you";
    case "waiting_admin":
      return "Waiting for the owner";
    case "resolved":
      return "Sorted";
    case "closed":
      return "Closed";
    default:
      return "Open";
  }
}

export function ticketStatusTone(
  status: string,
): "neutral" | "info" | "success" | "warning" | "danger" {
  switch (status) {
    case "waiting_admin":
      return "info";
    case "waiting_user":
      return "warning";
    case "resolved":
      return "success";
    case "closed":
      return "neutral";
    default:
      return "info";
  }
}

export function helpPriorityLabel(priority: string): string {
  switch (priority) {
    case "high":
      return "High priority";
    case "low":
      return "Low priority";
    default:
      return "Normal priority";
  }
}

export function ideaStatusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Open for votes";
    case "planned":
      return "Planned";
    case "building":
      return "Being built";
    case "done":
      return "Done";
    case "declined":
      return "Not planned";
    default:
      return "Open for votes";
  }
}

export function ideaStatusTone(
  status: string,
): "neutral" | "info" | "success" | "warning" | "danger" {
  switch (status) {
    case "planned":
      return "info";
    case "building":
      return "warning";
    case "done":
      return "success";
    case "declined":
      return "neutral";
    default:
      return "info";
  }
}

export function helpAuthorLabel(authorKind: string): string {
  switch (authorKind) {
    case "admin":
      return "ReelWright owner";
    case "system":
      return "ReelWright";
    default:
      return "You";
  }
}

export function audienceLabel(audience: string | null | undefined): string {
  switch (audience) {
    case "author":
      return "For authors";
    case "creator":
      return "For content creators";
    case "fanvue":
      return "For Fanvue creators";
    default:
      return "For everyone";
  }
}

export function powerSourceLabel(source: string | null | undefined): string | null {
  switch (source) {
    case "own_runpod":
      return "Your RunPod";
    case "own_pc":
      return "Your PC";
    case "site":
      return "ReelWright power";
    default:
      return null;
  }
}
