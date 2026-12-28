import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { hasSecretEncryptionKey } from "@/lib/secrets/encryption";
import { createClient } from "@/lib/supabase/server";
import {
  classifyLoadError,
  cleanSearchText,
  maskId,
  parseHelpTicketStatus,
  type AdminLoadState,
  type HelpPriority,
  type HelpTicketStatus,
  type IdeaStatus,
  type SafetyDecision,
  type SafetyReportStatus,
} from "./control-validation";

// Bounded, read-only loaders for the admin control room.
//
// Rules kept here:
// - The caller (page) has already run requireAccess + the isAdmin check;
//   these loaders assert it again before reading anything.
// - Reads use the normal server client, so row level security still
//   applies (admins may read these tables; see CLAUDE.md). The admin
//   client is only used by control-actions.ts for writes.
// - Secret tables are never queried, and secret-shaped columns (tokens,
//   lease owners, workflow snapshots, provider ids) are never selected.
//   RunPod endpoint ids are masked before they leave this file.
// - Every query is bounded. When a list hits its cap the UI says so.
// - A missing table (migration 0009/0010 not run yet) becomes
//   "setupNeeded", any other failure becomes "failed" — neither crashes
//   the page, and one section failing does not hide the others.

export const ADMIN_LIST_LIMIT = 100;
export const ADMIN_COUNT_SCAN_LIMIT = 1000;
export const ADMIN_MESSAGE_LIMIT = 200;

export type AdminSection<T> =
  | { state: "ok"; data: T }
  | { state: Exclude<AdminLoadState, "ok">; data: null };

type Supabase = Awaited<ReturnType<typeof createClient>>;

function assertAdmin(viewer: Viewer) {
  if (!viewer.isAdmin) throw new Error("Admin access required.");
}

