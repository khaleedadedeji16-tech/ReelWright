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
  searchParams: PageProps<"/fanvue/posts">["searchParams"];
}) {
  const viewer = await requireAccess("/fanvue/posts");
  const params = await searchParams;
  const data = await loadPosts(viewer, "fanvue");
  const requestedDay =
    typeof params.storyDayId === "string" && isUuid(params.storyDayId)
      ? params.storyDayId
      : "";
  const initialStoryDayId = data.storyDays.some((day) => day.id === requestedDay)
    ? requestedDay
    : "";
  return (
    <ContentShell
      role="fanvue"
      activeHref="/fanvue/posts"
      title="Posts"
      subtitle="Public promo and Fanvue-only posts stay in separate boxes. Post by hand, then mark each app posted."
    >
      <PostsPageContent
        role="fanvue"
        data={data}
        siteOrigin={getSiteOrigin()}
        timeZone={viewer.timeZone || "UTC"}
        initialStoryDayId={initialStoryDayId}
      />
    </ContentShell>
  );
}

export default function Page({ searchParams }: PageProps<"/fanvue/posts">) {
  return (
    <Suspense>
      <PostsContent searchParams={searchParams} />
    </Suspense>
  );
}
