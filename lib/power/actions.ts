"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { isUuid } from "@/lib/content/validation";
import { generatePairingCode, PAIRING_CODE_TTL_MINUTES } from "@/lib/helper/tokens";
import {
  decryptFromStorage,
  encryptForStorage,
  gpuSecretAad,
  SecretEncryptionError,
} from "@/lib/secrets/encryption";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { runPodClient } from "./runpod";
import {
  isPowerRole,
  plainPowerError,
  powerText,
  validateDisplayName,
  validateHelperName,
  validateRunPodApiKey,
  validateRunPodEndpointId,
  type PowerRole,
} from "./validation";

export type PowerFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
  pairingCode?: string;
  pairingExpiresAt?: string;
  pairingHelperName?: string;
};

const SAVE_FAILED = "We could not save that. Please check the form and try again.";
const SETUP_NEEDED =
  "Power setup is not finished in this database yet. The owner needs to run migrations 0009 and 0010 in the test Supabase project, then try again.";

function roleFromForm(formData: FormData): PowerRole | null {
  const role = formData.get("role");
  return isPowerRole(role) ? role : null;
}

async function viewerForRole(role: PowerRole): Promise<Viewer> {
  return requireAccess(`/${role}/power`);
}

function logPowerError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[power action] ${label} failed`, detail);
}

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "42P01" || code === "PGRST205" || /does not exist|schema cache/i.test(message);
}

function revalidatePower(role: PowerRole) {
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/power`);
}

// ---------------------------------------------------------------- RunPod

export async function saveRunPodConnection(
  _previous: PowerFormState,
  formData: FormData,
): Promise<PowerFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);

  const displayName = powerText(formData, "displayName") || "My RunPod";
  const endpointId = powerText(formData, "endpointId");
  const apiKey = powerText(formData, "apiKey");

  const fieldErrors: Record<string, string> = {};
  const nameError = validateDisplayName(displayName);
  if (nameError) fieldErrors.displayName = nameError;
  const endpointError = validateRunPodEndpointId(endpointId);
  if (endpointError) fieldErrors.endpointId = endpointError;
  const keyError = validateRunPodApiKey(apiKey);
  if (keyError) fieldErrors.apiKey = keyError;
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  // Refuse before touching the database if secret locking is not set up.
  // There is no plaintext fallback for new secrets.
  try {
    encryptForStorage("setup-check", "setup-check");
  } catch (error) {
    if (error instanceof SecretEncryptionError) {
      return { error: plainPowerError(error.code) };
    }
    logPowerError("encryption setup check", error);
    return { error: SAVE_FAILED };
  }

  const admin = createAdminClient();
  const { data: connection, error: connectionError } = await admin
    .from("gpu_connections")
    .insert({
      user_id: viewer.id,
      provider: "runpod",
      status: "pending",
      endpoint_id: endpointId,
      display_name: displayName,
      last_error_code: null,
    })
    .select("id")
    .single();
  if (connectionError || !connection) {
    logPowerError("create gpu connection", connectionError);
    return { error: isMissingTable(connectionError) ? SETUP_NEEDED : SAVE_FAILED };
  }

  try {
    const bundle = encryptForStorage(apiKey, gpuSecretAad(viewer.id, connection.id));
    const { error: secretError } = await admin.from("gpu_connection_secrets").insert({
      gpu_connection_id: connection.id,
      api_key: null,
      ciphertext: bundle.ciphertext,
      nonce: bundle.nonce,
      key_version: bundle.keyVersion,
      algorithm: bundle.algorithm,
      encrypted_at: bundle.encryptedAt,
    });
    if (secretError) throw secretError;
  } catch (error) {
    logPowerError("store gpu secret", error);
    // Never leave a connection that looks saved but has no locked key.
    await admin.from("gpu_connections").delete().eq("id", connection.id).eq("user_id", viewer.id);
    return { error: isMissingTable(error) ? SETUP_NEEDED : SAVE_FAILED };
  }

  revalidatePower(role);
  redirect(`/${role}/power?saved=runpod`);
}

export async function testRunPodConnection(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role);
  const id = powerText(formData, "id");
  if (!isUuid(id)) redirect(`/${role}/power`);

  const supabase = await createClient();
  const { data: connection } = await supabase
    .from("gpu_connections")
    .select("id, provider, endpoint_id")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (!connection || connection.provider !== "runpod" || !connection.endpoint_id) {
    redirect(`/${role}/power?saved=runpod-missing`);
  }

  const admin = createAdminClient();
  const { data: secret, error: secretError } = await admin
    .from("gpu_connection_secrets")
    .select("ciphertext, nonce, key_version, algorithm")
    .eq("gpu_connection_id", connection.id)
    .maybeSingle();
  if (secretError || !secret) {
    logPowerError("load gpu secret for test", secretError);
    redirect(`/${role}/power?saved=runpod-missing`);
  }

  let apiKey: string;
  try {
    apiKey = decryptFromStorage(secret, gpuSecretAad(viewer.id, connection.id));
  } catch (error) {
    logPowerError("decrypt gpu secret for test", error);
    await admin
      .from("gpu_connections")
      .update({ status: "error", last_checked_at: new Date().toISOString(), last_error_code: "runpod_health_failed" })
      .eq("id", connection.id)
      .eq("user_id", viewer.id);
    revalidatePower(role);
    redirect(`/${role}/power?saved=runpod-test-failed`);
  }

  const result = await runPodClient.checkEndpointHealth(connection.endpoint_id, apiKey);
  const { error: updateError } = await admin
    .from("gpu_connections")
    .update({
      status: result.ok ? "active" : "error",
      last_checked_at: new Date().toISOString(),
      last_error_code: result.ok ? null : result.errorCode,
    })
    .eq("id", connection.id)
    .eq("user_id", viewer.id);
  if (updateError) logPowerError("save runpod test result", updateError);
  revalidatePower(role);
  redirect(`/${role}/power?saved=${result.ok ? "runpod-ready" : "runpod-test-failed"}`);
}

