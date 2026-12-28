import { notFound } from "next/navigation";
import { ProjectForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { getProject } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ params }: PageProps<"/creator/projects/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/creator/projects/${id}`);
  if (!isUuid(id)) notFound();
  const project = await getProject(viewer, id);
  if (!project) notFound();
  return (
    <ContentShell role="creator" activeHref="/creator/projects" title="Edit project" subtitle={project.title}>
      <Card>
        <ProjectForm values={{
          id: project.id, title: project.title, kind: project.kind, status: project.status,
          aspectRatio: project.aspect_ratio ?? "",
          targetLengthSeconds: project.target_length_seconds ? String(project.target_length_seconds) : "",
          currentStep: project.current_step ?? "",
        }} />
      </Card>
    </ContentShell>
  );
}
