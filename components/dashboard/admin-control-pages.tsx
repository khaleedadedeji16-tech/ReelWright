import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import {
  ADMIN_COUNT_SCAN_LIMIT,
  ADMIN_LIST_LIMIT,
  type AdminHelpData,
  type AdminHelpDetail,
  type AdminIdeasData,
  type AdminJobsData,
  type AdminPowerData,
  type AdminSafetyData,
  type AdminSection,
  type AdminSettingsData,
  type AdminUsersData,
} from "@/lib/admin/control-loaders";
import {
  HELP_TICKET_STATUSES,
  helpKindLabel,
  humanizeCode,
  plainErrorLabel,
  plainSafetyReasonLabel,
  shortId,
  canCancelJob,
  canRetryJob,
} from "@/lib/admin/control-validation";
import {
  formatCount,
  formatDashboardDate,
  platformLabel,
  statusTone,
} from "@/lib/dashboard/view-models";
import {
  HelpInternalNoteForm,
  HelpReplyForm,
  HelpTicketUpdateForm,
  IdeaStatusForm,
  JobCancelForm,
  JobRetryForm,
  SafetyDecisionForm,
} from "./admin-control-forms";

// Display components for the admin control room. They only show the data
// the loaders give them (plus the action forms). No mock data, no secrets:
// loaders mask or omit anything secret-shaped before it gets here.

function toneFor(status: string | null | undefined): BadgeVariant {
  switch (status) {
    case "open":
    case "waiting_admin":
    case "reviewing":
      return "warning";
    case "waiting_user":
    case "building":
    case "planned":
      return "info";
    case "resolved":
    case "done":
    case "allowed":
      return "success";
    case "blocked":
    case "declined":
      return "danger";
    case "warned":
      return "warning";
    case "high":
      return "danger";
    case "normal":
      return "neutral";
    case "low":
      return "info";
    default:
      return statusTone(status);
  }
}

function StatusBadge({ status }: { status: string | null | undefined }) {
  return <Badge variant={toneFor(status)}>{humanizeCode(status)}</Badge>;
}

function CappedNote({ capped, what }: { capped: boolean; what: string }) {
  if (!capped) return null;
  return (
    <p className="text-muted">
      Showing the first {ADMIN_LIST_LIMIT} {what}. Older rows are not shown on this page yet.
    </p>
  );
}

export function AdminSectionNotice({
  state,
  what,
}: {
  state: "setupNeeded" | "failed";
  what: string;
}) {
  if (state === "setupNeeded") {
    return (
      <Card title={`${what} need one setup step`}>
        <p className="text-muted">
          This part is not set up in this database yet. Run migrations 0009 and 0010 in the
          test Supabase project, then refresh this page.
        </p>
      </Card>
    );
  }
  return (
    <Card title={`We could not load ${what.toLowerCase()}`}>
      <p className="text-muted">
        Something went wrong while loading. Please refresh the page. The server log has the
        details.
      </p>
    </Card>
  );
}

function Section<T>({
  section,
  what,
  children,
}: {
  section: AdminSection<T>;
  what: string;
  children: (data: T) => ReactNode;
}) {
  if (section.state !== "ok") return <AdminSectionNotice state={section.state} what={what} />;
  return <>{children(section.data)}</>;
}

function userLabel(name: string | null, id: string | null): string {
  if (name) return name;
  return id ? `User ${shortId(id)}` : "Unknown user";
}

// ---------------------------------------------------------------- users

