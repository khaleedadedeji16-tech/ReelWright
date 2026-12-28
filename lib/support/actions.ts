"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  formText,
  isMissingSupportTableError,
  isSupportRole,
  isUuid,
  parseOptionalBoolean,
  parseOptionalId,
  parseOwnTicketStatus,
  parsePowerSource,
  parseUserTicketKind,
  sanitizePagePath,
  validateSupportText,
  IDEA_BODY_MAX,
  IDEA_TITLE_MAX,
  TICKET_BODY_MAX,
  TICKET_SUBJECT_MAX,
  type SupportRole,
} from "./validation";

export type SupportFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

const SETUP_NEEDED =
  "Help and Ideas are not set up in this database yet. The owner needs to run migration 0009 in the test Supabase project, then try again.";
const SAVE_FAILED = "We could not save that. Please check the form and try again.";
const NOT_FOUND = "That was not found in your account. It may have been deleted.";

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[support action] ${label} failed`, detail);
}

function roleFromForm(formData: FormData): SupportRole | null {
  const role = formData.get("role");
  return isSupportRole(role) ? role : null;
}

/**
 * Actions are untrusted entry points: re-check role access here, not only
 * on the page that rendered the form. Admins may open each area, but all
 * rows below are still filtered to the signed-in user's own id.
 */
async function viewerForRole(role: SupportRole, area: "help" | "ideas"): Promise<Viewer> {
  return requireAccess(`/${role}/${area}`);
}

function failure(error: unknown, label: string): SupportFormState {
  logActionError(label, error);
  return { error: isMissingSupportTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
}

/**
 * Move a ticket to "waiting for the owner". The browser column grant and
 * RLS policy only let a user set open/resolved/closed, so this one status
 * change is server code with the admin client, after requireAccess and an
 * ownership check by the caller. Best effort: if the admin client is not
 * configured, the ticket simply stays "open", which the owner still sees.
 */
async function markWaitingAdmin(ticketId: string, userId: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("help_tickets")
      .update({ status: "waiting_admin", resolved_at: null })
      .eq("id", ticketId)
      .eq("user_id", userId);
    if (error) {
      logActionError("mark ticket waiting_admin", error);
      return false;
    }
    return true;
  } catch (error) {
    logActionError("mark ticket waiting_admin", error);
    return false;
  }
}

async function ownsContextRow(
  supabase: Supabase,
  table: "jobs" | "story_plans" | "scheduled_posts",
  id: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) logActionError(`ownership check ${table}`, error);
  return Boolean(data);
}

// ------------------------------------------------------------ help tickets

export async function createHelpTicket(
  _previous: SupportFormState,
  formData: FormData,
): Promise<SupportFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "help");

  // An idea is not a ticket: route it to Ideas instead of saving it here.
  if (formText(formData, "kind") === "idea") {
    return {
      error: "Ideas go on the Ideas page, where other people can vote for them.",
    };
  }
  const kind = parseUserTicketKind(formText(formData, "kind"));
  const subject = formText(formData, "subject");
  const body = formText(formData, "body");
  // Only a safe internal page path is stored; anything else is dropped.
  const pagePath = sanitizePagePath(formText(formData, "pagePath"));
  const jobId = parseOptionalId(formText(formData, "jobId"));
  const storyPlanId = parseOptionalId(formText(formData, "storyPlanId"));
  const scheduledPostId = parseOptionalId(formText(formData, "scheduledPostId"));
  const powerSource = parsePowerSource(formText(formData, "powerSource"));
  const powerReady = parseOptionalBoolean(formText(formData, "powerReady"));

  const fieldErrors: Record<string, string> = {};
  if (!kind) fieldErrors.kind = "Choose “I need help” or “Money problem”.";
  const subjectError = validateSupportText(subject, "Subject", {
    required: true,
    max: TICKET_SUBJECT_MAX,
  });
  if (subjectError) fieldErrors.subject = subjectError;
  const bodyError = validateSupportText(body, "Your message", {
    required: true,
    max: TICKET_BODY_MAX,
  });
  if (bodyError) fieldErrors.body = bodyError;
  if (jobId === "invalid" || storyPlanId === "invalid" || scheduledPostId === "invalid") {
    fieldErrors.body = "That link to your work was not valid. Please try again from the page.";
  }
  if (Object.keys(fieldErrors).length > 0 || !kind) return { fieldErrors };

  const supabase = await createClient();
  // Context links must point at the viewer's own work (RLS checks this too).
  const contextChecks: Array<["jobs" | "story_plans" | "scheduled_posts", string | null]> = [
    ["jobs", jobId],
    ["story_plans", storyPlanId],
    ["scheduled_posts", scheduledPostId],
  ];
  for (const [table, id] of contextChecks) {
    if (id && !(await ownsContextRow(supabase, table, id, viewer.id))) {
      return { error: NOT_FOUND };
    }
  }

  // Normal client: the insert grant covers these columns. Status starts
  // as "open" and priority stays "normal" — both are server/admin fields.
  const { data: ticket, error: ticketError } = await supabase
    .from("help_tickets")
    .insert({
      user_id: viewer.id,
      kind,
      subject,
      page_path: pagePath,
      job_id: jobId,
      story_plan_id: storyPlanId,
      scheduled_post_id: scheduledPostId,
      power_source: powerSource,
      power_ready: powerReady,
    })
    .select("id")
    .maybeSingle();
  if (ticketError) return failure(ticketError, "create help ticket");
  if (!ticket) return { error: SAVE_FAILED };

  const { error: messageError } = await supabase.from("help_messages").insert({
    help_ticket_id: ticket.id,
    author_user_id: viewer.id,
    author_kind: "user",
    body,
    is_internal_note: false,
  });
  if (messageError) {
    // Do not leave an empty ticket behind. Users have no delete grant on
    // help_tickets, so the cleanup is server code with the admin client.
    try {
      const admin = createAdminClient();
      const { error: deleteError } = await admin
        .from("help_tickets")
        .delete()
        .eq("id", ticket.id)
        .eq("user_id", viewer.id);
      if (deleteError) logActionError("clean up empty help ticket", deleteError);
    } catch (error) {
      logActionError("clean up empty help ticket", error);
    }
    return failure(messageError, "create first help message");
  }

  await markWaitingAdmin(ticket.id, viewer.id);
  revalidatePath(`/${role}/help`);
  redirect(`/${role}/help/${ticket.id}`);
}

export async function replyHelpTicket(
  _previous: SupportFormState,
  formData: FormData,
): Promise<SupportFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "help");
  const id = formText(formData, "id");
  const body = formText(formData, "body");
  if (!isUuid(id)) return { error: NOT_FOUND };
  const bodyError = validateSupportText(body, "Your reply", {
    required: true,
    max: TICKET_BODY_MAX,
  });
  if (bodyError) return { fieldErrors: { body: bodyError } };

  const supabase = await createClient();
  const { data: ticket, error: ticketError } = await supabase
    .from("help_tickets")
    .select("id, status")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (ticketError) return failure(ticketError, "load help ticket for reply");
  if (!ticket) return { error: NOT_FOUND };

  const { error: messageError } = await supabase.from("help_messages").insert({
    help_ticket_id: ticket.id,
    author_user_id: viewer.id,
    author_kind: "user",
    body,
    is_internal_note: false,
  });
  if (messageError) return failure(messageError, "reply to help ticket");

  // A reply reopens the ticket and puts it back with the owner.
  const moved = await markWaitingAdmin(ticket.id, viewer.id);
  if (!moved && (ticket.status === "resolved" || ticket.status === "closed")) {
    const { error } = await supabase
      .from("help_tickets")
      .update({ status: "open", resolved_at: null })
      .eq("id", ticket.id)
      .eq("user_id", viewer.id);
    if (error) logActionError("reopen help ticket", error);
  }
  revalidatePath(`/${role}/help`);
  revalidatePath(`/${role}/help/${ticket.id}`);
  return { saved: "Your reply was sent to the owner." };
}

export async function setOwnTicketStatus(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role, "help");
  const id = formText(formData, "id");
  const status = parseOwnTicketStatus(formText(formData, "status"));
  if (isUuid(id) && status) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("help_tickets")
      .update({
        status,
        resolved_at: status === "resolved" ? new Date().toISOString() : null,
      })
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logActionError("set own ticket status", error);
    revalidatePath(`/${role}/help`);
    revalidatePath(`/${role}/help/${id}`);
    redirect(`/${role}/help/${id}`);
  }
  redirect(`/${role}/help`);
}

// ------------------------------------------------------------------- ideas

export async function createIdea(
  _previous: SupportFormState,
  formData: FormData,
): Promise<SupportFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "ideas");
  const title = formText(formData, "title");
  const body = formText(formData, "body");
  // "all" means every audience (audience null); otherwise the viewer's role.
  const audienceChoice = formText(formData, "audience");
  const audience = audienceChoice === "all" ? null : role;

  const fieldErrors: Record<string, string> = {};
  const titleError = validateSupportText(title, "Idea title", {
    required: true,
    max: IDEA_TITLE_MAX,
  });
  if (titleError) fieldErrors.title = titleError;
  const bodyError = validateSupportText(body, "Idea details", {
    required: true,
    max: IDEA_BODY_MAX,
  });
  if (bodyError) fieldErrors.body = bodyError;
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();
  // Status starts "open" and vote_count at 0: both are server/admin fields
  // and are not in the browser insert grant.
  const { error } = await supabase.from("ideas").insert({
    user_id: viewer.id,
    audience,
    title,
    body,
  });
  if (error) return failure(error, "create idea");
  revalidatePath(`/${role}/ideas`);
  revalidatePath(`/${role}/help`);
  redirect(`/${role}/ideas`);
}

export async function toggleIdeaVote(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role, "ideas");
  const ideaId = formText(formData, "ideaId");
  if (isUuid(ideaId)) {
    const supabase = await createClient();
    const { data: existing, error: readError } = await supabase
      .from("idea_votes")
      .select("idea_id")
      .eq("idea_id", ideaId)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (readError) {
      logActionError("read idea vote", readError);
    } else if (existing) {
      const { error } = await supabase
        .from("idea_votes")
        .delete()
        .eq("idea_id", ideaId)
        .eq("user_id", viewer.id);
      if (error) logActionError("remove idea vote", error);
    } else {
      // The vote-count trigger keeps ideas.vote_count in step.
      const { error } = await supabase
        .from("idea_votes")
        .insert({ idea_id: ideaId, user_id: viewer.id });
      if (error) logActionError("add idea vote", error);
    }
    revalidatePath(`/${role}/ideas`);
  }
  redirect(`/${role}/ideas`);
}

export async function deleteOwnIdea(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role, "ideas");
  const id = formText(formData, "id");
  if (isUuid(id)) {
    const supabase = await createClient();
    // RLS only allows deleting your own idea while it is still open; the
    // status filter here says the same thing in plain code.
    const { error } = await supabase
      .from("ideas")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id)
      .eq("status", "open");
    if (error) logActionError("delete own idea", error);
    revalidatePath(`/${role}/ideas`);
  }
  redirect(`/${role}/ideas`);
}
