import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminSafetyView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminSafety } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function SafetyContent() {
  const viewer = await requireAccess("/admin/safety");
  if (!viewer.isAdmin) notFound();
  const section = await loadAdminSafety(viewer);

  return (
    <AdminShell
      activeHref="/admin/safety"
      title="Safety"
      subtitle="Flagged and reported content. Record a plain decision for each report; every decision is written to the audit log."
    >
      <AdminSafetyView section={section} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SafetyContent />
    </Suspense>
  );
}
