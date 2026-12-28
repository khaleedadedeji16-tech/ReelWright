"use server";

import { requireAccess } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAiHelperUsageToday } from "./loaders";
import { loadEffectiveLimits } from "@/lib/money/loaders";
import { isMissingAiHelperTableError } from "./provider-config";
import { askAiHelperProvider, getAiHelperProviderStatus } from "./provider";
import {
  buildAiHelperAnswer,
  isAiHelperPurpose,
  isAiHelperRole,
  stripSecretLikeText,
  AI_HELPER_MESSAGE_MAX,
  type AiHelperPurpose,
  type AiHelperRole,
} from "./templates";

/**
 * "Ask Reel" server actions. Reel only helps with words: these actions
 * never post, spend money, start jobs or touch keys. Assistant replies,
 * model names and token counts are server-written (admin client, after
 * the viewer check), matching the ai_helper_messages grants.
 */

export type AiHelperAskInput = {
  role: AiHelperRole;
  purpose: AiHelperPurpose;
  message: string;
  chatId?: string | null;
};

export type AiHelperAskResult = {
  ok: boolean;
  answer?: string;
  chatId?: string | null;
  /** User messages left today, or null when usage cannot be counted. */
  remaining?: number | null;
  mode?: "local" | "provider";
  /** False when the answer was given but could not be saved. */
  saved: boolean;
  setupNeeded?: boolean;
  error?: string;
};

