import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Json } from "@/lib/database.types";
import type { createAdminClient } from "@/lib/supabase/admin";
import { safeAuditMetadata } from "./control-validation";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Write one admin_audit_log row for a control-room action.
 *
 * Metadata is passed through safeAuditMetadata, so secret-looking keys and
 * non-primitive values are dropped before anything is stored. A failed
 * audit write is logged server-side and reported as `false`; it never
 * throws, so it cannot undo or hide the action it describes.
 */
export async function writeAdminAudit(
  admin: AdminClient,
  viewer: Viewer,
  action: string,
  targetTable: string | null,
  targetId: string | null,
  metadata: Record<string, unknown> = {},
): Promise<boolean> {
  try {
    const { error } = await admin.from("admin_audit_log").insert({
      actor_user_id: viewer.id,
      // Display name only — never the admin's email address.
      actor_label: viewer.displayName ?? "Admin",
      action,
      target_table: targetTable,
      target_id: targetId,
      metadata: safeAuditMetadata(metadata) as Json,
    });
    if (error) {
      console.error("[admin audit] write failed", {
        action,
        code: error.code,
        message: error.message,
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[admin audit] write failed", {
      action,
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return false;
  }
}
