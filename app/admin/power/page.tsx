import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminPowerView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminPower } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function PowerContent() {
  const viewer = await requireAccess("/admin/power");
  if (!viewer.isAdmin) notFound();
  const data = await loadAdminPower(viewer);

  return (
    <AdminShell
      activeHref="/admin/power"
      title="Power health"
      subtitle="Users bring their own power: their RunPod account or their own PC. This page shows health only — never keys or tokens."
    >
      <AdminPowerView data={data} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <PowerContent />
    </Suspense>
  );
}
