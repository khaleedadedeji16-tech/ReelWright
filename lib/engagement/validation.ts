// Pure helpers for tracked links, results and manual post planning.
// No server/database imports, so Node's test runner can import this file
// directly. Relative imports keep the .ts extension for that reason.

import {
  formatHashtags,
  parseHashtags,
  type ContentRole,
} from "../content/validation.ts";

export type EngagementRole = ContentRole;

export function isEngagementRole(value: unknown): value is EngagementRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export type Platform =
  | "instagram"
  | "tiktok"
  | "youtube"
  | "facebook"
  | "x"
  | "fanvue"
  | "linkedin"
  | "reddit";

export const PLATFORMS: readonly Platform[] = [
  "instagram",
  "tiktok",
  "youtube",
  "facebook",
  "x",
  "linkedin",
  "reddit",
  "fanvue",
];

/** Public apps. Fanvue is deliberately not in this list. */
export const PUBLIC_PLATFORMS: readonly Platform[] = PLATFORMS.filter(
  (platform) => platform !== "fanvue",
);

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  facebook: "Facebook",
  x: "X",
  fanvue: "Fanvue",
  linkedin: "LinkedIn",
  reddit: "Reddit",
};

export function isPlatform(value: unknown): value is Platform {
  return typeof value === "string" && (PLATFORMS as readonly string[]).includes(value);
}

export function platformLabel(value: string): string {
  return isPlatform(value) ? PLATFORM_LABELS[value] : value;
}

export type ParsePlatformsResult =
  | { ok: true; platforms: Platform[] }
  | { ok: false; platforms: Platform[]; error: string };

/** Reads platform checkbox values, drops duplicates and keeps list order. */
export function parsePlatforms(values: Iterable<unknown>): ParsePlatformsResult {
  const chosen = new Set<Platform>();
  for (const value of values) {
    if (typeof value !== "string" || !value.trim()) continue;
    const platform = value.trim().toLowerCase();
    if (!isPlatform(platform)) {
      return {
        ok: false,
        platforms: [],
        error: "Choose only the apps listed on the form.",
      };
    }
    chosen.add(platform);
  }
  const platforms = PLATFORMS.filter((platform) => chosen.has(platform));
  if (platforms.length === 0) {
    return { ok: false, platforms, error: "Choose at least one app for this post." };
  }
  return { ok: true, platforms };
}

export type DestinationKind = "promo" | "fanvue_only" | "standard";

export const DESTINATION_KIND_LABELS: Record<DestinationKind, string> = {
  promo: "Public promo",
  fanvue_only: "Fanvue only",
  standard: "Post",
};

export function isDestinationKind(value: unknown): value is DestinationKind {
  return value === "promo" || value === "fanvue_only" || value === "standard";
}

/**
 * The Fanvue separation guard. This is a safety rule, not bookkeeping:
 * a public promo post must never carry a Fanvue target, a Fanvue-only
 * post must carry nothing else, and author/creator posts never target
 * Fanvue at all.
 */
export function validatePlatformsForRole(
  role: EngagementRole,
  platforms: readonly Platform[],
  destinationKind?: DestinationKind | null,
): string | undefined {
  if (platforms.length === 0) return "Choose at least one app for this post.";

  if (role !== "fanvue") {
    if (platforms.includes("fanvue")) {
      return "Fanvue is only for Fanvue creators. Choose a public app instead.";
    }
    return undefined;
  }

  if (!destinationKind || destinationKind === "standard") {
    return "Choose whether this is a public promo post or a Fanvue-only post.";
  }
  if (destinationKind === "promo" && platforms.includes("fanvue")) {
    return "Public promo posts cannot include Fanvue. Keep promo and Fanvue-only posts in separate boxes.";
  }
  if (
    destinationKind === "fanvue_only" &&
    (platforms.length !== 1 || platforms[0] !== "fanvue")
  ) {
    return "A Fanvue-only post can only go to Fanvue. Remove the public apps, or make it a public promo post instead.";
  }
  return undefined;
}

