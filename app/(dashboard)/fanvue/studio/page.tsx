import { Suspense } from "react";
import { StudioPage } from "@/components/dashboard/studio-page";
import { requireAccess } from "@/lib/auth/session";

async function StudioContent() {
  const viewer = await requireAccess("/fanvue/studio");
  return <StudioPage role="fanvue" viewer={viewer} />;
}

export default function Page() {
  return (
    <Suspense>
      <StudioContent />
    </Suspense>
  );
}