export async function disconnectRunPod(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role);
  const id = powerText(formData, "id");
  if (isUuid(id)) {
    const supabase = await createClient();
    const { data: connection } = await supabase
      .from("gpu_connections")
      .select("id")
      .eq("id", id)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (connection) {
      const admin = createAdminClient();
      const { error: secretError } = await admin
        .from("gpu_connection_secrets")
        .delete()
        .eq("gpu_connection_id", connection.id);
      if (secretError) logPowerError("delete gpu secret", secretError);
      const { error } = await admin
        .from("gpu_connections")
        .delete()
        .eq("id", connection.id)
        .eq("user_id", viewer.id);
      if (error) logPowerError("delete gpu connection", error);
    }
  }
  revalidatePower(role);
  redirect(`/${role}/power?saved=runpod-removed`);
}

// -------------------------------------------------------------- PC helper

export async function createPcPairingCode(
  _previous: PowerFormState,
  formData: FormData,
): Promise<PowerFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);
  const name = powerText(formData, "name") || "My PC";
  const existingId = powerText(formData, "helperId");
  const nameError = validateHelperName(name);
  if (nameError) return { fieldErrors: { name: nameError } };
  if (existingId && !isUuid(existingId)) return { error: SAVE_FAILED };

  const admin = createAdminClient();
  let helperId = existingId;
  let helperName = name;

  if (helperId) {
    const { data: helper, error } = await admin
      .from("pc_helpers")
      .select("id, name, status")
      .eq("id", helperId)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (error || !helper || helper.status === "revoked") {
      logPowerError("load pc helper for pairing", error);
      return { error: isMissingTable(error) ? SETUP_NEEDED : SAVE_FAILED };
    }
    helperName = helper.name;
  } else {
    const { data: helper, error } = await admin
      .from("pc_helpers")
      .insert({ user_id: viewer.id, name, status: "pending", is_ready: false })
      .select("id, name")
      .single();
    if (error || !helper) {
      logPowerError("create pc helper", error);
      return { error: isMissingTable(error) ? SETUP_NEEDED : SAVE_FAILED };
    }
    helperId = helper.id;
    helperName = helper.name;
  }

  const code = generatePairingCode();
  const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60_000);
  // A fresh code replaces any older unused code for this PC.
  await admin
    .from("pc_helper_pairing_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("pc_helper_id", helperId)
    .eq("user_id", viewer.id)
    .is("consumed_at", null);
  const { error: codeError } = await admin.from("pc_helper_pairing_codes").insert({
    pc_helper_id: helperId,
    user_id: viewer.id,
    code_hash: code.hash,
    expires_at: expiresAt.toISOString(),
  });
  if (codeError) {
    logPowerError("create pairing code", codeError);
    return { error: isMissingTable(codeError) ? SETUP_NEEDED : SAVE_FAILED };
  }

  revalidatePower(role);
  return {
    saved: "Type this code into the ReelWright Helper app on your PC. It works once.",
    pairingCode: code.plain,
    pairingExpiresAt: expiresAt.toISOString(),
    pairingHelperName: helperName,
  };
}

export async function renamePcHelper(
  _previous: PowerFormState,
  formData: FormData,
): Promise<PowerFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);
  const id = powerText(formData, "id");
  const name = powerText(formData, "name");
  if (!isUuid(id)) return { error: SAVE_FAILED };
  const nameError = validateHelperName(name);
  if (nameError) return { fieldErrors: { name: nameError } };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pc_helpers")
    .update({ name })
    .eq("id", id)
    .eq("user_id", viewer.id)
    .select("id")
    .maybeSingle();
  if (error) {
    logPowerError("rename pc helper", error);
    return { error: isMissingTable(error) ? SETUP_NEEDED : SAVE_FAILED };
  }
  if (!data) return { error: "That PC was not found in your account." };
  revalidatePower(role);
  return { saved: "PC name saved." };
}

export async function disconnectPcHelper(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role);
  const id = powerText(formData, "id");
  if (isUuid(id)) {
    const admin = createAdminClient();
    const now = new Date().toISOString();
    await admin
      .from("pc_helper_tokens")
      .update({ revoked_at: now })
      .eq("pc_helper_id", id)
      .eq("user_id", viewer.id)
      .is("revoked_at", null);
    await admin
      .from("pc_helper_pairing_codes")
      .update({ consumed_at: now })
      .eq("pc_helper_id", id)
      .eq("user_id", viewer.id)
      .is("consumed_at", null);
    const { error } = await admin
      .from("pc_helpers")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logPowerError("disconnect pc helper", error);
  }
  revalidatePower(role);
  redirect(`/${role}/power?saved=pc-removed`);
}
