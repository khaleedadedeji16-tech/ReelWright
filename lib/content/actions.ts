"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import type { Enums } from "@/lib/database.types";
import { accountUseError } from "@/lib/safety/server";
import { loadEffectiveLimits } from "@/lib/money/loaders";
import { checkLimit } from "@/lib/money/validation";
import { createClient } from "@/lib/supabase/server";
import {
  addDays,
  buildStoryDaySeeds,
  formText,
  isContentRole,
  isMissingStoryTableError,
  isUuid,
  oneOf,
  optionalText,
  parseDateOnly,
  parseHashtags,
  parsePlannedDays,
  storyEndsOn,
  validateDestinationUrl,
  validateText,
  STORY_GOALS,
  type ContentRole,
} from "./validation";

export type ContentFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

const SETUP_NEEDED =
  "Story plans are not set up in this database yet. The owner needs to run migration 0009 in the test Supabase project, then try again.";
const SAVE_FAILED = "We could not save that. Please check the form and try again.";
const NOT_FOUND = "That item was not found in your account. It may have been deleted.";

function roleFromForm(formData: FormData): ContentRole | null {
  const role = formData.get("role");
  return isContentRole(role) ? role : null;
}

async function viewerForRole(role: ContentRole): Promise<Viewer> {
  // Actions are untrusted entry points: re-check role access here, not
  // only on the page that rendered the form. Admins may open each area,
  // but all rows below are still filtered to the admin's own user_id.
  return requireAccess(`/${role}`);
}

/**
 * Blocked/closed accounts cannot create or edit content. Deletes stay
 * allowed (cleanup), and Settings/Help stay open for an appeal. Fanvue
 * story planning itself is allowed before the adult lock passes: only
 * making videos and Fanvue-only posting are locked (jobs/engagement).
 */
async function accountGate(
  supabase: Supabase,
  viewer: Viewer,
): Promise<ContentFormState | null> {
  const error = await accountUseError(supabase, viewer);
  return error ? { error } : null;
}

function idFromForm(formData: FormData, name = "id"): string {
  const id = formText(formData, name);
  return isUuid(id) ? id : "";
}

function optionalId(formData: FormData, name: string): string | null | "invalid" {
  const value = formText(formData, name);
  if (!value) return null;
  return isUuid(value) ? value : "invalid";
}

function fieldError(field: string, message: string): ContentFormState {
  return { fieldErrors: { [field]: message } };
}

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[content action] ${label} failed`, detail);
}

async function ownsRow(
  supabase: Supabase,
  table: "books" | "characters" | "personas" | "projects",
  id: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) logActionError(`ownership check ${table}`, error);
  return Boolean(data);
}

// ---------------------------------------------------------------- books
export async function saveBook(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const viewer = await viewerForRole("author");
  const id = idFromForm(formData);
  const title = formText(formData, "title");
  const authorName = formText(formData, "authorName");
  const genre = formText(formData, "genre");
  const mood = formText(formData, "mood");
  const summary = formText(formData, "summary");
  const status = oneOf<Enums<"book_status">>(formText(formData, "status"), [
    "draft",
    "ready",
    "archived",
  ]);

  const fieldErrors: Record<string, string> = {};
  const titleError = validateText(title, "Book title", { required: true, max: 200 });
  if (titleError) fieldErrors.title = titleError;
  for (const [field, value, label, max] of [
    ["authorName", authorName, "Author name", 120],
    ["genre", genre, "Genre", 80],
    ["mood", mood, "Mood", 80],
    ["summary", summary, "Book summary", 2000],
  ] as const) {
    const error = validateText(value, label, { max });
    if (error) fieldErrors[field] = error;
  }
  if (!status) fieldErrors.status = "Choose a book status.";
  if (Object.keys(fieldErrors).length > 0 || !status) return { fieldErrors };

  const values = {
    title,
    author_name: optionalText(authorName),
    genre: optionalText(genre),
    mood: optionalText(mood),
    summary: optionalText(summary),
    status,
  };
  const supabase = await createClient();
  const query = id
    ? supabase.from("books").update(values).eq("id", id).eq("user_id", viewer.id)
    : supabase.from("books").insert({ ...values, user_id: viewer.id });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    logActionError("save book", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  revalidatePath("/author");
  revalidatePath("/author/books");
  redirect("/author/books");
}

export async function deleteBook(formData: FormData): Promise<void> {
  const viewer = await viewerForRole("author");
  const id = idFromForm(formData);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("books")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logActionError("delete book", error);
  }
  revalidatePath("/author");
  revalidatePath("/author/books");
  redirect("/author/books");
}

// ------------------------------------------------------------ characters
export async function saveCharacter(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const role = roleFromForm(formData);
  if (role !== "author" && role !== "creator") return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);
  const id = idFromForm(formData);
  const name = formText(formData, "name");
  const description = formText(formData, "description");
  const bookId = role === "author" ? optionalId(formData, "bookId") : null;

  const fieldErrors: Record<string, string> = {};
  const nameError = validateText(name, "Character name", { required: true, max: 120 });
  if (nameError) fieldErrors.name = nameError;
  const descriptionError = validateText(description, "Character notes", { max: 2000 });
  if (descriptionError) fieldErrors.description = descriptionError;
  if (bookId === "invalid") fieldErrors.bookId = "Choose one of your books, or no book.";
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();
  if (bookId && !(await ownsRow(supabase, "books", bookId, viewer.id))) {
    return fieldError("bookId", "Choose one of your books, or no book.");
  }

  const values =
    role === "author"
      ? { name, description: optionalText(description), book_id: bookId }
      : // Creator form has no book picker; do not unlink an existing book.
        { name, description: optionalText(description) };
  const query = id
    ? supabase.from("characters").update(values).eq("id", id).eq("user_id", viewer.id)
    : supabase.from("characters").insert({ ...values, user_id: viewer.id });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    logActionError("save character", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/characters`);
  redirect(`/${role}/characters`);
}

