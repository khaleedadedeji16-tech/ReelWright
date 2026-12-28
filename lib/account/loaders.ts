import "server-only";

import type { Viewer } from "@/lib/auth/session";
import {
  loadAccountSafety,
  type AccountSafetyProfile,
} from "@/lib/safety/server";
import { createClient } from "@/lib/supabase/server";

export type AccountSettingsData = {
  displayName: string;
  timeZone: string;
  role: string | null;
  plan: string;
  isAdmin: boolean;
  safety: AccountSafetyProfile;
  /** Fanvue only: approved persona count, or null for other roles. */
  approvedPersonaCount: number | null;
  /** True when a delete request is already open with the owner. */
  deleteRequested: boolean;
};

/**
 * Everything the Settings page shows, from the user's own profile row
 * with the normal client. Falls back cleanly before migration 0011:
 * account status reads as active with a setup-needed note.
 */
export async function loadAccountSettings(
  viewer: Viewer,
): Promise<AccountSettingsData> {
  const supabase = await createClient();
  const [{ data: profile, error }, safety] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, role, plan, is_admin, time_zone")
      .eq("id", viewer.id)
      .maybeSingle(),
    loadAccountSafety(supabase, viewer.id),
  ]);
  if (error) {
    console.error("[account] load settings failed", {
      code: error.code,
      message: error.message,
    });
  }

  let approvedPersonaCount: number | null = null;
  if ((profile?.role ?? viewer.role) === "fanvue") {
    const { data, error: personaError } = await supabase
      .from("personas")
      .select("id")
      .eq("user_id", viewer.id)
      .eq("approval_status", "approved")
      .limit(100);
    if (personaError) {
      console.error("[account] load personas failed", {
        code: personaError.code,
        message: personaError.message,
      });
    }
    approvedPersonaCount = data?.length ?? 0;
  }

  let deleteRequested = Boolean(safety.deleteRequestedAt);
  if (!deleteRequested) {
    // Before migration 0011 there is no marker column; an open delete
    // ticket is the record.
    const { data: tickets } = await supabase
      .from("help_tickets")
      .select("id")
      .eq("user_id", viewer.id)
      .eq("subject", "Delete my account request")
      .in("status", ["open", "waiting_user", "waiting_admin"])
      .limit(1);
    deleteRequested = Boolean(tickets && tickets.length > 0);
  }

  return {
    displayName: profile?.display_name ?? viewer.displayName ?? "",
    timeZone: profile?.time_zone ?? viewer.timeZone ?? "UTC",
    role: profile?.role ?? viewer.role,
    plan: profile?.plan ?? "free",
    isAdmin: profile?.is_admin ?? viewer.isAdmin,
    safety,
    approvedPersonaCount,
    deleteRequested,
  };
}
