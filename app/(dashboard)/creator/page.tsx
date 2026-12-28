import { RoleDashboard } from "@/components/dashboard/role-dashboard";
import { requireAccess } from "@/lib/auth/session";
import { loadCreatorDashboard } from "@/lib/dashboard/loaders";

export default async function Page() {
  const viewer = await requireAccess("/creator");
  const model = await loadCreatorDashboard(viewer);
  return <RoleDashboard model={model} />;
}
