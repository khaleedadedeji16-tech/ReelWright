"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { getSiteOrigin } from "@/lib/auth/site-url";
import { formText, isUuid, parseHashtags } from "@/lib/content/validation";
import type { Tables } from "@/lib/database.types";
import { accountUseError, loadFanvueAdultLock } from "@/lib/safety/server";
import { fanvuePostNeedsAdultLock } from "@/lib/safety/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  canCancelTarget,
  canMarkTargetPosted,
  derivePostSummaryStatus,
  isDestinationKind,
  isEngagementRole,
  isMissingEngagementTableError,
  parseManualConversion,
  parsePlatforms,
  parseScheduledDateTime,
  platformLabel,
  storyDayIsPosted,
  validateCaption,
  validatePlatformsForRole,
  validateSafeDestinationUrl,
  type DestinationKind,
  type EngagementRole,
} from "./validation";

export type EngagementFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
  trackedLinkId?: string;
  trackedCode?: string;
  trackedUrl?: string;
  postId?: string;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Admin = ReturnType<typeof createAdminClient>;
type TrackedLink = Tables<"tracked_links">;
type StoryPlan = Tables<"story_plans">;
type StoryDay = Tables<"story_days">;
type ScheduledPost = Tables<"scheduled_posts">;
type PostTarget = Tables<"post_targets">;

const SETUP_NEEDED =
  "Posts and tracked links are not set up in this database yet. The owner needs to run migration 0009 in the test Supabase project, then try again.";
const SAVE_FAILED = "We could not save that. Please check the form and try again.";
const NOT_FOUND = "That item was not found in your account. It may have been deleted.";
const SERVER_SETUP =
  "The server side of posts and tracked links is not finished yet, so nothing was saved. The owner needs to finish that setup first.";

function roleFromForm(formData: FormData): EngagementRole | null {
  const role = formData.get("role");
  return isEngagementRole(role) ? role : null;
}

async function viewerForRole(
  role: EngagementRole,
  area: "posts" | "results",
): Promise<Viewer> {
  // Actions are untrusted entry points: re-check role access here, not
  // only on the page that rendered the form. Every row below is still
  // filtered to the signed-in user's own user_id.
  return requireAccess(`/${role}/${area}`);
}

function optionalId(
  formData: FormData,
  name: string,
): string | null | "invalid" {
  const value = formText(formData, name);
  if (!value) return null;
  return isUuid(value) ? value : "invalid";
}

