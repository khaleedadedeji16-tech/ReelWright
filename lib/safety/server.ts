import "server-only";

import type { createClient } from "@/lib/supabase/server";
import {
  accountCanUsePlatform,
  checkFanvueAdultLock,
  isMissingAccountSafetyError,
  type AccountStatus,
  type FanvueLockResult,
  type IdCheckStatus,
} from "./validation";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type AccountSafetyProfile = {
  accountStatus: AccountStatus;
  warningCount: number;
  blockedReason: string | null;
  blockedAt: string | null;
  closedAt: string | null;
  deleteRequestedAt: string | null;
  ageConfirmed: boolean;
  idCheckStatus: IdCheckStatus;
  /** True when migration 0011 is not in this database yet. */
  setupNeeded: boolean;
};

const ACTIVE_DEFAULT: AccountSafetyProfile = {
  accountStatus: "active",
  warningCount: 0,
  blockedReason: null,
  blockedAt: null,
  closedAt: null,
  deleteRequestedAt: null,
  ageConfirmed: false,
  idCheckStatus: "not_started",
  setupNeeded: false,
};

function logSafetyError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[safety] ${label} failed`, detail);
}

/**
 * The signed-in user's own safety fields, read with the normal client
 * (row level security: own row, or admin). Before migration 0011 is run
 * the new columns do not exist; that reads as "active, setup needed"
 * instead of crashing or locking everybody out. Any other failure also
 * falls back to active and is logged: account status must never become
 * a single point of failure for the whole dashboard. The write actions
 * below still re-check on every save.
 */
export async function loadAccountSafety(
  supabase: Supabase,
  userId: string,
): Promise<AccountSafetyProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "account_status, warning_count, blocked_reason, blocked_at, closed_at, delete_requested_at, age_confirmed, id_check_status",
    )
    .eq("id", userId)
    .maybeSingle();
  if (!error && data) {
    return {
      accountStatus: data.account_status,
      warningCount: data.warning_count,
      blockedReason: data.blocked_reason,
      blockedAt: data.blocked_at,
      closedAt: data.closed_at,
      deleteRequestedAt: data.delete_requested_at,
      ageConfirmed: data.age_confirmed,
      idCheckStatus: data.id_check_status,
      setupNeeded: false,
    };
  }
  if (error && !isMissingAccountSafetyError(error)) {
    logSafetyError("load account safety", error);
    return { ...ACTIVE_DEFAULT };
  }
  // Migration 0011 not run yet: the age fields still exist.
  const { data: legacy, error: legacyError } = await supabase
    .from("profiles")
    .select("age_confirmed, id_check_status")
    .eq("id", userId)
    .maybeSingle();
  if (legacyError) logSafetyError("load age fields", legacyError);
  return {
    ...ACTIVE_DEFAULT,
    ageConfirmed: legacy?.age_confirmed ?? false,
    idCheckStatus: legacy?.id_check_status ?? "not_started",
    setupNeeded: true,
  };
}

/**
 * Plain error message when this account may not make/post/edit right
 * now, or null when it may. Call at the top of write actions after
 * requireAccess. Admins are never blocked by an account status.
 * Settings, Help and safety reports deliberately do not call this, so a
 * blocked user can still appeal.
 */
export async function accountUseError(
  supabase: Supabase,
  viewer: { id: string; isAdmin: boolean },
): Promise<string | null> {
  if (viewer.isAdmin) return null;
  const profile = await loadAccountSafety(supabase, viewer.id);
  const result = accountCanUsePlatform({
    accountStatus: profile.accountStatus,
    isAdmin: viewer.isAdmin,
  });
  return result.ok ? null : result.message;
}

/**
 * The Fanvue adult lock for this user. When a persona id is given, that
 * exact persona must be approved; without one, any approved persona of
 * theirs counts (for example a standalone Fanvue-only post).
 */
export async function loadFanvueAdultLock(
  supabase: Supabase,
  userId: string,
  personaId?: string | null,
): Promise<FanvueLockResult> {
  const profile = await loadAccountSafety(supabase, userId);
  let personaApprovalStatus: string | null = null;
  if (personaId) {
    const { data, error } = await supabase
      .from("personas")
      .select("approval_status")
      .eq("id", personaId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) logSafetyError("load persona approval", error);
    personaApprovalStatus = data?.approval_status ?? null;
  } else {
    const { data, error } = await supabase
      .from("personas")
      .select("approval_status")
      .eq("user_id", userId)
      .eq("approval_status", "approved")
      .limit(1);
    if (error) logSafetyError("load approved persona", error);
    personaApprovalStatus = data?.[0]?.approval_status ?? null;
  }
  return checkFanvueAdultLock({
    ageConfirmed: profile.ageConfirmed,
    idCheckStatus: profile.idCheckStatus,
    personaApprovalStatus,
  });
}
