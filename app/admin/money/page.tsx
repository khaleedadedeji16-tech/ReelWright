import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminMoneyView } from "@/components/dashboard/money-admin-page";
import { AdminShell } from "@/components/dashboard/admin-shell";
import { requireAccess } from "@/lib/auth/session";
import { loadAdminMoney } from "@/lib/money/loaders";

async function MoneyContent() {
  const viewer = await requireAccess("/admin/money");
  if (!viewer.isAdmin) notFound();
  const data = await loadAdminMoney(viewer);

  return (
    <AdminShell
      activeHref="/admin/money"
      title="Money"
      subtitle="Plans, granted months, subscriptions, payments and refunds. Checkout stays closed until a payment provider is connected."
    >
      <AdminMoneyView data={data} timeZone={viewer.timeZone} />
    </AdminShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <MoneyContent />
    </Suspense>
  );
}
