"use server";

import { revalidatePath } from "next/cache";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import type { Json } from "@/lib/database.types";
import { RECIPE_1_PACK, recipe1ImportValues } from "@/lib/recipes/recipe-1";
import { validateRecipePack } from "@/lib/recipes/recipe-pack";
import { createAdminClient } from "@/lib/supabase/admin";
import { writeAdminAudit } from "./audit";
import {
  isRecipeKind,
  isRecipeStatus,
  isRecipeTestStatus,
  parseJsonObject,
  parsePositiveInt,
  validateRecipeKey,
  validateTestCounts,
} from "./recipe-validation";

export type RecipeFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not save that recipe. Check the form and try again.";
const SETUP_NEEDED =
  "Recipe tables are not set up in this database yet. Run migration 0009 in the test Supabase project first.";

async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireAccess("/admin/recipes");
  if (!viewer.isAdmin) throw new Error("Admin access required.");
  return viewer;
}

function logAdminError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[admin recipes] ${label} failed`, detail);
}

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "42P01" || code === "PGRST205" || /does not exist|schema cache/i.test(message);
}

export async function saveRecipe(
  _previous: RecipeFormState,
  formData: FormData,
): Promise<RecipeFormState> {
  const viewer = await requireAdmin();
  const id = formText(formData, "id");
  const name = formText(formData, "name");
  const kind = formText(formData, "kind");
  const status = formText(formData, "status");
  const recipeKey = formText(formData, "recipeKey").toLowerCase();
  const versionText = formText(formData, "version");
  const minHelperVersion = formText(formData, "minHelperVersion");

  const fieldErrors: Record<string, string> = {};
  if (id && !isUuid(id)) return { error: SAVE_FAILED };
  if (!name || name.length > 120) fieldErrors.name = "Give the recipe a name (120 characters or fewer).";
  if (!isRecipeKind(kind)) fieldErrors.kind = "Choose image or video shot.";
  if (!isRecipeStatus(status)) fieldErrors.status = "Choose a recipe status.";
  const keyError = validateRecipeKey(recipeKey);
  if (keyError) fieldErrors.recipeKey = keyError;
  const version = parsePositiveInt(versionText, "Version", 10_000);
  if (!version) fieldErrors.version = "Version must be a whole number like 1.";
  if (minHelperVersion.length > 40) fieldErrors.minHelperVersion = "Use 40 characters or fewer.";

  const workflow = parseJsonObject(formText(formData, "workflow"), "Workflow JSON");
  if ("error" in workflow) fieldErrors.workflow = workflow.error;
  const inputMap = parseJsonObject(formText(formData, "inputMap"), "Input map JSON", 50_000);
  if ("error" in inputMap) fieldErrors.inputMap = inputMap.error;
  const modelManifest = parseJsonObject(
    formText(formData, "modelManifest"),
    "Model manifest JSON",
    50_000,
  );
  if ("error" in modelManifest) fieldErrors.modelManifest = modelManifest.error;
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  if (!isRecipeKind(kind) || !isRecipeStatus(status) || !version) return { error: SAVE_FAILED };
  if ("error" in workflow || "error" in inputMap || "error" in modelManifest) {
    return { error: SAVE_FAILED };
  }

  const now = new Date().toISOString();
  const values = {
    name,
    kind,
    status,
    recipe_key: recipeKey,
    version,
    workflow: workflow.value as Json,
    input_map: inputMap.value as Json,
    model_manifest: modelManifest.value as Json,
    min_helper_version: minHelperVersion || null,
    is_active: status === "live",
    ...(status === "live"
      ? { approved_at: now, approved_by: viewer.id, locked_at: now }
      : {}),
  };

  const admin = createAdminClient();
  const result = id
    ? await admin.from("workflow_templates").update(values).eq("id", id).select("id").maybeSingle()
    : await admin.from("workflow_templates").insert(values).select("id").single();
  if (result.error || !result.data) {
    logAdminError("save recipe", result.error);
    return { error: isMissingTable(result.error) ? SETUP_NEEDED : SAVE_FAILED };
  }

  await admin.from("admin_audit_log").insert({
    actor_user_id: viewer.id,
    action: id ? "recipe.update" : "recipe.create",
    target_table: "workflow_templates",
    target_id: result.data.id,
    metadata: { recipeKey, version, status },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/recipes");
  return {
    saved:
      status === "live"
        ? "Recipe saved and live. New story jobs can use it. Do not change it in the middle of a user's story; make a new version instead."
        : "Recipe saved. It is not live, so user jobs will not use it yet.",
  };
}

export async function addRecipeTestResult(
  _previous: RecipeFormState,
  formData: FormData,
): Promise<RecipeFormState> {
  const viewer = await requireAdmin();
  const templateId = formText(formData, "workflowTemplateId");
  const status = formText(formData, "status");
  const total = Number(formText(formData, "totalVideos"));
  const good = Number(formText(formData, "goodVideos"));
  const failed = Number(formText(formData, "failedVideos"));
  const averageText = formText(formData, "averageSeconds");
  const costText = formText(formData, "totalCostUsd");
  const notes = formText(formData, "notes");

  if (!isUuid(templateId)) return { error: "Choose a recipe first." };
  const fieldErrors: Record<string, string> = {};
  if (!isRecipeTestStatus(status)) fieldErrors.status = "Choose a test status.";
  if (![total, good, failed].every((n) => Number.isInteger(n) && n >= 0 && n <= 100_000)) {
    fieldErrors.totalVideos = "Counts must be whole numbers.";
  } else {
    const countError = validateTestCounts(total, good, failed);
    if (countError) fieldErrors.totalVideos = countError;
  }
  const averageSeconds = averageText ? Number(averageText) : null;
  if (averageSeconds !== null && (!Number.isFinite(averageSeconds) || averageSeconds < 0)) {
    fieldErrors.averageSeconds = "Average seconds must be zero or more.";
  }
  const totalCostUsd = costText ? Number(costText) : 0;
  if (!Number.isFinite(totalCostUsd) || totalCostUsd < 0) {
    fieldErrors.totalCostUsd = "Cost must be zero or more.";
  }
  if (notes.length > 2000) fieldErrors.notes = "Use 2000 characters or fewer.";
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  if (!isRecipeTestStatus(status)) return { error: SAVE_FAILED };

  const admin = createAdminClient();
  const { data: template } = await admin
    .from("workflow_templates")
    .select("id")
    .eq("id", templateId)
    .maybeSingle();
  if (!template) return { error: "That recipe was not found." };

  const now = new Date().toISOString();
  const { error } = await admin.from("recipe_test_results").insert({
    workflow_template_id: templateId,
    tested_by: viewer.id,
    status,
    total_videos: total,
    good_videos: good,
    failed_videos: failed,
    average_seconds: averageSeconds,
    total_cost_usd: totalCostUsd,
    notes: notes || null,
    started_at: now,
    finished_at: status === "running" ? null : now,
  });
  if (error) {
    logAdminError("add recipe test result", error);
    return { error: isMissingTable(error) ? SETUP_NEEDED : SAVE_FAILED };
  }
  revalidatePath("/admin/recipes");
  return { saved: "Test result saved." };
}

/**
 * Import the Recipe 1 pack metadata (recipes/recipe-1, lib/recipes).
 *
 * Idempotent-ish: inserts recipe-1 v1, or refreshes its metadata if it
 * already exists. It always lands as "testing" and inactive — importing
 * can never make a recipe live. If recipe-1 v1 is already live/active,
 * nothing is changed (no downgrade); a paused/retired recipe keeps its
 * status. The pack is still a template (placeholder models/checksums/
 * node ids), which the saved message says plainly.
 */
export async function importRecipe1Pack(
  _previous: RecipeFormState,
  _formData: FormData,
): Promise<RecipeFormState> {
  const viewer = await requireAdmin();
  void _previous;
  void _formData;

  const validation = validateRecipePack(RECIPE_1_PACK);
  if (!validation.ok) {
    logAdminError("import recipe 1 pack validation", { message: validation.errors.join("; ") });
    return { error: "The Recipe 1 pack in the code is not valid. Nothing was imported." };
  }

  const admin = createAdminClient();
  const { data: existing, error: lookupError } = await admin
    .from("workflow_templates")
    .select("id, status, is_active")
    .eq("recipe_key", RECIPE_1_PACK.recipeKey)
    .eq("version", RECIPE_1_PACK.version)
    .maybeSingle();
  if (lookupError) {
    logAdminError("import recipe 1 pack lookup", lookupError);
    return { error: isMissingTable(lookupError) ? SETUP_NEEDED : SAVE_FAILED };
  }

  if (existing && (existing.status === "live" || existing.is_active)) {
    await writeAdminAudit(admin, viewer, "recipe.import_pack_skipped_live", "workflow_templates", existing.id, {
      recipeKey: RECIPE_1_PACK.recipeKey,
      version: RECIPE_1_PACK.version,
      status: existing.status,
    });
    return {
      saved:
        "Recipe 1 v1 is already live, so the import changed nothing. To change a live recipe, make a new version instead.",
    };
  }

  const values = recipe1ImportValues();
  const row = {
    name: values.name,
    kind: values.kind,
    recipe_key: values.recipe_key,
    version: values.version,
    // A paused/retired recipe keeps the owner's status decision; the
    // import only refreshes metadata and never switches anything on.
    status:
      existing && (existing.status === "paused" || existing.status === "retired")
        ? existing.status
        : values.status,
    is_active: false,
    min_helper_version: values.min_helper_version,
    workflow: values.workflow as Json,
    input_map: values.input_map as Json,
    model_manifest: values.model_manifest as Json,
  };

  const result = existing
    ? await admin
        .from("workflow_templates")
        .update(row)
        .eq("id", existing.id)
        .select("id, status")
        .maybeSingle()
    : await admin.from("workflow_templates").insert(row).select("id, status").single();
  if (result.error || !result.data) {
    logAdminError("import recipe 1 pack", result.error);
    return { error: isMissingTable(result.error) ? SETUP_NEEDED : SAVE_FAILED };
  }

  await writeAdminAudit(
    admin,
    viewer,
    existing ? "recipe.import_pack_update" : "recipe.import_pack_create",
    "workflow_templates",
    result.data.id,
    {
      recipeKey: RECIPE_1_PACK.recipeKey,
      version: RECIPE_1_PACK.version,
      status: result.data.status,
      packReady: validation.ready,
      readinessBlockers: validation.readinessBlockers.length,
    },
  );

  revalidatePath("/admin");
  revalidatePath("/admin/recipes");
  return {
    saved: validation.ready
      ? `Recipe 1 pack ${existing ? "updated" : "imported"} as testing and off. Run the 20-video test, then set it live by hand when it passes.`
      : `Recipe 1 pack ${existing ? "updated" : "imported"} as testing and off. It is still a template: real models, checksums and ComfyUI node ids must replace the placeholders, then it needs the 20-video test before it can go live.`,
  };
}
