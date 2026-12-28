import Link from "next/link";
import { Badge } from "@/components/ui/badge";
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
import { formatCount, formatDashboardDate } from "@/lib/dashboard/view-models";
import type {
  PostView,
  PostsData,
  ResultsData,
  TrackedLinkView,
} from "@/lib/engagement/loaders";
import {
  buildCaptionPack,
  buildCaptionText,
  canCancelTarget,
  canMarkTargetPosted,
  conversionLabel,
  destinationHost,
  formatConversionRate,
  plainPostStatus,
  plainTargetStatus,
  plainTrackedLinkStatus,
  platformLabel,
  DESTINATION_KIND_LABELS,
  type EngagementRole,
} from "@/lib/engagement/validation";
import {
  CancelPostForm,
  CancelTargetForm,
  CopyCaptionPackButton,
  CreatePostForm,
  CreateTrackedLinkForm,
  DeleteDraftPostForm,
  DisableTrackedLinkForm,
  DownloadCaptionPackButton,
  ManualConversionForm,
  MarkPostedForm,
} from "./engagement-forms";

export function EngagementSetupNeeded({ what }: { what: string }) {
  return (
    <Card title={`${what} need one setup step`}>
      <p className="text-muted">
        {what} are not set up in this database yet. The owner needs to run migration 0009
        in the test Supabase project, then refresh this page. Nothing has been lost.
      </p>
    </Card>
  );
}

function LoadFailed({ what }: { what: string }) {
  return (
    <Card title={`We could not load ${what}`}>
      <p className="text-muted">
        Something went wrong while loading. Please refresh the page. If it keeps
        happening, contact the owner through Help when it opens.
      </p>
    </Card>
  );
}

function HonestPostingNote() {
  return (
    <p className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
      ReelWright does not post directly yet. Copy or download the caption pack, post by
      hand in each app, then mark each app posted with its live link. That is how Results
      know which post did the work.
    </p>
  );
}

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Card>
      <p className="text-muted">{label}</p>
      <p className="mt-1 font-heading text-3xl font-semibold">{value}</p>
      <p className="mt-1 text-muted">{detail}</p>
    </Card>
  );
}

function trackedUrl(siteOrigin: string, code: string): string {
  return `${siteOrigin.replace(/\/$/, "")}/r/${code}`;
}

function snippet(value: string, fallback: string): string {
  const text = value.trim();
  if (!text) return fallback;
  return text.length > 140 ? `${text.slice(0, 137)}…` : text;
}

// --------------------------------------------------------------- results

function TrackedLinkCard({
  role,
  link,
  siteOrigin,
  timeZone,
}: {
  role: EngagementRole;
  link: TrackedLinkView;
  siteOrigin: string;
  timeZone: string;
}) {
  const url = trackedUrl(siteOrigin, link.code);
  const status = plainTrackedLinkStatus(link.status, link.expiresAt);
  const rate =
    link.clickCount > 0 ? (link.conversionCount / link.clickCount) * 100 : null;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-heading text-lg font-semibold">{link.label}</p>
          <p className="mt-1 text-muted">
            Sends people to {destinationHost(link.destinationUrl)}
            {link.destinationKind !== "standard"
              ? ` · ${link.destinationKind === "mixed" ? "Mixed targets — check before posting" : DESTINATION_KIND_LABELS[link.destinationKind]}`
              : ""}
          </p>
        </div>
        <Badge variant={status.tone}>{status.label}</Badge>
      </div>

      <p className="mt-3 break-all">
        <a
          href={url}
          className="font-medium text-accent-soft-text underline underline-offset-2"
        >
          {url}
        </a>
      </p>
      <p className="mt-1 break-all text-muted">Destination: {link.destinationUrl}</p>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-control bg-background px-2 py-3">
          <dt className="text-xs text-muted">Clicks</dt>
          <dd className="font-heading text-xl font-semibold">
            {formatCount(link.clickCount)}
          </dd>
        </div>
        <div className="rounded-control bg-background px-2 py-3">
          <dt className="text-xs text-muted">{conversionLabel(role)}</dt>
          <dd className="font-heading text-xl font-semibold">
            {formatCount(link.conversionCount)}
          </dd>
        </div>
        <div className="rounded-control bg-background px-2 py-3">
          <dt className="text-xs text-muted">Rate</dt>
          <dd className="font-heading text-xl font-semibold">
            {formatConversionRate(rate)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted">
        {status.detail}
        {link.lastClickedAt
          ? ` Last counted tap: ${formatDashboardDate(link.lastClickedAt, timeZone)}.`
          : " No taps counted yet."}
      </p>

      <div className="mt-4 flex flex-wrap items-start gap-3">
        <CopyCaptionPackButton text={url} label="Copy tracked link" />
        {link.status === "active" ? (
          <DisableTrackedLinkForm role={role} trackedLinkId={link.id} />
        ) : null}
      </div>

      <details className="mt-4 rounded-card border p-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          Add {conversionLabel(role)} you counted by hand
        </summary>
        <div className="mt-3">
          <ManualConversionForm
            role={role}
            trackedLinkId={link.id}
            conversionLabelText={conversionLabel(role)}
          />
        </div>
      </details>
    </Card>
  );
}

