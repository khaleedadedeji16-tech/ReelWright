import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { hasSecretEncryptionKey } from "@/lib/secrets/encryption";

export type GpuConnection = Tables<"gpu_connections">;
export type PcHelper = Tables<"pc_helpers">;

export type PowerPageData = {
  gpuConnections: GpuConnection[];
  pcHelpers: PcHelper[];
  /** Migration 0009/0010 tables are not in this database yet. */
  setupNeeded: boolean;
  failed: boolean;
  encryptionReady: boolean;
};

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    /does not exist|schema cache/i.test(message)
  );
}

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[power] ${label} query failed`, detail);
}

export async function loadPowerPage(viewer: Viewer): Promise<PowerPageData> {
  const supabase = await createClient();
  const [gpuResult, pcResult] = await Promise.all([
    supabase
      .from("gpu_connections")
      .select("*")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("pc_helpers")
      .select("*")
      .eq("user_id", viewer.id)
      .neq("status", "revoked")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  let setupNeeded = false;
  let failed = false;
  if (gpuResult.error) {
    logError("gpu_connections", gpuResult.error);
    setupNeeded ||= isMissingTable(gpuResult.error);
    failed = true;
  }
  if (pcResult.error) {
    logError("pc_helpers", pcResult.error);
    setupNeeded ||= isMissingTable(pcResult.error);
    failed = true;
  }

  return {
    gpuConnections: gpuResult.data ?? [],
    pcHelpers: pcResult.data ?? [],
    setupNeeded,
    failed: failed && !setupNeeded,
    encryptionReady: hasSecretEncryptionKey(),
  };
}
