// Pure parsing for the optional AI helper provider settings. No server or
// secret imports, so Node's test runner can import this file directly.
// provider.ts (server-only) reads the real environment and uses these.

export const AI_HELPER_DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const AI_HELPER_DEFAULT_DAILY_LIMIT = 20;
export const AI_HELPER_DAILY_LIMIT_MIN = 1;
export const AI_HELPER_DAILY_LIMIT_MAX = 200;

/**
 * Daily user-message limit: default 20, bounded 1..200. Anything that is
 * not a plain whole number falls back to the default.
 */
export function parseAiHelperDailyLimit(value: string | null | undefined): number {
  if (typeof value !== "string") return AI_HELPER_DEFAULT_DAILY_LIMIT;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return AI_HELPER_DEFAULT_DAILY_LIMIT;
  const limit = Number(text);
  if (limit < AI_HELPER_DAILY_LIMIT_MIN) return AI_HELPER_DAILY_LIMIT_MIN;
  if (limit > AI_HELPER_DAILY_LIMIT_MAX) return AI_HELPER_DAILY_LIMIT_MAX;
  return limit;
}

/**
 * SSRF guard: the provider base URL may only ever be https://api.openai.com
 * (with an optional /v1 path). No other host, no plain http, no embedded
 * login, no query or fragment, no odd port. Returns the cleaned base URL,
 * or null when the setting is not allowed (caller falls back to local).
 */
export function validateAiHelperBaseUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value.trim() === "") {
    return AI_HELPER_DEFAULT_BASE_URL;
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "api.openai.com") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  if (url.search || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "");
  if (path !== "" && path !== "/v1") return null;
  return `https://api.openai.com${path || "/v1"}`;
}

/** A model name is a short identifier, never a URL or free text. */
export function validateAiHelperModel(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const model = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(model) ? model : null;
}

export type AiHelperProviderConfig = {
  /** True only when key + model + allowed base URL are all present. */
  configured: boolean;
  hasApiKey: boolean;
  hasModel: boolean;
  baseUrlValid: boolean;
  dailyLimit: number;
};

/**
 * Config status from raw environment values. Only booleans and the limit
 * come out: the key itself never leaves provider.ts.
 */
export function aiHelperProviderConfig(env: {
  apiKey?: string | null;
  model?: string | null;
  baseUrl?: string | null;
  dailyLimit?: string | null;
}): AiHelperProviderConfig {
  const hasApiKey = typeof env.apiKey === "string" && env.apiKey.trim().length > 0;
  const hasModel = validateAiHelperModel(env.model) !== null;
  const baseUrlValid = validateAiHelperBaseUrl(env.baseUrl) !== null;
  return {
    configured: hasApiKey && hasModel && baseUrlValid,
    hasApiKey,
    hasModel,
    baseUrlValid,
    dailyLimit: parseAiHelperDailyLimit(env.dailyLimit),
  };
}

/** True when a database error means the AI helper tables are not set up yet. */
export function isMissingAiHelperTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  if (code === "42P01" || code === "PGRST205") return true;
  const tables = ["ai_helper_chats", "ai_helper_messages", "ai_helper_usage_daily"];
  return (
    tables.some((table) => message.includes(table)) &&
    (message.includes("does not exist") ||
      message.includes("not find") ||
      message.includes("schema cache"))
  );
}