function requiredId(formData: FormData, name: string): string {
  const value = formText(formData, name);
  return isUuid(value) ? value : "";
}

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[engagement action] ${label} failed`, detail);
}

function failureState(label: string, error: unknown): EngagementFormState {
  logActionError(label, error);
  return { error: isMissingEngagementTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
}

function adminOrState():
  | { admin: Admin; state?: undefined }
  | { admin?: undefined; state: EngagementFormState } {
  try {
    return { admin: createAdminClient() };
  } catch (error) {
    logActionError("create admin client", error);
    return { state: { error: SERVER_SETUP } };
  }
}

function revalidateEngagement(role: EngagementRole, storyPlanId?: string | null) {
  revalidatePath(`/${role}`);
  revalidatePath(`/${role}/posts`);
  revalidatePath(`/${role}/results`);
  revalidatePath(`/${role}/story-plans`);
  if (storyPlanId) revalidatePath(`/${role}/story-plans/${storyPlanId}`);
}

function trackedUrlFor(code: string): string {
  return `${getSiteOrigin()}/r/${code}`;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      String(error.code) === "23505",
  );
}

function linkIsLive(link: TrackedLink): boolean {
  return (
    link.status === "active" &&
    (!link.expires_at || new Date(link.expires_at).getTime() > Date.now())
  );
}

// ------------------------------------------------------- owner lookups
// All ownership checks use the normal server client. The admin client
// is only used afterwards, for the writes users must not do themselves
// (tracked-link creation, click/conversion recording, post summary and
// target posting state, story-day post links).

type Lookup<T> = { row: T | null; state?: EngagementFormState };

async function ownedStoryPlan(
  supabase: Supabase,
  viewer: Viewer,
  role: EngagementRole,
  id: string,
): Promise<Lookup<StoryPlan>> {
  const { data, error } = await supabase
    .from("story_plans")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .eq("audience", role)
    .maybeSingle();
  if (error) return { row: null, state: failureState("load story plan", error) };
  return { row: data };
}

async function ownedStoryDay(
  supabase: Supabase,
  viewer: Viewer,
  role: EngagementRole,
  id: string,
): Promise<Lookup<{ day: StoryDay; plan: StoryPlan }>> {
  const { data: day, error } = await supabase
    .from("story_days")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) return { row: null, state: failureState("load story day", error) };
  if (!day) return { row: null };
  const plan = await ownedStoryPlan(supabase, viewer, role, day.story_plan_id);
  if (plan.state) return { row: null, state: plan.state };
  if (!plan.row) return { row: null };
  return { row: { day, plan: plan.row } };
}

async function ownedPost(
  supabase: Supabase,
  viewer: Viewer,
  id: string,
): Promise<Lookup<ScheduledPost>> {
  const { data, error } = await supabase
    .from("scheduled_posts")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) return { row: null, state: failureState("load post", error) };
  return { row: data };
}

async function ownedTarget(
  supabase: Supabase,
  viewer: Viewer,
  id: string,
): Promise<Lookup<PostTarget>> {
  const { data, error } = await supabase
    .from("post_targets")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) return { row: null, state: failureState("load post target", error) };
  return { row: data };
}

async function ownedTrackedLink(
  supabase: Supabase,
  viewer: Viewer,
  id: string,
): Promise<Lookup<TrackedLink>> {
  const { data, error } = await supabase
    .from("tracked_links")
    .select("*")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) return { row: null, state: failureState("load tracked link", error) };
  return { row: data };
}

async function postTargets(
  supabase: Supabase,
  viewer: Viewer,
  postId: string,
): Promise<Lookup<PostTarget[]>> {
  const { data, error } = await supabase
    .from("post_targets")
    .select("*")
    .eq("scheduled_post_id", postId)
    .eq("user_id", viewer.id)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return { row: null, state: failureState("load post targets", error) };
  return { row: data ?? [] };
}

// ------------------------------------------------------ tracked links

async function insertTrackedLink(
  admin: Admin,
  values: {
    userId: string;
    destinationUrl: string;
    storyPlanId: string | null;
    storyDayId: string | null;
    scheduledPostId: string | null;
  },
): Promise<{ link: TrackedLink | null; error: unknown }> {
  // 9 random bytes = a 12-character code. Retry only on a code clash.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = randomBytes(9).toString("base64url");
    const { data, error } = await admin
      .from("tracked_links")
      .insert({
        user_id: values.userId,
        code,
        destination_url: values.destinationUrl,
        status: "active",
        story_plan_id: values.storyPlanId,
        story_day_id: values.storyDayId,
        scheduled_post_id: values.scheduledPostId,
      })
      .select("*")
      .single();
    if (!error && data) return { link: data, error: null };
    if (!isUniqueViolation(error)) return { link: null, error };
  }
  return { link: null, error: new Error("Could not make a unique tracked code") };
}

export async function createTrackedLink(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "results");

  const storyPlanId = optionalId(formData, "storyPlanId");
  const storyDayId = optionalId(formData, "storyDayId");
  const scheduledPostId = optionalId(formData, "scheduledPostId");
  const destinationInput = formText(formData, "destinationUrl");
  if (storyPlanId === "invalid" || storyDayId === "invalid" || scheduledPostId === "invalid") {
    return { error: NOT_FOUND };
  }
  const destinationError = validateSafeDestinationUrl(destinationInput, {
    maxLength: 500,
  });
  if (destinationError) return { fieldErrors: { destinationUrl: destinationError } };

  const supabase = await createClient();
  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };
  let plan: StoryPlan | null = null;
  let day: StoryDay | null = null;
  let post: ScheduledPost | null = null;

  if (storyDayId) {
    const found = await ownedStoryDay(supabase, viewer, role, storyDayId);
    if (found.state) return found.state;
    if (!found.row) return { error: NOT_FOUND };
    day = found.row.day;
    plan = found.row.plan;
    if (storyPlanId && storyPlanId !== plan.id) return { error: NOT_FOUND };
  } else if (storyPlanId) {
    const found = await ownedStoryPlan(supabase, viewer, role, storyPlanId);
    if (found.state) return found.state;
    if (!found.row) return { error: NOT_FOUND };
    plan = found.row;
  }

  if (scheduledPostId) {
    const found = await ownedPost(supabase, viewer, scheduledPostId);
    if (found.state) return found.state;
    if (!found.row) return { error: NOT_FOUND };
    post = found.row;
    if (post.story_day_id && day && post.story_day_id !== day.id) {
      return { error: "That post belongs to a different story day." };
    }
    if (post.story_day_id && !day) {
      const foundDay = await ownedStoryDay(supabase, viewer, role, post.story_day_id);
      if (foundDay.state) return foundDay.state;
      if (!foundDay.row) return { error: NOT_FOUND };
      day = foundDay.row.day;
      plan = foundDay.row.plan;
    }
    const targets = await postTargets(supabase, viewer, post.id);
    if (targets.state) return targets.state;
    const targetPlatforms = (targets.row ?? []).map((target) => target.platform);
    if (role !== "fanvue" && targetPlatforms.includes("fanvue")) {
      return { error: NOT_FOUND };
    }
    if (
      targetPlatforms.includes("fanvue") &&
      targetPlatforms.some((platform) => platform !== "fanvue")
    ) {
      return {
        error:
          "That post mixes public and Fanvue targets. Cancel the wrong side before giving it a tracked link.",
      };
    }
    // A Fanvue-only post needs the adult lock before it gets a live link.
    if (targetPlatforms.includes("fanvue")) {
      const lock = await loadFanvueAdultLock(supabase, viewer.id, plan?.persona_id);
      if (!lock.ok) return { error: lock.message };
    }
  }

  const destinationUrl = destinationInput || plan?.destination_url || "";
  if (!destinationUrl) {
    return {
      fieldErrors: {
        destinationUrl:
          "Add the link people should visit, or choose a story plan that already has one.",
      },
    };
  }
  const storedDestinationError = validateSafeDestinationUrl(destinationUrl, {
    required: true,
    // A story plan destination saved earlier may be longer than the
    // 500 characters this form accepts for a freshly typed link.
    maxLength: 2048,
  });
  if (storedDestinationError) {
    return { fieldErrors: { destinationUrl: storedDestinationError } };
  }

  const { admin, state } = adminOrState();
  if (!admin) return state;

  // One live tracked link per story day/post, so clicks stay credited
  // to one post. Reuse it instead of making a duplicate.
  const existingLinkId = day?.tracked_link_id ?? post?.tracked_link_id ?? null;
  if (existingLinkId) {
    const found = await ownedTrackedLink(supabase, viewer, existingLinkId);
    if (found.state) return found.state;
    const existing = found.row;
    if (existing && linkIsLive(existing)) {
      if (destinationInput && destinationInput !== existing.destination_url) {
        return {
          fieldErrors: {
            destinationUrl:
              "This post already has a working tracked link to a different address. Turn that link off on Results first if you really want a new one.",
          },
        };
      }
      if (
        (existing.story_day_id && day && existing.story_day_id !== day.id) ||
        (existing.scheduled_post_id && post && existing.scheduled_post_id !== post.id)
      ) {
        return { error: "That tracked link already belongs to another post." };
      }
      const { error: linkError } = await admin
        .from("tracked_links")
        .update({
          story_plan_id: plan?.id ?? existing.story_plan_id,
          story_day_id: day?.id ?? existing.story_day_id,
          scheduled_post_id: post?.id ?? existing.scheduled_post_id,
        })
        .eq("id", existing.id)
        .eq("user_id", viewer.id);
      if (linkError) return failureState("link tracked link", linkError);
      if (day && day.tracked_link_id !== existing.id) {
        const { error: dayError } = await admin
          .from("story_days")
          .update({ tracked_link_id: existing.id })
          .eq("id", day.id)
          .eq("user_id", viewer.id);
        if (dayError) return failureState("point story day at tracked link", dayError);
      }
      if (post && post.tracked_link_id !== existing.id) {
        const { error: postError } = await admin
          .from("scheduled_posts")
          .update({ tracked_link_id: existing.id })
          .eq("id", post.id)
          .eq("user_id", viewer.id);
        if (postError) return failureState("point post at tracked link", postError);
      }
      revalidateEngagement(role, plan?.id);
      return {
        saved: `This post already has a tracked link: ${trackedUrlFor(existing.code)}`,
        trackedLinkId: existing.id,
        trackedCode: existing.code,
        trackedUrl: trackedUrlFor(existing.code),
      };
    }
  }

  const { link, error } = await insertTrackedLink(admin, {
    userId: viewer.id,
    destinationUrl,
    storyPlanId: plan?.id ?? null,
    storyDayId: day?.id ?? null,
    scheduledPostId: post?.id ?? null,
  });
  if (error || !link) return failureState("create tracked link", error);

  // Point the story day/post at the new link. If that fails, remove the
  // link again rather than leaving an orphan nobody can find.
  const pointerErrors: unknown[] = [];
  if (day) {
    const { error: dayError } = await admin
      .from("story_days")
      .update({ tracked_link_id: link.id })
      .eq("id", day.id)
      .eq("user_id", viewer.id);
    if (dayError) pointerErrors.push(dayError);
  }
  if (post) {
    const { error: postError } = await admin
      .from("scheduled_posts")
      .update({ tracked_link_id: link.id })
      .eq("id", post.id)
      .eq("user_id", viewer.id);
    if (postError) pointerErrors.push(postError);
  }
  if (pointerErrors.length > 0) {
    if (day) {
      await admin
        .from("story_days")
        .update({ tracked_link_id: day.tracked_link_id })
        .eq("id", day.id)
        .eq("user_id", viewer.id);
    }
    if (post) {
      await admin
        .from("scheduled_posts")
        .update({ tracked_link_id: post.tracked_link_id })
        .eq("id", post.id)
        .eq("user_id", viewer.id);
    }
    await admin
      .from("tracked_links")
      .delete()
      .eq("id", link.id)
      .eq("user_id", viewer.id);
    return failureState("point story day/post at tracked link", pointerErrors[0]);
  }

  revalidateEngagement(role, plan?.id);
  return {
    saved: `Tracked link made: ${trackedUrlFor(link.code)} Put it in the post so clicks are counted for this post.`,
    trackedLinkId: link.id,
    trackedCode: link.code,
    trackedUrl: trackedUrlFor(link.code),
  };
}

export async function disableTrackedLink(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "results");
  const id = requiredId(formData, "trackedLinkId") || requiredId(formData, "id");
  if (!id) return { error: NOT_FOUND };

  const supabase = await createClient();
  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };
  const found = await ownedTrackedLink(supabase, viewer, id);
  if (found.state) return found.state;
  if (!found.row) return { error: NOT_FOUND };
  if (found.row.status === "disabled") return { saved: "That tracked link is already off." };

  const { admin, state } = adminOrState();
  if (!admin) return state;
  const { error } = await admin
    .from("tracked_links")
    .update({ status: "disabled" })
    .eq("id", id)
    .eq("user_id", viewer.id);
  if (error) return failureState("disable tracked link", error);
  revalidateEngagement(role, found.row.story_plan_id);
  return { saved: "Tracked link turned off. It no longer sends people anywhere." };
}

export async function addManualConversion(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "results");
  const id = requiredId(formData, "trackedLinkId") || requiredId(formData, "id");
  if (!id) return { error: NOT_FOUND };

  const parsed = parseManualConversion({
    count: formText(formData, "count"),
    value: formText(formData, "value"),
    currency: formText(formData, "currency"),
  });
  if (!parsed.ok) return { fieldErrors: { [parsed.field]: parsed.error } };

  const supabase = await createClient();
  const found = await ownedTrackedLink(supabase, viewer, id);
  if (found.state) return found.state;
  if (!found.row) return { error: NOT_FOUND };

  const { admin, state } = adminOrState();
  if (!admin) return state;

  // One row per conversion: the counter trigger adds 1 per row, and the
  // value given is the value of one conversion.
  const now = new Date().toISOString();
  let inserted = 0;
  while (inserted < parsed.count) {
    const chunkSize = Math.min(250, parsed.count - inserted);
    const rows = Array.from({ length: chunkSize }, () => ({
      tracked_link_id: id,
      user_id: viewer.id,
      kind: "conversion" as const,
      clicked_at: now,
      referrer_host: null,
      user_agent_family: null,
      country_code: null,
      is_bot: false,
      conversion_value: parsed.value,
      conversion_currency: parsed.currency,
    }));
    const { error } = await admin.from("link_clicks").insert(rows);
    if (error) {
      logActionError("add manual conversions", error);
      revalidateEngagement(role, found.row.story_plan_id);
      if (inserted > 0) {
        return {
          error: `${inserted} of ${parsed.count} conversions were added before something went wrong. Check Results before adding more, so none are counted twice.`,
        };
      }
      return {
        error: isMissingEngagementTableError(error) ? SETUP_NEEDED : SAVE_FAILED,
      };
    }
    inserted += chunkSize;
  }

  revalidateEngagement(role, found.row.story_plan_id);
  return {
    saved:
      parsed.count === 1
        ? "1 conversion added to this tracked link."
        : `${parsed.count} conversions added to this tracked link.`,
    trackedLinkId: id,
  };
}

// ------------------------------------------------------------ post sync

/**
 * Keeps the scheduled_posts summary and the story day in step with the
 * per-app targets, which are the source of truth.
 */
async function syncPostAndDay(
  admin: Admin,
  viewer: Viewer,
  postId: string,
): Promise<boolean> {
  const { data: post, error: postError } = await admin
    .from("scheduled_posts")
    .select("id, story_day_id, scheduled_at")
    .eq("id", postId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (postError || !post) {
    logActionError("load post for summary sync", postError);
    return false;
  }
  const { data: targets, error: targetsError } = await admin
    .from("post_targets")
    .select("id, status, scheduled_at, post_url")
    .eq("scheduled_post_id", postId)
    .eq("user_id", viewer.id)
    .limit(50);
  if (targetsError) {
    logActionError("load targets for summary sync", targetsError);
    return false;
  }
  const rows = targets ?? [];
  const summaryStatus = derivePostSummaryStatus(
    rows.map((target) => ({ status: target.status, scheduledAt: target.scheduled_at })),
  );
  const posted = rows.filter((target) => target.status === "posted");
  const open = rows.filter(
    (target) => target.status !== "posted" && target.status !== "cancelled",
  );
  // The summary can only hold one live link, so it is only set when it
  // unambiguously belongs to the whole post. Per-app links stay on the
  // targets either way.
  const summaryPostUrl =
    summaryStatus === "posted" && posted.length === 1 ? posted[0].post_url : null;
  const nothingLeft = posted.length === 0 && open.length === 0;
  const earliestTargetTime =
    rows
      .map((target) => target.scheduled_at)
      .filter((value): value is string => Boolean(value))
      .sort()[0] ?? null;
  const nextScheduledAt = nothingLeft
    ? null
    : (post.scheduled_at ?? earliestTargetTime);
  // The database requires a time for a "scheduled" summary.
  const safeSummaryStatus =
    summaryStatus === "scheduled" && !nextScheduledAt ? "draft" : summaryStatus;

  const { error: updateError } = await admin
    .from("scheduled_posts")
    .update({
      status: safeSummaryStatus,
      post_url: summaryPostUrl,
      error_message:
        safeSummaryStatus === "failed"
          ? "One or more apps failed. Check each app on the Posts page."
          : null,
      scheduled_at: nextScheduledAt,
    })
    .eq("id", postId)
    .eq("user_id", viewer.id);
  if (updateError) {
    logActionError("update post summary", updateError);
    return false;
  }

  if (post.story_day_id) {
    const { data: day } = await admin
      .from("story_days")
      .select("id, scheduled_post_id, status")
      .eq("id", post.story_day_id)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (day && day.scheduled_post_id === postId) {
      const dayStatus = storyDayIsPosted(rows)
        ? "posted"
        : rows.some(
              (target) =>
                target.status === "scheduled" ||
                target.status === "posting" ||
                target.status === "posted",
            )
          ? "scheduled"
          : "draft";
      const { error: dayError } = await admin
        .from("story_days")
        .update({ status: dayStatus })
        .eq("id", day.id)
        .eq("user_id", viewer.id);
      if (dayError) {
        logActionError("update story day status", dayError);
        return false;
      }
    }
  }
  return true;
}

// --------------------------------------------------------------- posts

export async function createPost(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "posts");

  const storyDayId = optionalId(formData, "storyDayId");
  if (storyDayId === "invalid") return { error: NOT_FOUND };
  const captionInput = formText(formData, "caption");
  const hashtagsInput = formText(formData, "hashtags");
  const wantsTrackedLink = formData.get("createTrackedLink") === "on";
  const destinationInput = formText(formData, "destinationUrl");
  const destinationKindValue = formText(formData, "destinationKind");
  const destinationKind: DestinationKind =
    role === "fanvue" && isDestinationKind(destinationKindValue)
      ? destinationKindValue
      : "standard";

  const supabase = await createClient();
  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };
  let day: StoryDay | null = null;
  let plan: StoryPlan | null = null;
  if (storyDayId) {
    const found = await ownedStoryDay(supabase, viewer, role, storyDayId);
    if (found.state) return found.state;
    if (!found.row) return { error: NOT_FOUND };
    day = found.row.day;
    plan = found.row.plan;
  }

  // A story day that already has a live planned/posted post should not
  // quietly gain a second one.
  if (day?.scheduled_post_id) {
    const existing = await ownedPost(supabase, viewer, day.scheduled_post_id);
    if (existing.state) return existing.state;
    if (existing.row) {
      const targets = await postTargets(supabase, viewer, existing.row.id);
      if (targets.state) return targets.state;
      const live = (targets.row ?? []).some((target) =>
        ["draft", "scheduled", "posting", "posted"].includes(target.status),
      );
      if (live || existing.row.status === "posted" || existing.row.status === "posting") {
        return {
          error:
            "This story day already has a planned post. Use that post below, or cancel it before planning a new one.",
        };
      }
    }
  }

  const caption = captionInput || day?.caption?.trim() || "";
  const hashtags =
    hashtagsInput || !day ? parseHashtags(hashtagsInput) : (day.hashtags ?? []);
  const parsedPlatforms = parsePlatforms(formData.getAll("platforms"));
  const scheduled = parseScheduledDateTime(
    formText(formData, "scheduledAt"),
    formText(formData, "timeZone") || viewer.timeZone || "UTC",
  );

  const fieldErrors: Record<string, string> = {};
  const captionError = validateCaption(caption);
  if (captionError) fieldErrors.caption = captionError;
  if (hashtagsInput.length > 500) {
    fieldErrors.hashtags = "Hashtags must be 500 characters or fewer.";
  }
  if (!parsedPlatforms.ok) fieldErrors.platforms = parsedPlatforms.error;
  const guardError = parsedPlatforms.ok
    ? validatePlatformsForRole(role, parsedPlatforms.platforms, destinationKind)
    : undefined;
  if (guardError) {
    fieldErrors[role === "fanvue" ? "destinationKind" : "platforms"] = guardError;
  }
  if (!scheduled.ok) fieldErrors[scheduled.field] = scheduled.error;

  const destinationUrl = wantsTrackedLink
    ? destinationInput || plan?.destination_url || ""
    : "";
  if (wantsTrackedLink) {
    if (!destinationUrl) {
      fieldErrors.destinationUrl =
        "Add the link people should visit, or choose a story day whose plan already has one.";
    } else {
      const destinationError = validateSafeDestinationUrl(destinationUrl, {
        required: true,
        maxLength: 2048,
      });
      if (destinationError) fieldErrors.destinationUrl = destinationError;
    }
  }
  if (
    Object.keys(fieldErrors).length > 0 ||
    !parsedPlatforms.ok ||
    !scheduled.ok
  ) {
    return { fieldErrors };
  }

  // Public promo planning is open to every Fanvue creator. A Fanvue-only
  // post is adult work: 18+ declaration, passed age check and an approved
  // persona must all be in place first.
  if (fanvuePostNeedsAdultLock(role, parsedPlatforms.platforms, destinationKind)) {
    const lock = await loadFanvueAdultLock(supabase, viewer.id, plan?.persona_id);
    if (!lock.ok) return { fieldErrors: { destinationKind: lock.message } };
  }

  const { admin, state } = adminOrState();
  if (!admin) return state;

  const status: "draft" | "scheduled" = scheduled.iso ? "scheduled" : "draft";
  const { data: post, error: postError } = await admin
    .from("scheduled_posts")
    .insert({
      user_id: viewer.id,
      caption,
      hashtags,
      platforms: parsedPlatforms.platforms,
      scheduled_at: scheduled.iso,
      time_zone: scheduled.timeZone,
      status,
      safety_status: "not_checked",
      post_url: null,
      error_message: null,
      story_day_id: day?.id ?? null,
      tracked_link_id: null,
    })
    .select("*")
    .single();
  if (postError || !post) return failureState("create post", postError);

  const targetRows = parsedPlatforms.platforms.map((platform) => ({
    user_id: viewer.id,
    scheduled_post_id: post.id,
    connected_account_id: null,
    platform,
    status,
    scheduled_at: scheduled.iso,
    idempotency_key: `manual:${role}:${post.id}:${platform}:${randomUUID()}`,
  }));
  const { error: targetsError } = await admin.from("post_targets").insert(targetRows);
  if (targetsError) {
    await admin
      .from("scheduled_posts")
      .delete()
      .eq("id", post.id)
      .eq("user_id", viewer.id);
    return failureState("create post targets", targetsError);
  }

  // Tracked link: reuse the story day's live link when there is one,
  // otherwise make a new one for this post.
  let trackedLink: TrackedLink | null = null;
  let createdLinkId: string | null = null;
  let reusedLinkPreviousPostId: string | null = null;
  if (wantsTrackedLink) {
    if (day?.tracked_link_id) {
      const found = await ownedTrackedLink(supabase, viewer, day.tracked_link_id);
      if (found.row && linkIsLive(found.row)) trackedLink = found.row;
    }
    if (trackedLink) {
      reusedLinkPreviousPostId = trackedLink.scheduled_post_id;
      const { error: linkError } = await admin
        .from("tracked_links")
        .update({
          story_plan_id: plan?.id ?? trackedLink.story_plan_id,
          story_day_id: day?.id ?? trackedLink.story_day_id,
          scheduled_post_id: post.id,
        })
        .eq("id", trackedLink.id)
        .eq("user_id", viewer.id);
      if (linkError) {
        await admin
          .from("scheduled_posts")
          .delete()
          .eq("id", post.id)
          .eq("user_id", viewer.id);
        return failureState("link existing tracked link to post", linkError);
      }
    } else {
      const inserted = await insertTrackedLink(admin, {
        userId: viewer.id,
        destinationUrl,
        storyPlanId: plan?.id ?? null,
        storyDayId: day?.id ?? null,
        scheduledPostId: post.id,
      });
      if (inserted.error || !inserted.link) {
        await admin
          .from("scheduled_posts")
          .delete()
          .eq("id", post.id)
          .eq("user_id", viewer.id);
        return failureState("create tracked link for post", inserted.error);
      }
      trackedLink = inserted.link;
      createdLinkId = inserted.link.id;
    }

    const { error: postLinkError } = await admin
      .from("scheduled_posts")
      .update({ tracked_link_id: trackedLink.id })
      .eq("id", post.id)
      .eq("user_id", viewer.id);
    if (postLinkError) {
      if (createdLinkId) {
        await admin
          .from("tracked_links")
          .delete()
          .eq("id", createdLinkId)
          .eq("user_id", viewer.id);
      } else if (trackedLink) {
        await admin
          .from("tracked_links")
          .update({ scheduled_post_id: reusedLinkPreviousPostId })
          .eq("id", trackedLink.id)
          .eq("user_id", viewer.id);
      }
      await admin
        .from("scheduled_posts")
        .delete()
        .eq("id", post.id)
        .eq("user_id", viewer.id);
      return failureState("point post at tracked link", postLinkError);
    }
  }

  if (day) {
    const { error: dayError } = await admin
      .from("story_days")
      .update({
        scheduled_post_id: post.id,
        tracked_link_id: trackedLink?.id ?? day.tracked_link_id,
        // A draft post does not move the day to "scheduled"; only a
        // post with a planned time does.
        ...(scheduled.iso ? { status: "scheduled" as const } : {}),
      })
      .eq("id", day.id)
      .eq("user_id", viewer.id);
    if (dayError) {
      if (createdLinkId) {
        await admin
          .from("tracked_links")
          .delete()
          .eq("id", createdLinkId)
          .eq("user_id", viewer.id);
      } else if (trackedLink) {
        await admin
          .from("tracked_links")
          .update({ scheduled_post_id: reusedLinkPreviousPostId })
          .eq("id", trackedLink.id)
          .eq("user_id", viewer.id);
      }
      await admin
        .from("scheduled_posts")
        .delete()
        .eq("id", post.id)
        .eq("user_id", viewer.id);
      return failureState("link story day to post", dayError);
    }
  }

  revalidateEngagement(role, plan?.id);
  const apps = parsedPlatforms.platforms.map(platformLabel).join(", ");
  return {
    saved: scheduled.iso
      ? `Post planned for ${apps}. ReelWright does not post directly yet — copy the caption pack, post by hand at the planned time, then mark each app posted.`
      : `Draft post saved for ${apps}. Copy the caption pack when you are ready, post by hand, then mark each app posted.`,
    postId: post.id,
    trackedLinkId: trackedLink?.id,
    trackedCode: trackedLink?.code,
    trackedUrl: trackedLink ? trackedUrlFor(trackedLink.code) : undefined,
  };
}

export async function markTargetPosted(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "posts");
  const targetId = requiredId(formData, "targetId") || requiredId(formData, "id");
  if (!targetId) return { error: NOT_FOUND };
  const postUrl = formText(formData, "postUrl");
  const postUrlError = validateSafeDestinationUrl(postUrl, {
    required: true,
    maxLength: 500,
  });
  if (postUrlError) {
    return {
      fieldErrors: {
        postUrl: "Paste the live link to this post, like https://example.com/your-post.",
      },
    };
  }

  const supabase = await createClient();
  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };
  const found = await ownedTarget(supabase, viewer, targetId);
  if (found.state) return found.state;
  if (!found.row) return { error: NOT_FOUND };
  const target = found.row;

  // Marking a Fanvue target posted is Fanvue-only work, so the adult
  // lock applies here too, not only when the post was planned.
  if (target.platform === "fanvue") {
    let personaId: string | null = null;
    const post = await ownedPost(supabase, viewer, target.scheduled_post_id);
    if (post.row?.story_day_id) {
      const foundDay = await ownedStoryDay(supabase, viewer, role, post.row.story_day_id);
      personaId = foundDay.row?.plan.persona_id ?? null;
    }
    const lock = await loadFanvueAdultLock(supabase, viewer.id, personaId);
    if (!lock.ok) return { error: lock.message };
  }

  const { admin, state } = adminOrState();
  if (!admin) return state;

  if (target.status === "posted") {
    await syncPostAndDay(admin, viewer, target.scheduled_post_id);
    revalidateEngagement(role);
    return { saved: `${platformLabel(target.platform)} is already marked posted.` };
  }
  if (!canMarkTargetPosted(target.status)) {
    return {
      error:
        target.status === "cancelled"
          ? "That app was cancelled for this post, so it cannot be marked posted. Plan a new post instead."
          : "That app is posting right now, so it cannot be marked posted by hand.",
    };
  }

  const { data: updated, error } = await admin
    .from("post_targets")
    .update({
      status: "posted",
      posted_at: new Date().toISOString(),
      post_url: postUrl,
      error_code: null,
      error_message: null,
      lease_owner: null,
      lease_expires_at: null,
    })
    .eq("id", targetId)
    .eq("user_id", viewer.id)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id")
    .maybeSingle();
  if (error) return failureState("mark target posted", error);
  if (!updated) return { error: "That app changed while you were saving. Refresh and check it." };

  const synced = await syncPostAndDay(admin, viewer, target.scheduled_post_id);
  revalidateEngagement(role);
  return {
    saved: synced
      ? `${platformLabel(target.platform)} marked posted. Thank you — Results can now credit this post.`
      : `${platformLabel(target.platform)} marked posted, but the post summary did not update. Refresh the page to check.`,
  };
}

export async function cancelTarget(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "posts");
  const targetId = requiredId(formData, "targetId") || requiredId(formData, "id");
  if (!targetId) return { error: NOT_FOUND };

  const supabase = await createClient();
  const found = await ownedTarget(supabase, viewer, targetId);
  if (found.state) return found.state;
  if (!found.row) return { error: NOT_FOUND };
  const target = found.row;

  const { admin, state } = adminOrState();
  if (!admin) return state;

  if (target.status === "cancelled") {
    await syncPostAndDay(admin, viewer, target.scheduled_post_id);
    revalidateEngagement(role);
    return { saved: `${platformLabel(target.platform)} is already cancelled for this post.` };
  }
  if (!canCancelTarget(target.status)) {
    return {
      error:
        target.status === "posted"
          ? "That app is already posted, so it cannot be cancelled here."
          : "That app is posting right now, so it cannot be cancelled.",
    };
  }

  const { data: updated, error } = await admin
    .from("post_targets")
    .update({
      status: "cancelled",
      error_code: null,
      error_message: null,
      lease_owner: null,
      lease_expires_at: null,
    })
    .eq("id", targetId)
    .eq("user_id", viewer.id)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id")
    .maybeSingle();
  if (error) return failureState("cancel target", error);
  if (!updated) return { error: "That app changed while you were saving. Refresh and check it." };

  await syncPostAndDay(admin, viewer, target.scheduled_post_id);
  revalidateEngagement(role);
  return { saved: `${platformLabel(target.platform)} cancelled for this post.` };
}

export async function cancelPost(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "posts");
  const postId = requiredId(formData, "postId") || requiredId(formData, "id");
  if (!postId) return { error: NOT_FOUND };

  const supabase = await createClient();
  const foundPost = await ownedPost(supabase, viewer, postId);
  if (foundPost.state) return foundPost.state;
  if (!foundPost.row) return { error: NOT_FOUND };
  const foundTargets = await postTargets(supabase, viewer, postId);
  if (foundTargets.state) return foundTargets.state;
  const targets = foundTargets.row ?? [];

  if (targets.some((target) => target.status === "posting")) {
    return { error: "One app is posting right now, so this post cannot be cancelled yet." };
  }
  if (targets.length > 0 && targets.every((target) => target.status === "posted")) {
    return { error: "Every app is already posted, so there is nothing to cancel." };
  }
  if (targets.length > 0 && targets.every((target) => target.status === "cancelled")) {
    return { saved: "This post is already cancelled." };
  }

  const { admin, state } = adminOrState();
  if (!admin) return state;
  const { error } = await admin
    .from("post_targets")
    .update({
      status: "cancelled",
      error_code: null,
      error_message: null,
      lease_owner: null,
      lease_expires_at: null,
    })
    .eq("scheduled_post_id", postId)
    .eq("user_id", viewer.id)
    .in("status", ["draft", "scheduled", "failed"]);
  if (error) return failureState("cancel post", error);

  await syncPostAndDay(admin, viewer, postId);
  revalidateEngagement(role);
  const somePosted = targets.some((target) => target.status === "posted");
  return {
    saved: somePosted
      ? "The apps that had not posted are cancelled. The posted apps stay posted."
      : "Post cancelled. It is back to a draft with no planned time, and its story day is a draft again.",
    postId,
  };
}

export async function deleteDraftPost(
  _previous: EngagementFormState,
  formData: FormData,
): Promise<EngagementFormState> {
  const role = roleFromForm(formData);
  if (!role) return { error: SAVE_FAILED };
  const viewer = await viewerForRole(role, "posts");
  const postId = requiredId(formData, "postId") || requiredId(formData, "id");
  if (!postId) return { error: NOT_FOUND };

  const supabase = await createClient();
  const foundPost = await ownedPost(supabase, viewer, postId);
  if (foundPost.state) return foundPost.state;
  if (!foundPost.row) return { error: NOT_FOUND };
  const post = foundPost.row;
  const foundTargets = await postTargets(supabase, viewer, postId);
  if (foundTargets.state) return foundTargets.state;
  const targets = foundTargets.row ?? [];

  if (
    post.status !== "draft" ||
    targets.some((target) =>
      ["scheduled", "posting", "posted"].includes(target.status),
    )
  ) {
    return {
      error:
        "Only a draft post can be deleted. Cancel the planned apps first, or keep posted posts so Results stay truthful.",
    };
  }

  const { admin, state } = adminOrState();
  if (!admin) return state;

  if (post.story_day_id) {
    const { data: day } = await admin
      .from("story_days")
      .select("id, status")
      .eq("id", post.story_day_id)
      .eq("scheduled_post_id", postId)
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (day) {
      const { error: dayError } = await admin
        .from("story_days")
        .update({
          scheduled_post_id: null,
          // A draft post never moved the day forward, so deleting it
          // must not move an approved/ready day backwards either.
          ...(day.status === "scheduled" ? { status: "draft" as const } : {}),
        })
        .eq("id", day.id)
        .eq("scheduled_post_id", postId)
        .eq("user_id", viewer.id);
      if (dayError) return failureState("unlink story day from draft post", dayError);
    }
  }
  // Targets are deleted with the post. A tracked link made for it is
  // kept for Results, with its post link cleared by the database.
  const { error } = await admin
    .from("scheduled_posts")
    .delete()
    .eq("id", postId)
    .eq("user_id", viewer.id)
    .eq("status", "draft");
  if (error) return failureState("delete draft post", error);

  revalidateEngagement(role);
  return { saved: "Draft post deleted.", postId };
}
