import "server-only";

import type { Viewer } from "@/lib/auth/session";
import { ROLE_LABELS, type UserRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import {
  bestTrackedLinkItem,
  formatCount,
  formatDashboardDate,
  humanizeStatus,
  platformLabel,
  splitFanvueTargets,
  statusTone,
  summarizePower,
  summarizeTrackedLinks,
  type AdminHomeViewModel,
  type DashboardListItem,
  type RoleDashboardViewModel,
} from "./view-models";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type QueryResult<T> = { data: T | null; error: unknown; count?: number | null };

function logQueryError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[dashboard] ${label} query failed`, detail);
}

async function safeRows<T>(label: string, query: PromiseLike<QueryResult<T[]>>): Promise<T[]> {
  try {
    const result = await query;
    if (result.error) {
      logQueryError(label, result.error);
      return [];
    }
    return result.data ?? [];
  } catch (error) {
    logQueryError(label, error);
    return [];
  }
}

async function safeCount(label: string, query: PromiseLike<QueryResult<unknown>>): Promise<number | null> {
  try {
    const result = await query;
    if (result.error) {
      logQueryError(label, result.error);
      return null;
    }
    return result.count ?? 0;
  } catch (error) {
    logQueryError(label, error);
    return null;
  }
}

async function safeRow<T>(label: string, query: PromiseLike<QueryResult<T>>): Promise<T | null> {
  try {
    const result = await query;
    if (result.error) {
      logQueryError(label, result.error);
      return null;
    }
    return result.data ?? null;
  } catch (error) {
    logQueryError(label, error);
    return null;
  }
}

function displayName(viewer: Viewer): string {
  return viewer.displayName ?? viewer.email ?? "there";
}

function snippet(value: string | null | undefined, fallback: string): string {
  const text = value?.trim();
  if (!text) return fallback;
  return text.length > 90 ? `${text.slice(0, 87)}…` : text;
}

type CommonData = {
  power: ReturnType<typeof summarizePower>;
  accounts: DashboardListItem[];
  accountCount: number;
  jobs: DashboardListItem[];
  activeJobCount: number | null;
  failedJobCount: number | null;
  posts: DashboardListItem[];
  upcomingPostCount: number | null;
  promoItems: DashboardListItem[];
  fanvueItems: DashboardListItem[];
  promoCount: number;
  fanvueCount: number;
  storyItems: DashboardListItem[];
  storyCount: number;
  projectItems: DashboardListItem[];
  projectCount: number;
  clicks: number;
  conversions: number;
  bestLink: ReturnType<typeof summarizeTrackedLinks>["best"];
};

async function loadCommon(supabase: Supabase, viewer: Viewer, role: UserRole): Promise<CommonData> {
  const userId = viewer.id;
  const [
    gpuConnections,
    pcHelpers,
    accounts,
    activeJobs,
    activeJobCount,
    failedJobCount,
    scheduledPosts,
    upcomingPostCount,
    postTargets,
    storyPlans,
    projects,
    trackedLinks,
  ] = await Promise.all([
    // Old columns only, so this still works before migration 0009 is run.
    safeRows(
      "gpu_connections",
      supabase
        .from("gpu_connections")
        .select("id, provider, status, last_checked_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
    ),
    safeRows(
      "pc_helpers",
      supabase
        .from("pc_helpers")
        .select("id, name, status, is_ready, last_seen_at, gpu_name")
        .eq("user_id", userId)
        .order("last_seen_at", { ascending: false, nullsFirst: false })
        .limit(5),
    ),
    safeRows(
      "connected_accounts",
      supabase
        .from("connected_accounts")
        .select("id, platform, handle, status, expires_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(8),
    ),
    safeRows(
      "active jobs",
      supabase
        .from("jobs")
        .select("id, kind, status, gpu_source, created_at, error_message")
        .eq("user_id", userId)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: false })
        .limit(5),
    ),
    safeCount(
      "active job count",
      supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("status", ["queued", "running"]),
    ),
    safeCount(
      "failed job count",
      supabase
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "failed"),
    ),
    safeRows(
      "scheduled_posts",
      supabase
        .from("scheduled_posts")
        .select("id, caption, platforms, scheduled_at, status, post_url, created_at")
        .eq("user_id", userId)
        .in("status", ["draft", "scheduled", "posting"])
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .limit(8),
    ),
    safeCount(
      "upcoming post count",
      supabase
        .from("scheduled_posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("status", ["scheduled", "posting"]),
    ),
    safeRows(
      "post_targets",
      supabase
        .from("post_targets")
        .select("id, scheduled_post_id, platform, status, scheduled_at, posted_at, post_url, error_code")
        .eq("user_id", userId)
        .in("status", ["draft", "scheduled", "posting", "failed"])
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .limit(12),
    ),
    safeRows(
      "story_plans",
      supabase
        .from("story_plans")
        .select("id, title, status, planned_days, starts_on, ends_on, goal")
        .eq("user_id", userId)
        .eq("audience", role)
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeRows(
      "projects",
      supabase
        .from("projects")
        .select("id, title, kind, status, current_step, updated_at")
        .eq("user_id", userId)
        .neq("status", "archived")
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeRows(
      "tracked_links",
      supabase
        .from("tracked_links")
        .select("id, code, destination_url, click_count, conversion_count, story_day_id, scheduled_post_id")
        .eq("user_id", userId)
        .order("conversion_count", { ascending: false })
        .limit(50),
    ),
  ]);

  const postCaptionById = new Map(scheduledPosts.map((post) => [post.id, snippet(post.caption, "Untitled post")]));
  const tracked = summarizeTrackedLinks(
    trackedLinks.map((link) => ({
      id: link.id,
      code: link.code,
      destinationUrl: link.destination_url,
      clickCount: link.click_count,
      conversionCount: link.conversion_count,
      label: link.scheduled_post_id ? postCaptionById.get(link.scheduled_post_id) : null,
    })),
  );

  const targetItems = postTargets.map((target) => ({
    id: target.id,
    platform: target.platform,
    title: `${platformLabel(target.platform)} post`,
    detail: postCaptionById.get(target.scheduled_post_id) ?? "Post content is in your posts list.",
    meta: target.scheduled_at
      ? formatDashboardDate(target.scheduled_at, viewer.timeZone)
      : target.error_code
        ? `Problem: ${humanizeStatus(target.error_code)}`
        : "No time set",
    status: humanizeStatus(target.status),
    tone: statusTone(target.status),
    href: target.post_url ?? undefined,
  }));
  const split = splitFanvueTargets(targetItems);

  // Before post_targets exists, fall back to the platform list on the post row.
  const fallbackPromo = scheduledPosts
    .filter((post) => post.platforms.some((platform) => platform !== "fanvue"))
    .map((post) => ({
      id: `promo-${post.id}`,
      title: snippet(post.caption, "Untitled promo post"),
      detail: post.platforms.filter((p) => p !== "fanvue").map(platformLabel).join(", "),
      meta: formatDashboardDate(post.scheduled_at, viewer.timeZone),
      status: humanizeStatus(post.status),
      tone: statusTone(post.status),
    }));
  const fallbackFanvue = scheduledPosts
    .filter((post) => post.platforms.includes("fanvue"))
    .map((post) => ({
      id: `fanvue-${post.id}`,
      title: snippet(post.caption, "Untitled Fanvue post"),
      detail: "Fanvue only",
      meta: formatDashboardDate(post.scheduled_at, viewer.timeZone),
      status: humanizeStatus(post.status),
      tone: statusTone(post.status),
    }));

  return {
    power: summarizePower({
      gpuConnections: gpuConnections.map((gpu) => ({
        id: gpu.id,
        provider: gpu.provider,
        status: gpu.status,
        lastCheckedAt: gpu.last_checked_at,
      })),
      pcHelpers: pcHelpers.map((pc) => ({
        id: pc.id,
        name: pc.name,
        status: pc.status,
        isReady: pc.is_ready,
        lastSeenAt: pc.last_seen_at,
        gpuName: pc.gpu_name,
      })),
      timeZone: viewer.timeZone,
    }),
    accounts: accounts.map((account) => ({
      id: account.id,
      title: `${platformLabel(account.platform)} · ${account.handle}`,
      detail: account.expires_at
        ? `Access ends ${formatDashboardDate(account.expires_at, viewer.timeZone)}`
        : "Linked account",
      status: humanizeStatus(account.status),
      tone: statusTone(account.status),
    })),
    accountCount: accounts.length,
    jobs: activeJobs.map((job) => ({
      id: job.id,
      title: `${humanizeStatus(job.kind)} job`,
      detail: `Power: ${platformLabel(job.gpu_source)}`,
      meta: `Started waiting ${formatDashboardDate(job.created_at, viewer.timeZone)}`,
      status: humanizeStatus(job.status),
      tone: statusTone(job.status),
    })),
    activeJobCount,
    failedJobCount,
    posts: scheduledPosts.map((post) => ({
      id: post.id,
      title: snippet(post.caption, "Untitled post"),
      detail: post.platforms.map(platformLabel).join(", ") || "No app chosen yet",
      meta: formatDashboardDate(post.scheduled_at, viewer.timeZone),
      status: humanizeStatus(post.status),
      tone: statusTone(post.status),
      href: post.post_url ?? undefined,
    })),
    upcomingPostCount,
    promoItems: split.promo.length > 0 ? split.promo : fallbackPromo,
    fanvueItems: split.fanvue.length > 0 ? split.fanvue : fallbackFanvue,
    promoCount: split.promo.length > 0 ? split.promo.length : fallbackPromo.length,
    fanvueCount: split.fanvue.length > 0 ? split.fanvue.length : fallbackFanvue.length,
    storyItems: storyPlans.map((plan) => ({
      id: plan.id,
      title: plan.title,
      detail: `${plan.planned_days}-day story · Goal: ${humanizeStatus(plan.goal)}`,
      meta: plan.starts_on ? `Starts ${plan.starts_on}` : "Start date not set",
      status: humanizeStatus(plan.status),
      tone: statusTone(plan.status),
      href: `/${role}/story-plans/${plan.id}`,
    })),
    storyCount: storyPlans.length,
    projectItems: projects.map((project) => ({
      id: project.id,
      title: project.title,
      detail: humanizeStatus(project.kind),
      meta: project.current_step
        ? `Next: ${project.current_step}`
        : `Updated ${formatDashboardDate(project.updated_at, viewer.timeZone)}`,
      status: humanizeStatus(project.status),
      tone: statusTone(project.status),
      href: role === "creator" ? `/creator/projects/${project.id}` : undefined,
    })),
    projectCount: projects.length,
    clicks: tracked.clicks,
    conversions: tracked.conversions,
    bestLink: tracked.best,
  };
}

function baseChecklist(
  common: CommonData,
  role: UserRole,
  mainDone: boolean,
  mainLabel: string,
  mainDetail: string,
  mainHref: string,
) {
  return [
    {
      label: "Connect your power",
      detail: "Your own RunPod, or your own PC with the ReelWright Helper.",
      done: common.power.state === "ready",
      href: `/${role}/power`,
    },
    { label: mainLabel, detail: mainDetail, done: mainDone, href: mainHref },
    {
      label: "Make a story plan",
      detail: "One character, one linked story, one tracked link for each post.",
      done: common.storyCount > 0 || common.projectCount > 0,
      href: `/${role}/story-plans/new`,
    },
    {
      label: "Check your first video",
      detail: "Nothing posts until you say yes.",
      done: false,
      href: `/${role}/story-plans`,
    },
    {
      label: "Plan your first post",
      detail: "Choose the app and time, or download and post by hand.",
      done: (common.upcomingPostCount ?? 0) > 0,
      href: `/${role}/posts`,
    },
  ];
}

export async function loadAuthorDashboard(viewer: Viewer): Promise<RoleDashboardViewModel> {
  const supabase = await createClient();
  const [common, books, characters, bookCount, characterCount] = await Promise.all([
    loadCommon(supabase, viewer, "author"),
    safeRows(
      "books",
      supabase
        .from("books")
        .select("id, title, author_name, genre, status, updated_at")
        .eq("user_id", viewer.id)
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeRows(
      "characters",
      supabase
        .from("characters")
        .select("id, name, description, book_id, updated_at")
        .eq("user_id", viewer.id)
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeCount(
      "book count",
      supabase.from("books").select("id", { count: "exact", head: true }).eq("user_id", viewer.id),
    ),
    safeCount(
      "character count",
      supabase.from("characters").select("id", { count: "exact", head: true }).eq("user_id", viewer.id),
    ),
  ]);

  return {
    role: "author",
    roleLabel: ROLE_LABELS.author,
    homeHref: "/author",
    displayName: displayName(viewer),
    title: `Welcome, ${displayName(viewer)}`,
    subtitle: "Sell more books with one linked story and a tracked link on every post.",
    mainActionLabel: "Make a story for my book",
    mainActionDetail:
      "Pick a book, choose 14 days, then edit each day's scene words. Each post later gets its own tracked link.",
    mainActionHref: "/author/story-plans/new",
    stats: [
      { label: "Books", value: formatCount(bookCount), detail: "Books in ReelWright" },
      { label: "Characters", value: formatCount(characterCount), detail: "Faces that stay the same" },
      { label: "Clicks", value: formatCount(common.clicks), detail: "From tracked post links" },
      { label: "Sales", value: formatCount(common.conversions), detail: "Tracked book sales" },
    ],
    checklist: baseChecklist(common, "author", books.length > 0, "Add your book", "Title, summary and story details.", "/author/books/new"),
    power: common.power,
    primaryTitle: "My books",
    primaryEmptyTitle: "No books yet",
    primaryEmptyDetail: "Add a book from the Books page to start a story.",
    primaryItems: books.map((book) => ({
      id: book.id,
      title: book.title,
      detail: [book.author_name, book.genre].filter(Boolean).join(" · ") || "Book details not filled in yet",
      meta: `Updated ${formatDashboardDate(book.updated_at, viewer.timeZone)}`,
      status: humanizeStatus(book.status),
      tone: statusTone(book.status),
      href: `/author/books/${book.id}`,
    })),
    secondaryTitle: "My characters",
    secondaryEmptyTitle: "No characters yet",
    secondaryEmptyDetail: "Add a character from the Characters page to keep one face across your story.",
    secondaryItems: characters.map((character) => ({
      id: character.id,
      title: character.name,
      detail: snippet(character.description, "No character notes yet"),
      meta: character.book_id ? "Linked to a book" : "Not linked to a book yet",
      href: `/author/characters/${character.id}`,
    })),
    workTitle: "Story plans and projects",
    workEmptyTitle: "No story plan yet",
    workEmptyDetail: "Make a 14-day story plan for one of your books.",
    workItems: [...common.storyItems, ...common.projectItems].slice(0, 8),
    postsTitle: "Planned posts",
    postsEmptyTitle: "No posts planned",
    postsEmptyDetail: "Planned posts will appear here with app and time.",
    postItems: common.posts,
    accountsTitle: "Linked accounts",
    accountsEmptyTitle: "No accounts linked",
    accountsEmptyDetail: "Direct account linking is not open yet. Use the Posts page to copy or download a caption pack and post by hand.",
    accountItems: common.accounts,
    resultsTitle: "Results: clicks and sales",
    resultsDetail:
      "Each post gets its own tracked link, so you can see which post brought readers to your book.",
    bestPost: bestTrackedLinkItem(common.bestLink, "sales"),
  };
}

export async function loadCreatorDashboard(viewer: Viewer): Promise<RoleDashboardViewModel> {
  const supabase = await createClient();
  const [common, characters, characterCount] = await Promise.all([
    loadCommon(supabase, viewer, "creator"),
    safeRows(
      "creator characters",
      supabase
        .from("characters")
        .select("id, name, description, updated_at")
        .eq("user_id", viewer.id)
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeCount(
      "creator character count",
      supabase.from("characters").select("id", { count: "exact", head: true }).eq("user_id", viewer.id),
    ),
  ]);

  return {
    role: "creator",
    roleLabel: ROLE_LABELS.creator,
    homeHref: "/creator",
    displayName: displayName(viewer),
    title: `Welcome, ${displayName(viewer)}`,
    subtitle: "Post a linked series every day and learn which hooks bring followers.",
    mainActionLabel: "Make a new series",
    mainActionDetail:
      "Create a linked series, edit each day's scene words, and keep the same character throughout.",
    mainActionHref: "/creator/story-plans/new",
    stats: [
      { label: "Series and projects", value: formatCount(common.storyCount + common.projectCount), detail: "Work in progress" },
      { label: "Posts planned", value: formatCount(common.upcomingPostCount), detail: "Scheduled or posting" },
      { label: "Active jobs", value: formatCount(common.activeJobCount), detail: common.failedJobCount ? `${common.failedJobCount} failed job(s) need a look` : "Waiting or making now" },
      { label: "Tracked clicks", value: formatCount(common.clicks), detail: "Views and followers sync with results later" },
    ],
    checklist: baseChecklist(common, "creator", characters.length > 0, "Add your character", "The same face in every video.", "/creator/characters/new"),
    power: common.power,
    primaryTitle: "My series and projects",
    primaryEmptyTitle: "No series yet",
    primaryEmptyDetail: "Make a linked Part 1, Part 2, Part 3 series, or add a single project.",
    primaryItems: [...common.storyItems, ...common.projectItems].slice(0, 8),
    secondaryTitle: "My character",
    secondaryEmptyTitle: "No character yet",
    secondaryEmptyDetail: `Character count: ${formatCount(characterCount)}. Add one from the Characters page.`,
    secondaryItems: characters.map((character) => ({
      id: character.id,
      title: character.name,
      detail: snippet(character.description, "No character notes yet"),
      meta: `Updated ${formatDashboardDate(character.updated_at, viewer.timeZone)}`,
      href: `/creator/characters/${character.id}`,
    })),
    workTitle: "Active jobs",
    workEmptyTitle: "No active jobs",
    workEmptyDetail: "Video jobs waiting or making now will appear here.",
    workItems: common.jobs,
    postsTitle: "Planned posts",
    postsEmptyTitle: "No posts planned",
    postsEmptyDetail: "Planned posts will appear here with app and time.",
    postItems: common.posts,
    accountsTitle: "Linked accounts",
    accountsEmptyTitle: "No accounts linked",
    accountsEmptyDetail: "Direct account linking is not open yet. Plan posts here, then copy/download and post by hand.",
    accountItems: common.accounts,
    resultsTitle: "Results: clicks, views and followers",
    resultsDetail:
      "Tracked clicks show now. Add new followers by hand on Results until account syncing opens.",
    bestPost: bestTrackedLinkItem(common.bestLink, "conversions"),
  };
}

export async function loadFanvueDashboard(viewer: Viewer): Promise<RoleDashboardViewModel> {
  const supabase = await createClient();
  const [common, personas, profile] = await Promise.all([
    loadCommon(supabase, viewer, "fanvue"),
    safeRows(
      "personas",
      supabase
        .from("personas")
        .select("id, name, kind, look_description, approval_status, updated_at")
        .eq("user_id", viewer.id)
        .order("updated_at", { ascending: false })
        .limit(6),
    ),
    safeRow<{ age_confirmed: boolean; id_check_status: string; plan: string }>(
      "fanvue profile safety",
      supabase
        .from("profiles")
        .select("age_confirmed, id_check_status, plan")
        .eq("id", viewer.id)
        .maybeSingle() as PromiseLike<
        QueryResult<{ age_confirmed: boolean; id_check_status: string; plan: string }>
      >,
    ),
  ]);

  const approvedPersona = personas.some((persona) => persona.approval_status === "approved");
  const idPassed = profile?.id_check_status === "passed";
  const safetyReady = Boolean(profile?.age_confirmed && idPassed && approvedPersona);

  return {
    role: "fanvue",
    roleLabel: ROLE_LABELS.fanvue,
    homeHref: "/fanvue",
    displayName: displayName(viewer),
    title: `Welcome, ${displayName(viewer)}`,
    subtitle: "Grow paid fans safely, with public promo and Fanvue-only posts kept apart.",
    mainActionLabel: "Make promo and Fanvue posts",
    mainActionDetail:
      "Plan a linked story for your persona. Adult generation stays locked until age check and persona approval pass.",
    mainActionHref: "/fanvue/story-plans/new",
    banner: {
      title: safetyReady ? "Safety checks passed" : "Adult work is locked",
      detail: safetyReady
        ? "Age check and persona approval are passed. Public promo and Fanvue-only posts still stay in separate boxes."
        : `Age confirmed: ${profile?.age_confirmed ? "yes" : "no"} · ID check: ${humanizeStatus(profile?.id_check_status)} · Persona: ${approvedPersona ? "approved" : "not approved yet"}. Adult generation and Fanvue posting stay locked until all three pass.`,
      tone: safetyReady ? "success" : "warning",
    },
    stats: [
      { label: "Personas", value: formatCount(personas.length), detail: approvedPersona ? "At least one approved" : "Approval still needed" },
      { label: "Promo posts", value: formatCount(common.promoCount), detail: "Public apps only" },
      { label: "Fanvue posts", value: formatCount(common.fanvueCount), detail: "Fanvue only" },
      { label: "New paid fans", value: formatCount(common.conversions), detail: `${formatCount(common.clicks)} tracked clicks` },
    ],
    checklist: [
      {
        label: "Pass safety checks",
        detail: "Age check, ID check and persona approval must pass before adult work opens.",
        done: safetyReady,
        href: "/fanvue/personas",
      },
      ...baseChecklist(common, "fanvue", personas.length > 0, "Add your persona", "The public character fans recognise.", "/fanvue/personas/new"),
    ],
    power: common.power,
    primaryTitle: "My persona",
    primaryEmptyTitle: "No persona yet",
    primaryEmptyDetail: "Add a persona from the Persona page. Nothing adult can be made before approval.",
    primaryItems: personas.map((persona) => ({
      id: persona.id,
      title: persona.name,
      detail: snippet(persona.look_description, humanizeStatus(persona.kind)),
      meta: `Updated ${formatDashboardDate(persona.updated_at, viewer.timeZone)}`,
      status: humanizeStatus(persona.approval_status),
      tone: statusTone(persona.approval_status),
      href: `/fanvue/personas/${persona.id}`,
    })),
    secondaryTitle: "Story plans and projects",
    secondaryEmptyTitle: "No story plan yet",
    secondaryEmptyDetail: "Make a story plan for your persona. Promo and Fanvue-only posts stay separate.",
    secondaryItems: [...common.storyItems, ...common.projectItems].slice(0, 8),
    workTitle: "Active jobs",
    workEmptyTitle: "No active jobs",
    workEmptyDetail: "Video jobs waiting or making now will appear here.",
    workItems: common.jobs,
    postsTitle: "Posts",
    postsEmptyTitle: "No posts planned",
    postsEmptyDetail: "Promo and Fanvue-only posts are shown separately below.",
    postItems: common.posts,
    accountsTitle: "Linked accounts",
    accountsEmptyTitle: "No accounts linked",
    accountsEmptyDetail: "Direct account linking is not open yet. Keep promo and Fanvue-only post plans separate, then post by hand.",
    accountItems: common.accounts,
    resultsTitle: "Results: clicks and new paid fans",
    resultsDetail:
      "Each promo post gets its own tracked link, so you can see which post brought people to Fanvue.",
    bestPost: bestTrackedLinkItem(common.bestLink, "new paid fans"),
    promoItems: common.promoItems,
    fanvueItems: common.fanvueItems,
    promoCount: common.promoCount,
    fanvueCount: common.fanvueCount,
  };
}

export async function loadAdminHome(viewer: Viewer): Promise<AdminHomeViewModel> {
  const supabase = await createClient();
  // Normal client with the admin's own session. RLS lets admins read these
  // tables; secret tables are never queried for the control room home.
  const [users, activeJobs, failedJobs, openHelp, openSafety, activeStories] = await Promise.all([
    safeCount("admin user count", supabase.from("profiles").select("id", { count: "exact", head: true })),
    safeCount(
      "admin active jobs",
      supabase.from("jobs").select("id", { count: "exact", head: true }).in("status", ["queued", "running"]),
    ),
    safeCount(
      "admin failed jobs",
      supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "failed"),
    ),
    safeCount(
      "admin open help",
      supabase
        .from("help_tickets")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "waiting_admin"]),
    ),
    safeCount(
      "admin open safety",
      supabase
        .from("safety_reports")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "reviewing"]),
    ),
    safeCount(
      "admin active stories",
      supabase.from("story_plans").select("id", { count: "exact", head: true }).eq("status", "active"),
    ),
  ]);

  const attention: DashboardListItem[] = [];
  if ((failedJobs ?? 0) > 0) {
    attention.push({
      id: "failed-jobs",
      title: `${formatCount(failedJobs)} failed job(s)`,
      detail: "Job review arrives with the full control room.",
      status: "Jobs",
      tone: "danger",
    });
  }
  if ((openHelp ?? 0) > 0) {
    attention.push({
      id: "open-help",
      title: `${formatCount(openHelp)} help message(s) waiting`,
      detail: "Direct user help will be answered from the admin room.",
      status: "Help",
      tone: "warning",
    });
  }
  if ((openSafety ?? 0) > 0) {
    attention.push({
      id: "open-safety",
      title: `${formatCount(openSafety)} safety report(s) open`,
      detail: "Review flagged content before it can post.",
      status: "Safety",
      tone: "warning",
    });
  }

  return {
    displayName: displayName(viewer),
    stats: [
      { label: "Users", value: formatCount(users), detail: "All ReelWright accounts" },
      { label: "Active jobs", value: formatCount(activeJobs), detail: "Waiting or making now" },
      { label: "Active stories", value: formatCount(activeStories), detail: "Story plans running" },
      {
        label: "Needs attention",
        value: formatCount((failedJobs ?? 0) + (openHelp ?? 0) + (openSafety ?? 0)),
        detail: "Failed jobs, help and safety",
        tone: attention.length > 0 ? "warning" : "success",
      },
    ],
    attentionItems: attention,
  };
}
