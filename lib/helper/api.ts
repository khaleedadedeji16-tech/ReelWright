import "server-only";

import { isUuid } from "@/lib/content/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidPairingCode } from "@/lib/power/validation";
import {
  generateHelperToken,
  hashHelperToken,
  hashPairingCode,
  isHelperTokenShape,
  PAIRING_MAX_ATTEMPTS,
} from "./tokens";

const LEASE_MINUTES = 15;

type Admin = ReturnType<typeof createAdminClient>;

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function plainError(code: string, message: string, status: number): Response {
  return json({ ok: false, error: { code, message } }, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  const text = await request.text();
  if (text.length > 32_768) return null;
  try {
    const parsed = JSON.parse(text || "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function textField(body: Record<string, unknown>, name: string, max = 200): string | null {
  const value = body[name];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

function logHelperError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[helper api] ${label} failed`, detail);
}

type HelperContext = {
  admin: Admin;
  helperId: string;
  userId: string;
  tokenId: string;
};

async function authenticateHelper(request: Request): Promise<HelperContext | Response> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!isHelperTokenShape(token)) {
    return plainError("helper_unauthorized", "This PC is not paired. Pair it again from ReelWright.", 401);
  }
  const admin = createAdminClient();
  const { data: tokenRow, error } = await admin
    .from("pc_helper_tokens")
    .select("id, pc_helper_id, user_id, revoked_at")
    .eq("token_hash", hashHelperToken(token))
    .maybeSingle();
  if (error) {
    logHelperError("token lookup", error);
    return plainError("helper_unavailable", "ReelWright could not check this PC. Try again soon.", 503);
  }
  if (!tokenRow || tokenRow.revoked_at) {
    return plainError("helper_unauthorized", "This PC is not paired. Pair it again from ReelWright.", 401);
  }
  const { data: helper } = await admin
    .from("pc_helpers")
    .select("id, status")
    .eq("id", tokenRow.pc_helper_id)
    .eq("user_id", tokenRow.user_id)
    .maybeSingle();
  if (!helper || helper.status === "revoked") {
    return plainError("helper_unauthorized", "This PC is not paired. Pair it again from ReelWright.", 401);
  }
  await admin
    .from("pc_helper_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenRow.id);
  return {
    admin,
    helperId: tokenRow.pc_helper_id,
    userId: tokenRow.user_id,
    tokenId: tokenRow.id,
  };
}

export async function pairHelper(request: Request): Promise<Response> {
  const body = await readJson(request);
  if (!body) return plainError("bad_request", "Send the pairing code as JSON.", 400);
  const code = textField(body, "code", 32);
  if (!code || !isValidPairingCode(code)) {
    return plainError("pairing_code_invalid", "That pairing code is not right. Make a new code in ReelWright and try again.", 400);
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("pc_helper_pairing_codes")
    .select("id, pc_helper_id, user_id, expires_at, attempt_count, consumed_at")
    .eq("code_hash", hashPairingCode(code))
    .maybeSingle();
  if (error) {
    logHelperError("pairing lookup", error);
    return plainError("helper_unavailable", "ReelWright could not pair this PC. Try again soon.", 503);
  }
  const now = new Date();
  if (
    !row ||
    row.consumed_at ||
    new Date(row.expires_at).getTime() <= now.getTime() ||
    row.attempt_count >= PAIRING_MAX_ATTEMPTS
  ) {
    return plainError("pairing_code_invalid", "That pairing code is not right, or it has expired. Make a new code in ReelWright and try again.", 400);
  }

  // Count this attempt before issuing a token, and consume the code with a
  // conditional update so two apps cannot pair with the same code.
  const { data: consumed, error: consumeError } = await admin
    .from("pc_helper_pairing_codes")
    .update({ attempt_count: row.attempt_count + 1, consumed_at: now.toISOString() })
    .eq("id", row.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();
  if (consumeError || !consumed) {
    logHelperError("consume pairing code", consumeError);
    return plainError("pairing_code_invalid", "That pairing code has already been used. Make a new code in ReelWright.", 400);
  }

  const token = generateHelperToken();
  const { error: tokenError } = await admin.from("pc_helper_tokens").upsert(
    {
      pc_helper_id: row.pc_helper_id,
      user_id: row.user_id,
      token_hash: token.hash,
      revoked_at: null,
      last_used_at: now.toISOString(),
    },
    { onConflict: "pc_helper_id" },
  );
  if (tokenError) {
    logHelperError("store helper token", tokenError);
    return plainError("helper_unavailable", "ReelWright could not pair this PC. Make a new code and try again.", 503);
  }

  const appVersion = textField(body, "appVersion", 40);
  const operatingSystem = textField(body, "operatingSystem", 80);
  const comfyuiVersion = textField(body, "comfyuiVersion", 40);
  const gpuName = textField(body, "gpuName", 120);
  const gpuVramMb =
    typeof body.gpuVramMb === "number" && Number.isInteger(body.gpuVramMb) && body.gpuVramMb > 0
      ? Math.min(body.gpuVramMb, 1_000_000)
      : null;
  const isReady = body.isReady === true;
  await admin
    .from("pc_helpers")
    .update({
      status: isReady ? "ready" : "pending",
      is_ready: isReady,
      paired_at: now.toISOString(),
      last_seen_at: now.toISOString(),
      revoked_at: null,
      ...(appVersion ? { app_version: appVersion } : {}),
      ...(operatingSystem ? { operating_system: operatingSystem } : {}),
      ...(comfyuiVersion ? { comfyui_version: comfyuiVersion } : {}),
      ...(gpuName ? { gpu_name: gpuName } : {}),
      ...(gpuVramMb ? { gpu_vram_mb: gpuVramMb } : {}),
    })
    .eq("id", row.pc_helper_id)
    .eq("user_id", row.user_id);

  return json({
    ok: true,
    helperId: row.pc_helper_id,
    // Shown to the Helper app once; only its hash is stored.
    helperToken: token.plain,
    message: "PC paired. Keep this token in the Helper app only.",
  });
}

export async function helperHeartbeat(request: Request): Promise<Response> {
  const context = await authenticateHelper(request);
  if (context instanceof Response) return context;
  const body = await readJson(request);
  if (!body) return plainError("bad_request", "Send heartbeat details as JSON.", 400);

  const isReady = body.isReady === true;
  const recipeVersion =
    typeof body.recipeVersion === "number" && Number.isInteger(body.recipeVersion) && body.recipeVersion > 0
      ? body.recipeVersion
      : null;
  const gpuVramMb =
    typeof body.gpuVramMb === "number" && Number.isInteger(body.gpuVramMb) && body.gpuVramMb > 0
      ? Math.min(body.gpuVramMb, 1_000_000)
      : null;
  const now = new Date().toISOString();
  const { error } = await context.admin
    .from("pc_helpers")
    .update({
      status: isReady ? "ready" : "pending",
      is_ready: isReady,
      last_seen_at: now,
      ...(textField(body, "appVersion", 40) ? { app_version: textField(body, "appVersion", 40) } : {}),
      ...(textField(body, "operatingSystem", 80) ? { operating_system: textField(body, "operatingSystem", 80) } : {}),
      ...(textField(body, "comfyuiVersion", 40) ? { comfyui_version: textField(body, "comfyuiVersion", 40) } : {}),
      ...(textField(body, "gpuName", 120) ? { gpu_name: textField(body, "gpuName", 120) } : {}),
      ...(gpuVramMb ? { gpu_vram_mb: gpuVramMb } : {}),
      ...(recipeVersion ? { recipe_version: recipeVersion } : {}),
    })
    .eq("id", context.helperId)
    .eq("user_id", context.userId);
  if (error) {
    logHelperError("heartbeat", error);
    return plainError("helper_unavailable", "ReelWright could not save the heartbeat. Try again soon.", 503);
  }
  return json({ ok: true, isReady, serverTime: now });
}

export async function claimHelperJob(request: Request): Promise<Response> {
  const context = await authenticateHelper(request);
  if (context instanceof Response) return context;
  const body = await readJson(request);
  if (body === null) return plainError("bad_request", "Send JSON, even if it is empty.", 400);

  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + LEASE_MINUTES * 60_000).toISOString();
  const leaseOwner = `pc-helper:${context.helperId}`;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data: candidates, error } = await context.admin
      .from("jobs")
      .select("id, attempt_count, max_attempts, status, lease_expires_at")
      .eq("user_id", context.userId)
      .eq("pc_helper_id", context.helperId)
      .eq("gpu_source", "own_pc")
      .in("status", ["queued", "running"])
      .order("priority", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(10);
    if (error) {
      logHelperError("claim candidate lookup", error);
      return plainError("helper_unavailable", "ReelWright could not check for jobs. Try again soon.", 503);
    }
    const candidate = (candidates ?? []).find(
      (job) =>
        job.attempt_count < job.max_attempts &&
        (job.status === "queued" ||
          !job.lease_expires_at ||
          new Date(job.lease_expires_at).getTime() <= now.getTime()),
    );
    if (!candidate) return json({ ok: true, job: null, message: "No job is waiting for this PC." });

    let update = context.admin
      .from("jobs")
      .update({
        status: "running",
        attempt_count: candidate.attempt_count + 1,
        lease_owner: leaseOwner,
        lease_expires_at: leaseExpiresAt,
        started_at: now.toISOString(),
        finished_at: null,
        error_code: null,
        error_message: null,
      })
      .eq("id", candidate.id)
      .eq("user_id", context.userId)
      .eq("pc_helper_id", context.helperId)
      .eq("attempt_count", candidate.attempt_count);
    update =
      candidate.status === "queued"
        ? update.eq("status", "queued")
        : update.eq("status", "running").lte("lease_expires_at", now.toISOString());
    const { data: claimed, error: claimError } = await update
      .select(
        "id, kind, story_day_id, workflow_template_id, recipe_version, workflow_snapshot, input, attempt_count, max_attempts, lease_expires_at, idempotency_key",
      )
      .maybeSingle();
    if (claimError) {
      logHelperError("claim job", claimError);
      return plainError("helper_unavailable", "ReelWright could not claim that job. Try again soon.", 503);
    }
    if (!claimed) continue; // Another worker won; look for the next job.

    if (claimed.story_day_id) {
      await context.admin
        .from("story_days")
        .update({ status: "generating" })
        .eq("id", claimed.story_day_id)
        .eq("user_id", context.userId);
    }
    await context.admin
      .from("pc_helpers")
      .update({ last_seen_at: now.toISOString(), status: "ready", is_ready: true })
      .eq("id", context.helperId)
      .eq("user_id", context.userId);

    return json({
      ok: true,
      job: {
        id: claimed.id,
        kind: claimed.kind,
        storyDayId: claimed.story_day_id,
        workflowTemplateId: claimed.workflow_template_id,
        recipeVersion: claimed.recipe_version,
        // Frozen recipe + simple input blanks only. The Helper must treat
        // this as data for its locked ComfyUI recipe, never as code to run.
        workflowSnapshot: claimed.workflow_snapshot,
        input: claimed.input,
        attemptCount: claimed.attempt_count,
        maxAttempts: claimed.max_attempts,
        leaseExpiresAt: claimed.lease_expires_at,
        idempotencyKey: claimed.idempotency_key,
      },
    });
  }
  return json({ ok: true, job: null, message: "No job is waiting for this PC." });
}

async function loadLeasedJob(context: HelperContext, jobId: string) {
  if (!isUuid(jobId)) return null;
  const { data, error } = await context.admin
    .from("jobs")
    .select("id, status, story_day_id, attempt_count, max_attempts, lease_owner, lease_expires_at")
    .eq("id", jobId)
    .eq("user_id", context.userId)
    .eq("pc_helper_id", context.helperId)
    .maybeSingle();
  if (error) logHelperError("leased job lookup", error);
  if (!data || data.status !== "running" || data.lease_owner !== `pc-helper:${context.helperId}`) {
    return null;
  }
  return data;
}

export async function completeHelperJob(request: Request): Promise<Response> {
  const context = await authenticateHelper(request);
  if (context instanceof Response) return context;
  const body = await readJson(request);
  if (!body) return plainError("bad_request", "Send job details as JSON.", 400);
  const jobId = textField(body, "jobId", 64) ?? "";
  const job = await loadLeasedJob(context, jobId);
  if (!job) return plainError("job_not_leased", "This job is not leased to this PC, or it already finished.", 409);

  const externalId = textField(body, "externalId", 200);
  const outputFileId = textField(body, "outputFileId", 64);
  if (outputFileId) {
    if (!isUuid(outputFileId)) return plainError("bad_request", "That output file ID is not valid.", 400);
    const { data: file } = await context.admin
      .from("files")
      .select("id")
      .eq("id", outputFileId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!file) return plainError("bad_request", "That output file was not found in this account.", 400);
  }
  const gpuSeconds =
    typeof body.gpuSeconds === "number" && Number.isFinite(body.gpuSeconds) && body.gpuSeconds >= 0
      ? Math.min(body.gpuSeconds, 86_400)
      : null;

  const now = new Date().toISOString();
  const { data: updated, error } = await context.admin
    .from("jobs")
    .update({
      status: "succeeded",
      finished_at: now,
      lease_owner: null,
      lease_expires_at: null,
      error_code: null,
      error_message: null,
      ...(externalId ? { external_id: externalId } : {}),
      ...(outputFileId ? { output_file_id: outputFileId } : {}),
      ...(gpuSeconds !== null ? { gpu_seconds: gpuSeconds } : {}),
    })
    .eq("id", job.id)
    .eq("user_id", context.userId)
    .eq("pc_helper_id", context.helperId)
    .eq("status", "running")
    .eq("lease_owner", `pc-helper:${context.helperId}`)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    logHelperError("complete job", error);
    return plainError("job_not_leased", "This job could not be finished by this PC.", 409);
  }
  if (job.story_day_id) {
    await context.admin
      .from("story_days")
      .update({
        status: "ready",
        ...(outputFileId ? { file_id: outputFileId } : {}),
      })
      .eq("id", job.story_day_id)
      .eq("user_id", context.userId);
  }
  return json({ ok: true, jobId: job.id, status: "succeeded" });
}

export async function failHelperJob(request: Request): Promise<Response> {
  const context = await authenticateHelper(request);
  if (context instanceof Response) return context;
  const body = await readJson(request);
  if (!body) return plainError("bad_request", "Send job details as JSON.", 400);
  const jobId = textField(body, "jobId", 64) ?? "";
  const job = await loadLeasedJob(context, jobId);
  if (!job) return plainError("job_not_leased", "This job is not leased to this PC, or it already finished.", 409);

  const rawCode = textField(body, "errorCode", 64) ?? "helper_failed";
  const errorCode = /^[a-z][a-z0-9_]{1,63}$/.test(rawCode) ? rawCode : "helper_failed";
  const errorMessage = textField(body, "errorMessage", 500) ?? "The PC Helper could not finish this video.";
  const canRetry = job.attempt_count < job.max_attempts;
  const now = new Date().toISOString();

  const { data: updated, error } = await context.admin
    .from("jobs")
    .update({
      status: canRetry ? "queued" : "failed",
      finished_at: canRetry ? null : now,
      lease_owner: null,
      lease_expires_at: null,
      error_code: errorCode,
      error_message: errorMessage,
    })
    .eq("id", job.id)
    .eq("user_id", context.userId)
    .eq("pc_helper_id", context.helperId)
    .eq("status", "running")
    .eq("lease_owner", `pc-helper:${context.helperId}`)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    logHelperError("fail job", error);
    return plainError("job_not_leased", "This job could not be updated by this PC.", 409);
  }
  if (job.story_day_id && !canRetry) {
    await context.admin
      .from("story_days")
      .update({ status: "failed" })
      .eq("id", job.story_day_id)
      .eq("user_id", context.userId);
  }
  return json({
    ok: true,
    jobId: job.id,
    status: canRetry ? "queued" : "failed",
    willRetry: canRetry,
  });
}
