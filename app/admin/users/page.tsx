import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminUsersView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminUsers } from "@/lib/admin/control-loaders";
import { AccountSafetyListView } from "@/components/dashboard/safety-admin-pages";
import { loadAccountSafetyList } from "@/lib/safety/loaders";
import { requireAccess } from "@/lib/auth/session";

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const viewer = await requireAccess("/admin/users");
  if (!viewer.isAdmin) notFound();
  const { q } = await searchParams;
  const [section, accounts] = await Promise.all([
    loadAdminUsers(viewer, q),
    loadAccountSafetyList(viewer),
  ]);

  return (
    <AdminShell
      activeHref="/admin/users"
      title="Users"
      subtitle="Everyone who has signed up, newest first. Roles and plans change through their own safe steps; age-check results and account warnings, blocks and closures are managed below."
    >
      <AdminUsersView section={section} timeZone={viewer.timeZone} />
      <AccountSafetyListView data={accounts} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  return (
    <Suspense>
      <UsersContent searchParams={searchParams} />
    </Suspense>
  );
}
