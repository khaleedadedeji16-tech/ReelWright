import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  AdminHelpDetailView,
  AdminSectionNotice,
} from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminHelpDetail } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";
import { isUuid } from "@/lib/content/validation";

async function HelpTicketContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireAccess(`/admin/help/${id}`);
  if (!viewer.isAdmin) notFound();
  if (!isUuid(id)) notFound();
  const result = await loadAdminHelpDetail(viewer, id);
  if (result.state === "notFound") notFound();

  return (
    <AdminShell
      activeHref={`/admin/help/${id}`}
      title={result.state === "ok" ? result.data.ticket.subject : "Help ticket"}
      subtitle="Reply in plain words. Internal notes are only seen by admins."
    >
      {result.state === "ok" ? (
        <AdminHelpDetailView detail={result.data} timeZone={viewer.timeZone} />
      ) : (
        <AdminSectionNotice state={result.state} what="Help tickets" />
      )}
    </AdminShell>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <HelpTicketContent params={params} />
    </Suspense>
  );
}
