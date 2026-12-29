import "server-only";

import type { Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  isMissingAccountSafetyError,
  type AccountStatus,
  type IdCheckStatus,
  type PersonaApprovalStatus,
} from "./validation";

// Bounded, read-only loaders for the Step 10 admin safety sections.
// The caller (page) has already run requireAccess + the isAdmin check;
// these loaders assert it again. Reads use the normal server client, so
// row level security still applies (admins may read these tables).

export type SafetyLoadState = "ok" | "setupNeeded" | "failed";

export type PersonaQueueRow = {
  id: string;
  userId: string;
  ownerName: string | null;
  ownerRole: string | null;
  ageConfirmed: boolean;
  idCheckStatus: IdCheckStatus;
  name: string;
  kind: string;
  lookDescription: string | null;
  approvalStatus: PersonaApprovalStatus;
  createdAt: string;
  updatedAt: string;
};

export type AccountSafetyRow = {
  id: string;
  displayName: string | null;
  role: string | null;
  plan: string;
  isAdmin: boolean;
  ageConfirmed: boolean;
  idCheckStatus: IdCheckStatus;
  accountStatus: AccountStatus;
  warningCount: number;
  blockedReason: string | null;
  blockedAt: string | null;
  closedAt: string | null;
  deleteRequestedAt: string | null;
  createdAt: string;
};

export type PersonaQueueData = {
  state: SafetyLoadState;
  personas: PersonaQueueRow[];
  capped: boolean;
};

export type AccountSafetyData = {
  state: SafetyLoadState;
  users: AccountSafetyRow[];
  capped: boolean;
};

const LIMIT = 100;

function assertAdmin(viewer: Viewer) {
  if (!viewer.isAdmin) throw new Error("Admin access required.");
}

