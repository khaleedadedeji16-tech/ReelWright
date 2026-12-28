import Link from "next/link";
import { FanvueSafetyBanner, PersonaList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { getFanvueSafety, listPersonas } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/fanvue/personas");
  const [personas, safety] = await Promise.all([listPersonas(viewer), getFanvueSafety(viewer)]);
  return (
    <ContentShell role="fanvue" activeHref="/fanvue/personas" title="My persona"
      subtitle="The public character fans recognise. Approval and age checks keep adult work locked until they pass."
      actions={<Link href="/fanvue/personas/new" className={buttonStyles()}>Add a persona</Link>}>
      <FanvueSafetyBanner ageConfirmed={safety.ageConfirmed} idCheckStatus={safety.idCheckStatus} personas={personas} />
      <PersonaList personas={personas} timeZone={viewer.timeZone} />
    </ContentShell>
  );
}
