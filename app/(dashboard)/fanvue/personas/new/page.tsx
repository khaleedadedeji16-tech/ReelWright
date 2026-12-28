import { PersonaForm } from "@/components/dashboard/content-forms";
import { FanvueSafetyBanner } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { getFanvueSafety, listPersonas } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/fanvue/personas/new");
  const [personas, safety] = await Promise.all([listPersonas(viewer), getFanvueSafety(viewer)]);
  return (
    <ContentShell role="fanvue" activeHref="/fanvue/personas" title="Add a persona"
      subtitle="New personas start as pending approval.">
      <FanvueSafetyBanner ageConfirmed={safety.ageConfirmed} idCheckStatus={safety.idCheckStatus} personas={personas} />
      <Card>
        <PersonaForm values={{ name: "", kind: "ai_character", lookDescription: "" }} />
      </Card>
    </ContentShell>
  );
}