function logLoadError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[admin control] ${label} load failed`, detail);
}

async function run<T>(
  label: string,
  query: PromiseLike<{ data: T | null; error: unknown }>,
): Promise<AdminSection<T>> {
  try {
    const result = await query;
    if (result.error) {
      logLoadError(label, result.error);
      return { state: classifyLoadError(result.error), data: null };
    }
    return { state: "ok", data: result.data as T };
  } catch (error) {
    logLoadError(label, error);
    return { state: classifyLoadError(error), data: null };
  }
}

/** Display names for a bounded set of user ids. Missing names stay absent. */
async function loadNames(
  supabase: Supabase,
  ids: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))].slice(0, 200);
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const result = await run(
    "profile names",
    supabase.from("profiles").select("id, display_name").in("id", unique),
  );
  if (result.state === "ok") {
    for (const row of result.data) {
      if (row.display_name) names.set(row.id, row.display_name);
    }
  }
  return names;
}

// ---------------------------------------------------------------- users

export type AdminUserRow = {
  id: string;
  displayName: string | null;
  role: string | null;
  plan: string;
  isAdmin: boolean;
  ageConfirmed: boolean;
  idCheckStatus: string;
  timeZone: string;
  createdAt: string;
  /** Null when the bounded count scan could not run. */
  jobCount: number | null;
  helpCount: number | null;
};

export type AdminUsersData = {
  users: AdminUserRow[];
  search: string;
  /** True when the user list itself hit the cap. */
  capped: boolean;
  /** True when job/help counts come from a capped scan, so they are minimums. */
  countsCapped: boolean;
};

export async function loadAdminUsers(
  viewer: Viewer,
  searchInput?: string | string[],
): Promise<AdminSection<AdminUsersData>> {
  assertAdmin(viewer);
  const search = cleanSearchText(Array.isArray(searchInput) ? searchInput[0] : searchInput);
  const supabase = await createClient();

  let query = supabase
    .from("profiles")
    .select(
      "id, display_name, role, plan, is_admin, age_confirmed, id_check_status, time_zone, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(ADMIN_LIST_LIMIT);
  if (search) {
    const rolePart =
      search === "author" || search === "creator" || search === "fanvue"
        ? `,role.eq.${search}`
        : "";
    query = query.or(
      `display_name.ilike.%${search}%,plan.ilike.%${search}%${rolePart}`,
    );
  }

  const [profiles, jobScan, helpScan] = await Promise.all([
    run("users", query),
    run(
      "user job counts",
      supabase.from("jobs").select("user_id").limit(ADMIN_COUNT_SCAN_LIMIT),
    ),
    run(
      "user help counts",
      supabase.from("help_tickets").select("user_id").limit(ADMIN_COUNT_SCAN_LIMIT),
    ),
  ]);
  if (profiles.state !== "ok") return profiles;

  const countBy = (rows: Array<{ user_id: string }> | null) => {
    if (!rows) return null;
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + 1);
    return counts;
  };
  const jobCounts = jobScan.state === "ok" ? countBy(jobScan.data) : null;
  const helpCounts = helpScan.state === "ok" ? countBy(helpScan.data) : null;
  const countsCapped =
    (jobScan.state === "ok" && jobScan.data.length >= ADMIN_COUNT_SCAN_LIMIT) ||
    (helpScan.state === "ok" && helpScan.data.length >= ADMIN_COUNT_SCAN_LIMIT);

  return {
    state: "ok",
    data: {
      search,
      capped: profiles.data.length >= ADMIN_LIST_LIMIT,
      countsCapped,
      users: profiles.data.map((profile) => ({
        id: profile.id,
        displayName: profile.display_name,
        role: profile.role,
        plan: profile.plan,
        isAdmin: profile.is_admin,
        ageConfirmed: profile.age_confirmed,
        idCheckStatus: profile.id_check_status,
        timeZone: profile.time_zone,
        createdAt: profile.created_at,
        jobCount: jobCounts ? (jobCounts.get(profile.id) ?? 0) : null,
        helpCount: helpCounts ? (helpCounts.get(profile.id) ?? 0) : null,
      })),
    },
  };
}

// ----------------------------------------------------------------- jobs

export type AdminJobRow = {
  id: string;
  userId: string;
  userName: string | null;
  kind: string;
  status: string;
  gpuSource: string;
  attemptCount: number;
  maxAttempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  storyDayId: string | null;
  storyDay: { dayNumber: number; title: string | null; status: string } | null;
  recipeVersion: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  leaseExpiresAt: string | null;
};

export type AdminJobsData = { jobs: AdminJobRow[]; capped: boolean };

export async function loadAdminJobs(viewer: Viewer): Promise<AdminSection<AdminJobsData>> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const jobs = await run(
    "jobs",
    supabase
      .from("jobs")
      .select(
        "id, user_id, kind, status, gpu_source, attempt_count, max_attempts, error_code, error_message, story_day_id, recipe_version, created_at, started_at, finished_at, lease_expires_at",
      )
      .order("created_at", { ascending: false })
      .limit(ADMIN_LIST_LIMIT),
  );
  if (jobs.state !== "ok") return jobs;

  const storyDayIds = [
    ...new Set(jobs.data.map((job) => job.story_day_id).filter((id): id is string => Boolean(id))),
  ].slice(0, ADMIN_LIST_LIMIT);
  const [names, storyDays] = await Promise.all([
    loadNames(supabase, jobs.data.map((job) => job.user_id)),
    storyDayIds.length > 0
      ? run(
          "job story days",
          supabase
            .from("story_days")
            .select("id, day_number, title, status")
            .in("id", storyDayIds),
        )
      : Promise.resolve<AdminSection<Array<{
          id: string;
          day_number: number;
          title: string | null;
          status: string;
        }>>>({ state: "ok", data: [] }),
  ]);
  const dayById = new Map(
    storyDays.state === "ok" ? storyDays.data.map((day) => [day.id, day]) : [],
  );

  return {
    state: "ok",
    data: {
      capped: jobs.data.length >= ADMIN_LIST_LIMIT,
      jobs: jobs.data.map((job) => {
        const day = job.story_day_id ? dayById.get(job.story_day_id) : undefined;
        return {
          id: job.id,
          userId: job.user_id,
          userName: names.get(job.user_id) ?? null,
          kind: job.kind,
          status: job.status,
          gpuSource: job.gpu_source,
          attemptCount: job.attempt_count,
          maxAttempts: job.max_attempts,
          errorCode: job.error_code,
          errorMessage: job.error_message,
          storyDayId: job.story_day_id,
          storyDay: day
            ? { dayNumber: day.day_number, title: day.title, status: day.status }
            : null,
          recipeVersion: job.recipe_version,
          createdAt: job.created_at,
          startedAt: job.started_at,
          finishedAt: job.finished_at,
          leaseExpiresAt: job.lease_expires_at,
        };
      }),
    },
  };
}

// ---------------------------------------------------------------- power

export type AdminGpuRow = {
  id: string;
  userId: string;
  userName: string | null;
  provider: string;
  status: string;
  displayName: string | null;
  /** Masked here; the full endpoint id never leaves the server loader. */
  endpointMasked: string | null;
  lastCheckedAt: string | null;
  lastErrorCode: string | null;
  createdAt: string;
};

export type AdminPcRow = {
  id: string;
  userId: string;
  userName: string | null;
  name: string;
  status: string;
  isReady: boolean;
  appVersion: string | null;
  comfyuiVersion: string | null;
  recipeVersion: number | null;
  operatingSystem: string | null;
  gpuName: string | null;
  gpuVramMb: number | null;
  lastSeenAt: string | null;
  pairedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type AdminPowerData = {
  gpu: AdminSection<{ rows: AdminGpuRow[]; capped: boolean }>;
  pc: AdminSection<{ rows: AdminPcRow[]; capped: boolean }>;
};

export async function loadAdminPower(viewer: Viewer): Promise<AdminPowerData> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const [gpu, pc] = await Promise.all([
    run(
      "gpu connections",
      supabase
        .from("gpu_connections")
        .select(
          "id, user_id, provider, status, display_name, endpoint_id, last_checked_at, last_error_code, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(ADMIN_LIST_LIMIT),
    ),
    run(
      "pc helpers",
      supabase
        .from("pc_helpers")
        .select(
          "id, user_id, name, status, is_ready, app_version, comfyui_version, recipe_version, operating_system, gpu_name, gpu_vram_mb, last_seen_at, paired_at, revoked_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(ADMIN_LIST_LIMIT),
    ),
  ]);

  const names = await loadNames(supabase, [
    ...(gpu.state === "ok" ? gpu.data.map((row) => row.user_id) : []),
    ...(pc.state === "ok" ? pc.data.map((row) => row.user_id) : []),
  ]);

  return {
    gpu:
      gpu.state === "ok"
        ? {
            state: "ok",
            data: {
              capped: gpu.data.length >= ADMIN_LIST_LIMIT,
              rows: gpu.data.map((row) => ({
                id: row.id,
                userId: row.user_id,
                userName: names.get(row.user_id) ?? null,
                provider: row.provider,
                status: row.status,
                displayName: row.display_name,
                endpointMasked: maskId(row.endpoint_id),
                lastCheckedAt: row.last_checked_at,
                lastErrorCode: row.last_error_code,
                createdAt: row.created_at,
              })),
            },
          }
        : gpu,
    pc:
      pc.state === "ok"
        ? {
            state: "ok",
            data: {
              capped: pc.data.length >= ADMIN_LIST_LIMIT,
              rows: pc.data.map((row) => ({
                id: row.id,
                userId: row.user_id,
                userName: names.get(row.user_id) ?? null,
                name: row.name,
                status: row.status,
                isReady: row.is_ready,
                appVersion: row.app_version,
                comfyuiVersion: row.comfyui_version,
                recipeVersion: row.recipe_version,
                operatingSystem: row.operating_system,
                gpuName: row.gpu_name,
                gpuVramMb: row.gpu_vram_mb,
                lastSeenAt: row.last_seen_at,
                pairedAt: row.paired_at,
                revokedAt: row.revoked_at,
                createdAt: row.created_at,
              })),
            },
          }
        : pc,
  };
}

// --------------------------------------------------------------- safety

export type AdminSafetyRow = {
  id: string;
  reporterUserId: string | null;
  reporterName: string | null;
  subjectUserId: string | null;
  subjectName: string | null;
  fileId: string | null;
  projectId: string | null;
  personaId: string | null;
  scheduledPostId: string | null;
  postTargetId: string | null;
  reasonCode: string;
  details: string | null;
  status: SafetyReportStatus;
  decision: SafetyDecision | null;
  decisionNote: string | null;
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type AdminSafetyData = { reports: AdminSafetyRow[]; capped: boolean };

export async function loadAdminSafety(
  viewer: Viewer,
): Promise<AdminSection<AdminSafetyData>> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const reports = await run(
    "safety reports",
    supabase
      .from("safety_reports")
      .select(
        "id, reporter_user_id, subject_user_id, file_id, project_id, persona_id, scheduled_post_id, post_target_id, reason_code, details, status, decision, decision_note, reviewed_by, reviewed_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(ADMIN_LIST_LIMIT),
  );
  if (reports.state !== "ok") return reports;

  const names = await loadNames(supabase, [
    ...reports.data.map((row) => row.reporter_user_id),
    ...reports.data.map((row) => row.subject_user_id),
    ...reports.data.map((row) => row.reviewed_by),
  ]);

  return {
    state: "ok",
    data: {
      capped: reports.data.length >= ADMIN_LIST_LIMIT,
      reports: reports.data.map((row) => ({
        id: row.id,
        reporterUserId: row.reporter_user_id,
        reporterName: row.reporter_user_id
          ? (names.get(row.reporter_user_id) ?? null)
          : null,
        subjectUserId: row.subject_user_id,
        subjectName: row.subject_user_id ? (names.get(row.subject_user_id) ?? null) : null,
        fileId: row.file_id,
        projectId: row.project_id,
        personaId: row.persona_id,
        scheduledPostId: row.scheduled_post_id,
        postTargetId: row.post_target_id,
        reasonCode: row.reason_code,
        details: row.details,
        status: row.status,
        decision: row.decision,
        decisionNote: row.decision_note,
        reviewedBy: row.reviewed_by,
        reviewerName: row.reviewed_by ? (names.get(row.reviewed_by) ?? null) : null,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
      })),
    },
  };
}

// ----------------------------------------------------------------- help

export type AdminHelpRow = {
  id: string;
  userId: string;
  userName: string | null;
  kind: string;
  subject: string;
  status: HelpTicketStatus;
  priority: HelpPriority;
  pagePath: string | null;
  powerSource: string | null;
  powerReady: boolean | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminHelpData = {
  tickets: AdminHelpRow[];
  capped: boolean;
  statusFilter: HelpTicketStatus | null;
};

export async function loadAdminHelp(
  viewer: Viewer,
  statusInput?: string | string[],
): Promise<AdminSection<AdminHelpData>> {
  assertAdmin(viewer);
  const statusFilter = parseHelpTicketStatus(
    Array.isArray(statusInput) ? statusInput[0] : statusInput,
  );
  const supabase = await createClient();
  let query = supabase
    .from("help_tickets")
    .select(
      "id, user_id, kind, subject, status, priority, page_path, power_source, power_ready, created_at, updated_at",
    )
    .order("updated_at", { ascending: false })
    .limit(ADMIN_LIST_LIMIT);
  if (statusFilter) query = query.eq("status", statusFilter);

  const tickets = await run("help tickets", query);
  if (tickets.state !== "ok") return tickets;
  const names = await loadNames(supabase, tickets.data.map((row) => row.user_id));

  return {
    state: "ok",
    data: {
      statusFilter,
      capped: tickets.data.length >= ADMIN_LIST_LIMIT,
      tickets: tickets.data.map((row) => ({
        id: row.id,
        userId: row.user_id,
        userName: names.get(row.user_id) ?? null,
        kind: row.kind,
        subject: row.subject,
        status: row.status,
        priority: row.priority,
        pagePath: row.page_path,
        powerSource: row.power_source,
        powerReady: row.power_ready,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    },
  };
}

export type AdminHelpMessage = {
  id: string;
  authorKind: string;
  authorName: string | null;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
};

export type AdminHelpDetail = {
  ticket: AdminHelpRow & {
    jobId: string | null;
    storyPlanId: string | null;
    scheduledPostId: string | null;
    resolvedAt: string | null;
  };
  user: {
    displayName: string | null;
    role: string | null;
    plan: string;
    isAdmin: boolean;
    ageConfirmed: boolean;
    idCheckStatus: string;
    timeZone: string;
  } | null;
  messages: AdminHelpMessage[];
  messagesCapped: boolean;
  job: {
    id: string;
    kind: string;
    status: string;
    errorCode: string | null;
    attemptCount: number;
    maxAttempts: number;
    createdAt: string;
  } | null;
  storyPlan: {
    id: string;
    title: string;
    audience: string;
    goal: string;
    status: string;
  } | null;
  post: {
    id: string;
    status: string;
    platforms: string[];
    scheduledAt: string | null;
    postUrl: string | null;
  } | null;
  power: {
    gpu: Array<{ provider: string; status: string; displayName: string | null }>;
    pc: Array<{ name: string; status: string; isReady: boolean; lastSeenAt: string | null }>;
  };
};

export type AdminHelpDetailResult =
  | { state: "ok"; data: AdminHelpDetail }
  | { state: "notFound"; data: null }
  | { state: Exclude<AdminLoadState, "ok">; data: null };

type HelpTicketDbRow = Pick<
  Tables<"help_tickets">,
  | "id" | "user_id" | "kind" | "subject" | "status" | "priority" | "page_path"
  | "job_id" | "story_plan_id" | "scheduled_post_id" | "power_source"
  | "power_ready" | "resolved_at" | "created_at" | "updated_at"
>;
type HelpProfileDbRow = Pick<
  Tables<"profiles">,
  "display_name" | "role" | "plan" | "is_admin" | "age_confirmed" | "id_check_status" | "time_zone"
>;
type HelpJobDbRow = Pick<
  Tables<"jobs">,
  "id" | "kind" | "status" | "error_code" | "attempt_count" | "max_attempts" | "created_at"
>;
type HelpStoryDbRow = Pick<Tables<"story_plans">, "id" | "title" | "audience" | "goal" | "status">;
type HelpPostDbRow = Pick<
  Tables<"scheduled_posts">,
  "id" | "status" | "platforms" | "scheduled_at" | "post_url"
>;

export async function loadAdminHelpDetail(
  viewer: Viewer,
  ticketId: string,
): Promise<AdminHelpDetailResult> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const ticket = await run<HelpTicketDbRow | null>(
    "help ticket",
    supabase
      .from("help_tickets")
      .select(
        "id, user_id, kind, subject, status, priority, page_path, job_id, story_plan_id, scheduled_post_id, power_source, power_ready, resolved_at, created_at, updated_at",
      )
      .eq("id", ticketId)
      .maybeSingle(),
  );
  if (ticket.state !== "ok") return ticket;
  if (!ticket.data) return { state: "notFound", data: null };
  const row = ticket.data;

  const [messages, profile, job, storyPlan, post, gpu, pc] = await Promise.all([
    run(
      "help messages",
      supabase
        .from("help_messages")
        .select("id, author_user_id, author_kind, body, is_internal_note, created_at")
        .eq("help_ticket_id", row.id)
        .order("created_at", { ascending: true })
        .limit(ADMIN_MESSAGE_LIMIT),
    ),
    run<HelpProfileDbRow | null>(
      "help user profile",
      supabase
        .from("profiles")
        .select("display_name, role, plan, is_admin, age_confirmed, id_check_status, time_zone")
        .eq("id", row.user_id)
        .maybeSingle(),
    ),
    row.job_id
      ? run<HelpJobDbRow | null>(
          "help job",
          supabase
            .from("jobs")
            .select("id, kind, status, error_code, attempt_count, max_attempts, created_at")
            .eq("id", row.job_id)
            .maybeSingle(),
        )
      : Promise.resolve<AdminSection<null>>({ state: "ok", data: null }),
    row.story_plan_id
      ? run<HelpStoryDbRow | null>(
          "help story plan",
          supabase
            .from("story_plans")
            .select("id, title, audience, goal, status")
            .eq("id", row.story_plan_id)
            .maybeSingle(),
        )
      : Promise.resolve<AdminSection<null>>({ state: "ok", data: null }),
    row.scheduled_post_id
      ? run<HelpPostDbRow | null>(
          "help post",
          supabase
            .from("scheduled_posts")
            .select("id, status, platforms, scheduled_at, post_url")
            .eq("id", row.scheduled_post_id)
            .maybeSingle(),
        )
      : Promise.resolve<AdminSection<null>>({ state: "ok", data: null }),
    run(
      "help gpu power",
      supabase
        .from("gpu_connections")
        .select("provider, status, display_name")
        .eq("user_id", row.user_id)
        .order("created_at", { ascending: false })
        .limit(10),
    ),
    run(
      "help pc power",
      supabase
        .from("pc_helpers")
        .select("name, status, is_ready, last_seen_at")
        .eq("user_id", row.user_id)
        .order("created_at", { ascending: false })
        .limit(10),
    ),
  ]);

  const messageRows = messages.state === "ok" ? messages.data : [];
  const names = await loadNames(supabase, [
    row.user_id,
    ...messageRows.map((message) => message.author_user_id),
  ]);

  return {
    state: "ok",
    data: {
      ticket: {
        id: row.id,
        userId: row.user_id,
        userName: names.get(row.user_id) ?? null,
        kind: row.kind,
        subject: row.subject,
        status: row.status,
        priority: row.priority,
        pagePath: row.page_path,
        powerSource: row.power_source,
        powerReady: row.power_ready,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        jobId: row.job_id,
        storyPlanId: row.story_plan_id,
        scheduledPostId: row.scheduled_post_id,
        resolvedAt: row.resolved_at,
      },
      user:
        profile.state === "ok" && profile.data
          ? {
              displayName: profile.data.display_name,
              role: profile.data.role,
              plan: profile.data.plan,
              isAdmin: profile.data.is_admin,
              ageConfirmed: profile.data.age_confirmed,
              idCheckStatus: profile.data.id_check_status,
              timeZone: profile.data.time_zone,
            }
          : null,
      messages: messageRows.map((message) => ({
        id: message.id,
        authorKind: message.author_kind,
        authorName: message.author_user_id
          ? (names.get(message.author_user_id) ?? null)
          : null,
        body: message.body,
        isInternalNote: message.is_internal_note,
        createdAt: message.created_at,
      })),
      messagesCapped: messageRows.length >= ADMIN_MESSAGE_LIMIT,
      job:
        job.state === "ok" && job.data
          ? {
              id: job.data.id,
              kind: job.data.kind,
              status: job.data.status,
              errorCode: job.data.error_code,
              attemptCount: job.data.attempt_count,
              maxAttempts: job.data.max_attempts,
              createdAt: job.data.created_at,
            }
          : null,
      storyPlan:
        storyPlan.state === "ok" && storyPlan.data
          ? {
              id: storyPlan.data.id,
              title: storyPlan.data.title,
              audience: storyPlan.data.audience,
              goal: storyPlan.data.goal,
              status: storyPlan.data.status,
            }
          : null,
      post:
        post.state === "ok" && post.data
          ? {
              id: post.data.id,
              status: post.data.status,
              platforms: post.data.platforms,
              scheduledAt: post.data.scheduled_at,
              postUrl: post.data.post_url,
            }
          : null,
      power: {
        gpu:
          gpu.state === "ok"
            ? gpu.data.map((item) => ({
                provider: item.provider,
                status: item.status,
                displayName: item.display_name,
              }))
            : [],
        pc:
          pc.state === "ok"
            ? pc.data.map((item) => ({
                name: item.name,
                status: item.status,
                isReady: item.is_ready,
                lastSeenAt: item.last_seen_at,
              }))
            : [],
      },
    },
  };
}

// ---------------------------------------------------------------- ideas

export type AdminIdeaRow = {
  id: string;
  userId: string;
  userName: string | null;
  audience: string | null;
  title: string;
  body: string;
  status: IdeaStatus;
  voteCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminIdeasData = { ideas: AdminIdeaRow[]; capped: boolean };

export async function loadAdminIdeas(viewer: Viewer): Promise<AdminSection<AdminIdeasData>> {
  assertAdmin(viewer);
  const supabase = await createClient();
  const ideas = await run(
    "ideas",
    supabase
      .from("ideas")
      .select("id, user_id, audience, title, body, status, vote_count, created_at, updated_at")
      .order("vote_count", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(ADMIN_LIST_LIMIT),
  );
  if (ideas.state !== "ok") return ideas;
  const names = await loadNames(supabase, ideas.data.map((row) => row.user_id));

  return {
    state: "ok",
    data: {
      capped: ideas.data.length >= ADMIN_LIST_LIMIT,
      ideas: ideas.data.map((row) => ({
        id: row.id,
        userId: row.user_id,
        userName: names.get(row.user_id) ?? null,
        audience: row.audience,
        title: row.title,
        body: row.body,
        status: row.status,
        voteCount: row.vote_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
    },
  };
}

// ------------------------------------------------------------- settings

export type AdminPlanRow = {
  id: string;
  code: string;
  name: string;
  billingInterval: string;
  priceCents: number;
  currency: string;
  trialDays: number;
  storyPlanLimit: number | null;
  aiHelperDailyLimit: number | null;
  connectedAccountLimit: number | null;
  isActive: boolean;
  sortOrder: number;
};

export type MigrationProbe = "present" | "missing" | "unknown";

export type AdminSettingsData = {
  env: {
    supabaseUrl: boolean;
    supabaseAnonKey: boolean;
    supabaseServiceRoleKey: boolean;
    siteUrl: boolean;
    googleLoginEnabled: boolean;
    secretEncryptionKeySet: boolean;
    /** True only when the key is present AND a valid 32-byte base64 key. */
    secretEncryptionKeyValid: boolean;
    secretKeyVersion: number | null;
    aiHelperApiKey: boolean;
    /** Model name is not a secret, so it is shown when set. */
    aiHelperModel: string | null;
    /** Host only — never the full base URL, which may carry a path. */
    aiHelperBaseUrlHost: string | null;
    aiHelperBaseUrlSet: boolean;
    aiHelperDailyLimit: number | null;
    aiHelperDailyLimitSet: boolean;
  };
  migrations: {
    /** story_plans exists (added by 0009). */
    m0009: MigrationProbe;
    /** gpu_connections.last_error_code exists (added by 0010). */
    m0010: MigrationProbe;
  };
  plans: AdminSection<{ rows: AdminPlanRow[]; capped: boolean }>;
};

function probeState<T>(section: AdminSection<T>): MigrationProbe {
  if (section.state === "ok") return "present";
  return section.state === "setupNeeded" ? "missing" : "unknown";
}

function positiveInt(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return parsed > 0 && parsed <= 1_000_000 ? parsed : null;
}

export async function loadAdminSettings(viewer: Viewer): Promise<AdminSettingsData> {
  assertAdmin(viewer);
  const supabase = await createClient();

  const aiBaseUrl = process.env.REELWRIGHT_AI_HELPER_BASE_URL?.trim() ?? "";
  let aiBaseUrlHost: string | null = null;
  if (aiBaseUrl) {
    try {
      aiBaseUrlHost = new URL(aiBaseUrl).host;
    } catch {
      aiBaseUrlHost = null;
    }
  }

  const [m0009, m0010, plans] = await Promise.all([
    run("migration 0009 probe", supabase.from("story_plans").select("id").limit(1)),
    run(
      "migration 0010 probe",
      supabase.from("gpu_connections").select("last_error_code").limit(1),
    ),
    run(
      "subscription plans",
      supabase
        .from("subscription_plans")
        .select(
          "id, code, name, billing_interval, price_cents, currency, trial_days, story_plan_limit, ai_helper_daily_limit, connected_account_limit, is_active, sort_order",
        )
        .order("sort_order", { ascending: true })
        .limit(50),
    ),
  ]);

  return {
    env: {
      supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      supabaseAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      supabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      siteUrl: Boolean(process.env.NEXT_PUBLIC_SITE_URL),
      googleLoginEnabled: process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true",
      secretEncryptionKeySet: Boolean(process.env.REELWRIGHT_SECRET_ENCRYPTION_KEY),
      secretEncryptionKeyValid: hasSecretEncryptionKey(),
      secretKeyVersion: positiveInt(process.env.REELWRIGHT_SECRET_KEY_VERSION),
      aiHelperApiKey: Boolean(process.env.REELWRIGHT_AI_HELPER_API_KEY),
      aiHelperModel: process.env.REELWRIGHT_AI_HELPER_MODEL?.trim().slice(0, 80) || null,
      aiHelperBaseUrlHost: aiBaseUrlHost,
      aiHelperBaseUrlSet: Boolean(aiBaseUrl),
      aiHelperDailyLimit: positiveInt(process.env.REELWRIGHT_AI_HELPER_DAILY_LIMIT),
      aiHelperDailyLimitSet: Boolean(process.env.REELWRIGHT_AI_HELPER_DAILY_LIMIT),
    },
    migrations: { m0009: probeState(m0009), m0010: probeState(m0010) },
    plans:
      plans.state === "ok"
        ? {
            state: "ok",
            data: {
              capped: plans.data.length >= 50,
              rows: plans.data.map((row) => ({
                id: row.id,
                code: row.code,
                name: row.name,
                billingInterval: row.billing_interval,
                priceCents: row.price_cents,
                currency: row.currency,
                trialDays: row.trial_days,
                storyPlanLimit: row.story_plan_limit,
                aiHelperDailyLimit: row.ai_helper_daily_limit,
                connectedAccountLimit: row.connected_account_limit,
                isActive: row.is_active,
                sortOrder: row.sort_order,
              })),
            },
          }
        : plans,
  };
}