export async function deleteCharacter(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (role !== "author" && role !== "creator") redirect("/login");
  const viewer = await viewerForRole(role);
  const id = idFromForm(formData);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("characters")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logActionError("delete character", error);
  }
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/characters`);
  redirect(`/${role}/characters`);
}

// -------------------------------------------------------------- personas
export async function savePersona(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const viewer = await viewerForRole("fanvue");
  const id = idFromForm(formData);
  const name = formText(formData, "name");
  const lookDescription = formText(formData, "lookDescription");
  const kind = oneOf<Enums<"persona_kind">>(formText(formData, "kind"), [
    "verified_self",
    "ai_character",
  ]);

  const fieldErrors: Record<string, string> = {};
  const nameError = validateText(name, "Persona name", { required: true, max: 120 });
  if (nameError) fieldErrors.name = nameError;
  const lookError = validateText(lookDescription, "Look notes", { max: 2000 });
  if (lookError) fieldErrors.lookDescription = lookError;
  if (!kind) fieldErrors.kind = "Choose what kind of persona this is.";
  if (Object.keys(fieldErrors).length > 0 || !kind) return { fieldErrors };

  // approval_status is never sent: the database keeps it server/admin
  // controlled and resets an edited persona back to pending.
  const values = {
    name,
    kind,
    look_description: optionalText(lookDescription),
  };
  const supabase = await createClient();
  const gate = await accountGate(supabase, viewer);
  if (gate) return gate;
  const query = id
    ? supabase.from("personas").update(values).eq("id", id).eq("user_id", viewer.id)
    : supabase.from("personas").insert({ ...values, user_id: viewer.id });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    logActionError("save persona", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  revalidatePath("/fanvue");
  revalidatePath("/fanvue/personas");
  redirect("/fanvue/personas");
}

export async function deletePersona(formData: FormData): Promise<void> {
  const viewer = await viewerForRole("fanvue");
  const id = idFromForm(formData);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("personas")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logActionError("delete persona", error);
  }
  revalidatePath("/fanvue");
  revalidatePath("/fanvue/personas");
  redirect("/fanvue/personas");
}

// -------------------------------------------------------------- projects
export async function saveProject(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const viewer = await viewerForRole("creator");
  const id = idFromForm(formData);
  const title = formText(formData, "title");
  const currentStep = formText(formData, "currentStep");
  const kind = oneOf<Enums<"project_kind">>(formText(formData, "kind"), [
    "trailer",
    "short_video",
    "image_post",
    "carousel",
    "thumbnail",
    "feed_post",
    "paid_set",
    "clip",
    "teaser",
  ]);
  const status = oneOf<Enums<"project_status">>(formText(formData, "status"), [
    "draft",
    "in_progress",
    "completed",
    "archived",
  ]);
  const aspectRatio = oneOf<Enums<"aspect_ratio">>(formText(formData, "aspectRatio"), [
    "16:9",
    "9:16",
    "1:1",
    "4:5",
  ]);
  const lengthText = formText(formData, "targetLengthSeconds");
  const targetLength = lengthText ? Number(lengthText) : null;

  const fieldErrors: Record<string, string> = {};
  const titleError = validateText(title, "Project title", { required: true, max: 200 });
  if (titleError) fieldErrors.title = titleError;
  const stepError = validateText(currentStep, "Next step", { max: 200 });
  if (stepError) fieldErrors.currentStep = stepError;
  if (!kind) fieldErrors.kind = "Choose a project kind.";
  if (!status) fieldErrors.status = "Choose a project status.";
  if (formText(formData, "aspectRatio") && !aspectRatio) {
    fieldErrors.aspectRatio = "Choose a video shape.";
  }
  if (
    targetLength !== null &&
    (!Number.isInteger(targetLength) || targetLength < 1 || targetLength > 600)
  ) {
    fieldErrors.targetLengthSeconds = "Use a length from 1 to 600 seconds, or leave it empty.";
  }
  if (Object.keys(fieldErrors).length > 0 || !kind || !status) return { fieldErrors };

  const values = {
    title,
    kind,
    status,
    aspect_ratio: aspectRatio,
    target_length_seconds: targetLength,
    current_step: optionalText(currentStep),
  };
  const supabase = await createClient();
  const query = id
    ? supabase.from("projects").update(values).eq("id", id).eq("user_id", viewer.id)
    : supabase.from("projects").insert({ ...values, user_id: viewer.id });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    logActionError("save project", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  revalidatePath("/creator");
  revalidatePath("/creator/projects");
  redirect("/creator/projects");
}

export async function deleteProject(formData: FormData): Promise<void> {
  const viewer = await viewerForRole("creator");
  const id = idFromForm(formData);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("projects")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id);
    if (error) logActionError("delete project", error);
  }
  revalidatePath("/creator");
  revalidatePath("/creator/projects");
  redirect("/creator/projects");
}

// ------------------------------------------------------------ story plans
type StoryLinks = {
  bookId: string | null;
  characterId: string | null;
  personaId: string | null;
};

async function validateStoryLinks(
  supabase: Supabase,
  viewer: Viewer,
  role: ContentRole,
  links: StoryLinks,
): Promise<Record<string, string>> {
  const fieldErrors: Record<string, string> = {};
  if (role === "author") {
    if (!links.bookId) fieldErrors.bookId = "Choose the book for this story.";
    else if (!(await ownsRow(supabase, "books", links.bookId, viewer.id))) {
      fieldErrors.bookId = "Choose one of your books.";
    }
    if (links.characterId && !(await ownsRow(supabase, "characters", links.characterId, viewer.id))) {
      fieldErrors.characterId = "Choose one of your characters, or no character.";
    }
  }
  if (role === "creator") {
    if (links.characterId && !(await ownsRow(supabase, "characters", links.characterId, viewer.id))) {
      fieldErrors.characterId = "Choose one of your characters, or no character.";
    }
  }
  if (role === "fanvue") {
    if (!links.personaId) fieldErrors.personaId = "Choose the persona for this story.";
    else if (!(await ownsRow(supabase, "personas", links.personaId, viewer.id))) {
      fieldErrors.personaId = "Choose one of your personas.";
    }
  }
  return fieldErrors;
}

function storyLinksFromForm(formData: FormData): StoryLinks | "invalid" {
  const bookId = optionalId(formData, "bookId");
  const characterId = optionalId(formData, "characterId");
  const personaId = optionalId(formData, "personaId");
  if (bookId === "invalid" || characterId === "invalid" || personaId === "invalid") {
    return "invalid";
  }
  return { bookId, characterId, personaId };
}

export async function createStoryPlan(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);

  const title = formText(formData, "title");
  const destinationUrl = formText(formData, "destinationUrl");
  const plannedDays = parsePlannedDays(formText(formData, "plannedDays") || "14");
  const startsOn = parseDateOnly(formText(formData, "startsOn"));
  const links = storyLinksFromForm(formData);

  const fieldErrors: Record<string, string> = {};
  const titleError = validateText(title, "Story title", { required: true, max: 200 });
  if (titleError) fieldErrors.title = titleError;
  const destinationError = validateDestinationUrl(destinationUrl, {
    required: role !== "creator",
  });
  if (destinationError) fieldErrors.destinationUrl = destinationError;
  if (!plannedDays) fieldErrors.plannedDays = "Choose from 1 to 30 days. 14 is a good start.";
  if (!startsOn) fieldErrors.startsOn = "Choose a start date.";
  if (links === "invalid") fieldErrors.bookId = "Choose from your own saved items.";
  if (Object.keys(fieldErrors).length > 0 || !plannedDays || !startsOn || links === "invalid") {
    return { fieldErrors };
  }

  const supabase = await createClient();
  const gate = await accountGate(supabase, viewer);
  if (gate) return gate;
  const linkErrors = await validateStoryLinks(supabase, viewer, role, links);
  if (Object.keys(linkErrors).length > 0) return { fieldErrors: linkErrors };

  // Plan limit: open story plans (draft/active/paused). Free defaults
  // apply until a paid plan exists; missing money tables never block.
  const { count: openPlans, error: countError } = await supabase
    .from("story_plans")
    .select("id", { count: "exact", head: true })
    .eq("user_id", viewer.id)
    .in("status", ["draft", "active", "paused"]);
  if (countError) {
    logActionError("count open story plans", countError);
    return { error: isMissingStoryTableError(countError) ? SETUP_NEEDED : SAVE_FAILED };
  }
  const { limits } = await loadEffectiveLimits(viewer);
  const limitCheck = checkLimit(limits, "storyPlans", openPlans ?? 0);
  if (!limitCheck.allowed) {
    return {
      error: `${limitCheck.reason} Finish or delete an open story plan, or see Plans in the menu.`,
    };
  }

  const { data: plan, error: planError } = await supabase
    .from("story_plans")
    .insert({
      user_id: viewer.id,
      audience: role,
      goal: STORY_GOALS[role],
      title,
      book_id: role === "author" ? links.bookId : null,
      character_id: role === "fanvue" ? null : links.characterId,
      persona_id: role === "fanvue" ? links.personaId : null,
      destination_url: optionalText(destinationUrl),
      starts_on: startsOn,
      ends_on: storyEndsOn(startsOn, plannedDays),
      planned_days: plannedDays,
      time_zone: viewer.timeZone || "UTC",
    })
    .select("id")
    .maybeSingle();

  if (planError || !plan) {
    logActionError("create story plan", planError);
    return { error: isMissingStoryTableError(planError) ? SETUP_NEEDED : SAVE_FAILED };
  }

  const days = buildStoryDaySeeds(plannedDays, startsOn).map((seed) => ({
    ...seed,
    user_id: viewer.id,
    story_plan_id: plan.id,
  }));
  const { error: daysError } = await supabase.from("story_days").insert(days);
  if (daysError) {
    logActionError("create story days", daysError);
    // Roll the plan back so the user is not left with an empty story.
    const { error: rollbackError } = await supabase
      .from("story_plans")
      .delete()
      .eq("id", plan.id)
      .eq("user_id", viewer.id);
    if (rollbackError) logActionError("roll back story plan", rollbackError);
    return { error: isMissingStoryTableError(daysError) ? SETUP_NEEDED : SAVE_FAILED };
  }

  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/story-plans`);
  redirect(`/${role}/story-plans/${plan.id}`);
}

