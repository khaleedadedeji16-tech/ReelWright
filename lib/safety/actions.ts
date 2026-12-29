"use server";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { createClient } from "@/lib/supabase/server";
import {
  isMissingAccountSafetyError,
  parseReportCategory,
  validateReportDetails,
} from "./validation";

export type SafetyReportState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not send that report. Please check the form and try again.";
const NOT_FOUND = "That item was not found in your account. It may have been deleted.";
const SETUP_NEEDED =
  "This kind of report needs one setup step first. The owner needs to run migrations 0011 and 0014 in the test Supabase project, then try again.";

type Supabase = Awaited<ReturnType<typeof createClient>>;

function logReportError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[safety report] ${label} failed`, detail);
}

function optionalId(
  formData: FormData,
  name: string,
): string | null | "invalid" {
  const value = formText(formData, name);
  if (!value) return null;
  return isUuid(value) ? value : "invalid";
}

async function ownsRow(
  supabase: Supabase,
  table: "story_plans" | "scheduled_posts" | "jobs" | "personas" | "voices",
  id: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) logReportError(`ownership check ${table}`, error);
  return Boolean(data);
}

/**
 * Send a safety report to the owner. The reporter is always the signed-in
 * user (never taken from the form). Optional story/post/job/persona
 * context must be the reporter's own work (a reported voice must be in
 * the reporter's account; reports about other people's public content
 * can be sent as general reports with details); the database policy checks
 * the same thing again. Blocked and closed accounts may still report:
 * this is one of their appeal routes, so there is deliberately no
 * account-status check here.
 */
export async function createSafetyReport(
  _previous: SafetyReportState,
  formData: FormData,
): Promise<SafetyReportState> {
  const roleValue = formData.get("role");
  const role =
    roleValue === "author" || roleValue === "creator" || roleValue === "fanvue"
      ? roleValue
      : null;
  if (!role) return { error: SAVE_FAILED };
  const viewer = await requireAccess(`/${role}/settings`);

  const category = parseReportCategory(formText(formData, "category"));
  const details = formText(formData, "details");
  const storyPlanId = optionalId(formData, "storyPlanId");
  const scheduledPostId = optionalId(formData, "scheduledPostId");
  const jobId = optionalId(formData, "jobId");
  const personaId = optionalId(formData, "personaId");
  const voiceId = optionalId(formData, "voiceId");

  const fieldErrors: Record<string, string> = {};
  if (!category) fieldErrors.category = "Choose what kind of problem this is.";
  const detailsError = validateReportDetails(details);
  if (detailsError) fieldErrors.details = detailsError;
  if (
    storyPlanId === "invalid" ||
    scheduledPostId === "invalid" ||
    jobId === "invalid" ||
    personaId === "invalid" ||
    voiceId === "invalid"
  ) {
    return { error: NOT_FOUND };
  }
  if (Object.keys(fieldErrors).length > 0 || !category) return { fieldErrors };

  const supabase = await createClient();
  const contextChecks: Array<
    ["story_plans" | "scheduled_posts" | "jobs" | "personas" | "voices", string | null]
  > = [
    ["story_plans", storyPlanId],
    ["scheduled_posts", scheduledPostId],
    ["jobs", jobId],
    ["personas", personaId],
    ["voices", voiceId],
  ];
  for (const [table, id] of contextChecks) {
    if (id && !(await ownsRow(supabase, table, id, viewer.id))) {
      return { error: NOT_FOUND };
    }
  }

  const hasContext = Boolean(storyPlanId || scheduledPostId || jobId || personaId || voiceId);
  // Story/job context columns arrive with migration 0011; only send them
  // when used, so a plain report still works before it is run.
  const { error } = await supabase.from("safety_reports").insert({
    reporter_user_id: viewer.id,
    // Linked own work: the subject is the owner of that work. A general
    // report names nobody and stands on its details (migration 0011).
    subject_user_id: hasContext ? viewer.id : null,
    persona_id: personaId,
    scheduled_post_id: scheduledPostId,
    ...(storyPlanId ? { story_plan_id: storyPlanId } : {}),
    ...(jobId ? { job_id: jobId } : {}),
    ...(voiceId ? { voice_id: voiceId } : {}),
    reason_code: category,
    details,
  });
  if (error) {
    logReportError("create report", error);
    // Before migration 0011 a general report (no linked item) also fails
    // the old subject check; that is the same setup step.
    const setupNeeded =
      isMissingAccountSafetyError(error) ||
      (!hasContext && error.code === "23514");
    return { error: setupNeeded ? SETUP_NEEDED : SAVE_FAILED };
  }

  revalidatePath("/admin/safety");
  return {
    saved: "Thank you. Your report was sent to the owner, who will look at it in the safety queue.",
  };
}
