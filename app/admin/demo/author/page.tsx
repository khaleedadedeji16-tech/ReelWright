import { RoleDashboard } from "@/components/dashboard/role-dashboard";
import { requireAccess } from "@/lib/auth/session";
import { authorDemoDashboard } from "@/lib/demo-data/dashboards";

export default async function Page() {
  await requireAccess("/admin");
  return <RoleDashboard model={authorDemoDashboard} />;
}
