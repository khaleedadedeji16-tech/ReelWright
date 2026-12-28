import { RoleDashboard } from "@/components/dashboard/role-dashboard";
import { requireAccess } from "@/lib/auth/session";
import { loadAuthorDashboard } from "@/lib/dashboard/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author");
  const model = await loadAuthorDashboard(viewer);
  return <RoleDashboard model={model} />;
}
