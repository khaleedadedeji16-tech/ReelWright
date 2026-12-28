import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminHelpView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminHelp } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function HelpContent({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const viewer = await requireAccess("/admin/help");
  if (!viewer.isAdmin) notFound();
  const { status } = await searchParams;
  const section = await loadAdminHelp(viewer, status);

  return (
    <AdminShell
      activeHref="/admin/help"
      title="Help"
      subtitle="Users contact you directly here about problems and money. Open a ticket to reply."
    >
      <AdminHelpView section={section} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  return (
    <Suspense>
      <HelpContent searchParams={searchParams} />
    </Suspense>
  );
}
