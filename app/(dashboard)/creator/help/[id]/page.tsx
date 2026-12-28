import { notFound } from "next/navigation";
import { ContentShell } from "@/components/dashboard/content-shell";
import { SupportSetupCard, TicketThreadContent } from "@/components/dashboard/support-pages";
import { requireAccess } from "@/lib/auth/session";
import { getHelpTicketThread } from "@/lib/support/loaders";
import { isUuid } from "@/lib/support/validation";

export default async function Page({ params }: PageProps<"/creator/help/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/creator/help/${id}`);
  if (!isUuid(id)) notFound();
  const result = await getHelpTicketThread(viewer, id);
  if (!result.ticket && !result.setupNeeded) notFound();
  return (
    <ContentShell
      role="creator"
      activeHref="/creator/help"
      title="Help ticket"
      subtitle="Your conversation with the ReelWright owner."
    >
      {result.ticket ? (
        <TicketThreadContent
          role="creator"
          ticket={result.ticket}
          messages={result.messages}
          setupNeeded={result.setupNeeded}
          failed={result.failed}
          timeZone={viewer.timeZone}
        />
      ) : (
        <SupportSetupCard />
      )}
    </ContentShell>
  );
}
