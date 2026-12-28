import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { isMissingStoryTableError, type ContentRole } from "./validation";

export type Book = Tables<"books">;
export type Character = Tables<"characters">;
export type Persona = Tables<"personas">;
export type Project = Tables<"projects">;
export type StoryPlan = Tables<"story_plans">;
export type StoryDay = Tables<"story_days">;

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[content] ${label} query failed`, detail);
}

export async function listBooks(viewer: Viewer): Promise<Book[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) logError("books", error);
  return data ?? [];
}

export async function getBook(viewer: Viewer, id: string): Promise<Book | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) logError("book", error);
  return data;
}

export async function listCharacters(viewer: Viewer): Promise<Character[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("characters")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) logError("characters", error);
  return data ?? [];
}

export async function getCharacter(viewer: Viewer, id: string): Promise<Character | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("characters")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) logError("character", error);
  return data;
}

export async function listPersonas(viewer: Viewer): Promise<Persona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("personas")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) logError("personas", error);
  return data ?? [];
}

export async function getPersona(viewer: Viewer, id: string): Promise<Persona | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("personas")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) logError("persona", error);
  return data;
}

export async function listProjects(viewer: Viewer): Promise<Project[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) logError("projects", error);
  return data ?? [];
}

export async function getProject(viewer: Viewer, id: string): Promise<Project | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) logError("project", error);
  return data;
}

export type StoryPlansResult = {
  plans: StoryPlan[];
  setupNeeded: boolean;
  failed: boolean;
};

export async function listStoryPlans(
  viewer: Viewer,
  role: ContentRole,
): Promise<StoryPlansResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("story_plans")
    .select("*")
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) {
    logError("story_plans", error);
    return { plans: [], setupNeeded: isMissingStoryTableError(error), failed: true };
  }
  return { plans: data ?? [], setupNeeded: false, failed: false };
}

export type StoryPlanDetailResult = {
  plan: StoryPlan | null;
  days: StoryDay[];
  activeJobDayIds: string[];
  setupNeeded: boolean;
  failed: boolean;
};

export async function getStoryPlanDetail(
  viewer: Viewer,
  role: ContentRole,
  id: string,
): Promise<StoryPlanDetailResult> {
  const supabase = await createClient();
  const { data: plan, error } = await supabase
    .from("story_plans")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .maybeSingle();
  if (error) {
    logError("story_plan", error);
    return { plan: null, days: [], activeJobDayIds: [], setupNeeded: isMissingStoryTableError(error), failed: true };
  }
  if (!plan) return { plan: null, days: [], activeJobDayIds: [], setupNeeded: false, failed: false };

  const { data: days, error: daysError } = await supabase
    .from("story_days")
    .select("*")
    .eq("story_plan_id", plan.id)
    .eq("user_id", viewer.id)
    .order("day_number", { ascending: true })
    .limit(90);
  if (daysError) {
    logError("story_days", daysError);
    return {
      plan,
      days: [],
      activeJobDayIds: [],
      setupNeeded: isMissingStoryTableError(daysError),
      failed: true,
    };
  }
  const dayRows = days ?? [];
  let activeJobDayIds: string[] = [];
  if (dayRows.length > 0) {
    const { data: activeJobs, error: jobsError } = await supabase
      .from("jobs")
      .select("story_day_id")
      .eq("user_id", viewer.id)
      .in("story_day_id", dayRows.map((day) => day.id))
      .in("status", ["queued", "running"])
      .limit(90);
    if (jobsError) logError("active story jobs", jobsError);
    activeJobDayIds = (activeJobs ?? [])
      .map((job) => job.story_day_id)
      .filter((id): id is string => Boolean(id));
  }
  return { plan, days: dayRows, activeJobDayIds, setupNeeded: false, failed: false };
}

export async function getFanvueSafety(viewer: Viewer) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("age_confirmed, id_check_status")
    .eq("id", viewer.id)
    .maybeSingle();
  if (error) logError("fanvue safety profile", error);
  return {
    ageConfirmed: data?.age_confirmed ?? false,
    idCheckStatus: data?.id_check_status ?? "not_started",
  };
}
