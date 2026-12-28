import { Suspense } from "react";
import { PowerPage } from "@/components/dashboard/power-page";
import { requireAccess } from "@/lib/auth/session";

async function PowerContent({ searchParams }: { searchParams: PageProps<"/creator/power">["searchParams"] }) {
  const viewer = await requireAccess("/creator/power");
  const params = await searchParams;
  const saved = typeof params.saved === "string" ? params.saved : undefined;
  return <PowerPage role="creator" viewer={viewer} saved={saved} />;
}

export default function Page({ searchParams }: PageProps<"/creator/power">) {
  return (
    <Suspense>
      <PowerContent searchParams={searchParams} />
    </Suspense>
  );
}
