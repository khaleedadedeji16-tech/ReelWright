import { AdminHomeDashboard } from "@/components/dashboard/role-dashboard";
import { requireAccess } from "@/lib/auth/session";
import { loadAdminHome } from "@/lib/dashboard/loaders";

export default async function Page() {
  const viewer = await requireAccess("/admin");
  const model = await loadAdminHome(viewer);
  return <AdminHomeDashboard model={model} />;
}