const SETUP_NOTE =
  "Reel answered with its built-in help. Saving chats is not set up in this database yet (migration 0009), so this chat was not saved.";

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[ai-helper action] ${label} failed`, detail);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function askAiHelper(input: AiHelperAskInput): Promise<AiHelperAskResult> {
  if (!isAiHelperRole(input?.role) || !isAiHelperPurpose(input?.purpose)) {
    return { ok: false, saved: false, error: "Please pick a kind of help and try again." };
  }
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!message) {
    return { ok: false, saved: false, error: "Write a question for Reel first." };
  }
  if (message.length > AI_HELPER_MESSAGE_MAX) {
    return {
      ok: false,
      saved: false,
      error: `Keep it under ${AI_HELPER_MESSAGE_MAX} characters so Reel can answer well.`,
    };
  }
  const requestedChatId = input.chatId ? String(input.chatId) : null;
  if (requestedChatId && !isUuid(requestedChatId)) {
    return { ok: false, saved: false, error: "That chat was not found. Start a new chat." };
  }

  // Actions are untrusted entry points: re-check role access here.
  const viewer = await requireAccess(`/${input.role}`);
  const { dailyLimit: envDailyLimit } = getAiHelperProviderStatus();
  // Plan limit can lower the daily cap; the env value stays the hard
  // cost ceiling even for paid plans.
  const { limits } = await loadEffectiveLimits(viewer);
  const dailyLimit =
    limits.aiHelperDaily === null
      ? envDailyLimit
      : Math.min(envDailyLimit, limits.aiHelperDaily);

  // The local answer is always ready. Guardrail refusals never go to a
  // provider, and any provider failure falls back to these words.
  const local = buildAiHelperAnswer(input.purpose, input.role, message);

  const usage = await getAiHelperUsageToday(viewer);
  if (usage.setupNeeded) {
    // Tables not in this database yet: still answer, just do not save.
    return {
      ok: true,
      answer: local.text,
      chatId: null,
      remaining: null,
      mode: "local",
      saved: false,
      setupNeeded: true,
      error: SETUP_NOTE,
    };
  }
  if (!usage.failed && usage.userMessageCount >= dailyLimit) {
    return {
      ok: false,
      saved: false,
      remaining: 0,
      error: `You have used today's ${dailyLimit} Reel questions. Please come back tomorrow, or use Help if it is urgent.`,
    };
  }

  const supabase = await createClient();

  // Create or reuse a chat the viewer owns (normal client + user filter).
  let chatId: string | null = null;
  if (requestedChatId) {
    const { data: chat, error } = await supabase
      .from("ai_helper_chats")
      .select("id")
      .eq("id", requestedChatId)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (error) {
      logActionError("load ai helper chat", error);
      if (isMissingAiHelperTableError(error)) {
        return {
          ok: true,
          answer: local.text,
          chatId: null,
          remaining: null,
          mode: "local",
          saved: false,
          setupNeeded: true,
          error: SETUP_NOTE,
        };
      }
      return { ok: false, saved: false, error: "That chat was not found. Start a new chat." };
    }
    if (!chat) {
      return { ok: false, saved: false, error: "That chat was not found. Start a new chat." };
    }
    chatId = chat.id;
  } else {
    const title = stripSecretLikeText(message).replace(/\s+/g, " ").slice(0, 80);
    const { data: chat, error } = await supabase
      .from("ai_helper_chats")
      .insert({ user_id: viewer.id, purpose: input.purpose, title })
      .select("id")
      .maybeSingle();
    if (error || !chat) {
      if (error) logActionError("create ai helper chat", error);
      const setupNeeded = error ? isMissingAiHelperTableError(error) : false;
      return {
        ok: true,
        answer: local.text,
        chatId: null,
        remaining: null,
        mode: "local",
        saved: false,
        setupNeeded,
        error: setupNeeded
          ? SETUP_NOTE
          : "Reel answered, but the chat could not be saved. Please try again.",
      };
    }
    chatId = chat.id;
  }

  // Optional provider answer; null means "use the local words".
  const provider = local.refused
    ? null
    : await askAiHelperProvider({
        purpose: input.purpose,
        role: input.role,
        message,
      });
  const answer = provider?.answer ?? local.text;
  const mode: "local" | "provider" = provider ? "provider" : "local";

  // Save both messages. The assistant row (model/tokens/cost) is
  // server-written, so this uses the admin client after the viewer and
  // chat-ownership checks above. Local answers cost nothing.
  let saved = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("ai_helper_messages").insert([
      {
        ai_helper_chat_id: chatId,
        user_id: viewer.id,
        role: "user" as const,
        body: message,
        model: null,
        input_tokens: 0,
        output_tokens: 0,
        cost_usd: 0,
      },
      {
        ai_helper_chat_id: chatId,
        user_id: viewer.id,
        role: "assistant" as const,
        body: answer,
        model: provider?.model ?? "local-template",
        input_tokens: provider?.inputTokens ?? 0,
        output_tokens: provider?.outputTokens ?? 0,
        cost_usd: provider?.costUsd ?? 0,
      },
    ]);
    if (error) {
      logActionError("save ai helper messages", error);
    } else {
      saved = true;
      const { error: touchError } = await admin
        .from("ai_helper_chats")
        .update({ last_message_at: new Date().toISOString(), purpose: input.purpose })
        .eq("id", chatId)
        .eq("user_id", viewer.id);
      if (touchError) logActionError("touch ai helper chat", touchError);
    }
  } catch (error) {
    logActionError("save ai helper messages", error);
  }

  let userSaved = saved;
  if (!saved) {
    // Fallback: at least save the user's own words with the normal client
    // (allowed by the grants), so daily usage still counts honestly. The
    // answer itself is still unsaved, so `saved` stays false below.
    const { error } = await supabase.from("ai_helper_messages").insert({
      ai_helper_chat_id: chatId,
      user_id: viewer.id,
      role: "user",
      body: message,
    });
    if (error) logActionError("save ai helper user message fallback", error);
    else userSaved = true;
  }

  const usedAfter = usage.userMessageCount + (userSaved ? 1 : 0);
  return {
    ok: true,
    answer,
    chatId,
    remaining: usage.failed ? null : Math.max(dailyLimit - usedAfter, 0),
    mode,
    saved,
    error: saved ? undefined : "Reel answered, but the chat could not be saved.",
  };
}

export async function deleteAiHelperChat(input: {
  role: AiHelperRole;
  chatId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isAiHelperRole(input?.role) || !isUuid(input?.chatId)) {
    return { ok: false, error: "That chat was not found." };
  }
  const viewer = await requireAccess(`/${input.role}`);
  const supabase = await createClient();
  // Deleting a chat deletes its messages, but daily usage stays counted.
  const { error } = await supabase
    .from("ai_helper_chats")
    .delete()
    .eq("id", input.chatId)
    .eq("user_id", viewer.id);
  if (error) {
    logActionError("delete ai helper chat", error);
    return {
      ok: false,
      error: isMissingAiHelperTableError(error)
        ? "Saving chats is not set up in this database yet, so there is nothing to delete."
        : "We could not delete that chat. Please try again.",
    };
  }
  return { ok: true };
}
