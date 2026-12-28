import Link from "next/link";
import { StoryPlanCreateForm } from "@/components/dashboard/content-forms";
import { ContentShell, SetupNeededCard } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAccess } from "@/lib/auth/session";
import { listBooks, listCharacters, listStoryPlans } from "@/lib/content/loaders";
import type { Persona } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ searchParams }: PageProps<"/author/story-plans/new">) {
  const viewer = await requireAccess("/author/story-plans/new");
  const params = await searchParams;
  const [storyCheck, books, characters, personas] = await Promise.all([
    listStoryPlans(viewer, "author"),
    listBooks(viewer),
    listCharacters(viewer),
    Promise.resolve([] as Persona[]),
  ]);
  const requestedBook = typeof params.bookId === "string" && isUuid(params.bookId) ? params.bookId : "";
  const requestedPersona = typeof params.personaId === "string" && isUuid(params.personaId) ? params.personaId : "";
  const bookId = books.some((book) => book.id === requestedBook) ? requestedBook : "";
  const personaId = personas.some((persona) => persona.id === requestedPersona) ? requestedPersona : "";
  const today = new Date().toISOString().slice(0, 10);
  const missingLink = books.length === 0;
  return (
    <ContentShell role="author" activeHref="/author/story-plans"
      title="Make a story for my book"
      subtitle="14 days is a good start. You edit each day next.">
      {storyCheck.setupNeeded ? <SetupNeededCard /> : missingLink ? (
        <EmptyState
          title="Add a book first"
          description="A book story needs a book, so clicks and sales can be tied to it."
          action={<Link href="/author/books/new" className={buttonStyles()}>Add a book</Link>}
        />
      ) : (
        <Card>
          <StoryPlanCreateForm role="author"
            values={{ title: "", destinationUrl: "", plannedDays: "14", startsOn: today, bookId, characterId: "", personaId }}
            books={books.map((book) => ({ id: book.id, title: book.title }))}
            characters={characters.map((character) => ({ id: character.id, title: character.name }))}
            personas={personas.map((persona) => ({ id: persona.id, title: persona.name }))} />
        </Card>
      )}
    </ContentShell>
  );
}
