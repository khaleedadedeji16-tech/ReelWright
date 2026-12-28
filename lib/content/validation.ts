// Pure validation/helpers for content pages. No server/database imports,
// so Node's test runner can import this file directly.

export type ContentRole = "author" | "creator" | "fanvue";
export type StoryGoal = "book_sales" | "followers" | "paid_fans";

export const STORY_GOALS: Record<ContentRole, StoryGoal> = {
  author: "book_sales",
  creator: "followers",
  fanvue: "paid_fans",
};

export function isContentRole(value: unknown): value is ContentRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function optionalText(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

export function validateText(
  value: string,
  label: string,
  options: { required?: boolean; max: number },
): string | undefined {
  if (options.required && !value) return `${label} is needed.`;
  if (value.length > options.max) return `${label} must be ${options.max} characters or fewer.`;
  return undefined;
}

export function validateDestinationUrl(
  value: string,
  options: { required?: boolean } = {},
): string | undefined {
  if (!value) return options.required ? "Add the link people should visit." : undefined;
  if (value.length > 500 || /\s/.test(value)) return "Use one web link with no spaces.";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return "The link must start with https:// or http://.";
    }
    if (!url.hostname.includes(".")) return "Use a full web link, for example https://example.com/book.";
  } catch {
    return "Use a full web link, for example https://example.com/book.";
  }
  return undefined;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function parsePlannedDays(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const days = Number(value);
  return days >= 1 && days <= 30 ? days : null;
}

export function parseDateOnly(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value;
}

export function addDays(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function storyEndsOn(startsOn: string, plannedDays: number): string {
  return addDays(startsOn, plannedDays - 1);
}

export function parseHashtags(value: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value.split(/[\s,]+/)) {
    const tag = raw.trim().replace(/^#+/, "").toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag.slice(0, 50));
    if (tags.length >= 20) break;
  }
  return tags;
}

export function formatHashtags(tags: string[] | null | undefined): string {
  return (tags ?? []).map((tag) => `#${tag.replace(/^#+/, "")}`).join(" ");
}

export type StoryDaySeed = {
  day_number: number;
  scheduled_for: string;
  title: string;
  scene_prompt: string;
  caption: string;
  hashtags: string[];
};

export function buildStoryDaySeeds(plannedDays: number, startsOn: string): StoryDaySeed[] {
  return Array.from({ length: plannedDays }, (_, index) => ({
    day_number: index + 1,
    scheduled_for: addDays(startsOn, index),
    title: `Day ${index + 1}`,
    scene_prompt: "",
    caption: "",
    hashtags: [],
  }));
}

export function isMissingStoryTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    ((message.includes("story_plans") || message.includes("story_days")) &&
      (message.includes("does not exist") ||
        message.includes("not find") ||
        message.includes("schema cache")))
  );
}

export function oneOf<T extends string>(value: string, allowed: readonly T[]): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}