function logLoadError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[safety admin] ${label} load failed`, detail);
}

function classify(error: unknown): Exclude<SafetyLoadState, "ok"> {
  return isMissingAccountSafetyError(error) ? "setupNeeded" : "failed";
}

/**
 * Personas waiting for approval first, then the rest, newest first.
 * Owner age/ID status rides along so the owner can see the whole
 * Fanvue lock in one place. Works before migration 0011.
 */
export async function loadPersonaQueue(
  viewer: Viewer,
): Promise<PersonaQueueData> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const { data: personas, error } = await supabase
    .from("personas")
    .select("id, user_id, name, kind, look_description, approval_status, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error || !personas) {
    logLoadError("persona queue", error);
    return { state: classify(error), personas: [], capped: false };
  }

  const ownerIds = [...new Set(personas.map((persona) => persona.user_id))];
  const owners = new Map<
    string,
    { displayName: string | null; role: string | null; ageConfirmed: boolean; idCheckStatus: IdCheckStatus }
  >();
  if (ownerIds.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id, display_name, role, age_confirmed, id_check_status")
      .in("id", ownerIds.slice(0, LIMIT));
    if (profileError) logLoadError("persona owners", profileError);
    for (const profile of profiles ?? []) {
      owners.set(profile.id, {
        displayName: profile.display_name,
        role: profile.role,
        ageConfirmed: profile.age_confirmed,
        idCheckStatus: profile.id_check_status,
      });
    }
  }

  const rows = personas.map((persona) => {
    const owner = owners.get(persona.user_id);
    return {
      id: persona.id,
      userId: persona.user_id,
      ownerName: owner?.displayName ?? null,
      ownerRole: owner?.role ?? null,
      ageConfirmed: owner?.ageConfirmed ?? false,
      idCheckStatus: owner?.idCheckStatus ?? ("not_started" as IdCheckStatus),
      name: persona.name,
      kind: persona.kind,
      lookDescription: persona.look_description,
      approvalStatus: persona.approval_status,
      createdAt: persona.created_at,
      updatedAt: persona.updated_at,
    };
  });
  // Waiting personas first; each group stays newest first.
  rows.sort((a, b) => {
    const rank = (status: PersonaApprovalStatus) =>
      status === "pending" ? 0 : status === "rejected" ? 1 : 2;
    return rank(a.approvalStatus) - rank(b.approvalStatus);
  });
  return { state: "ok", personas: rows, capped: personas.length >= LIMIT };
}

/**
 * Every account with its safety status, for warn/block/close/reactivate
 * and age-check status updates. Needs migration 0011; before that the
 * section shows a setup-needed card instead of crashing.
 */
export async function loadAccountSafetyList(
  viewer: Viewer,
): Promise<AccountSafetyData> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, display_name, role, plan, is_admin, age_confirmed, id_check_status, account_status, warning_count, blocked_reason, blocked_at, closed_at, delete_requested_at, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error || !data) {
    logLoadError("account safety list", error);
    return { state: classify(error), users: [], capped: false };
  }
  return {
    state: "ok",
    capped: data.length >= LIMIT,
    users: data.map((row) => ({
      id: row.id,
      displayName: row.display_name,
      role: row.role,
      plan: row.plan,
      isAdmin: row.is_admin,
      ageConfirmed: row.age_confirmed,
      idCheckStatus: row.id_check_status,
      accountStatus: row.account_status,
      warningCount: row.warning_count,
      blockedReason: row.blocked_reason,
      blockedAt: row.blocked_at,
      closedAt: row.closed_at,
      deleteRequestedAt: row.delete_requested_at,
      createdAt: row.created_at,
    })),
  };
}

export type VoiceSafetyRow = {
  id: string;
  userId: string;
  ownerName: string | null;
  ownerRole: string | null;
  name: string;
  kind: string;
  status: string;
  ownershipBasis: string;
  language: string | null;
  consentAttestedAt: string | null;
  blockedReason: string | null;
  blockedAt: string | null;
  createdAt: string;
};

export type VoiceSafetyData = {
  state: SafetyLoadState;
  voices: VoiceSafetyRow[];
  capped: boolean;
};

/**
 * Designed/cloned voices for block/unblock decisions. Needs migrations
 * 0013 + 0014; before that this section shows setup-needed. Sample files
 * and provider ids are never selected here.
 */
export async function loadVoiceSafetyList(
  viewer: Viewer,
): Promise<VoiceSafetyData> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("voices")
    .select(
      "id, user_id, name, kind, status, ownership_basis, language, consent_attested_at, blocked_reason, blocked_at, created_at",
    )
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error || !data) {
    logLoadError("voice safety list", error);
    return { state: classify(error), voices: [], capped: false };
  }
  const ownerIds = [...new Set(data.map((voice) => voice.user_id))];
  const owners = new Map<string, { displayName: string | null; role: string | null }>();
  if (ownerIds.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id, display_name, role")
      .in("id", ownerIds.slice(0, LIMIT));
    if (profileError) logLoadError("voice owners", profileError);
    for (const profile of profiles ?? []) {
      owners.set(profile.id, { displayName: profile.display_name, role: profile.role });
    }
  }
  const rows = data.map((voice) => {
    const owner = owners.get(voice.user_id);
    return {
      id: voice.id,
      userId: voice.user_id,
      ownerName: owner?.displayName ?? null,
      ownerRole: owner?.role ?? null,
      name: voice.name,
      kind: voice.kind,
      status: voice.status,
      ownershipBasis: voice.ownership_basis,
      language: voice.language,
      consentAttestedAt: voice.consent_attested_at,
      blockedReason: voice.blocked_reason,
      blockedAt: voice.blocked_at,
      createdAt: voice.created_at,
    };
  });
  // Blocked voices first, then cloned voices, then the rest.
  rows.sort((a, b) => {
    const rank = (row: VoiceSafetyRow) =>
      row.status === "disabled" ? 0 : row.kind === "cloned" ? 1 : 2;
    return rank(a) - rank(b);
  });
  return { state: "ok", voices: rows, capped: data.length >= LIMIT };
}
