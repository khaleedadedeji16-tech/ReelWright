import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminIdeasView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminIdeas } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function IdeasContent() {
  const viewer = await requireAccess("/admin/ideas");
  if (!viewer.isAdmin) notFound();
  const section = await loadAdminIdeas(viewer);

  return (
    <AdminShell
      activeHref="/admin/ideas"
      title="Ideas"
      subtitle="Improvement ideas from users, most votes first. Set a status so people can see what is happening."
    >
      <AdminIdeasView section={section} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <IdeasContent />
    </Suspense>
  );
}