export async function updateStoryPlan(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);
  const id = idFromForm(formData);
  if (!id) return { error: NOT_FOUND };

  const title = formText(formData, "title");
  const destinationUrl = formText(formData, "destinationUrl");
  const startsOn = parseDateOnly(formText(formData, "startsOn"));
  const links = storyLinksFromForm(formData);

  const fieldErrors: Record<string, string> = {};
  const titleError = validateText(title, "Story title", { required: true, max: 200 });
  if (titleError) fieldErrors.title = titleError;
  const destinationError = validateDestinationUrl(destinationUrl, {
    required: role !== "creator",
  });
  if (destinationError) fieldErrors.destinationUrl = destinationError;
  if (!startsOn) fieldErrors.startsOn = "Choose a start date.";
  if (links === "invalid") fieldErrors.bookId = "Choose from your own saved items.";
  if (Object.keys(fieldErrors).length > 0 || !startsOn || links === "invalid") {
    return { fieldErrors };
  }

  const supabase = await createClient();
  const gate = await accountGate(supabase, viewer);
  if (gate) return gate;
  const linkErrors = await validateStoryLinks(supabase, viewer, role, links);
  if (Object.keys(linkErrors).length > 0) return { fieldErrors: linkErrors };

  const { data: existing, error: existingError } = await supabase
    .from("story_plans")
    .select("id, planned_days")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .maybeSingle();
  if (existingError) {
    logActionError("load story plan for update", existingError);
    return { error: isMissingStoryTableError(existingError) ? SETUP_NEEDED : SAVE_FAILED };
  }
  if (!existing) return { error: NOT_FOUND };

  const { data, error } = await supabase
    .from("story_plans")
    .update({
      title,
      book_id: role === "author" ? links.bookId : null,
      character_id: role === "fanvue" ? null : links.characterId,
      persona_id: role === "fanvue" ? links.personaId : null,
      destination_url: optionalText(destinationUrl),
      starts_on: startsOn,
      ends_on: storyEndsOn(startsOn, existing.planned_days),
      time_zone: viewer.timeZone || "UTC",
    })
    .eq("id", id)
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .select("id")
    .maybeSingle();
  if (error) {
    logActionError("update story plan", error);
    return { error: isMissingStoryTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };

  // Keep day dates in step with a changed start date.
  const { data: days, error: daysError } = await supabase
    .from("story_days")
    .select("id, day_number")
    .eq("story_plan_id", id)
    .eq("user_id", viewer.id)
    .order("day_number", { ascending: true });
  if (daysError) {
    logActionError("load story days for date shift", daysError);
  } else {
    for (const day of days ?? []) {
      const { error: dayError } = await supabase
        .from("story_days")
        .update({ scheduled_for: addDays(startsOn, day.day_number - 1) })
        .eq("id", day.id)
        .eq("story_plan_id", id)
        .eq("user_id", viewer.id);
      if (dayError) logActionError("shift story day date", dayError);
    }
  }
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/story-plans`);
  revalidatePath(`/${role}/story-plans/${id}`);
  return { saved: "Story plan saved." };
}

export async function deleteStoryPlan(formData: FormData): Promise<void> {
  const role = roleFromForm(formData);
  if (!role) redirect("/login");
  const viewer = await viewerForRole(role);
  const id = idFromForm(formData);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("story_plans")
      .delete()
      .eq("id", id)
      .eq("user_id", viewer.id)
      .eq("audience", role);
    if (error) logActionError("delete story plan", error);
  }
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/story-plans`);
  redirect(`/${role}/story-plans`);
}

