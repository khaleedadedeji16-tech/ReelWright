import { RoleDashboard } from "@/components/dashboard/role-dashboard";
import { requireAccess } from "@/lib/auth/session";
import { loadFanvueDashboard } from "@/lib/dashboard/loaders";

export default async function Page() {
  const viewer = await requireAccess("/fanvue");
  const model = await loadFanvueDashboard(viewer);
  return <RoleDashboard model={model} />;
}
