import { Suspense } from "react";
import { ContentShell } from "@/components/dashboard/content-shell";
import { PostsPageContent } from "@/components/dashboard/engagement-pages";
import { requireAccess } from "@/lib/auth/session";
import { getSiteOrigin } from "@/lib/auth/site-url";
import { isUuid } from "@/lib/content/validation";
import { loadPosts } from "@/lib/engagement/loaders";

async function PostsContent({
  searchParams,
}: {
  searchParams: PageProps<"/creator/posts">["searchParams"];
}) {
  const viewer = await requireAccess("/creator/posts");
  const params = await searchParams;
  const data = await loadPosts(viewer, "creator");
  const requestedDay =
    typeof params.storyDayId === "string" && isUuid(params.storyDayId)
      ? params.storyDayId
      : "";
  const initialStoryDayId = data.storyDays.some((day) => day.id === requestedDay)
    ? requestedDay
    : "";
  return (
    <ContentShell
      role="creator"
      activeHref="/creator/posts"
      title="Posts"
      subtitle="Plan posts for your series. Post by hand, then mark each app posted."
    >
      <PostsPageContent
        role="creator"
        data={data}
        siteOrigin={getSiteOrigin()}
        timeZone={viewer.timeZone || "UTC"}
        initialStoryDayId={initialStoryDayId}
      />
    </ContentShell>
  );
}

export default function Page({ searchParams }: PageProps<"/creator/posts">) {
  return (
    <Suspense>
      <PostsContent searchParams={searchParams} />
    </Suspense>
  );
}
