import { Suspense } from "react";
import { ContentShell } from "@/components/dashboard/content-shell";
import { HelpPageContent } from "@/components/dashboard/support-pages";
import { requireAccess } from "@/lib/auth/session";
import { listHelpTickets } from "@/lib/support/loaders";
import {
  parseHelpChoice,
  parseOptionalBoolean,
  parseOptionalId,
  parsePowerSource,
  sanitizePagePath,
} from "@/lib/support/validation";

async function HelpContent({ searchParams }: { searchParams: PageProps<"/creator/help">["searchParams"] }) {
  const viewer = await requireAccess("/creator/help");
  const params = await searchParams;
  const choice = parseHelpChoice(typeof params.kind === "string" ? params.kind : null);
  const initialKind = choice === "money" ? "money" : "help";
  const pagePath = sanitizePagePath(typeof params.pagePath === "string" ? params.pagePath : null);
  const jobId = parseOptionalId(typeof params.jobId === "string" ? params.jobId : null);
  const storyPlanId = parseOptionalId(
    typeof params.storyPlanId === "string" ? params.storyPlanId : null,
  );
  const scheduledPostId = parseOptionalId(
    typeof params.scheduledPostId === "string" ? params.scheduledPostId : null,
  );
  const result = await listHelpTickets(viewer);
  return (
    <ContentShell
      role="creator"
      activeHref="/creator/help"
      title="Help"
      subtitle="Message the owner directly about a problem, money, or an idea."
    >
      <HelpPageContent
        role="creator"
        tickets={result.tickets}
        setupNeeded={result.setupNeeded}
        failed={result.failed}
        initialKind={initialKind}
        context={{
          pagePath,
          jobId: jobId === "invalid" ? null : jobId,
          storyPlanId: storyPlanId === "invalid" ? null : storyPlanId,
          scheduledPostId: scheduledPostId === "invalid" ? null : scheduledPostId,
          powerSource: parsePowerSource(
            typeof params.powerSource === "string" ? params.powerSource : null,
          ),
          powerReady: parseOptionalBoolean(
            typeof params.powerReady === "string" ? params.powerReady : null,
          ),
        }}
        timeZone={viewer.timeZone}
      />
    </ContentShell>
  );
}

export default function Page({ searchParams }: PageProps<"/creator/help">) {
  return (
    <Suspense>
      <HelpContent searchParams={searchParams} />
    </Suspense>
  );
}
