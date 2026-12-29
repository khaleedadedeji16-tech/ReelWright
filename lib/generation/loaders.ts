import "server-only";

import type { Viewer } from "@/lib/auth/session";
import { listCharacters, listPersonas } from "@/lib/content/loaders";
import type { Tables } from "@/lib/database.types";
import { loadMoneyPage } from "@/lib/money/loaders";
import { createClient } from "@/lib/supabase/server";
import {
  generationEntitlement,
  isMissingGenerationTableError,
  type GenerationEntitlement,
  type GenerationRole,
} from "./catalog";

export type GenerationRequest = Tables<"generation_requests">;
export type Voice = Tables<"voices">;

export type StudioCastOption = {
  id: string;
  kind: "character" | "persona";
  name: string;
  detail: string | null;
  approvalStatus?: string;
};

export type StudioData = {
  role: GenerationRole;
  planCode: string;
  planName: string;
  entitlement: GenerationEntitlement;
  castOptions: StudioCastOption[];
  voices: Voice[];
  requests: GenerationRequest[];
  setupNeeded: boolean;
  failed: boolean;
  readyPower: boolean;
  liveRecipeKeys: string[];
};

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[generation] ${label} failed`, detail);
}

export async function loadStudioData(
  viewer: Viewer,
  role: GenerationRole,
): Promise<StudioData> {
  const supabase = await createClient();
  const [money, characters, personas, voicesResult, requestsResult, helpers, gpu, templates] =
    await Promise.all([
      loadMoneyPage(viewer),
      role === "fanvue" ? Promise.resolve([]) : listCharacters(viewer),
      role === "fanvue" ? listPersonas(viewer) : Promise.resolve([]),
      supabase
        .from("voices")
        .select("*")
        .eq("user_id", viewer.id)
        .neq("status", "deleted")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("generation_requests")
        .select("*")
        .eq("user_id", viewer.id)
        .eq("audience", role)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("pc_helpers")
        .select("id")
        .eq("user_id", viewer.id)
        .eq("status", "ready")
        .eq("is_ready", true)
        .limit(1),
      supabase
        .from("gpu_connections")
        .select("id")
        .eq("user_id", viewer.id)
        .eq("provider", "runpod")
        .eq("status", "active")
        .limit(1),
      supabase
        .from("workflow_templates")
        .select("recipe_key")
        .eq("status", "live")
        .eq("is_active", true)
        .limit(50),
    ]);

  let setupNeeded = false;
  let failed = false;
  for (const [label, result] of [
    ["voices", voicesResult],
    ["generation requests", requestsResult],
  ] as const) {
    if (result.error) {
      logError(label, result.error);
      if (isMissingGenerationTableError(result.error)) setupNeeded = true;
      else failed = true;
    }
  }
  for (const [label, result] of [
    ["pc helpers", helpers],
    ["gpu connections", gpu],
    ["workflow templates", templates],
  ] as const) {
    if (result.error) logError(label, result.error);
  }

  const planCode = money.currentPlan?.code ?? "free";
  const castOptions: StudioCastOption[] =
    role === "fanvue"
      ? personas.map((persona) => ({
          id: persona.id,
          kind: "persona" as const,
          name: persona.name,
          detail: persona.look_description,
          approvalStatus: persona.approval_status,
        }))
      : characters.map((character) => ({
          id: character.id,
          kind: "character" as const,
          name: character.name,
          detail: character.description,
        }));

  return {
    role,
    planCode,
    planName: money.limitsPlanName,
    entitlement: generationEntitlement(planCode),
    castOptions,
    voices: voicesResult.data ?? [],
    requests: requestsResult.data ?? [],
    setupNeeded,
    failed: failed && !setupNeeded,
    readyPower: Boolean(helpers.data?.length || gpu.data?.length),
    liveRecipeKeys: (templates.data ?? [])
      .map((row) => row.recipe_key)
      .filter((key): key is string => Boolean(key)),
  };
}
