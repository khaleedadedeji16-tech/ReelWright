import { notFound } from "next/navigation";
import { PersonaForm } from "@/components/dashboard/content-forms";
import { FanvueSafetyBanner } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { getFanvueSafety, getPersona, listPersonas } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";
import { humanizeStatus, statusTone } from "@/lib/dashboard/view-models";

export default async function Page({ params }: PageProps<"/fanvue/personas/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/fanvue/personas/${id}`);
  if (!isUuid(id)) notFound();
  const [persona, personas, safety] = await Promise.all([
    getPersona(viewer, id), listPersonas(viewer), getFanvueSafety(viewer),
  ]);
  if (!persona) notFound();
  return (
    <ContentShell role="fanvue" activeHref="/fanvue/personas" title="Edit persona" subtitle={persona.name}
      actions={<Badge variant={statusTone(persona.approval_status)}>{humanizeStatus(persona.approval_status)}</Badge>}>
      <FanvueSafetyBanner ageConfirmed={safety.ageConfirmed} idCheckStatus={safety.idCheckStatus} personas={personas} />
      <Card>
        <PersonaForm values={{
          id: persona.id, name: persona.name, kind: persona.kind,
          lookDescription: persona.look_description ?? "",
        }} />
      </Card>
    </ContentShell>
  );
}
