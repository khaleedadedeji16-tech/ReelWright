import { Suspense } from "react";
import { ContentShell } from "@/components/dashboard/content-shell";
import { ResultsPageContent } from "@/components/dashboard/engagement-pages";
import { requireAccess } from "@/lib/auth/session";
import { getSiteOrigin } from "@/lib/auth/site-url";
import { loadResults } from "@/lib/engagement/loaders";

async function ResultsContent() {
  const viewer = await requireAccess("/creator/results");
  const data = await loadResults(viewer, "creator");
  return (
    <ContentShell
      role="creator"
      activeHref="/creator/results"
      title="Results"
      subtitle="See which post brought people to your link."
    >
      <ResultsPageContent
        role="creator"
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
