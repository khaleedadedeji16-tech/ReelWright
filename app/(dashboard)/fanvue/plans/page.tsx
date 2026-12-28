import { Suspense } from "react";
import { MoneyPage } from "@/components/dashboard/money-page";
import { requireAccess } from "@/lib/auth/session";

async function PlansContent() {
  const viewer = await requireAccess("/fanvue/plans");
  return <MoneyPage role="fanvue" viewer={viewer} />;
}

export default function Page() {
  return (
    <Suspense>
      <PlansContent />
    </Suspense>
  );
}
