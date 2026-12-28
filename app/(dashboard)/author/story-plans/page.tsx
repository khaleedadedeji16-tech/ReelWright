import Link from "next/link";
import { StoryPlanList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listStoryPlans } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author/story-plans");
  const result = await listStoryPlans(viewer, "author");
  return (
    <ContentShell role="author" activeHref="/author/story-plans" title="Story plans"
      subtitle="One linked story for a book, with a tracked link on every post."
      actions={<Link href="/author/story-plans/new" className={buttonStyles()}>Make a story plan</Link>}>
      <StoryPlanList role="author" plans={result.plans} setupNeeded={result.setupNeeded} failed={result.failed} />
    </ContentShell>
  );
}
