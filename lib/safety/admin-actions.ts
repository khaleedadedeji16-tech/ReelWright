"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { writeAdminAudit } from "@/lib/admin/audit";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isMissingAccountSafetyError,
  parseAccountAdminAction,
  parseIdCheckStatus,
  parsePersonaApproval,
  planAccountAction,
  validateAccountReason,
} from "./validation";

export type SafetyAdminState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not save that. Please try again.";
const SETUP_NEEDED =
  "Account safety is not set up in this database yet. The owner needs to run migration 0011 in the test Supabase project first.";

// Every action re-checks admin access, validates its input, writes with
// the admin client (these fields are server/admin only in the database),
// and records an audit row without reasons, notes or secrets.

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
  console.error(`[safety admin] ${label} failed`, detail);
}

function failure(label: string, error: unknown): SafetyAdminState {
  logActionError(label, error);
  return { error: isMissingAccountSafetyError(error) ? SETUP_NEEDED : SAVE_FAILED };
}

function revalidateSafety() {
  revalidatePath("/admin/safety");
  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

/** Approve or reject a Fanvue persona. Editing it later resets it to pending. */
export async function setPersonaApproval(
  _previous: SafetyAdminState,
  formData: FormData,
): Promise<SafetyAdminState> {
  const viewer = await requireAdmin("/admin/safety");
  const id = formText(formData, "id");
  const decision = parsePersonaApproval(formText(formData, "decision"));
  if (!isUuid(id) || !decision || decision === "pending") {
    return { error: SAVE_FAILED };
  }
  try {
    const admin = createAdminClient();
    const { data: persona, error: loadError } = await admin
      .from("personas")
      .select("id, user_id, approval_status")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("load persona", loadError);
    if (!persona) return { error: "That persona was not found." };
    if (persona.approval_status === decision) {
      return { saved: `That persona is already ${decision}.` };
    }
    const { data: updated, error } = await admin
      .from("personas")
      .update({ approval_status: decision })
      .eq("id", id)
      .eq("approval_status", persona.approval_status)
      .select("id")
      .maybeSingle();
    if (error) return failure("set persona approval", error);
    if (!updated) {
      return { error: "That persona changed while you were looking at it. Refresh and try again." };
    }
    await writeAdminAudit(
      admin,
      viewer,
      decision === "approved" ? "persona.approve" : "persona.reject",
      "personas",
      id,
      { fromStatus: persona.approval_status, toStatus: decision },
    );
    revalidateSafety();
    revalidatePath("/fanvue/personas");
    return {
      saved:
        decision === "approved"
          ? "Persona approved. Fanvue-only work still needs the age check to pass."
          : "Persona not approved. The user can edit it, which sends it back for approval.",
    };
  } catch (error) {
    return failure("set persona approval", error);
  }
}

/**
 * Record an age/ID check result. Only the status is stored, never ID
 * documents. The check itself happens outside ReelWright until an
 * age-check provider is chosen; this records its outcome.
 */
export async function setIdCheckStatus(
  _previous: SafetyAdminState,
  formData: FormData,
): Promise<SafetyAdminState> {
  const viewer = await requireAdmin("/admin/safety");
  const userId = formText(formData, "userId");
  const status = parseIdCheckStatus(formText(formData, "status"));
  if (!isUuid(userId) || !status) return { error: SAVE_FAILED };
  try {
    const admin = createAdminClient();
    const { data: profile, error: loadError } = await admin
      .from("profiles")
      .select("id, id_check_status")
      .eq("id", userId)
      .maybeSingle();
    if (loadError) return failure("load profile for id check", loadError);
    if (!profile) return { error: "That user was not found." };
    if (profile.id_check_status === status) {
      return { saved: "That age-check status is already set." };
    }
    const { data: updated, error } = await admin
      .from("profiles")
      .update({ id_check_status: status })
      .eq("id", userId)
      .eq("id_check_status", profile.id_check_status)
      .select("id")
      .maybeSingle();
    if (error) return failure("set id check status", error);
    if (!updated) {
      return { error: "That user changed while you were looking at it. Refresh and try again." };
    }
    await writeAdminAudit(admin, viewer, "account.id_check_status", "profiles", userId, {
      fromStatus: profile.id_check_status,
      toStatus: status,
    });
    revalidateSafety();
    return { saved: "Age-check status saved. Only the status is stored, never documents." };
  } catch (error) {
    return failure("set id check status", error);
  }
}

/** Warn, block, close or reactivate an account. Admins cannot be targeted. */
export async function setAccountStatus(
  _previous: SafetyAdminState,
  formData: FormData,
): Promise<SafetyAdminState> {
  const viewer = await requireAdmin("/admin/safety");
  const userId = formText(formData, "userId");
  const action = parseAccountAdminAction(formText(formData, "action"));
  const reason = formText(formData, "reason");
  if (!isUuid(userId) || !action) return { error: SAVE_FAILED };
  const reasonError = validateAccountReason(reason, action);
  if (reasonError) return { fieldErrors: { reason: reasonError } };

  try {
    const admin = createAdminClient();
    const { data: profile, error: loadError } = await admin
      .from("profiles")
      .select("id, is_admin, account_status, warning_count")
      .eq("id", userId)
      .maybeSingle();
    if (loadError) return failure("load profile for account status", loadError);
    if (!profile) return { error: "That user was not found." };

    const plan = planAccountAction({
      currentStatus: profile.account_status,
      action,
      targetIsAdmin: profile.is_admin,
    });
    if (!plan.ok) return { error: plan.error };

    const now = new Date().toISOString();
    const values =
      action === "warn"
        ? {
            account_status: plan.nextStatus,
            warning_count: profile.warning_count + 1,
          }
        : action === "block"
          ? {
              account_status: plan.nextStatus,
              blocked_reason: reason,
              blocked_at: now,
              closed_at: null,
            }
          : action === "close"
            ? {
                account_status: plan.nextStatus,
                blocked_reason: reason,
                closed_at: now,
              }
            : {
                account_status: plan.nextStatus,
                blocked_reason: null,
                blocked_at: null,
                closed_at: null,
              };

    // Conditional on the status and warning count just read, so two
    // admins cannot quietly overwrite each other's decision.
    const { data: updated, error } = await admin
      .from("profiles")
      .update(values)
      .eq("id", userId)
      .eq("account_status", profile.account_status)
      .eq("warning_count", profile.warning_count)
      .select("id")
      .maybeSingle();
    if (error) return failure("set account status", error);
    if (!updated) {
      return { error: "That account changed while you were looking at it. Refresh and try again." };
    }

    await writeAdminAudit(admin, viewer, `account.${action}`, "profiles", userId, {
      fromStatus: profile.account_status,
      toStatus: plan.nextStatus,
      warningCount: plan.countWarning
        ? profile.warning_count + 1
        : profile.warning_count,
    });
    revalidateSafety();
    const saved =
      action === "warn"
        ? `Warning recorded. This account now has ${profile.warning_count + 1} warning${profile.warning_count + 1 === 1 ? "" : "s"}.`
        : action === "block"
          ? "Account blocked. Making and posting are paused; Settings and Help stay open for an appeal."
          : action === "close"
            ? "Account closed. Making and posting are paused; Settings and Help stay open for an appeal."
            : "Account reactivated.";
    return { saved };
  } catch (error) {
    return failure("set account status", error);
  }
}

/**
 * Block or unblock one designed/cloned voice. A blocked voice keeps its
 * row and consent record for proof, but generation refuses it. Blocking
 * needs a plain reason the user can see. Unblocking returns it to
 * "waiting for sample" until private storage and the voice workflow are
 * connected and a later step marks it ready.
 */
export async function setVoiceBlocked(
  _previous: SafetyAdminState,
  formData: FormData,
): Promise<SafetyAdminState> {
  try {
    const viewer = await requireAdmin("/admin/safety");
    const voiceId = formText(formData, "voiceId");
    const action = formText(formData, "voiceAction");
    const reason = formText(formData, "reason").trim();
    if (!isUuid(voiceId)) return { error: "That voice could not be found." };
    if (action !== "block" && action !== "unblock") {
      return { error: "Choose block or unblock." };
    }
    if (action === "block" && (reason.length < 3 || reason.length > 500)) {
      return {
        error: "Write a short reason for blocking this voice.",
        fieldErrors: { reason: "Use 3 to 500 characters. The user will see this reason." },
      };
    }

    const admin = createAdminClient();
    const { data: voice, error: readError } = await admin
      .from("voices")
      .select("id, user_id, kind, status")
      .eq("id", voiceId)
      .maybeSingle();
    if (readError) return failure("set voice blocked", readError);
    if (!voice || voice.status === "deleted") return { error: "That voice could not be found." };
    if (action === "block" && voice.status === "disabled") {
      return { error: "This voice is already blocked." };
    }
    if (action === "unblock" && voice.status !== "disabled") {
      return { error: "This voice is not blocked." };
    }

    const values =
      action === "block"
        ? {
            status: "disabled" as const,
            blocked_reason: reason,
            blocked_at: new Date().toISOString(),
            blocked_by: viewer.id,
          }
        : {
            status: "pending_sample" as const,
            blocked_reason: null,
            blocked_at: null,
            blocked_by: null,
          };
    const { data: updated, error } = await admin
      .from("voices")
      .update(values)
      .eq("id", voiceId)
      .eq("status", voice.status)
      .select("id")
      .maybeSingle();
    if (error) return failure("set voice blocked", error);
    if (!updated) {
      return { error: "That voice changed while you were looking at it. Refresh and try again." };
    }

    await writeAdminAudit(admin, viewer, `voice.${action}`, "voices", voiceId, {
      kind: voice.kind,
      fromStatus: voice.status,
      toStatus: values.status,
    });
    revalidateSafety();
    revalidatePath("/author/studio");
    revalidatePath("/creator/studio");
    revalidatePath("/fanvue/studio");
    return {
      saved:
        action === "block"
          ? "Voice blocked. It can no longer be chosen for new videos."
          : "Voice unblocked. It is back to “waiting for sample” until voice storage and cloning are connected.",
    };
  } catch (error) {
    return failure("set voice blocked", error);
  }
}
