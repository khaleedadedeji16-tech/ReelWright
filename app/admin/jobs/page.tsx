import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminJobsView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminJobs } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function JobsContent() {
  const viewer = await requireAccess("/admin/jobs");
  if (!viewer.isAdmin) notFound();
  const section = await loadAdminJobs(viewer);

  return (
    <AdminShell
      activeHref="/admin/jobs"
      title="Jobs"
      subtitle="Video and image jobs, newest first. Retry a failed or cancelled job, or cancel one that is queued or running."
    >
      <AdminJobsView section={section} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <JobsContent />
    </Suspense>
  );
}