export async function saveStoryDay(
  _previous: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role);
  const id = idFromForm(formData);
  const planId = idFromForm(formData, "storyPlanId");
  if (!id || !planId) return { error: NOT_FOUND };

  const title = formText(formData, "title");
  const scenePrompt = formText(formData, "scenePrompt");
  const voiceoverLine = formText(formData, "voiceoverLine");
  const hook = formText(formData, "hook");
  const caption = formText(formData, "caption");
  const hashtags = parseHashtags(formText(formData, "hashtags"));

  const fieldErrors: Record<string, string> = {};
  for (const [field, value, label, max] of [
    ["title", title, "Day title", 200],
    ["scenePrompt", scenePrompt, "Scene words", 4000],
    ["voiceoverLine", voiceoverLine, "Voice words", 1000],
    ["hook", hook, "Hook", 300],
    ["caption", caption, "Caption", 2000],
  ] as const) {
    const error = validateText(value, label, { max });
    if (error) fieldErrors[field] = error;
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();
  const gate = await accountGate(supabase, viewer);
  if (gate) return gate;
  // Confirm the day belongs to this user's plan for this audience before
  // writing; the update below is owner-filtered as well.
  const { data: plan, error: planError } = await supabase
    .from("story_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .maybeSingle();
  if (planError) {
    logActionError("load story plan for day save", planError);
    return { error: isMissingStoryTableError(planError) ? SETUP_NEEDED : SAVE_FAILED };
  }
  if (!plan) return { error: NOT_FOUND };

  // Status/approval/file/post links are server-set later and never sent here.
  const { data, error } = await supabase
    .from("story_days")
    .update({
      title: optionalText(title),
      scene_prompt: optionalText(scenePrompt),
      voiceover_line: optionalText(voiceoverLine),
      hook: optionalText(hook),
      caption,
      hashtags,
    })
    .eq("id", id)
    .eq("story_plan_id", planId)
    .eq("user_id", viewer.id)
    .select("id")
    .maybeSingle();
  if (error) {
    logActionError("save story day", error);
    return { error: isMissingStoryTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };
  revalidatePath(`/${role}/story-plans/${planId}`);
  return { saved: "Day saved." };
}