export function AdminUsersView({
  section,
  timeZone,
}: {
  section: AdminSection<AdminUsersData>;
  timeZone: string;
}) {
  return (
    <Section section={section} what="Users">
      {(data) => (
        <>
          <Card title="Find a user">
            <form action="/admin/users" method="get" className="flex flex-wrap items-end gap-3">
              <div className="flex min-w-56 flex-1 flex-col gap-1">
                <label htmlFor="admin-user-search" className="font-medium">
                  Search by name, plan, or role
                </label>
                <input
                  id="admin-user-search"
                  name="q"
                  type="search"
                  defaultValue={data.search}
                  placeholder="For example: Ada, free, author"
                  className="h-11 w-full rounded-control border border-input-border bg-surface px-3 text-sm text-foreground placeholder:text-muted"
                />
              </div>
              <button type="submit" className={buttonStyles()}>
                Search
              </button>
              {data.search ? (
                <Link href="/admin/users" className={buttonStyles({ variant: "secondary" })}>
                  Clear
                </Link>
              ) : null}
            </form>
            <p className="mt-3 text-muted">
              Email addresses are not stored in profiles, so they are not shown here.
            </p>
          </Card>

          {data.users.length === 0 ? (
            <EmptyState
              title={data.search ? "No users match that search" : "No users yet"}
              description={
                data.search
                  ? "Try a shorter name, or clear the search."
                  : "People will appear here after they sign up."
              }
            />
          ) : (
            <>
              <CappedNote capped={data.capped} what="users (newest first)" />
              {data.countsCapped ? (
                <p className="text-muted">
                  Job and help counts come from the newest {formatCount(ADMIN_COUNT_SCAN_LIMIT)}{" "}
                  rows, so they are minimum counts, not totals.
                </p>
              ) : null}
              <Table label="Users">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>User</TableHeaderCell>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Plan</TableHeaderCell>
                    <TableHeaderCell>Admin</TableHeaderCell>
                    <TableHeaderCell>18+ said</TableHeaderCell>
                    <TableHeaderCell>ID check</TableHeaderCell>
                    <TableHeaderCell>Time zone</TableHeaderCell>
                    <TableHeaderCell>Joined</TableHeaderCell>
                    <TableHeaderCell>Jobs</TableHeaderCell>
                    <TableHeaderCell>Help</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <span className="font-medium">{user.displayName ?? "No name yet"}</span>
                        <span className="block text-muted">{shortId(user.id)}</span>
                      </TableCell>
                      <TableCell>{user.role ? humanizeCode(user.role) : "Not picked yet"}</TableCell>
                      <TableCell>{humanizeCode(user.plan)}</TableCell>
                      <TableCell>
                        {user.isAdmin ? <Badge variant="info">Admin</Badge> : "—"}
                      </TableCell>
                      <TableCell>{user.ageConfirmed ? "Yes" : "No"}</TableCell>
                      <TableCell>
                        <StatusBadge status={user.idCheckStatus} />
                      </TableCell>
                      <TableCell>{user.timeZone}</TableCell>
                      <TableCell>{formatDashboardDate(user.createdAt, timeZone)}</TableCell>
                      <TableCell>{user.jobCount === null ? "—" : formatCount(user.jobCount)}</TableCell>
                      <TableCell>{user.helpCount === null ? "—" : formatCount(user.helpCount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </>
      )}
    </Section>
  );
}

// ----------------------------------------------------------------- jobs

export function AdminJobsView({
  section,
  timeZone,
}: {
  section: AdminSection<AdminJobsData>;
  timeZone: string;
}) {
  return (
    <Section section={section} what="Jobs">
      {(data) =>
        data.jobs.length === 0 ? (
          <EmptyState
            title="No jobs yet"
            description="Video and image jobs will appear here when users start making things."
          />
        ) : (
          <>
            <CappedNote capped={data.capped} what="jobs (newest first)" />
            <Table label="Jobs">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Job</TableHeaderCell>
                  <TableHeaderCell>User</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Power</TableHeaderCell>
                  <TableHeaderCell>Attempts</TableHeaderCell>
                  <TableHeaderCell>Story day</TableHeaderCell>
                  <TableHeaderCell>Problem</TableHeaderCell>
                  <TableHeaderCell>Created</TableHeaderCell>
                  <TableHeaderCell>Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <span className="font-medium">{humanizeCode(job.kind)}</span>
                      <span className="block text-muted">
                        {shortId(job.id)}
                        {job.recipeVersion ? ` · recipe v${job.recipeVersion}` : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      {userLabel(job.userName, job.userId)}
                      <span className="block text-muted">{shortId(job.userId)}</span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={job.status} />
                      {job.status === "running" && job.leaseExpiresAt ? (
                        <span className="block text-muted">
                          Lease ends {formatDashboardDate(job.leaseExpiresAt, timeZone)}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{platformLabel(job.gpuSource)}</TableCell>
                    <TableCell>
                      {job.attemptCount} of {job.maxAttempts}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {job.storyDay ? (
                        <>
                          Day {job.storyDay.dayNumber}
                          {job.storyDay.title ? ` — ${job.storyDay.title}` : ""}
                          <span className="block text-muted">
                            {humanizeCode(job.storyDay.status)}
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="min-w-52 whitespace-normal">
                      {job.errorCode || job.errorMessage ? (
                        <>
                          <span>{plainErrorLabel(job.errorCode) ?? job.errorMessage}</span>
                          {job.errorCode ? (
                            <span className="block text-muted">Code: {job.errorCode}</span>
                          ) : null}
                          {job.errorMessage && plainErrorLabel(job.errorCode) ? (
                            <span className="block text-muted">{job.errorMessage}</span>
                          ) : null}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>{formatDashboardDate(job.createdAt, timeZone)}</TableCell>
                    <TableCell className="min-w-56 whitespace-normal">
                      {canRetryJob(job.status) ? (
                        <JobRetryForm
                          jobId={job.id}
                          attemptCount={job.attemptCount}
                          maxAttempts={job.maxAttempts}
                        />
                      ) : canCancelJob(job.status) ? (
                        <JobCancelForm jobId={job.id} />
                      ) : (
                        <span className="text-muted">No action</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )
      }
    </Section>
  );
}

// ---------------------------------------------------------------- power

function vramLabel(mb: number | null): string {
  if (!mb) return "—";
  return mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB` : `${mb} MB`;
}

export function AdminPowerView({
  data,
  timeZone,
}: {
  data: AdminPowerData;
  timeZone: string;
}) {
  return (
    <>
      <section aria-label="RunPod connections" className="flex flex-col gap-4">
        <h2 className="font-heading text-xl font-semibold">RunPod connections</h2>
        <Section section={data.gpu} what="RunPod connections">
          {(gpu) =>
            gpu.rows.length === 0 ? (
              <EmptyState
                title="No RunPod connections yet"
                description="Users' own RunPod setups will appear here. Keys are never shown."
              />
            ) : (
              <>
                <CappedNote capped={gpu.capped} what="connections (newest first)" />
                <Table label="RunPod connections">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Connection</TableHeaderCell>
                      <TableHeaderCell>User</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Endpoint</TableHeaderCell>
                      <TableHeaderCell>Last checked</TableHeaderCell>
                      <TableHeaderCell>Problem</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {gpu.rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <span className="font-medium">
                            {row.displayName ?? platformLabel(row.provider)}
                          </span>
                          <span className="block text-muted">{platformLabel(row.provider)}</span>
                        </TableCell>
                        <TableCell>{userLabel(row.userName, row.userId)}</TableCell>
                        <TableCell>
                          <StatusBadge status={row.status} />
                        </TableCell>
                        <TableCell>{row.endpointMasked ?? "—"}</TableCell>
                        <TableCell>
                          {row.lastCheckedAt
                            ? formatDashboardDate(row.lastCheckedAt, timeZone)
                            : "Never"}
                        </TableCell>
                        <TableCell className="min-w-52 whitespace-normal">
                          {row.lastErrorCode ? (
                            <>
                              {plainErrorLabel(row.lastErrorCode)}
                              <span className="block text-muted">Code: {row.lastErrorCode}</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )
          }
        </Section>
      </section>

      <section aria-label="PC Helpers" className="flex flex-col gap-4">
        <h2 className="font-heading text-xl font-semibold">PC Helpers</h2>
        <Section section={data.pc} what="PC Helpers">
          {(pc) =>
            pc.rows.length === 0 ? (
              <EmptyState
                title="No PC Helpers yet"
                description="Users' own PCs will appear here after they pair the Helper app."
              />
            ) : (
              <>
                <CappedNote capped={pc.capped} what="PC Helpers (newest first)" />
                <Table label="PC Helpers">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>PC</TableHeaderCell>
                      <TableHeaderCell>User</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Graphics card</TableHeaderCell>
                      <TableHeaderCell>Versions</TableHeaderCell>
                      <TableHeaderCell>Last seen</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pc.rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <span className="font-medium">{row.name}</span>
                          {row.operatingSystem ? (
                            <span className="block text-muted">{row.operatingSystem}</span>
                          ) : null}
                        </TableCell>
                        <TableCell>{userLabel(row.userName, row.userId)}</TableCell>
                        <TableCell>
                          <StatusBadge status={row.status} />
                          <span className="block text-muted">
                            {row.isReady ? "Ready for jobs" : "Not ready"}
                            {row.revokedAt ? " · disconnected" : ""}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {row.gpuName ?? "—"}
                          {row.gpuVramMb ? (
                            <span className="block text-muted">{vramLabel(row.gpuVramMb)} VRAM</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="block">Helper {row.appVersion ?? "—"}</span>
                          <span className="block text-muted">
                            ComfyUI {row.comfyuiVersion ?? "—"}
                            {row.recipeVersion ? ` · recipe v${row.recipeVersion}` : ""}
                          </span>
                        </TableCell>
                        <TableCell>
                          {row.lastSeenAt
                            ? formatDashboardDate(row.lastSeenAt, timeZone)
                            : "Never"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )
          }
        </Section>
      </section>
      <p className="text-muted">
        This page is read-only. It never shows RunPod keys, pairing codes, or Helper tokens.
      </p>
    </>
  );
}

// --------------------------------------------------------------- safety

function linkedLabel(row: AdminSafetyData["reports"][number]): string {
  const parts: string[] = [];
  if (row.fileId) parts.push(`File ${shortId(row.fileId)}`);
  if (row.projectId) parts.push(`Project ${shortId(row.projectId)}`);
  if (row.personaId) parts.push(`Persona ${shortId(row.personaId)}`);
  if (row.scheduledPostId) parts.push(`Post ${shortId(row.scheduledPostId)}`);
  if (row.postTargetId) parts.push(`Post target ${shortId(row.postTargetId)}`);
  return parts.length > 0 ? parts.join(" · ") : "No linked item";
}

export function AdminSafetyView({
  section,
  timeZone,
}: {
  section: AdminSection<AdminSafetyData>;
  timeZone: string;
}) {
  return (
    <Section section={section} what="Safety reports">
      {(data) =>
        data.reports.length === 0 ? (
          <EmptyState
            title="No safety reports"
            description="Flagged or reported content will appear here for a decision."
          />
        ) : (
          <>
            <CappedNote capped={data.capped} what="reports (newest first)" />
            {data.reports.map((report) => (
              <Card
                key={report.id}
                title={`${plainSafetyReasonLabel(report.reasonCode)} · ${formatDashboardDate(report.createdAt, timeZone)}`}
              >
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <StatusBadge status={report.status} />
                  {report.decision ? (
                    <Badge variant="neutral">Decision: {humanizeCode(report.decision)}</Badge>
                  ) : null}
                  <Badge variant="neutral">Code: {report.reasonCode}</Badge>
                </div>
                <dl className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="font-medium">Reported by</dt>
                    <dd className="text-muted">
                      {report.reporterUserId
                        ? userLabel(report.reporterName, report.reporterUserId)
                        : "The system"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">About</dt>
                    <dd className="text-muted">
                      {report.subjectUserId
                        ? userLabel(report.subjectName, report.subjectUserId)
                        : "No user named"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">Linked item</dt>
                    <dd className="text-muted">{linkedLabel(report)}</dd>
                  </div>
                  <div>
                    <dt className="font-medium">Reviewed</dt>
                    <dd className="text-muted">
                      {report.reviewedAt
                        ? `${userLabel(report.reviewerName, report.reviewedBy)} · ${formatDashboardDate(report.reviewedAt, timeZone)}`
                        : "Not reviewed yet"}
                    </dd>
                  </div>
                </dl>
                {report.details ? (
                  <p className="mb-5 whitespace-pre-wrap rounded-control bg-background px-3 py-2.5">
                    {report.details}
                  </p>
                ) : null}
                <SafetyDecisionForm
                  reportId={report.id}
                  status={report.status}
                  decision={report.decision}
                  decisionNote={report.decisionNote}
                />
              </Card>
            ))}
          </>
        )
      }
    </Section>
  );
}

// ----------------------------------------------------------------- help

export function AdminHelpView({
  section,
  timeZone,
}: {
  section: AdminSection<AdminHelpData>;
  timeZone: string;
}) {
  return (
    <Section section={section} what="Help tickets">
      {(data) => (
        <>
          <nav aria-label="Filter help tickets by status">
            <ul className="flex flex-wrap gap-2">
              <li>
                <Link
                  href="/admin/help"
                  aria-current={data.statusFilter === null ? "page" : undefined}
                  className={buttonStyles({
                    variant: data.statusFilter === null ? "primary" : "secondary",
                    size: "sm",
                  })}
                >
                  All
                </Link>
              </li>
              {HELP_TICKET_STATUSES.map((status) => (
                <li key={status}>
                  <Link
                    href={`/admin/help?status=${status}`}
                    aria-current={data.statusFilter === status ? "page" : undefined}
                    className={buttonStyles({
                      variant: data.statusFilter === status ? "primary" : "secondary",
                      size: "sm",
                    })}
                  >
                    {humanizeCode(status)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {data.tickets.length === 0 ? (
            <EmptyState
              title="No help tickets here"
              description={
                data.statusFilter
                  ? "No tickets have this status. Try another filter."
                  : "When a user contacts you through Help, their ticket will appear here."
              }
            />
          ) : (
            <>
              <CappedNote capped={data.capped} what="tickets (recently updated first)" />
              <Table label="Help tickets">
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Subject</TableHeaderCell>
                    <TableHeaderCell>User</TableHeaderCell>
                    <TableHeaderCell>Kind</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Priority</TableHeaderCell>
                    <TableHeaderCell>Page</TableHeaderCell>
                    <TableHeaderCell>Updated</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.tickets.map((ticket) => (
                    <TableRow key={ticket.id}>
                      <TableCell className="whitespace-normal">
                        <Link
                          href={`/admin/help/${ticket.id}`}
                          className="font-medium text-accent-soft-text underline"
                        >
                          {ticket.subject}
                        </Link>
                      </TableCell>
                      <TableCell>{userLabel(ticket.userName, ticket.userId)}</TableCell>
                      <TableCell>{helpKindLabel(ticket.kind)}</TableCell>
                      <TableCell>
                        <StatusBadge status={ticket.status} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={ticket.priority} />
                      </TableCell>
                      <TableCell>{ticket.pagePath ?? "—"}</TableCell>
                      <TableCell>{formatDashboardDate(ticket.updatedAt, timeZone)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </>
      )}
    </Section>
  );
}

function ContextItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-medium">{label}</dt>
      <dd className="text-muted">{children}</dd>
    </div>
  );
}

export function AdminHelpDetailView({
  detail,
  timeZone,
}: {
  detail: AdminHelpDetail;
  timeZone: string;
}) {
  const { ticket, user } = detail;
  return (
    <>
      <p>
        <Link href="/admin/help" className="font-medium text-accent-soft-text underline">
          ← All help tickets
        </Link>
      </p>

      <Card title="Ticket context">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={ticket.status} />
          <StatusBadge status={ticket.priority} />
          <Badge variant="neutral">{helpKindLabel(ticket.kind)}</Badge>
        </div>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ContextItem label="User">
            {userLabel(ticket.userName, ticket.userId)}
            {user
              ? ` · ${user.role ? humanizeCode(user.role) : "no role yet"} · ${humanizeCode(user.plan)} plan · ${user.timeZone}`
              : ""}
            {user?.isAdmin ? " · admin" : ""}
          </ContextItem>
          <ContextItem label="Safety">
            {user
              ? `18+ said: ${user.ageConfirmed ? "yes" : "no"} · ID check: ${humanizeCode(user.idCheckStatus)}`
              : "Profile not found"}
          </ContextItem>
          <ContextItem label="Page">{ticket.pagePath ?? "Not recorded"}</ContextItem>
          <ContextItem label="Opened">
            {formatDashboardDate(ticket.createdAt, timeZone)}
            {ticket.resolvedAt
              ? ` · resolved ${formatDashboardDate(ticket.resolvedAt, timeZone)}`
              : ""}
          </ContextItem>
          <ContextItem label="Power when opened">
            {ticket.powerSource
              ? `${platformLabel(ticket.powerSource)} · ${ticket.powerReady ? "ready" : "not ready"}`
              : "Not recorded"}
          </ContextItem>
          <ContextItem label="Job">
            {detail.job
              ? `${humanizeCode(detail.job.kind)} · ${humanizeCode(detail.job.status)} · attempts ${detail.job.attemptCount} of ${detail.job.maxAttempts}${detail.job.errorCode ? ` · ${plainErrorLabel(detail.job.errorCode)}` : ""}`
              : ticket.jobId
                ? `Job ${shortId(ticket.jobId)} (not loaded)`
                : "No job linked"}
          </ContextItem>
          <ContextItem label="Story plan">
            {detail.storyPlan
              ? `${detail.storyPlan.title} · ${humanizeCode(detail.storyPlan.audience)} · ${humanizeCode(detail.storyPlan.status)}`
              : ticket.storyPlanId
                ? `Story plan ${shortId(ticket.storyPlanId)} (not loaded)`
                : "No story plan linked"}
          </ContextItem>
          <ContextItem label="Post">
            {detail.post
              ? `${humanizeCode(detail.post.status)} · ${detail.post.platforms.map(platformLabel).join(", ") || "no platform"}${detail.post.scheduledAt ? ` · ${formatDashboardDate(detail.post.scheduledAt, timeZone)}` : ""}`
              : ticket.scheduledPostId
                ? `Post ${shortId(ticket.scheduledPostId)} (not loaded)`
                : "No post linked"}
          </ContextItem>
          <ContextItem label="Power now">
            {detail.power.gpu.length === 0 && detail.power.pc.length === 0
              ? "Nothing connected"
              : [
                  ...detail.power.gpu.map(
                    (item) =>
                      `${item.displayName ?? platformLabel(item.provider)}: ${humanizeCode(item.status)}`,
                  ),
                  ...detail.power.pc.map(
                    (item) =>
                      `${item.name}: ${humanizeCode(item.status)}${item.isReady ? ", ready" : ""}`,
                  ),
                ].join(" · ")}
          </ContextItem>
        </dl>
        {detail.post?.postUrl ? (
          <p className="mt-4">
            <a
              href={detail.post.postUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-accent-soft-text underline"
            >
              Open the live post
            </a>
          </p>
        ) : null}
      </Card>

      <Card title="Conversation">
        {detail.messages.length === 0 ? (
          <p className="text-muted">No messages yet.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {detail.messages.map((message) => (
              <li
                key={message.id}
                className={
                  message.isInternalNote
                    ? "rounded-card border border-border-strong bg-surface p-4"
                    : "rounded-card border bg-background p-4"
                }
              >
                <p className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {message.isInternalNote
                      ? "Internal note"
                      : message.authorKind === "admin"
                        ? (message.authorName ?? "Admin")
                        : message.authorKind === "system"
                          ? "ReelWright"
                          : (message.authorName ?? "User")}
                  </span>
                  {message.isInternalNote ? (
                    <Badge variant="warning">Admins only</Badge>
                  ) : null}
                  <span className="text-muted">
                    {formatDashboardDate(message.createdAt, timeZone)}
                  </span>
                </p>
                <p className="whitespace-pre-wrap">{message.body}</p>
              </li>
            ))}
          </ol>
        )}
        {detail.messagesCapped ? (
          <p className="mt-4 text-muted">
            Showing the first {detail.messages.length} messages in this ticket.
          </p>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Reply">
          <HelpReplyForm ticketId={ticket.id} />
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Ticket status">
            <HelpTicketUpdateForm
              ticketId={ticket.id}
              status={ticket.status}
              priority={ticket.priority}
            />
          </Card>
          <Card title="Internal note">
            <HelpInternalNoteForm ticketId={ticket.id} />
          </Card>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- ideas

export function AdminIdeasView({
  section,
  timeZone,
}: {
  section: AdminSection<AdminIdeasData>;
  timeZone: string;
}) {
  return (
    <Section section={section} what="Ideas">
      {(data) =>
        data.ideas.length === 0 ? (
          <EmptyState
            title="No ideas yet"
            description="User improvement ideas will appear here, most votes first."
          />
        ) : (
          <>
            <CappedNote capped={data.capped} what="ideas (most votes first)" />
            {data.ideas.map((idea) => (
              <Card key={idea.id} title={idea.title}>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <StatusBadge status={idea.status} />
                  <Badge variant="info">
                    {formatCount(idea.voteCount)} {idea.voteCount === 1 ? "vote" : "votes"}
                  </Badge>
                  {idea.audience ? (
                    <Badge variant="neutral">{humanizeCode(idea.audience)}</Badge>
                  ) : null}
                  <span className="text-muted">
                    {userLabel(idea.userName, idea.userId)} ·{" "}
                    {formatDashboardDate(idea.createdAt, timeZone)}
                  </span>
                </div>
                {idea.body ? <p className="mb-5 whitespace-pre-wrap">{idea.body}</p> : null}
                <div className="max-w-xs">
                  <IdeaStatusForm ideaId={idea.id} status={idea.status} />
                </div>
              </Card>
            ))}
          </>
        )
      }
    </Section>
  );
}

// ------------------------------------------------------------- settings

function YesNo({ value, yes = "Set", no = "Not set" }: { value: boolean; yes?: string; no?: string }) {
  return <Badge variant={value ? "success" : "warning"}>{value ? yes : no}</Badge>;
}

function EnvRow({
  name,
  children,
  note,
}: {
  name: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <span className="font-medium">{name}</span>
        {note ? <span className="block text-muted">{note}</span> : null}
      </TableCell>
      <TableCell>{children}</TableCell>
    </TableRow>
  );
}

function priceLabel(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function AdminSettingsView({ data }: { data: AdminSettingsData }) {
  const { env, migrations } = data;
  const migrationBadge = (probe: typeof migrations.m0009) =>
    probe === "present" ? (
      <Badge variant="success">Looks present</Badge>
    ) : probe === "missing" ? (
      <Badge variant="danger">Not found — run it</Badge>
    ) : (
      <Badge variant="warning">Could not check</Badge>
    );

  return (
    <>
      <Card title="About this page">
        <p className="text-muted">
          This page only reports how ReelWright is set up. It has no switches: settings live in
          the Vercel project and the Supabase dashboard, and secret values are never shown here —
          only whether they are set.
        </p>
      </Card>

      <section aria-label="Environment setup" className="flex flex-col gap-4">
        <h2 className="font-heading text-xl font-semibold">Environment setup</h2>
        <Table label="Environment setup">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Setting</TableHeaderCell>
              <TableHeaderCell>State</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <EnvRow name="Supabase address" note="NEXT_PUBLIC_SUPABASE_URL">
              <YesNo value={env.supabaseUrl} />
            </EnvRow>
            <EnvRow name="Supabase public key" note="NEXT_PUBLIC_SUPABASE_ANON_KEY">
              <YesNo value={env.supabaseAnonKey} />
            </EnvRow>
            <EnvRow
              name="Supabase service key"
              note="SUPABASE_SERVICE_ROLE_KEY — server only, value never shown"
            >
              <YesNo value={env.supabaseServiceRoleKey} />
            </EnvRow>
            <EnvRow name="Site address" note="NEXT_PUBLIC_SITE_URL (may be empty on previews)">
              <YesNo value={env.siteUrl} />
            </EnvRow>
            <EnvRow name="Google sign-in" note="NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN">
              <YesNo value={env.googleLoginEnabled} yes="On" no="Off" />
            </EnvRow>
            <EnvRow
              name="Secret locking key"
              note="REELWRIGHT_SECRET_ENCRYPTION_KEY — locks RunPod keys and social tokens"
            >
              {!env.secretEncryptionKeySet ? (
                <Badge variant="danger">Not set — new secrets are refused</Badge>
              ) : env.secretEncryptionKeyValid ? (
                <Badge variant="success">Set and valid</Badge>
              ) : (
                <Badge variant="danger">Set, but not a valid 32-byte key</Badge>
              )}
            </EnvRow>
            <EnvRow name="Secret key version" note="REELWRIGHT_SECRET_KEY_VERSION">
              {env.secretKeyVersion ? (
                <Badge variant="success">Version {env.secretKeyVersion}</Badge>
              ) : (
                <Badge variant="warning">Not set or not a whole number</Badge>
              )}
            </EnvRow>
            <EnvRow
              name="AI helper key"
              note="REELWRIGHT_AI_HELPER_API_KEY — server only, value never shown"
            >
              <YesNo value={env.aiHelperApiKey} />
            </EnvRow>
            <EnvRow name="AI helper model" note="REELWRIGHT_AI_HELPER_MODEL">
              {env.aiHelperModel ? (
                <span className="font-medium">{env.aiHelperModel}</span>
              ) : (
                <Badge variant="warning">Not set</Badge>
              )}
            </EnvRow>
            <EnvRow name="AI helper address" note="REELWRIGHT_AI_HELPER_BASE_URL (host only)">
              {env.aiHelperBaseUrlHost ? (
                <span className="font-medium">{env.aiHelperBaseUrlHost}</span>
              ) : env.aiHelperBaseUrlSet ? (
                <Badge variant="danger">Set, but not a valid address</Badge>
              ) : (
                <Badge variant="warning">Not set</Badge>
              )}
            </EnvRow>
            <EnvRow name="AI helper daily limit" note="REELWRIGHT_AI_HELPER_DAILY_LIMIT">
              {env.aiHelperDailyLimit ? (
                <span className="font-medium">{formatCount(env.aiHelperDailyLimit)} per day</span>
              ) : env.aiHelperDailyLimitSet ? (
                <Badge variant="danger">Set, but not a whole number</Badge>
              ) : (
                <Badge variant="warning">Not set</Badge>
              )}
            </EnvRow>
          </TableBody>
        </Table>
      </section>

      <section aria-label="Database migrations" className="flex flex-col gap-4">
        <h2 className="font-heading text-xl font-semibold">Database migrations</h2>
        <Card>
          <ul className="flex flex-col gap-4">
            <li className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-medium">Migration 0009 — expanded plan tables</span>
                <span className="block text-muted">
                  Checked by looking for the story plans table.
                </span>
              </span>
              {migrationBadge(migrations.m0009)}
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-medium">Migration 0010 — power pairing and job guard</span>
                <span className="block text-muted">
                  Checked by looking for the RunPod last-error column.
                </span>
              </span>
              {migrationBadge(migrations.m0010)}
            </li>
          </ul>
          <p className="mt-4 text-muted">
            This is a quick check, not proof every table is right. The owner runs migrations by
            hand in the Supabase SQL Editor; ReelWright never applies SQL itself.
          </p>
        </Card>
      </section>

      <section aria-label="Subscription plans" className="flex flex-col gap-4">
        <h2 className="font-heading text-xl font-semibold">Subscription plans</h2>
        <Section section={data.plans} what="Subscription plans">
          {(plans) =>
            plans.rows.length === 0 ? (
              <EmptyState
                title="No plans yet"
                description="No subscription plan rows exist yet, so there is nothing to sell. Plans are added in the database, not from this page."
              />
            ) : (
              <>
                {plans.capped ? (
                  <p className="text-muted">Showing the first 50 plans.</p>
                ) : null}
                <Table label="Subscription plans">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Plan</TableHeaderCell>
                      <TableHeaderCell>Price</TableHeaderCell>
                      <TableHeaderCell>Trial</TableHeaderCell>
                      <TableHeaderCell>Limits</TableHeaderCell>
                      <TableHeaderCell>Active</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {plans.rows.map((plan) => (
                      <TableRow key={plan.id}>
                        <TableCell>
                          <span className="font-medium">{plan.name}</span>
                          <span className="block text-muted">{plan.code}</span>
                        </TableCell>
                        <TableCell>
                          {priceLabel(plan.priceCents, plan.currency)} /{" "}
                          {humanizeCode(plan.billingInterval).toLowerCase()}
                        </TableCell>
                        <TableCell>
                          {plan.trialDays > 0 ? `${plan.trialDays} days` : "—"}
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="block">
                            Story plans: {plan.storyPlanLimit ?? "no limit set"}
                          </span>
                          <span className="block text-muted">
                            AI helper: {plan.aiHelperDailyLimit ?? "no limit set"} a day · Accounts:{" "}
                            {plan.connectedAccountLimit ?? "no limit set"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <YesNo value={plan.isActive} yes="Active" no="Off" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )
          }
        </Section>
      </section>
    </>
  );
}
