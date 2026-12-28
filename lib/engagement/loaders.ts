import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import {
  destinationKindForPlatforms,
  isMissingEngagementTableError,
  summarizeResults,
  type DestinationKind,
  type EngagementRole,
  type Platform,
  type ResultsSummary,
} from "./validation";

export type TrackedLink = Tables<"tracked_links">;
export type LinkClick = Tables<"link_clicks">;
export type ScheduledPost = Tables<"scheduled_posts">;
export type PostTarget = Tables<"post_targets">;
export type StoryPlanRow = Tables<"story_plans">;
export type StoryDayRow = Tables<"story_days">;

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[engagement] ${label} query failed`, detail);
}

type LoadFlags = { setupNeeded: boolean; failed: boolean };

function flagsFor(errors: unknown[]): LoadFlags {
  const present = errors.filter(Boolean);
  return {
    setupNeeded: present.some((error) => isMissingEngagementTableError(error)),
    failed: present.length > 0,
  };
}

export type StoryPlanOption = {
  id: string;
  title: string;
  destinationUrl: string | null;
};

export type StoryDayOption = {
  id: string;
  storyPlanId: string;
  planTitle: string;
  dayNumber: number;
  title: string | null;
  caption: string;
  hashtags: string[];
  scheduledFor: string | null;
  status: string;
  destinationUrl: string | null;
  trackedLinkId: string | null;
  scheduledPostId: string | null;
  label: string;
};

export type TrackedLinkView = {
  id: string;
  code: string;
  destinationUrl: string;
  status: string;
  expiresAt: string | null;
  clickCount: number;
  conversionCount: number;
  lastClickedAt: string | null;
  createdAt: string;
  storyPlanId: string | null;
  storyDayId: string | null;
  scheduledPostId: string | null;
  postTargetId: string | null;
  label: string;
  storyLabel: string | null;
  destinationKind: DestinationKind | "mixed";
};

export type RecentEventView = {
  id: string;
  trackedLinkId: string;
  linkLabel: string;
  kind: "click" | "conversion";
  clickedAt: string;
  referrerHost: string | null;
  userAgentFamily: string | null;
  countryCode: string | null;
  isBot: boolean;
  conversionValue: number | null;
  conversionCurrency: string | null;
};

export type PostTargetView = {
  id: string;
  scheduledPostId: string;
  platform: Platform;
  status: string;
  scheduledAt: string | null;
  postedAt: string | null;
  postUrl: string | null;
  errorMessage: string | null;
};

export type PostView = {
  id: string;
  caption: string;
  hashtags: string[];
  platforms: Platform[];
  scheduledAt: string | null;
  timeZone: string;
  status: string;
  postUrl: string | null;
  errorMessage: string | null;
  storyDayId: string | null;
  trackedLinkId: string | null;
  createdAt: string;
  updatedAt: string;
  storyLabel: string | null;
  destinationKind: DestinationKind | "mixed";
  targets: PostTargetView[];
  trackedLink: TrackedLinkView | null;
};

export type ResultsData = LoadFlags & {
  links: TrackedLinkView[];
  recentEvents: RecentEventView[];
  summary: ResultsSummary<TrackedLinkView>;
  storyPlans: StoryPlanOption[];
  storyDays: StoryDayOption[];
};

export type PostsData = LoadFlags & {
  posts: PostView[];
  storyDays: StoryDayOption[];
};

export type StoryDayOptionsResult = LoadFlags & { options: StoryDayOption[] };

type StoryContext = LoadFlags & {
  plans: StoryPlanRow[];
  days: StoryDayRow[];
  planById: Map<string, StoryPlanRow>;
  dayById: Map<string, StoryDayRow>;
  /** Days/plans that belong to another audience, so they can be hidden. */
  otherAudiencePlanIds: Set<string>;
  otherAudienceDayIds: Set<string>;
};

function storyDayLabel(plan: StoryPlanRow | undefined, day: StoryDayRow): string {
  const dayTitle = day.title?.trim() ? ` — ${day.title.trim()}` : "";
  return `${plan?.title ?? "Story plan"} · Day ${day.day_number}${dayTitle}`;
}

/**
 * Story plans/days for this role, plus the ids of the user's plans for
 * other audiences. tracked_links and scheduled_posts have no audience
 * column of their own, so a row linked to another audience's story is
 * hidden here, while an unlinked row is shown (an account has one main
 * role; only an admin opening another area could see a standalone row
 * in more than one place).
 */
async function loadStoryContext(
  viewer: Viewer,
  role: EngagementRole,
): Promise<StoryContext> {
  const supabase = await createClient();
  const { data: plans, error: plansError } = await supabase
    .from("story_plans")
    .select("*")
    .eq("user_id", viewer.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (plansError) {
    logError("story_plans", plansError);
    return {
      ...flagsFor([plansError]),
      plans: [],
      days: [],
      planById: new Map(),
      dayById: new Map(),
      otherAudiencePlanIds: new Set(),
      otherAudienceDayIds: new Set(),
    };
  }

  const allPlans = plans ?? [];
  const rolePlans = allPlans.filter((plan) => plan.audience === role);
  const otherPlans = allPlans.filter((plan) => plan.audience !== role);

  let days: StoryDayRow[] = [];
  let daysError: unknown = null;
  if (allPlans.length > 0) {
    const result = await supabase
      .from("story_days")
      .select("*")
      .eq("user_id", viewer.id)
      .in(
        "story_plan_id",
        allPlans.map((plan) => plan.id),
      )
      .order("day_number", { ascending: true })
      .limit(500);
    days = result.data ?? [];
    daysError = result.error;
    if (daysError) logError("story_days", daysError);
  }

  const rolePlanIds = new Set(rolePlans.map((plan) => plan.id));
  return {
    ...flagsFor([daysError]),
    plans: rolePlans,
    days: days.filter((day) => rolePlanIds.has(day.story_plan_id)),
    planById: new Map(allPlans.map((plan) => [plan.id, plan])),
    dayById: new Map(days.map((day) => [day.id, day])),
    otherAudiencePlanIds: new Set(otherPlans.map((plan) => plan.id)),
    otherAudienceDayIds: new Set(
      days.filter((day) => !rolePlanIds.has(day.story_plan_id)).map((day) => day.id),
    ),
  };
}

function toStoryDayOptions(context: StoryContext): StoryDayOption[] {
  return context.days.map((day) => {
    const plan = context.planById.get(day.story_plan_id);
    return {
      id: day.id,
      storyPlanId: day.story_plan_id,
      planTitle: plan?.title ?? "Story plan",
      dayNumber: day.day_number,
      title: day.title,
      caption: day.caption,
      hashtags: day.hashtags ?? [],
      scheduledFor: day.scheduled_for,
      status: day.status,
      destinationUrl: plan?.destination_url ?? null,
      trackedLinkId: day.tracked_link_id,
      scheduledPostId: day.scheduled_post_id,
      label: storyDayLabel(plan, day),
    };
  });
}

export async function loadStoryDayOptions(
  viewer: Viewer,
  role: EngagementRole,
): Promise<StoryDayOptionsResult> {
  const context = await loadStoryContext(viewer, role);
  return {
    setupNeeded: context.setupNeeded,
    failed: context.failed,
    options: toStoryDayOptions(context),
  };
}

function linkBelongsToRole(
  link: TrackedLink,
  context: StoryContext,
  targetPlatformById: Map<string, string>,
  role: EngagementRole,
): boolean {
  if (link.story_plan_id && context.otherAudiencePlanIds.has(link.story_plan_id)) {
    return false;
  }
  if (link.story_day_id && context.otherAudienceDayIds.has(link.story_day_id)) {
    return false;
  }
  // A link riding on a Fanvue target never belongs on author/creator pages.
  if (role !== "fanvue" && link.post_target_id) {
    if (targetPlatformById.get(link.post_target_id) === "fanvue") return false;
  }
  return true;
}

function toTrackedLinkView(
  link: TrackedLink,
  context: StoryContext,
  role: EngagementRole,
  targetPlatformById: Map<string, string>,
  postPlatformsById: Map<string, string[]>,
): TrackedLinkView {
  const day = link.story_day_id ? context.dayById.get(link.story_day_id) : undefined;
  const plan =
    (link.story_plan_id ? context.planById.get(link.story_plan_id) : undefined) ??
    (day ? context.planById.get(day.story_plan_id) : undefined);
  const storyLabel = day ? storyDayLabel(plan, day) : (plan?.title ?? null);

  const targetPlatform = link.post_target_id
    ? targetPlatformById.get(link.post_target_id)
    : undefined;
  const postPlatforms = link.scheduled_post_id
    ? postPlatformsById.get(link.scheduled_post_id)
    : undefined;
  const platforms = targetPlatform ? [targetPlatform] : (postPlatforms ?? []);

  return {
    id: link.id,
    code: link.code,
    destinationUrl: link.destination_url,
    status: link.status,
    expiresAt: link.expires_at,
    clickCount: link.click_count,
    conversionCount: link.conversion_count,
    lastClickedAt: link.last_clicked_at,
    createdAt: link.created_at,
    storyPlanId: link.story_plan_id,
    storyDayId: link.story_day_id,
    scheduledPostId: link.scheduled_post_id,
    postTargetId: link.post_target_id,
    label: storyLabel ?? `Tracked link ${link.code}`,
    storyLabel,
    destinationKind: destinationKindForPlatforms(role, platforms),
  };
}

async function loadOwnTargets(viewer: Viewer) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("post_targets")
    .select("*")
    .eq("user_id", viewer.id)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) logError("post_targets", error);
  return { targets: data ?? [], error };
}

export async function loadResults(
  viewer: Viewer,
  role: EngagementRole,
): Promise<ResultsData> {
  const supabase = await createClient();
  const [context, linksResult, eventsResult, targetsResult, postsResult] =
    await Promise.all([
      loadStoryContext(viewer, role),
      supabase
        .from("tracked_links")
        .select("*")
        .eq("user_id", viewer.id)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("link_clicks")
        .select("*")
        .eq("user_id", viewer.id)
        .order("clicked_at", { ascending: false })
        .limit(50),
      loadOwnTargets(viewer),
      supabase
        .from("scheduled_posts")
        .select("id, platforms, story_day_id")
        .eq("user_id", viewer.id)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  if (linksResult.error) logError("tracked_links", linksResult.error);
  if (eventsResult.error) logError("link_clicks", eventsResult.error);
  if (postsResult.error) logError("scheduled_posts (results)", postsResult.error);

  const targetPlatformById = new Map(
    targetsResult.targets.map((target) => [target.id, target.platform as string]),
  );
  const targetsByPost = new Map<string, string[]>();
  for (const target of targetsResult.targets) {
    const list = targetsByPost.get(target.scheduled_post_id) ?? [];
    list.push(target.platform);
    targetsByPost.set(target.scheduled_post_id, list);
  }
  const postPlatformsById = new Map<string, string[]>();
  for (const post of postsResult.data ?? []) {
    postPlatformsById.set(
      post.id,
      targetsByPost.get(post.id) ?? (post.platforms as string[]),
    );
  }

  const links = (linksResult.data ?? [])
    .filter((link) => linkBelongsToRole(link, context, targetPlatformById, role))
    .map((link) =>
      toTrackedLinkView(link, context, role, targetPlatformById, postPlatformsById),
    );
  const linkById = new Map(links.map((link) => [link.id, link]));

  const recentEvents: RecentEventView[] = (eventsResult.data ?? [])
    .filter((event) => linkById.has(event.tracked_link_id))
    .map((event) => ({
      id: event.id,
      trackedLinkId: event.tracked_link_id,
      linkLabel: linkById.get(event.tracked_link_id)?.label ?? "Tracked link",
      kind: event.kind,
      clickedAt: event.clicked_at,
      referrerHost: event.referrer_host,
      userAgentFamily: event.user_agent_family,
      countryCode: event.country_code,
      isBot: event.is_bot,
      conversionValue: event.conversion_value,
      conversionCurrency: event.conversion_currency,
    }));

  const flags = flagsFor([
    linksResult.error,
    eventsResult.error,
    targetsResult.error,
    postsResult.error,
  ]);

  return {
    setupNeeded: context.setupNeeded || flags.setupNeeded,
    failed: context.failed || flags.failed,
    links,
    recentEvents,
    summary: summarizeResults(links),
    storyPlans: context.plans.map((plan) => ({
      id: plan.id,
      title: plan.title,
      destinationUrl: plan.destination_url,
    })),
    storyDays: toStoryDayOptions(context),
  };
}

export async function loadPosts(
  viewer: Viewer,
  role: EngagementRole,
): Promise<PostsData> {
  const supabase = await createClient();
  const [context, postsResult, targetsResult, linksResult] = await Promise.all([
    loadStoryContext(viewer, role),
    supabase
      .from("scheduled_posts")
      .select("*")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(100),
    loadOwnTargets(viewer),
    supabase
      .from("tracked_links")
      .select("*")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (postsResult.error) logError("scheduled_posts", postsResult.error);
  if (linksResult.error) logError("tracked_links (posts)", linksResult.error);

  const targetsByPost = new Map<string, PostTarget[]>();
  for (const target of targetsResult.targets) {
    const list = targetsByPost.get(target.scheduled_post_id) ?? [];
    list.push(target);
    targetsByPost.set(target.scheduled_post_id, list);
  }
  const targetPlatformById = new Map(
    targetsResult.targets.map((target) => [target.id, target.platform as string]),
  );
  const postPlatformsById = new Map<string, string[]>();
  for (const post of postsResult.data ?? []) {
    postPlatformsById.set(
      post.id,
      (targetsByPost.get(post.id) ?? []).map((target) => target.platform),
    );
  }
  const linkViewById = new Map(
    (linksResult.data ?? []).map((link) => [
      link.id,
      toTrackedLinkView(link, context, role, targetPlatformById, postPlatformsById),
    ]),
  );
  const linkByPostId = new Map<string, TrackedLinkView>();
  for (const link of linksResult.data ?? []) {
    if (link.scheduled_post_id && !linkByPostId.has(link.scheduled_post_id)) {
      const view = linkViewById.get(link.id);
      if (view) linkByPostId.set(link.scheduled_post_id, view);
    }
  }

  const posts: PostView[] = [];
  for (const post of postsResult.data ?? []) {
    if (post.story_day_id && context.otherAudienceDayIds.has(post.story_day_id)) {
      continue;
    }
    const targets = (targetsByPost.get(post.id) ?? []).map(
      (target): PostTargetView => ({
        id: target.id,
        scheduledPostId: target.scheduled_post_id,
        platform: target.platform,
        status: target.status,
        scheduledAt: target.scheduled_at,
        postedAt: target.posted_at,
        postUrl: target.post_url,
        errorMessage: target.error_message,
      }),
    );
    const platforms =
      targets.length > 0
        ? targets.map((target) => target.platform)
        : (post.platforms as Platform[]);
    // A Fanvue-target post never belongs on author/creator pages.
    if (role !== "fanvue" && platforms.includes("fanvue")) continue;

    const day = post.story_day_id ? context.dayById.get(post.story_day_id) : undefined;
    const plan = day ? context.planById.get(day.story_plan_id) : undefined;
    posts.push({
      id: post.id,
      caption: post.caption,
      hashtags: post.hashtags ?? [],
      platforms,
      scheduledAt: post.scheduled_at,
      timeZone: post.time_zone,
      status: post.status,
      postUrl: post.post_url,
      errorMessage: post.error_message,
      storyDayId: post.story_day_id,
      trackedLinkId: post.tracked_link_id,
      createdAt: post.created_at,
      updatedAt: post.updated_at,
      storyLabel: day ? storyDayLabel(plan, day) : null,
      destinationKind: destinationKindForPlatforms(role, platforms),
      targets,
      trackedLink:
        (post.tracked_link_id ? linkViewById.get(post.tracked_link_id) : undefined) ??
        linkByPostId.get(post.id) ??
        null,
    });
  }

  // Planned posts first in time order, then drafts, then posted.
  const rank = (post: PostView) =>
    post.status === "scheduled" || post.status === "posting"
      ? 0
      : post.status === "draft"
        ? 1
        : post.status === "failed"
          ? 2
          : 3;
  posts.sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 0) {
      return (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "");
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const flags = flagsFor([postsResult.error, targetsResult.error, linksResult.error]);
  return {
    setupNeeded: context.setupNeeded || flags.setupNeeded,
    failed: context.failed || flags.failed,
    posts,
    storyDays: toStoryDayOptions(context),
  };
}

export type StoryTrackedLinksResult = LoadFlags & { links: TrackedLinkView[] };

/** Tracked links for one story plan or day — for the story-plan page. */
export async function loadTrackedLinksForStory(
  viewer: Viewer,
  role: EngagementRole,
  story: { storyPlanId?: string; storyDayId?: string },
): Promise<StoryTrackedLinksResult> {
  const supabase = await createClient();
  let query = supabase
    .from("tracked_links")
    .select("*")
    .eq("user_id", viewer.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (story.storyDayId) query = query.eq("story_day_id", story.storyDayId);
  else if (story.storyPlanId) query = query.eq("story_plan_id", story.storyPlanId);

  const [context, linksResult, targetsResult] = await Promise.all([
    loadStoryContext(viewer, role),
    query,
    loadOwnTargets(viewer),
  ]);
  if (linksResult.error) logError("tracked_links (story)", linksResult.error);

  const targetPlatformById = new Map(
    targetsResult.targets.map((target) => [target.id, target.platform as string]),
  );
  const links = (linksResult.data ?? [])
    .filter((link) => linkBelongsToRole(link, context, targetPlatformById, role))
    .map((link) =>
      toTrackedLinkView(link, context, role, targetPlatformById, new Map()),
    );
  const flags = flagsFor([linksResult.error, targetsResult.error]);
  return {
    setupNeeded: context.setupNeeded || flags.setupNeeded,
    failed: context.failed || flags.failed,
    links,
  };
}
