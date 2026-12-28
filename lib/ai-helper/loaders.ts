import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { isMissingAiHelperTableError } from "./provider-config";

export type AiHelperChat = Tables<"ai_helper_chats">;
export type AiHelperMessage = Tables<"ai_helper_messages">;

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[ai-helper] ${label} query failed`, detail);
}

/** Usage is counted in UTC days (see ai_helper_usage_daily trigger). */
export function aiHelperUsageDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export type AiHelperUsageResult = {
  userMessageCount: number;
  setupNeeded: boolean;
  failed: boolean;
};

/** How many user messages the viewer has sent today (UTC). Read own only. */
export async function getAiHelperUsageToday(viewer: Viewer): Promise<AiHelperUsageResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_helper_usage_daily")
    .select("user_message_count")
    .eq("user_id", viewer.id)
    .eq("usage_date", aiHelperUsageDate())
    .maybeSingle();
  if (error) {
    logError("ai_helper_usage_daily", error);
    return {
      userMessageCount: 0,
      setupNeeded: isMissingAiHelperTableError(error),
      failed: true,
    };
  }
  return { userMessageCount: data?.user_message_count ?? 0, setupNeeded: false, failed: false };
}

export type AiHelperChatsResult = {
  chats: AiHelperChat[];
  setupNeeded: boolean;
  failed: boolean;
};

/** The viewer's recent helper chats, newest first. Normal client + filter. */
export async function listRecentAiHelperChats(
  viewer: Viewer,
  limit = 20,
): Promise<AiHelperChatsResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_helper_chats")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (error) {
    logError("ai_helper_chats", error);
    return { chats: [], setupNeeded: isMissingAiHelperTableError(error), failed: true };
  }
  return { chats: data ?? [], setupNeeded: false, failed: false };
}

export type AiHelperChatMessagesResult = {
  chat: AiHelperChat | null;
  messages: AiHelperMessage[];
  setupNeeded: boolean;
  failed: boolean;
};

/** One of the viewer's own chats with its messages, oldest first. */
export async function getAiHelperChatMessages(
  viewer: Viewer,
  chatId: string,
): Promise<AiHelperChatMessagesResult> {
  const supabase = await createClient();
  const { data: chat, error } = await supabase
    .from("ai_helper_chats")
    .select("*")
    .eq("id", chatId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) {
    logError("ai_helper_chat", error);
    return {
      chat: null,
      messages: [],
      setupNeeded: isMissingAiHelperTableError(error),
      failed: true,
    };
  }
  if (!chat) return { chat: null, messages: [], setupNeeded: false, failed: false };

  const { data: messages, error: messagesError } = await supabase
    .from("ai_helper_messages")
    .select("*")
    .eq("ai_helper_chat_id", chat.id)
    .eq("user_id", viewer.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messagesError) {
    logError("ai_helper_messages", messagesError);
    return {
      chat,
      messages: [],
      setupNeeded: isMissingAiHelperTableError(messagesError),
      failed: true,
    };
  }
  return { chat, messages: messages ?? [], setupNeeded: false, failed: false };
}
