import Link from "next/link";
import { StoryPlanList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listStoryPlans } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/creator/story-plans");
  const result = await listStoryPlans(viewer, "creator");
  return (
    <ContentShell role="creator" activeHref="/creator/story-plans" title="My series"
      subtitle="One linked series, posted day by day to grow followers."
      actions={<Link href="/creator/story-plans/new" className={buttonStyles()}>Make a new series</Link>}>
      <StoryPlanList role="creator" plans={result.plans} setupNeeded={result.setupNeeded} failed={result.failed} />
    </ContentShell>
  );
}
