"use server";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth/session";
import { formText } from "@/lib/content/validation";
import { isMissingAccountSafetyError } from "@/lib/safety/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  isAccountRole,
  parseAccountTimeZone,
  validateDeleteReason,
  validateDisplayName,
} from "./validation";

export type AccountFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not save that. Please check the form and try again.";
const DELETE_TICKET_SUBJECT = "Delete my account request";

function logAccountError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[account] ${label} failed`, detail);
}

/**
 * Update display name and time zone on the user's own profile row with
 * the normal client. The database grant only allows these two columns
 * from the browser; role, plan, age and account status are never sent.
 * Blocked/closed accounts may still use Settings, so there is no
 * account-status check here.
 */
export async function updateAccountSettings(
  _previous: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const role = formData.get("role");
  if (!isAccountRole(role)) return { error: SAVE_FAILED };
  const viewer = await requireAccess(`/${role}/settings`);

  const displayName = formText(formData, "displayName");
  const timeZone = parseAccountTimeZone(formText(formData, "timeZone"));
  const fieldErrors: Record<string, string> = {};
  const nameError = validateDisplayName(displayName);
  if (nameError) fieldErrors.displayName = nameError;
  if (!timeZone) fieldErrors.timeZone = "Choose a time zone from the list.";
  if (Object.keys(fieldErrors).length > 0 || !timeZone) return { fieldErrors };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, time_zone: timeZone })
    .eq("id", viewer.id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    logAccountError("update settings", error);
    return { error: SAVE_FAILED };
  }
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/settings`);
  return { saved: "Settings saved." };
}

/**
 * Ask the owner to delete this account. Nothing is deleted here: the
 * request becomes a help ticket (kind "other") for the owner, and
 * profiles.delete_requested_at is marked when migration 0011 is in.
 * Asking twice does not create a second ticket.
 */
export async function requestAccountDeletion(
  _previous: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const role = formData.get("role");
  if (!isAccountRole(role)) return { error: SAVE_FAILED };
  const viewer = await requireAccess(`/${role}/settings`);

  const confirmed = formData.get("confirmDelete") === "on";
  const reason = formText(formData, "reason");
  const fieldErrors: Record<string, string> = {};
  if (!confirmed) {
    fieldErrors.confirmDelete = "Tick the box to confirm you want to ask for deletion.";
  }
  const reasonError = validateDeleteReason(reason);
  if (reasonError) fieldErrors.reason = reasonError;
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();
  const { data: existing, error: existingError } = await supabase
    .from("help_tickets")
    .select("id")
    .eq("user_id", viewer.id)
    .eq("subject", DELETE_TICKET_SUBJECT)
    .in("status", ["open", "waiting_user", "waiting_admin"])
    .limit(1);
  if (existingError) {
    logAccountError("check delete ticket", existingError);
    return {
      error:
        "Help is not set up in this database yet. The owner needs to run migration 0009 in the test Supabase project, then try again.",
    };
  }
  if (existing && existing.length > 0) {
    return {
      saved:
        "Your delete request is already with the owner. Nothing has been deleted yet. You can follow it on the Help page.",
    };
  }

  const { data: ticket, error: ticketError } = await supabase
    .from("help_tickets")
    .insert({
      user_id: viewer.id,
      kind: "other",
      subject: DELETE_TICKET_SUBJECT,
      page_path: `/${role}/settings`,
    })
    .select("id")
    .maybeSingle();
  if (ticketError || !ticket) {
    logAccountError("create delete ticket", ticketError);
    return { error: SAVE_FAILED };
  }

  const body = reason
    ? `Please delete my ReelWright account.\n\nReason: ${reason}`
    : "Please delete my ReelWright account.";
  const { error: messageError } = await supabase.from("help_messages").insert({
    help_ticket_id: ticket.id,
    author_user_id: viewer.id,
    author_kind: "user",
    body,
    is_internal_note: false,
  });
  if (messageError) {
    logAccountError("create delete ticket message", messageError);
    try {
      const admin = createAdminClient();
      await admin
        .from("help_tickets")
        .delete()
        .eq("id", ticket.id)
        .eq("user_id", viewer.id);
    } catch (error) {
      logAccountError("clean up delete ticket", error);
    }
    return { error: SAVE_FAILED };
  }

  // Mark the request on the profile (server code; users cannot write
  // this column). Best effort: the ticket is the real record, and the
  // column only exists after migration 0011.
  try {
    const admin = createAdminClient();
    const { error: markError } = await admin
      .from("profiles")
      .update({ delete_requested_at: new Date().toISOString() })
      .eq("id", viewer.id)
      .is("delete_requested_at", null);
    if (markError && !isMissingAccountSafetyError(markError)) {
      logAccountError("mark delete requested", markError);
    }
    await admin
      .from("help_tickets")
      .update({ status: "waiting_admin", resolved_at: null })
      .eq("id", ticket.id)
      .eq("user_id", viewer.id);
  } catch (error) {
    logAccountError("mark delete requested", error);
  }

  revalidatePath(`/${role}/settings`);
  revalidatePath(`/${role}/help`);
  return {
    saved:
      "Delete request sent to the owner. Nothing has been deleted yet. The owner will reply on the Help page before anything is removed.",
  };
}