/** Which box a set of targets belongs in, for display grouping. */
export function destinationKindForPlatforms(
  role: EngagementRole,
  platforms: readonly string[],
): DestinationKind | "mixed" {
  const hasFanvue = platforms.includes("fanvue");
  const hasPublic = platforms.some((platform) => platform !== "fanvue");
  if (hasFanvue && hasPublic) return "mixed";
  if (role === "fanvue") return hasFanvue ? "fanvue_only" : "promo";
  return "standard";
}

// ------------------------------------------------------------- captions

export function validateCaption(value: string): string | undefined {
  if (!value.trim()) return "Write the caption for this post.";
  if (value.length > 2000) return "The caption must be 2000 characters or fewer.";
  return undefined;
}

export type CaptionTextInput = {
  caption: string;
  hashtags?: readonly string[] | string;
  trackedUrl?: string | null;
};

function hashtagList(hashtags: CaptionTextInput["hashtags"]): string[] {
  if (!hashtags) return [];
  return typeof hashtags === "string" ? parseHashtags(hashtags) : [...hashtags];
}

/** The words to paste under the post: caption, hashtags, tracked link. */
export function buildCaptionText(input: CaptionTextInput): string {
  const parts: string[] = [];
  const caption = input.caption.trim();
  if (caption) parts.push(caption);
  const tags = formatHashtags(hashtagList(input.hashtags));
  if (tags && !caption.includes(tags)) parts.push(tags);
  const trackedUrl = input.trackedUrl?.trim();
  if (trackedUrl && !caption.includes(trackedUrl)) parts.push(trackedUrl);
  return parts.join("\n\n");
}

export type CaptionPackInput = CaptionTextInput & {
  title?: string | null;
  platforms?: readonly string[];
  scheduledLabel?: string | null;
  destinationKind?: DestinationKind | "mixed" | null;
  storyLabel?: string | null;
};

/**
 * A plain-text backup pack for one post. ReelWright does not post
 * directly yet, so this is what the user copies or downloads, posts by
 * hand, and keeps if anything goes wrong.
 */
export function buildCaptionPack(input: CaptionPackInput): string {
  const lines: string[] = ["ReelWright post pack", "====================", ""];
  if (input.title?.trim()) lines.push(`Post: ${input.title.trim()}`);
  if (input.storyLabel?.trim()) lines.push(`Story: ${input.storyLabel.trim()}`);
  if (input.destinationKind) {
    lines.push(
      `Box: ${
        input.destinationKind === "mixed"
          ? "Mixed targets — check before posting"
          : DESTINATION_KIND_LABELS[input.destinationKind]
      }`,
    );
  }
  if (input.platforms && input.platforms.length > 0) {
    lines.push(`Apps: ${input.platforms.map(platformLabel).join(", ")}`);
  }
  if (input.scheduledLabel?.trim()) lines.push(`Planned time: ${input.scheduledLabel.trim()}`);
  lines.push("", "Caption to paste:", "-----------------");
  lines.push(buildCaptionText(input) || "(no caption written yet)");
  if (input.trackedUrl?.trim()) {
    lines.push("", `Tracked link: ${input.trackedUrl.trim()}`);
  }
  lines.push(
    "",
    "ReelWright does not post directly yet. Post this by hand in each app,",
    "then come back to ReelWright and mark each app as posted with its live link.",
  );
  return lines.join("\n");
}

