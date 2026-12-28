import "server-only";

import {
  aiHelperProviderConfig,
  validateAiHelperBaseUrl,
  validateAiHelperModel,
  type AiHelperProviderConfig,
} from "./provider-config";
import {
  aiHelperPurposeLabel,
  stripSecretLikeText,
  type AiHelperPurpose,
  type AiHelperRole,
} from "./templates";

/**
 * Optional AI provider for "Ask Reel". Off unless the owner sets:
 *   REELWRIGHT_AI_HELPER_API_KEY   secret, server only
 *   REELWRIGHT_AI_HELPER_MODEL     model name, for example a chat model id
 *   REELWRIGHT_AI_HELPER_BASE_URL  optional; only https://api.openai.com
 *                                  (see provider-config.ts SSRF guard)
 *   REELWRIGHT_AI_HELPER_DAILY_LIMIT optional user messages per day (1..200)
 * Any missing/invalid setting or provider failure returns null and the
 * caller uses the deterministic local templates instead. The key is only
 * ever sent to api.openai.com and is never logged or returned.
 */

function readEnv() {
  return {
    apiKey: process.env.REELWRIGHT_AI_HELPER_API_KEY,
    model: process.env.REELWRIGHT_AI_HELPER_MODEL,
    baseUrl: process.env.REELWRIGHT_AI_HELPER_BASE_URL,
    dailyLimit: process.env.REELWRIGHT_AI_HELPER_DAILY_LIMIT,
  };
}

/** Booleans and the daily limit only — never the key or model name. */
export function getAiHelperProviderStatus(): AiHelperProviderConfig {
  return aiHelperProviderConfig(readEnv());
}

export type AiHelperProviderAnswer = {
  answer: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Always 0: ReelWright does not guess provider prices. */
  costUsd: number;
};

const SYSTEM_PROMPT = [
  "You are Reel, the friendly helper inside ReelWright, a site where authors,",
  "content creators and Fanvue creators make short AI videos from a linked",
  "story plan, using their own RunPod account or their own PC.",
  "Reply in plain English with short sentences. Give three clear choices or",
  "steps when that helps. Be honest about what you cannot see: you cannot",
  "see the user's account, jobs, posts, money or keys.",
  "Hard rules: never post, publish or schedule anything; never spend money,",
  "buy anything or start a job; never ask for or repeat API keys, passwords",
  "or card numbers; never help anyone get around Fanvue age or ID checks,",
  "safety locks, bans or platform rules. If asked for any of that, refuse",
  "kindly in one or two sentences and point to the Help section.",
  "For prompt help, cover character consistency, camera, light, mood and a",
  "negative prompt. For story help, give the next three beats. For captions,",
  "give hooks, a caption and hashtags. For problems, give a short checklist",
  "and say what exact error words to send to Help.",
].join(" ");

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export async function askAiHelperProvider(input: {
  purpose: AiHelperPurpose;
  role: AiHelperRole;
  message: string;
}): Promise<AiHelperProviderAnswer | null> {
  const env = readEnv();
  const status = aiHelperProviderConfig(env);
  if (!status.configured) return null;
  const baseUrl = validateAiHelperBaseUrl(env.baseUrl);
  const model = validateAiHelperModel(env.model);
  const apiKey = env.apiKey?.trim();
  if (!baseUrl || !model || !apiKey) return null;

  // Key-like strings are stripped before anything leaves this server.
  const userText = stripSecretLikeText(input.message).slice(0, 4000);
  const roleLine =
    input.role === "author"
      ? "The user is a book author."
      : input.role === "creator"
        ? "The user is a content creator."
        : "The user is a Fanvue creator. Public promo must stay safe for every platform.";

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        temperature: 0.7,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `${roleLine} Help kind: ${aiHelperPurposeLabel(input.purpose)}.\n\n${userText}`,
          },
        ],
      }),
    });
    if (!response.ok) {
      console.error(`[ai-helper] provider request failed with status ${response.status}`);
      return null;
    }
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return null;
    const choices = "choices" in data ? data.choices : null;
    const first = Array.isArray(choices) ? choices[0] : null;
    const content =
      first && typeof first === "object" && "message" in first
        ? (first.message as { content?: unknown } | null)?.content
        : null;
    if (typeof content !== "string" || !content.trim()) return null;
    const usage =
      "usage" in data && data.usage && typeof data.usage === "object"
        ? (data.usage as { prompt_tokens?: unknown; completion_tokens?: unknown })
        : {};
    const responseModel =
      "model" in data && typeof data.model === "string" && data.model.trim()
        ? data.model.trim().slice(0, 100)
        : model;
    return {
      answer: stripSecretLikeText(content.trim()).slice(0, 20000),
      model: responseModel,
      inputTokens: tokenCount(usage.prompt_tokens),
      outputTokens: tokenCount(usage.completion_tokens),
      costUsd: 0,
    };
  } catch (error) {
    // Never log the key, the message or the provider body.
    console.error(
      "[ai-helper] provider request failed",
      error instanceof Error ? error.name : "unknown error",
    );
    return null;
  }
}