export function ResultsPageContent({
  role,
  data,
  siteOrigin,
  timeZone,
}: {
  role: EngagementRole;
  data: ResultsData;
  siteOrigin: string;
  timeZone: string;
}) {
  if (data.setupNeeded) return <EngagementSetupNeeded what="Results" />;
  if (data.failed && data.links.length === 0) return <LoadFailed what="your results" />;

  const { summary } = data;
  const promoLinks =
    role === "fanvue"
      ? data.links.filter((link) => link.destinationKind === "promo")
      : data.links;
  const fanvueLinks =
    role === "fanvue"
      ? data.links.filter((link) => link.destinationKind === "fanvue_only")
      : [];
  const mixedLinks =
    role === "fanvue"
      ? data.links.filter((link) => link.destinationKind === "mixed")
      : [];

  return (
    <>
      <HonestPostingNote />
      {data.failed ? (
        <p role="alert" className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
          Some results could not be loaded, so these numbers may be incomplete. Refresh
          the page to try again.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Clicks"
          value={formatCount(summary.clicks)}
          detail="Taps on your tracked links"
        />
        <StatCard
          label={conversionLabel(role)}
          value={formatCount(summary.conversions)}
          detail="Credited to a tracked link"
        />
        <StatCard
          label="Conversion rate"
          value={formatConversionRate(summary.conversionRate)}
          detail={`${conversionLabel(role)} per 100 clicks`}
        />
        <StatCard
          label="Working links"
          value={formatCount(summary.activeLinks)}
          detail={
            summary.disabledLinks > 0
              ? `${formatCount(summary.disabledLinks)} turned off`
              : "One link per post is best"
          }
        />
      </div>

      <Card title="Best post so far">
        {summary.best ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-heading text-lg font-semibold">{summary.best.label}</p>
              <p className="mt-1 text-muted">
                {formatCount(summary.best.clickCount)} clicks ·{" "}
                {formatCount(summary.best.conversionCount)} {conversionLabel(role)} ·
                sends people to {destinationHost(summary.best.destinationUrl)}. Make more
                posts like this one.
              </p>
            </div>
            <Badge variant="success">Best post</Badge>
          </div>
        ) : (
          <p className="text-muted">
            No clicks or {conversionLabel(role)} yet. Put a tracked link in your next
            post, and the best post will show here.
          </p>
        )}
      </Card>

      <Card title="Make a tracked link">
        <CreateTrackedLinkForm
          role={role}
          storyPlans={data.storyPlans}
          storyDays={data.storyDays}
        />
      </Card>

      {data.links.length === 0 ? (
        <EmptyState
          title="No tracked links yet"
          description="Make one above, or plan a post with its own tracked link. Each post with its own link shows exactly what it earned."
          action={
            <Link href={`/${role}/posts`} className="font-medium text-accent-soft-text underline underline-offset-2">
              Plan a post
            </Link>
          }
        />
      ) : role === "fanvue" ? (
        <>
          <section aria-labelledby="promo-results" className="flex flex-col gap-4">
            <div>
              <h3 id="promo-results" className="font-heading text-lg font-semibold">
                Public promo results
              </h3>
              <p className="mt-1 text-muted">
                Public posts that bring people to your Fanvue page. These never include a
                Fanvue target.
              </p>
            </div>
            {promoLinks.length === 0 ? (
              <p className="text-muted">No public promo tracked links yet.</p>
            ) : (
              promoLinks.map((link) => (
                <TrackedLinkCard
                  key={link.id}
                  role={role}
                  link={link}
                  siteOrigin={siteOrigin}
                  timeZone={timeZone}
                />
              ))
            )}
          </section>
          <section aria-labelledby="fanvue-results" className="flex flex-col gap-4">
            <div>
              <h3 id="fanvue-results" className="font-heading text-lg font-semibold">
                Fanvue-only results
              </h3>
              <p className="mt-1 text-muted">
                Links that rode on Fanvue-only posts, kept apart from public promo.
              </p>
            </div>
            {fanvueLinks.length === 0 ? (
              <p className="text-muted">No Fanvue-only tracked links yet.</p>
            ) : (
              fanvueLinks.map((link) => (
                <TrackedLinkCard
                  key={link.id}
                  role={role}
                  link={link}
                  siteOrigin={siteOrigin}
                  timeZone={timeZone}
                />
              ))
            )}
          </section>
          {mixedLinks.length > 0 ? (
            <section aria-labelledby="mixed-results" className="flex flex-col gap-4">
              <div>
                <h3 id="mixed-results" className="font-heading text-lg font-semibold">
                  Needs checking
                </h3>
                <p className="mt-1 text-warning-text">
                  These links are tied to a post with both public and Fanvue targets.
                  Check that post before using the link again.
                </p>
              </div>
              {mixedLinks.map((link) => (
                <TrackedLinkCard
                  key={link.id}
                  role={role}
                  link={link}
                  siteOrigin={siteOrigin}
                  timeZone={timeZone}
                />
              ))}
            </section>
          ) : null}
        </>
      ) : (
        <section aria-label="Tracked links" className="flex flex-col gap-4">
          {data.links.map((link) => (
            <TrackedLinkCard
              key={link.id}
              role={role}
              link={link}
              siteOrigin={siteOrigin}
              timeZone={timeZone}
            />
          ))}
        </section>
      )}

      <Card title="Recent clicks and conversions">
        <p className="mb-4 text-muted">
          Only the referring site, a coarse browser family and an optional country are
          kept. No visitor IP address is stored.
        </p>
        {data.recentEvents.length === 0 ? (
          <p className="text-muted">Nothing counted yet.</p>
        ) : (
          <Table label="Recent clicks and conversions">
            <TableHead>
              <TableRow>
                <TableHeaderCell>What</TableHeaderCell>
                <TableHeaderCell>Post / link</TableHeaderCell>
                <TableHeaderCell>When</TableHeaderCell>
                <TableHeaderCell>Came from</TableHeaderCell>
                <TableHeaderCell>Browser</TableHeaderCell>
                <TableHeaderCell>Country</TableHeaderCell>
                <TableHeaderCell>Value</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.recentEvents.map((event) => (
                <TableRow key={event.id}>
                  <TableCell>
                    {event.kind === "conversion" ? "Conversion" : "Click"}
                    {event.isBot ? " (bot/preview)" : ""}
                  </TableCell>
                  <TableCell>{event.linkLabel}</TableCell>
                  <TableCell>{formatDashboardDate(event.clickedAt, timeZone)}</TableCell>
                  <TableCell>{event.referrerHost ?? "Direct / unknown"}</TableCell>
                  <TableCell>{event.userAgentFamily ?? "Unknown"}</TableCell>
                  <TableCell>{event.countryCode ?? "—"}</TableCell>
                  <TableCell>
                    {event.conversionValue !== null && event.conversionCurrency
                      ? `${event.conversionValue.toFixed(2)} ${event.conversionCurrency}`
                      : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}

// ----------------------------------------------------------------- posts

function PostCard({
  role,
  post,
  siteOrigin,
  timeZone,
}: {
  role: EngagementRole;
  post: PostView;
  siteOrigin: string;
  timeZone: string;
}) {
  const status = plainPostStatus(post.status);
  const linkUrl = post.trackedLink
    ? trackedUrl(siteOrigin, post.trackedLink.code)
    : null;
  const scheduledLabel = post.scheduledAt
    ? `${formatDashboardDate(post.scheduledAt, post.timeZone || timeZone)} (${post.timeZone || timeZone})`
    : null;
  const captionText = buildCaptionText({
    caption: post.caption,
    hashtags: post.hashtags,
    trackedUrl: linkUrl,
  });
  const captionPack = buildCaptionPack({
    title: snippet(post.caption, "Planned post"),
    storyLabel: post.storyLabel,
    destinationKind: post.destinationKind,
    platforms: post.platforms,
    scheduledLabel,
    caption: post.caption,
    hashtags: post.hashtags,
    trackedUrl: linkUrl,
  });
  const hasOpenTarget = post.targets.some((target) => canCancelTarget(target.status));
  const isDraft =
    post.status === "draft" &&
    !post.targets.some((target) =>
      ["scheduled", "posting", "posted"].includes(target.status),
    );

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-heading text-lg font-semibold">
            {snippet(post.caption, "Planned post")}
          </p>
          <p className="mt-1 text-muted">
            {post.storyLabel ? `${post.storyLabel} · ` : ""}
            {post.platforms.map(platformLabel).join(", ") || "No apps chosen"}
            {scheduledLabel ? ` · Planned ${scheduledLabel}` : " · No planned time"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {post.destinationKind !== "standard" ? (
            <Badge variant={post.destinationKind === "mixed" ? "warning" : "info"}>
              {post.destinationKind === "mixed"
                ? "Mixed — check"
                : DESTINATION_KIND_LABELS[post.destinationKind]}
            </Badge>
          ) : null}
          <Badge variant={status.tone}>{status.label}</Badge>
        </div>
      </div>
      <p className="mt-2 text-muted">{status.detail}</p>
      {post.errorMessage ? (
        <p role="alert" className="mt-2 rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
          {post.errorMessage}
        </p>
      ) : null}
      {post.destinationKind === "mixed" ? (
        <p role="alert" className="mt-2 rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
          This post has both public and Fanvue targets. ReelWright keeps those boxes
          apart, so check it carefully and cancel the wrong side before posting.
        </p>
      ) : null}

      {linkUrl && post.trackedLink ? (
        <p className="mt-3 break-all text-muted">
          Tracked link:{" "}
          <a href={linkUrl} className="font-medium text-accent-soft-text underline underline-offset-2">
            {linkUrl}
          </a>{" "}
          · {formatCount(post.trackedLink.clickCount)} clicks ·{" "}
          {formatCount(post.trackedLink.conversionCount)} {conversionLabel(role)}
        </p>
      ) : (
        <p className="mt-3 text-muted">
          No tracked link on this post, so its clicks cannot be credited here.
        </p>
      )}

      <div className="mt-4 flex flex-col gap-3">
        {post.targets.length === 0 ? (
          <p className="text-muted">
            No per-app targets were saved for this post. Cancel it and plan it again so
            each app can be marked posted.
          </p>
        ) : (
          post.targets.map((target) => {
            const targetStatus = plainTargetStatus(target.status);
            return (
              <div key={target.id} className="rounded-card border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-heading font-semibold">
                      {platformLabel(target.platform)}
                    </p>
                    <p className="mt-1 text-muted">
                      {targetStatus.detail}
                      {target.scheduledAt
                        ? ` Planned ${formatDashboardDate(target.scheduledAt, post.timeZone || timeZone)}.`
                        : ""}
                      {target.postedAt
                        ? ` Posted ${formatDashboardDate(target.postedAt, timeZone)}.`
                        : ""}
                    </p>
                  </div>
                  <Badge variant={targetStatus.tone}>{targetStatus.label}</Badge>
                </div>
                {target.postUrl ? (
                  <p className="mt-2 break-all">
                    <a
                      href={target.postUrl}
                      className="font-medium text-accent-soft-text underline underline-offset-2"
                    >
                      {target.postUrl}
                    </a>
                  </p>
                ) : null}
                {target.errorMessage ? (
                  <p className="mt-2 text-danger-text">{target.errorMessage}</p>
                ) : null}
                <div className="mt-3 flex flex-col gap-3">
                  {canMarkTargetPosted(target.status) ? (
                    <MarkPostedForm
                      role={role}
                      targetId={target.id}
                      platform={platformLabel(target.platform)}
                    />
                  ) : null}
                  {canCancelTarget(target.status) ? (
                    <CancelTargetForm
                      role={role}
                      targetId={target.id}
                      platform={platformLabel(target.platform)}
                    />
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      <details className="mt-4 rounded-card border p-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">
          Caption pack — copy or download your backup
        </summary>
        <pre className="mt-3 overflow-x-auto rounded-control bg-background p-4 font-sans whitespace-pre-wrap text-foreground">
          {captionPack}
        </pre>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <CopyCaptionPackButton text={captionText} label="Copy caption" />
          <CopyCaptionPackButton text={captionPack} label="Copy whole pack" />
          <DownloadCaptionPackButton
            text={captionPack}
            title={post.storyLabel ?? snippet(post.caption, "post")}
          />
        </div>
      </details>

      <div className="mt-4 flex flex-wrap items-start gap-3">
        {hasOpenTarget ? <CancelPostForm role={role} postId={post.id} /> : null}
        {isDraft ? <DeleteDraftPostForm role={role} postId={post.id} /> : null}
      </div>
    </Card>
  );
}

export function PostsPageContent({
  role,
  data,
  siteOrigin,
  timeZone,
  initialStoryDayId = "",
}: {
  role: EngagementRole;
  data: PostsData;
  siteOrigin: string;
  timeZone: string;
  initialStoryDayId?: string;
}) {
  if (data.setupNeeded) return <EngagementSetupNeeded what="Posts" />;
  if (data.failed && data.posts.length === 0) return <LoadFailed what="your posts" />;

  const planned = data.posts.filter((post) => post.status === "scheduled").length;
  const posted = data.posts.filter((post) => post.status === "posted").length;
  const drafts = data.posts.filter((post) => post.status === "draft").length;
  const promoPosts =
    role === "fanvue"
      ? data.posts.filter((post) => post.destinationKind === "promo")
      : data.posts;
  const fanvuePosts =
    role === "fanvue"
      ? data.posts.filter((post) => post.destinationKind === "fanvue_only")
      : [];
  const mixedPosts =
    role === "fanvue"
      ? data.posts.filter((post) => post.destinationKind === "mixed")
      : [];

  const postSection = (
    id: string,
    title: string,
    detail: string,
    posts: PostView[],
    emptyText: string,
  ) => (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div>
        <h3 id={id} className="font-heading text-lg font-semibold">
          {title}
        </h3>
        <p className="mt-1 text-muted">{detail}</p>
      </div>
      {posts.length === 0 ? (
        <p className="text-muted">{emptyText}</p>
      ) : (
        posts.map((post) => (
          <PostCard
            key={post.id}
            role={role}
            post={post}
            siteOrigin={siteOrigin}
            timeZone={timeZone}
          />
        ))
      )}
    </section>
  );

  return (
    <>
      <HonestPostingNote />
      {data.failed ? (
        <p role="alert" className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
          Some posts could not be loaded, so this list may be incomplete. Refresh the
          page to try again.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Planned"
          value={formatCount(planned)}
          detail="With a planned time, posted by hand"
        />
        <StatCard label="Drafts" value={formatCount(drafts)} detail="No planned time yet" />
        <StatCard label="Posted" value={formatCount(posted)} detail="Every app marked posted" />
      </div>

      <Card title="Plan a post">
        <CreatePostForm
          role={role}
          storyDays={data.storyDays}
          initialStoryDayId={initialStoryDayId}
          timeZone={timeZone}
        />
      </Card>

      {data.posts.length === 0 ? (
        <EmptyState
          title="No planned posts yet"
          description="Plan your first post above. Give it a tracked link so Results can show what it earned."
        />
      ) : role === "fanvue" ? (
        <>
          {postSection(
            "promo-posts",
            "Public promo posts",
            "Public apps only. These bring people to your Fanvue page and never include a Fanvue target.",
            promoPosts,
            "No public promo posts yet.",
          )}
          {postSection(
            "fanvue-posts",
            "Fanvue-only posts",
            "Fanvue only. No public apps are included in these posts, ever.",
            fanvuePosts,
            "No Fanvue-only posts yet.",
          )}
          {mixedPosts.length > 0
            ? postSection(
                "mixed-posts",
                "Needs checking",
                "These posts have both public and Fanvue targets. Cancel the wrong side before posting anything.",
                mixedPosts,
                "",
              )
            : null}
        </>
      ) : (
        postSection(
          "planned-posts",
          "Your posts",
          "Post each one by hand, then mark every app posted with its live link.",
          data.posts,
          "No planned posts yet.",
        )
      )}
    </>
  );
}
