import { ProjectForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";

export default async function Page() {
  await requireAccess("/creator/projects/new");
  return (
    <ContentShell role="creator" activeHref="/creator/projects" title="Add a project"
      subtitle="One video, image post, clip or teaser.">
      <Card>
        <ProjectForm values={{ title: "", kind: "short_video", status: "draft", aspectRatio: "9:16", targetLengthSeconds: "", currentStep: "" }} />
      </Card>
    </ContentShell>
  );
}
