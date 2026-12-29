import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminSafetyView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import {
  AccountSafetyListView,
  PersonaQueueView,
  VoiceSafetyListView,
} from "@/components/dashboard/safety-admin-pages";
import { loadAdminSafety } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";
import {
  loadAccountSafetyList,
  loadPersonaQueue,
  loadVoiceSafetyList,
} from "@/lib/safety/loaders";

async function SafetyContent() {
  const viewer = await requireAccess("/admin/safety");
  if (!viewer.isAdmin) notFound();
  const [section, personas, accounts, voices] = await Promise.all([
    loadAdminSafety(viewer),
    loadPersonaQueue(viewer),
    loadAccountSafetyList(viewer),
    loadVoiceSafetyList(viewer),
  ]);

  return (
    <AdminShell
      activeHref="/admin/safety"
      title="Safety"
      subtitle="Reports, persona approvals, voices, age-check results and account warnings, blocks and closures. Every decision is written to the audit log."
    >
      <PersonaQueueView data={personas} timeZone={viewer.timeZone} />
      <AdminSafetyView section={section} timeZone={viewer.timeZone} />
      <VoiceSafetyListView data={voices} timeZone={viewer.timeZone} />
      <AccountSafetyListView data={accounts} timeZone={viewer.timeZone} />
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
