"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAdminAudit } from "./audit";
import {
  canCancelJob,
  isMissingTableError,
  isSafetyDecisionValue,
  parseHelpPriority,
  parseHelpTicketStatus,
  parseIdeaStatus,
  parseSafetyDecision,
  parseSafetyReportStatus,
  planJobRetry,
  validateAdminText,
  validateSafetyDecision,
} from "./control-validation";

// Server actions for the admin control room. Every action re-checks admin
// access for its exact page, validates its input, writes with the admin
// client (these tables are server/admin controlled), records an audit row
// without secrets or message bodies, and revalidates the affected pages.

export type AdminActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not save that. Please try again.";
const SETUP_NEEDED =
  "This part is not set up in this database yet. Run migrations 0009 and 0010 in the test Supabase project first.";

async function requireAdmin(pathname: string): Promise<Viewer> {
  const viewer = await requireAccess(pathname);
  if (!viewer.isAdmin) notFound();
  return viewer;
}

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[admin control] ${label} failed`, detail);
}

function failure(label: string, error: unknown): AdminActionState {
  logActionError(label, error);
  return { error: isMissingTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
}

// ----------------------------------------------------------------- jobs

export async function retryAdminJob(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const viewer = await requireAdmin("/admin/jobs");
  const id = formText(formData, "id");
  const resetAttempts = formData.get("resetAttempts") === "on";
  if (!isUuid(id)) return { error: SAVE_FAILED };

  try {
    const admin = createAdminClient();
    const { data: job, error: loadError } = await admin
      .from("jobs")
      .select("id, user_id, status, attempt_count, max_attempts, story_day_id")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("retry job load", loadError);
    if (!job) return { error: "That job was not found." };

    const plan = planJobRetry(
      { status: job.status, attemptCount: job.attempt_count, maxAttempts: job.max_attempts },
      resetAttempts,
    );
    if (!plan.allowed) return { error: plan.reason };

    // Conditional on the status we just read, so two admins (or a worker)
    // cannot both move the same job.
    const { data: updated, error } = await admin
      .from("jobs")
      .update({
        status: "queued",
        attempt_count: plan.attemptCount,
        lease_owner: null,
        lease_expires_at: null,
        error_code: null,
        error_message: null,
        started_at: null,
        finished_at: null,
      })
      .eq("id", job.id)
      .eq("status", job.status)
      .select("id")
      .maybeSingle();
    if (error) {
      // 23505: another active job already exists for this story day.
      if (error.code === "23505") {
        return {
          error:
            "Another job for this story day is already queued or running, so this one cannot be retried yet.",
        };
      }
      return failure("retry job", error);
    }
    if (!updated) {
      return { error: "That job changed while you were looking at it. Refresh and try again." };
    }

    let storyNote = "";
    if (job.story_day_id) {
      const { error: dayError } = await admin
        .from("story_days")
        .update({ status: "generating" })
        .eq("id", job.story_day_id)
        .eq("user_id", job.user_id);
      if (dayError) {
        logActionError("retry job story day", dayError);
        storyNote = " The story day card could not be updated, but the job is queued.";
      }
    }

    await writeAdminAudit(admin, viewer, "job.retry", "jobs", job.id, {
      fromStatus: job.status,
      resetAttempts: plan.resetAttempts,
      attemptCount: plan.attemptCount,
      maxAttempts: job.max_attempts,
    });
    revalidatePath("/admin/jobs");
    revalidatePath("/admin");
    return {
      saved: plan.resetAttempts
        ? `Job queued again with attempts reset to 0.${storyNote}`
        : `Job queued again. It keeps its attempt count (${plan.attemptCount} of ${job.max_attempts}).${storyNote}`,
    };
  } catch (error) {
    return failure("retry job", error);
  }
}

export async function cancelAdminJob(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const viewer = await requireAdmin("/admin/jobs");
  const id = formText(formData, "id");
  if (!isUuid(id)) return { error: SAVE_FAILED };

  try {
    const admin = createAdminClient();
    const { data: job, error: loadError } = await admin
      .from("jobs")
      .select("id, user_id, status, story_day_id")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("cancel job load", loadError);
    if (!job) return { error: "That job was not found." };
    if (!canCancelJob(job.status)) {
      return { error: "Only a queued or running job can be cancelled." };
    }

    const now = new Date().toISOString();
    const { data: updated, error } = await admin
      .from("jobs")
      .update({
        status: "cancelled",
        lease_owner: null,
        lease_expires_at: null,
        finished_at: now,
        error_code: "cancelled_by_admin",
        error_message: "Cancelled by the admin.",
      })
      .eq("id", job.id)
      .eq("status", job.status)
      .select("id")
      .maybeSingle();
    if (error) return failure("cancel job", error);
    if (!updated) {
      return { error: "That job changed while you were looking at it. Refresh and try again." };
    }

    // Put the story day back to draft so the user can try again — unless
    // it was already approved or further along, which cancelling must not undo.
    let storyNote = "";
    if (job.story_day_id) {
      const { data: day } = await admin
        .from("story_days")
        .select("id, status, approved_at")
        .eq("id", job.story_day_id)
        .eq("user_id", job.user_id)
        .maybeSingle();
      const keepDay =
        !day ||
        day.approved_at !== null ||
        day.status === "approved" ||
        day.status === "scheduled" ||
        day.status === "posted" ||
        day.status === "ready";
      if (day && !keepDay) {
        const { error: dayError } = await admin
          .from("story_days")
          .update({ status: "draft" })
          .eq("id", day.id)
          .eq("user_id", job.user_id);
        if (dayError) {
          logActionError("cancel job story day", dayError);
          storyNote = " The story day card could not be put back to draft.";
        }
      }
    }

    await writeAdminAudit(admin, viewer, "job.cancel", "jobs", job.id, {
      fromStatus: job.status,
    });
    revalidatePath("/admin/jobs");
    revalidatePath("/admin");
    return { saved: `Job cancelled.${storyNote}` };
  } catch (error) {
    return failure("cancel job", error);
  }
}

// --------------------------------------------------------------- safety

export async function saveSafetyDecision(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const viewer = await requireAdmin("/admin/safety");
  const id = formText(formData, "id");
  const status = parseSafetyReportStatus(formText(formData, "status"));
  const decisionText = formText(formData, "decision");
  const decision = parseSafetyDecision(decisionText);
  const note = formText(formData, "decisionNote");
  if (!isUuid(id)) return { error: SAVE_FAILED };

  const fieldErrors: Record<string, string> = {};
  if (!status) fieldErrors.status = "Choose a report status.";
  if (!isSafetyDecisionValue(decisionText)) fieldErrors.decision = "Choose a decision.";
  const noteError = validateAdminText(note, "Decision note", { max: 2000 });
  if (noteError) fieldErrors.decisionNote = noteError;
  if (status && !fieldErrors.decision) {
    const pairError = validateSafetyDecision(status, decision);
    if (pairError) fieldErrors.decision = pairError;
  }
  if (Object.keys(fieldErrors).length > 0 || !status) return { fieldErrors };

  try {
    const admin = createAdminClient();
    const reopening = status === "open" || status === "reviewing";
    const { data: updated, error } = await admin
      .from("safety_reports")
      .update({
        status,
        decision: reopening ? null : decision,
        decision_note: note || null,
        reviewed_by: reopening ? null : viewer.id,
        reviewed_at: reopening ? null : new Date().toISOString(),
      })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) return failure("save safety decision", error);
    if (!updated) return { error: "That safety report was not found." };

    await writeAdminAudit(admin, viewer, "safety.decision", "safety_reports", id, {
      status,
      decision: reopening ? null : decision,
    });
    revalidatePath("/admin/safety");
    revalidatePath("/admin");
    return { saved: "Safety decision saved." };
  } catch (error) {
    return failure("save safety decision", error);
  }
}

// ----------------------------------------------------------------- help

async function addHelpMessage(
  formData: FormData,
  internal: boolean,
): Promise<AdminActionState> {
  const id = formText(formData, "id");
  const viewer = await requireAdmin(isUuid(id) ? `/admin/help/${id}` : "/admin/help");
  const body = formText(formData, "body");
  if (!isUuid(id)) return { error: SAVE_FAILED };
  const bodyError = validateAdminText(body, internal ? "Internal note" : "Reply", {
    required: true,
    max: 5000,
  });
  if (bodyError) return { fieldErrors: { body: bodyError } };

  try {
    const admin = createAdminClient();
    const { data: ticket, error: loadError } = await admin
      .from("help_tickets")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("help message load ticket", loadError);
    if (!ticket) return { error: "That help ticket was not found." };

    const { error } = await admin.from("help_messages").insert({
      help_ticket_id: ticket.id,
      author_user_id: viewer.id,
      author_kind: "admin",
      body,
      is_internal_note: internal,
    });
    if (error) return failure(internal ? "add internal note" : "add help reply", error);

    // A visible reply hands the ticket back to the user, unless it was
    // already resolved or closed (use the status form to reopen it).
    if (!internal && (ticket.status === "open" || ticket.status === "waiting_admin")) {
      const { error: statusError } = await admin
        .from("help_tickets")
        .update({ status: "waiting_user" })
        .eq("id", ticket.id)
        .eq("status", ticket.status);
      if (statusError) logActionError("help reply status", statusError);
    }

    await writeAdminAudit(
      admin,
      viewer,
      internal ? "help.internal_note" : "help.reply",
      "help_tickets",
      ticket.id,
      { internal },
    );
    revalidatePath("/admin/help");
    revalidatePath(`/admin/help/${ticket.id}`);
    return { saved: internal ? "Internal note saved. The user cannot see it." : "Reply sent." };
  } catch (error) {
    return failure(internal ? "add internal note" : "add help reply", error);
  }
}

export async function addHelpReply(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  return addHelpMessage(formData, false);
}

export async function addHelpInternalNote(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  return addHelpMessage(formData, true);
}

export async function updateHelpTicket(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const id = formText(formData, "id");
  const viewer = await requireAdmin(isUuid(id) ? `/admin/help/${id}` : "/admin/help");
  const status = parseHelpTicketStatus(formText(formData, "status"));
  const priority = parseHelpPriority(formText(formData, "priority"));
  if (!isUuid(id)) return { error: SAVE_FAILED };

  const fieldErrors: Record<string, string> = {};
  if (!status) fieldErrors.status = "Choose a ticket status.";
  if (!priority) fieldErrors.priority = "Choose a priority.";
  if (Object.keys(fieldErrors).length > 0 || !status || !priority) return { fieldErrors };

  try {
    const admin = createAdminClient();
    const { data: ticket, error: loadError } = await admin
      .from("help_tickets")
      .select("id, resolved_at")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("update help ticket load", loadError);
    if (!ticket) return { error: "That help ticket was not found." };

    const finished = status === "resolved" || status === "closed";
    const { data: updated, error } = await admin
      .from("help_tickets")
      .update({
        status,
        priority,
        resolved_at: finished ? (ticket.resolved_at ?? new Date().toISOString()) : null,
      })
      .eq("id", ticket.id)
      .select("id")
      .maybeSingle();
    if (error) return failure("update help ticket", error);
    if (!updated) return { error: "That help ticket was not found." };

    await writeAdminAudit(admin, viewer, "help.update", "help_tickets", ticket.id, {
      status,
      priority,
    });
    revalidatePath("/admin/help");
    revalidatePath(`/admin/help/${ticket.id}`);
    revalidatePath("/admin");
    return { saved: "Ticket updated." };
  } catch (error) {
    return failure("update help ticket", error);
  }
}

// ---------------------------------------------------------------- ideas

export async function updateIdeaStatus(
  _previous: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const viewer = await requireAdmin("/admin/ideas");
  const id = formText(formData, "id");
  const status = parseIdeaStatus(formText(formData, "status"));
  if (!isUuid(id)) return { error: SAVE_FAILED };
  if (!status) return { fieldErrors: { status: "Choose an idea status." } };

  try {
    const admin = createAdminClient();
    const { data: updated, error } = await admin
      .from("ideas")
      .update({ status })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) return failure("update idea status", error);
    if (!updated) return { error: "That idea was not found." };

    await writeAdminAudit(admin, viewer, "idea.status", "ideas", id, { status });
    revalidatePath("/admin/ideas");
    return { saved: "Idea status saved." };
  } catch (error) {
    return failure("update idea status", error);
  }
}
