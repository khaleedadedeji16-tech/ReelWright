import Link from "next/link";
import { ProjectList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listProjects } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/creator/projects");
  const projects = await listProjects(viewer);
  return (
    <ContentShell role="creator" activeHref="/creator/projects" title="My projects"
      subtitle="Single pieces of work. Use Series for linked day-by-day videos."
      actions={<Link href="/creator/projects/new" className={buttonStyles()}>Add a project</Link>}>
      <ProjectList projects={projects} timeZone={viewer.timeZone} />
    </ContentShell>
  );
}
