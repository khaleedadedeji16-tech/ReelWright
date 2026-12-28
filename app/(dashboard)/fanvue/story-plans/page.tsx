import Link from "next/link";
import { StoryPlanList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listStoryPlans } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/fanvue/story-plans");
  const result = await listStoryPlans(viewer, "fanvue");
  return (
    <ContentShell role="fanvue" activeHref="/fanvue/story-plans" title="Story plans"
      subtitle="One linked story for a persona. Public promo and Fanvue-only posts stay separate."
      actions={<Link href="/fanvue/story-plans/new" className={buttonStyles()}>Make a story plan</Link>}>
      <StoryPlanList role="fanvue" plans={result.plans} setupNeeded={result.setupNeeded} failed={result.failed} />
    </ContentShell>
  );
}