export function captionPackFilename(title: string | null | undefined): string {
  const slug = (title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "reelwright-post"}-caption-pack.txt`;
}

// ------------------------------------------------------- scheduled time

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 100 || /\s/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function canonicalTimeZone(value: string): string | null {
  if (!isValidTimeZone(value)) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: value }).resolvedOptions()
      .timeZone;
  } catch {
    return null;
  }
}

type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function wallTimeAsUtcMs(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

function zonedWallTime(instantMs: number, timeZone: string): WallTime {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instantMs));
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    // Some engines report midnight as hour 24 with h23; normalise it.
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

function sameWallTime(a: WallTime, b: WallTime): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/**
 * Converts a wall-clock time in a named zone to a UTC instant using the
 * zone offsets Intl reports around that time. Every candidate is checked
 * by formatting it back in the zone, so clock-change gaps (a time that
 * never happens) and repeated hours (a time that happens twice) are
 * reported instead of silently landing an hour out.
 */
function zonedWallTimeToUtc(
  wall: WallTime,
  timeZone: string,
): { ok: true; utcMs: number } | { ok: false; reason: "gap" | "repeated" } {
  const wallMs = wallTimeAsUtcMs(wall);
  const offsets = new Set<number>();
  for (const probe of [wallMs - 36 * 3_600_000, wallMs, wallMs + 36 * 3_600_000]) {
    offsets.add(wallTimeAsUtcMs(zonedWallTime(probe, timeZone)) - probe);
  }
  const candidates = [...offsets]
    .map((offset) => wallMs - offset)
    .filter((candidate, index, all) => all.indexOf(candidate) === index)
    .filter((candidate) => sameWallTime(zonedWallTime(candidate, timeZone), wall))
    .sort((a, b) => a - b);

  if (candidates.length === 1) return { ok: true, utcMs: candidates[0] };
  if (candidates.length > 1) return { ok: false, reason: "repeated" };
  return { ok: false, reason: "gap" };
}

export type ScheduledDateTimeResult =
  | { ok: true; iso: string | null; timeZone: string }
  | { ok: false; error: string; field: "scheduledAt" | "timeZone" };

/**
 * Parses a `datetime-local` value plus an IANA time-zone name into the
 * ISO instant to store. An empty value means "no planned time" (draft).
 */
export function parseScheduledDateTime(
  value: string,
  timeZone: string,
): ScheduledDateTimeResult {
  const zone = canonicalTimeZone(timeZone.trim() || "UTC");
  if (!zone) {
    return {
      ok: false,
      field: "timeZone",
      error: "Use a time zone name like Europe/London or America/New_York.",
    };
  }

  const text = value.trim();
  if (!text) return { ok: true, iso: null, timeZone: zone };

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) {
    return {
      ok: false,
      field: "scheduledAt",
      error: "Choose a date and time, or leave the planned time empty for a draft.",
    };
  }
  const wall: WallTime = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] ?? "0"),
  };
  const roundTrip = new Date(wallTimeAsUtcMs(wall));
  const isReal =
    wall.year >= 2020 &&
    wall.year <= 2100 &&
    roundTrip.getUTCFullYear() === wall.year &&
    roundTrip.getUTCMonth() === wall.month - 1 &&
    roundTrip.getUTCDate() === wall.day &&
    roundTrip.getUTCHours() === wall.hour &&
    roundTrip.getUTCMinutes() === wall.minute &&
    roundTrip.getUTCSeconds() === wall.second;
  if (!isReal) {
    return { ok: false, field: "scheduledAt", error: "That date and time is not real. Check it and try again." };
  }

  const converted = zonedWallTimeToUtc(wall, zone);
  if (!converted.ok) {
    return {
      ok: false,
      field: "scheduledAt",
      error:
        converted.reason === "gap"
          ? "That time never happens in this time zone because the clocks change. Choose a time an hour earlier or later."
          : "That time happens twice in this time zone because the clocks change. Choose a time an hour earlier or later so the plan is exact.",
    };
  }
  return { ok: true, iso: new Date(converted.utcMs).toISOString(), timeZone: zone };
}

// ---------------------------------------------------- manual conversions

export type ManualConversionResult =
  | { ok: true; count: number; value: number | null; currency: string | null }
  | { ok: false; error: string; field: "count" | "value" | "currency" };

/**
 * A conversion the user counted by hand (for example sales or new paid
 * fans). Value, when given, is the value of ONE conversion; the action
 * stores one row per conversion so the counter trigger stays truthful.
 */
export function parseManualConversion(input: {
  count: string;
  value?: string;
  currency?: string;
}): ManualConversionResult {
  const countText = input.count.trim();
  if (!/^\d+$/.test(countText)) {
    return { ok: false, field: "count", error: "Use a whole number of conversions, from 1 to 1000." };
  }
  const count = Number(countText);
  if (count < 1 || count > 1000) {
    return { ok: false, field: "count", error: "Use a whole number of conversions, from 1 to 1000." };
  }

  const valueText = (input.value ?? "").trim();
  const currencyText = (input.currency ?? "").trim().toUpperCase();
  if (!valueText && !currencyText) return { ok: true, count, value: null, currency: null };
  if (!valueText || !currencyText) {
    return {
      ok: false,
      field: valueText ? "currency" : "value",
      error: "Give both the value of one conversion and its currency, or leave both empty.",
    };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(valueText)) {
    return { ok: false, field: "value", error: "Use a value like 9.99, with no currency sign." };
  }
  const value = Number(valueText);
  if (!(value > 0) || value > 1_000_000) {
    return { ok: false, field: "value", error: "Use a value above 0 and no more than 1000000." };
  }
  if (!/^[A-Z]{3}$/.test(currencyText)) {
    return { ok: false, field: "currency", error: "Use a 3-letter currency like GBP, USD or EUR." };
  }
  return { ok: true, count, value: Math.round(value * 100) / 100, currency: currencyText };
}

export function conversionLabel(role: EngagementRole): string {
  if (role === "author") return "sales";
  if (role === "fanvue") return "new paid fans";
  return "conversions";
}

// --------------------------------------------------------- tracked links

/** Matches the database check on tracked_links.code. */
export function isValidTrackedCode(value: string): boolean {
  return /^[A-Za-z0-9_-]{6,64}$/.test(value);
}

export type SafeDestinationOptions = {
  /** Stored destinations must be a full public host name. Default true. */
  requireFullHost?: boolean;
  /** Only for local development helpers; never for stored destinations. */
  allowLocalhost?: boolean;
  maxLength?: number;
};

function isIpHostname(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":");
}

function isFullHostName(hostname: string): boolean {
  if (!hostname.includes(".") || isIpHostname(hostname)) return false;
  const labels = hostname.split(".");
  if (labels.some((label) => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label))) {
    return false;
  }
  const top = labels[labels.length - 1];
  if (!/^[a-z]{2,}$/.test(top) && !top.startsWith("xn--")) return false;
  return !["local", "internal", "localhost", "invalid", "test"].includes(top);
}

/**
 * A destination ReelWright may send people to: http/https only, no
 * sign-in details in the link, and (for stored destinations) a full
 * public host name — never localhost, an IP address, or a bare word.
 */
export function parseSafeDestinationUrl(
  value: string,
  options: SafeDestinationOptions = {},
): URL | null {
  const text = value.trim();
  const maxLength = options.maxLength ?? 2048;
  if (!text || text.length > maxLength || /[\s\u0000-\u001f\u007f]/.test(text)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) return null;
  if (hostname === "localhost") {
    // Only when a caller explicitly opts out of the full-host rule too.
    return options.allowLocalhost && options.requireFullHost === false ? url : null;
  }
  if ((options.requireFullHost ?? true) && !isFullHostName(hostname)) return null;
  return url;
}

export function validateSafeDestinationUrl(
  value: string,
  options: SafeDestinationOptions & { required?: boolean } = {},
): string | undefined {
  if (!value.trim()) {
    return options.required ? "Add the link people should visit." : undefined;
  }
  if (!parseSafeDestinationUrl(value, options)) {
    return "Use one full web link like https://example.com/book, with no sign-in details inside it.";
  }
  return undefined;
}

export function destinationHost(value: string | null | undefined): string {
  if (!value) return "";
  try {
    return new URL(value).hostname;
  } catch {
    return value;
  }
}

// ------------------------------------------------------------ click data

/**
 * Only the referring host is ever stored — never the full referring
 * address, and never an IP address or localhost.
 */
export function extractReferrerHost(value: string | null | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname || hostname === "localhost" || isIpHostname(hostname)) return null;
  if (hostname.length > 255 || !isFullHostName(hostname)) return null;
  return hostname;
}

const BOT_PATTERNS =
  /bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptime|preview|facebookexternalhit|whatsapp|telegram|discordbot|slackbot|twitterbot|linkedinbot|pinterest|embedly|quora link preview|vkshare|w3c_validator|curl\/|wget\/|python-requests|python-urllib|go-http-client|okhttp|axios\/|node-fetch|scrapy|semrush|ahrefs|mj12bot|dotbot|bingpreview|google-read-aloud|feedfetcher/i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent?.trim()) return true;
  return BOT_PATTERNS.test(userAgent);
}

/** A coarse browser family only — never the full user-agent string. */
export function coarseUserAgentFamily(
  userAgent: string | null | undefined,
): string | null {
  if (!userAgent?.trim()) return null;
  const ua = userAgent;
  if (isBotUserAgent(ua)) return "Bot / preview";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser\//.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS\//.test(ua)) return "Firefox";
  if (/CriOS\/|Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other browser";
}

export function normalizeCountryCode(
  value: string | null | undefined,
): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

// --------------------------------------------------------------- results

export type ResultsLinkInput = {
  id: string;
  clickCount: number;
  conversionCount: number;
  status?: string | null;
};

export type ResultsSummary<T extends ResultsLinkInput> = {
  clicks: number;
  conversions: number;
  /** Conversions per 100 clicks, or null when there are no clicks yet. */
  conversionRate: number | null;
  activeLinks: number;
  disabledLinks: number;
  best: T | null;
};

export function findBestTrackedLink<T extends ResultsLinkInput>(
  links: readonly T[],
): T | null {
  let best: T | null = null;
  for (const link of links) {
    if (link.clickCount <= 0 && link.conversionCount <= 0) continue;
    if (
      !best ||
      link.conversionCount > best.conversionCount ||
      (link.conversionCount === best.conversionCount &&
        link.clickCount > best.clickCount)
    ) {
      best = link;
    }
  }
  return best;
}

export function summarizeResults<T extends ResultsLinkInput>(
  links: readonly T[],
): ResultsSummary<T> {
  let clicks = 0;
  let conversions = 0;
  let activeLinks = 0;
  let disabledLinks = 0;
  for (const link of links) {
    clicks += Math.max(0, link.clickCount || 0);
    conversions += Math.max(0, link.conversionCount || 0);
    if (link.status === "disabled") disabledLinks += 1;
    else activeLinks += 1;
  }
  return {
    clicks,
    conversions,
    conversionRate: clicks > 0 ? (conversions / clicks) * 100 : null,
    activeLinks,
    disabledLinks,
    best: findBestTrackedLink(links),
  };
}

export function formatConversionRate(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return "—";
  return `${rate >= 10 ? rate.toFixed(0) : rate.toFixed(1)}%`;
}

// ---------------------------------------------------------------- status

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";
export type PlainStatus = { label: string; detail: string; tone: StatusTone };

export function plainPostStatus(status: string | null | undefined): PlainStatus {
  switch (status) {
    case "draft":
      return { label: "Draft", detail: "Planned here. Not posted yet.", tone: "neutral" };
    case "scheduled":
      return {
        label: "Planned",
        detail: "Has a planned time. ReelWright does not post directly yet, so post it by hand at that time.",
        tone: "info",
      };
    case "posting":
      return { label: "Posting", detail: "Posting is in progress.", tone: "info" };
    case "posted":
      return { label: "Posted", detail: "Every app is marked posted.", tone: "success" };
    case "failed":
      return { label: "Needs attention", detail: "Something failed. Check each app below.", tone: "warning" };
    default:
      return { label: "Not set", detail: "", tone: "neutral" };
  }
}

export function plainTargetStatus(status: string | null | undefined): PlainStatus {
  switch (status) {
    case "draft":
      return { label: "Draft", detail: "Not posted yet.", tone: "neutral" };
    case "scheduled":
      return { label: "Planned", detail: "Post by hand at the planned time, then mark it posted.", tone: "info" };
    case "posting":
      return { label: "Posting", detail: "Posting is in progress.", tone: "info" };
    case "posted":
      return { label: "Posted", detail: "Marked posted with its live link.", tone: "success" };
    case "failed":
      return { label: "Failed", detail: "This app needs attention.", tone: "warning" };
    case "cancelled":
      return { label: "Cancelled", detail: "This app will not be posted.", tone: "danger" };
    default:
      return { label: "Not set", detail: "", tone: "neutral" };
  }
}

export function plainTrackedLinkStatus(
  status: string | null | undefined,
  expiresAt?: string | null,
  now: Date = new Date(),
): PlainStatus {
  if (status === "disabled") {
    return { label: "Off", detail: "This link no longer sends people anywhere.", tone: "danger" };
  }
  if (expiresAt && new Date(expiresAt).getTime() <= now.getTime()) {
    return { label: "Expired", detail: "This link has run out of time.", tone: "warning" };
  }
  return { label: "Working", detail: "People who tap this link are counted, then sent on.", tone: "success" };
}

export function canMarkTargetPosted(status: string): boolean {
  return status === "draft" || status === "scheduled" || status === "failed";
}

export function canCancelTarget(status: string): boolean {
  return status === "draft" || status === "scheduled" || status === "failed";
}

export type TargetStatusInput = { status: string; scheduledAt?: string | null };

/**
 * The scheduled_posts summary status that matches its targets. The
 * summary has no "cancelled" or "partly posted" value, so a post with
 * some apps posted and the rest cancelled counts as posted, and a post
 * with nothing posted and nothing left to post goes back to draft.
 */
export function derivePostSummaryStatus(
  targets: readonly TargetStatusInput[],
): "draft" | "scheduled" | "posting" | "posted" | "failed" {
  if (targets.length === 0) return "draft";
  if (targets.some((target) => target.status === "posting")) return "posting";
  const posted = targets.filter((target) => target.status === "posted").length;
  const open = targets.filter(
    (target) => target.status !== "posted" && target.status !== "cancelled",
  );
  if (posted > 0 && open.length === 0) return "posted";
  if (open.length > 0 && open.every((target) => target.status === "failed")) {
    // Partly posted with the rest failed: there is no summary value for
    // that, so stay planned only when a planned time exists (the
    // database requires a time for "scheduled"), otherwise draft.
    if (posted === 0) return "failed";
    return targets.some((target) => target.scheduledAt) ? "scheduled" : "draft";
  }
  if (open.some((target) => target.status === "scheduled" || target.scheduledAt)) {
    return "scheduled";
  }
  return "draft";
}

/** True when every target is posted or cancelled and at least one posted. */
export function storyDayIsPosted(targets: readonly TargetStatusInput[]): boolean {
  return (
    targets.length > 0 &&
    targets.some((target) => target.status === "posted") &&
    targets.every(
      (target) => target.status === "posted" || target.status === "cancelled",
    )
  );
}

// ---------------------------------------------------------- setup errors

const ENGAGEMENT_TABLES = [
  "tracked_links",
  "link_clicks",
  "post_targets",
  "story_plans",
  "story_days",
  "scheduled_posts",
];

/**
 * True when migration 0009 (which adds the engagement tables and the
 * story/post link columns) has not been run in this database yet.
 */
export function isMissingEngagementTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  const mentionsTable = ENGAGEMENT_TABLES.some((table) => message.includes(table));
  const mentionsColumn =
    message.includes("story_day_id") ||
    message.includes("tracked_link_id") ||
    message.includes("post_target_id");
  if (code === "42P01" || code === "PGRST205") return mentionsTable || message === "";
  if (code === "42703" || code === "PGRST204") return mentionsTable || mentionsColumn;
  return (
    (mentionsTable || mentionsColumn) &&
    (message.includes("does not exist") ||
      message.includes("not find") ||
      message.includes("schema cache") ||
      message.includes("could not find"))
  );
}
