import { ContentShell } from "@/components/dashboard/content-shell";
import { IdeasPageContent } from "@/components/dashboard/support-pages";
import { requireAccess } from "@/lib/auth/session";
import { listIdeas } from "@/lib/support/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author/ideas");
  const result = await listIdeas(viewer);
  return (
    <ContentShell
      role="author"
      activeHref="/author/ideas"
      title="Ideas"
      subtitle="Suggest an improvement, and vote for the ideas you want most."
    >
      <IdeasPageContent
        role="author"
        ideas={result.ideas}
        viewerId={viewer.id}
        setupNeeded={result.setupNeeded}
        failed={result.failed}
        timeZone={viewer.timeZone}
      />
    </ContentShell>
  );
}
