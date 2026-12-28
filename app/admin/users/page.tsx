import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminUsersView } from "@/components/dashboard/admin-control-pages";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { loadAdminUsers } from "@/lib/admin/control-loaders";
import { requireAccess } from "@/lib/auth/session";

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const viewer = await requireAccess("/admin/users");
  if (!viewer.isAdmin) notFound();
  const { q } = await searchParams;
  const section = await loadAdminUsers(viewer, q);

  return (
    <AdminShell
      activeHref="/admin/users"
      title="Users"
      subtitle="Everyone who has signed up, newest first. Read-only: roles and plans change through their own safe steps, not here."
    >
      <AdminUsersView section={section} timeZone={viewer.timeZone} />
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
