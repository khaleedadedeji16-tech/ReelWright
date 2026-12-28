import { Suspense } from "react";
import { PowerPage } from "@/components/dashboard/power-page";
import { requireAccess } from "@/lib/auth/session";

async function PowerContent({ searchParams }: { searchParams: PageProps<"/fanvue/power">["searchParams"] }) {
  const viewer = await requireAccess("/fanvue/power");
  const params = await searchParams;
  const saved = typeof params.saved === "string" ? params.saved : undefined;
  return <PowerPage role="fanvue" viewer={viewer} saved={saved} />;
}

export default function Page({ searchParams }: PageProps<"/fanvue/power">) {
  return (
    <Suspense>
      <PowerContent searchParams={searchParams} />
    </Suspense>
  );
}
