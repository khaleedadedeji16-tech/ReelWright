"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type QueueJobState = {
  error?: string;
  saved?: string;
};

const SETUP_NEEDED =
  "Video jobs are not finished in this database yet. The owner needs to run migrations 0009 and 0010 in the test Supabase project.";
const FANVUE_LOCKED =
  "Fanvue video making is locked until age check and persona approval both pass. Nothing was queued.";

function logJobError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[job action] ${label} failed`, detail);
}

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "42P01" || code === "PGRST205" || /does not exist|schema cache/i.test(message);
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && "code" in error && String(error.code) === "23505",
  );
}

export async function queueStoryDayJob(
  _previous: QueueJobState,
  formData: FormData,
): Promise<QueueJobState> {
  const roleValue = formData.get("role");
  const role =
    roleValue === "author" || roleValue === "creator" || roleValue === "fanvue"
      ? roleValue
      : null;
  const storyPlanId = formText(formData, "storyPlanId");
  const storyDayId = formText(formData, "storyDayId");
  if (!role || !isUuid(storyPlanId) || !isUuid(storyDayId)) {
    return { error: "We could not find that story day." };
  }
  const viewer = await requireAccess(`/${role}/story-plans/${storyPlanId}`);
  const supabase = await createClient();

  const { data: plan, error: planError } = await supabase
    .from("story_plans")
    .select(
      "id, user_id, audience, goal, title, book_id, character_id, persona_id, workflow_template_id, recipe_version, destination_url",
    )
    .eq("id", storyPlanId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (planError) {
    logJobError("load story plan", planError);
    return { error: isMissingTable(planError) ? SETUP_NEEDED : "We could not load that story." };
  }
  if (!plan || plan.audience !== role) return { error: "We could not find that story." };

  const { data: day, error: dayError } = await supabase
    .from("story_days")
    .select(
      "id, user_id, story_plan_id, day_number, title, scene_prompt, voiceover_line, hook, caption, hashtags, status",
    )
    .eq("id", storyDayId)
    .eq("story_plan_id", storyPlanId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (dayError) {
    logJobError("load story day", dayError);
    return { error: isMissingTable(dayError) ? SETUP_NEEDED : "We could not load that story day." };
  }
  if (!day) return { error: "We could not find that story day." };
  if (!day.scene_prompt?.trim()) {
    return { error: "Write the scene words for this day first, then make the video." };
  }

  // Fanvue lock: no generation at all until the 18+ declaration, the real
  // age/ID check and persona approval have all passed.
  if (role === "fanvue") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("age_confirmed, id_check_status")
      .eq("id", viewer.id)
      .maybeSingle();
    let personaApproved = false;
    if (plan.persona_id) {
      const { data: persona } = await supabase
        .from("personas")
        .select("id, approval_status")
        .eq("id", plan.persona_id)
        .eq("user_id", viewer.id)
        .maybeSingle();
      personaApproved = persona?.approval_status === "approved";
    }
    if (!profile?.age_confirmed || profile.id_check_status !== "passed" || !personaApproved) {
      return { error: FANVUE_LOCKED };
    }
  }

  // Duplicate guard in app code; migration 0010 adds the database backstop.
  const { data: activeJobs, error: activeError } = await supabase
    .from("jobs")
    .select("id, status")
    .eq("user_id", viewer.id)
    .eq("story_day_id", storyDayId)
    .in("status", ["queued", "running"])
    .limit(1);
  if (activeError) {
    logJobError("check active job", activeError);
    return { error: isMissingTable(activeError) ? SETUP_NEEDED : "We could not check this video job." };
  }
  if (activeJobs && activeJobs.length > 0) {
    return { saved: "This video is already waiting or being made. You do not need to queue it again." };
  }

  // Recipe: the plan's assigned live recipe, else the single live recipe.
  let templateQuery = supabase
    .from("workflow_templates")
    .select("id, name, kind, version, workflow, input_map, recipe_key, status, model_manifest, is_active")
    .eq("status", "live")
    .eq("is_active", true)
    .limit(2);
  if (plan.workflow_template_id) {
    templateQuery = templateQuery.eq("id", plan.workflow_template_id);
  }
  const { data: templates, error: templateError } = await templateQuery;
  if (templateError) {
    logJobError("load recipe", templateError);
    return { error: isMissingTable(templateError) ? SETUP_NEEDED : "We could not load the video recipe." };
  }
  if (!templates || templates.length === 0) {
    return {
      error:
        "No live video recipe is ready yet. The owner needs to add and test a recipe in the admin room, then set it live.",
    };
  }
  if (!plan.workflow_template_id && templates.length > 1) {
    return {
      error:
        "More than one live recipe exists, and this story has no recipe chosen. The owner needs to choose one recipe for this story.",
    };
  }
  const template = templates[0];

  // Power: a ready PC first, then a tested RunPod. Saved-but-untested
  // RunPod connections are never treated as ready.
  const [{ data: helpers, error: helperError }, { data: gpuConnections, error: gpuError }] =
    await Promise.all([
      supabase
        .from("pc_helpers")
        .select("id, name, status, is_ready, last_seen_at")
        .eq("user_id", viewer.id)
        .eq("status", "ready")
        .eq("is_ready", true)
        .order("last_seen_at", { ascending: false })
        .limit(1),
      supabase
        .from("gpu_connections")
        .select("id, provider, status, display_name")
        .eq("user_id", viewer.id)
        .eq("provider", "runpod")
        .eq("status", "active")
        .order("last_checked_at", { ascending: false })
        .limit(1),
    ]);
  if (helperError || gpuError) {
    logJobError("load power for job", helperError ?? gpuError);
    return { error: isMissingTable(helperError ?? gpuError) ? SETUP_NEEDED : "We could not check your power." };
  }
  const helper = helpers?.[0] ?? null;
  const gpuConnection = gpuConnections?.[0] ?? null;
  if (!helper && !gpuConnection) {
    return {
      error: `Connect your power first. Pair your PC or save and test your RunPod on the Connect power page, then come back.`,
    };
  }

  const admin = createAdminClient();
  if (!plan.workflow_template_id) {
    await admin
      .from("story_plans")
      .update({ workflow_template_id: template.id, recipe_version: template.version })
      .eq("id", plan.id)
      .eq("user_id", viewer.id);
  }

  const input = {
    audience: plan.audience,
    goal: plan.goal,
    storyTitle: plan.title,
    dayNumber: day.day_number,
    title: day.title,
    scenePrompt: day.scene_prompt,
    voiceoverText: day.voiceover_line,
    hook: day.hook,
    caption: day.caption,
    hashtags: day.hashtags,
    bookId: plan.book_id,
    characterId: plan.character_id,
    personaId: plan.persona_id,
    destinationUrl: plan.destination_url,
  };
  const workflowSnapshot = {
    recipeKey: template.recipe_key,
    recipeName: template.name,
    recipeVersion: template.version,
    kind: template.kind,
    workflow: template.workflow,
    inputMap: template.input_map,
    modelManifest: template.model_manifest,
  };

  const { error: jobError } = await admin.from("jobs").insert({
    user_id: viewer.id,
    kind: template.kind === "image" ? "image" : "video_shot",
    status: "queued",
    gpu_source: helper ? "own_pc" : "own_runpod",
    priority: 0,
    input,
    attempt_count: 0,
    max_attempts: 3,
    idempotency_key: `story-day:${storyDayId}:${randomUUID()}`,
    story_day_id: storyDayId,
    workflow_template_id: template.id,
    recipe_version: template.version,
    workflow_snapshot: workflowSnapshot,
    pc_helper_id: helper?.id ?? null,
    gpu_connection_id: helper ? null : (gpuConnection?.id ?? null),
  });
  if (jobError) {
    logJobError("create job", jobError);
    if (isUniqueViolation(jobError)) {
      return { saved: "This video is already waiting or being made. You do not need to queue it again." };
    }
    return { error: isMissingTable(jobError) ? SETUP_NEEDED : "We could not queue this video. Try again." };
  }

  await admin
    .from("story_days")
    .update({ status: "generating" })
    .eq("id", storyDayId)
    .eq("user_id", viewer.id);

  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/story-plans/${storyPlanId}`);
  return {
    saved: helper
      ? `Queued. Your PC (${helper.name}) will pick it up when the Helper app checks in. Keep the PC on and awake.`
      : "Queued for your tested RunPod connection. The RunPod test-job runner is the next build step, so it will wait safely until then.",
  };
}
