import { notFound } from "next/navigation";
import { StoryPlanDetail } from "@/components/dashboard/content-pages";
import { ContentShell, SetupNeededCard } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { getSiteOrigin } from "@/lib/auth/site-url";
import { requireAccess } from "@/lib/auth/session";
import { loadTrackedLinksForStory } from "@/lib/engagement/loaders";
import { getStoryPlanDetail, listBooks, listCharacters } from "@/lib/content/loaders";
import type { Persona } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ params }: PageProps<"/author/story-plans/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/author/story-plans/${id}`);
  if (!isUuid(id)) notFound();
  const [result, books, characters, personas, tracked] = await Promise.all([
    getStoryPlanDetail(viewer, "author", id),
    listBooks(viewer),
    listCharacters(viewer),
    Promise.resolve([] as Persona[]),
    loadTrackedLinksForStory(viewer, "author", { storyPlanId: id }),
  ]);
  if (!result.plan && !result.setupNeeded && !result.failed) notFound();
  return (
    <ContentShell role="author" activeHref="/author/story-plans"
      title={result.plan?.title ?? "Story plan"}
      subtitle="Edit the plan and each day's scene words. Nothing posts until you approve a finished video.">
      {result.setupNeeded ? <SetupNeededCard /> : result.failed || !result.plan ? (
        <Card title="We could not load this story plan">
          <p className="text-muted">Please refresh the page and try again.</p>
        </Card>
      ) : (
        <StoryPlanDetail role="author" plan={result.plan} days={result.days} activeJobDayIds={result.activeJobDayIds} trackedLinks={tracked.links} siteOrigin={getSiteOrigin()}
          books={books.map((book) => ({ id: book.id, title: book.title }))}
          characters={characters.map((character) => ({ id: character.id, title: character.name }))}
          personas={personas.map((persona) => ({ id: persona.id, title: persona.name }))} />
      )}
    </ContentShell>
  );
}
