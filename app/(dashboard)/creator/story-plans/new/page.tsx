import { StoryPlanCreateForm } from "@/components/dashboard/content-forms";
import { ContentShell, SetupNeededCard } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { listCharacters, listStoryPlans } from "@/lib/content/loaders";
import type { Book, Persona } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ searchParams }: PageProps<"/creator/story-plans/new">) {
  const viewer = await requireAccess("/creator/story-plans/new");
  const params = await searchParams;
  const [storyCheck, books, characters, personas] = await Promise.all([
    listStoryPlans(viewer, "creator"),
    Promise.resolve([] as Book[]),
    listCharacters(viewer),
    Promise.resolve([] as Persona[]),
  ]);
  const requestedBook = typeof params.bookId === "string" && isUuid(params.bookId) ? params.bookId : "";
  const requestedPersona = typeof params.personaId === "string" && isUuid(params.personaId) ? params.personaId : "";
  const bookId = books.some((book) => book.id === requestedBook) ? requestedBook : "";
  const personaId = personas.some((persona) => persona.id === requestedPersona) ? requestedPersona : "";
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ContentShell role="creator" activeHref="/creator/story-plans"
      title="Make a new series"
      subtitle="14 days is a good start. You edit each day next.">
      {storyCheck.setupNeeded ? <SetupNeededCard /> : (
        <Card>
          <StoryPlanCreateForm role="creator"
            values={{ title: "", destinationUrl: "", plannedDays: "14", startsOn: today, bookId, characterId: "", personaId }}
            books={books.map((book) => ({ id: book.id, title: book.title }))}
            characters={characters.map((character) => ({ id: character.id, title: character.name }))}
            personas={personas.map((persona) => ({ id: persona.id, title: persona.name }))} />
        </Card>
      )}
    </ContentShell>
  );
}
