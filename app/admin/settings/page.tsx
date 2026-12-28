import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminSettingsView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminSettings } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function SettingsContent() {
  const viewer = await requireAccess("/admin/settings");
  if (!viewer.isAdmin) notFound();
  const data = await loadAdminSettings(viewer);

  return (
    <AdminShell
      activeHref="/admin/settings"
      title="Settings"
      subtitle="An honest setup report: what is configured, what is missing, and which plans exist. No switches, no secret values."
    >
      <AdminSettingsView data={data} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}
