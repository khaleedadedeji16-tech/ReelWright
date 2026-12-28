import { Suspense } from "react";
import { ContentShell } from "@/components/dashboard/content-shell";
import { ResultsPageContent } from "@/components/dashboard/engagement-pages";
import { requireAccess } from "@/lib/auth/session";
import { getSiteOrigin } from "@/lib/auth/site-url";
import { loadResults } from "@/lib/engagement/loaders";

async function ResultsContent() {
  const viewer = await requireAccess("/fanvue/results");
  const data = await loadResults(viewer, "fanvue");
  return (
    <ContentShell
      role="fanvue"
      activeHref="/fanvue/results"
      title="Results"
      subtitle="See which promo post brought people to Fanvue, kept apart from Fanvue-only results."
    >
      <ResultsPageContent
        role="fanvue"
        data={data}
        siteOrigin={getSiteOrigin()}
        timeZone={viewer.timeZone || "UTC"}
      />
    </ContentShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ResultsContent />
    </Suspense>
  );
}
