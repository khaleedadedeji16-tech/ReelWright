import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { isMissingSupportTableError } from "./validation";

export type HelpTicket = Tables<"help_tickets">;
export type HelpMessage = Tables<"help_messages">;
export type Idea = Tables<"ideas">;
export type IdeaWithVote = Idea & { myVote: boolean };

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[support] ${label} query failed`, detail);
}

export type HelpTicketsResult = {
  tickets: HelpTicket[];
  setupNeeded: boolean;
  failed: boolean;
};

/** The viewer's own tickets, newest first. Normal client + user filter. */
export async function listHelpTickets(viewer: Viewer): Promise<HelpTicketsResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("help_tickets")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) {
    logError("help_tickets", error);
    return { tickets: [], setupNeeded: isMissingSupportTableError(error), failed: true };
  }
  return { tickets: data ?? [], setupNeeded: false, failed: false };
}

export type HelpThreadResult = {
  ticket: HelpTicket | null;
  messages: HelpMessage[];
  setupNeeded: boolean;
  failed: boolean;
};

/**
 * One of the viewer's own tickets with its messages, oldest first.
 * Internal notes are admin-only: RLS already hides them, and the explicit
 * is_internal_note filter is a second lock.
 */
export async function getHelpTicketThread(
  viewer: Viewer,
  id: string,
): Promise<HelpThreadResult> {
  const supabase = await createClient();
  const { data: ticket, error } = await supabase
    .from("help_tickets")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) {
    logError("help_ticket", error);
    return {
      ticket: null,
      messages: [],
      setupNeeded: isMissingSupportTableError(error),
      failed: true,
    };
  }
  if (!ticket) return { ticket: null, messages: [], setupNeeded: false, failed: false };

  const { data: messages, error: messagesError } = await supabase
    .from("help_messages")
    .select("*")
    .eq("help_ticket_id", ticket.id)
    .eq("is_internal_note", false)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messagesError) {
    logError("help_messages", messagesError);
    return {
      ticket,
      messages: [],
      setupNeeded: isMissingSupportTableError(messagesError),
      failed: true,
    };
  }
  return { ticket, messages: messages ?? [], setupNeeded: false, failed: false };
}

export type IdeasResult = {
  ideas: IdeaWithVote[];
  setupNeeded: boolean;
  failed: boolean;
};

/**
 * Ideas are readable by every signed-in user (RLS), so there is no user
 * filter on the ideas query itself. The viewer's own votes are read with
 * an explicit user filter so each card can show "You voted".
 */
export async function listIdeas(viewer: Viewer): Promise<IdeasResult> {
  const supabase = await createClient();
  const [ideasQuery, votesQuery] = await Promise.all([
    supabase
      .from("ideas")
      .select("*")
      .order("vote_count", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("idea_votes").select("idea_id").eq("user_id", viewer.id).limit(500),
  ]);
  if (ideasQuery.error) {
    logError("ideas", ideasQuery.error);
    return {
      ideas: [],
      setupNeeded: isMissingSupportTableError(ideasQuery.error),
      failed: true,
    };
  }
  if (votesQuery.error) logError("idea_votes", votesQuery.error);
  const myVotes = new Set((votesQuery.data ?? []).map((vote) => vote.idea_id));
  return {
    ideas: (ideasQuery.data ?? []).map((idea) => ({ ...idea, myVote: myVotes.has(idea.id) })),
    setupNeeded: false,
    failed: Boolean(votesQuery.error),
  };
}
