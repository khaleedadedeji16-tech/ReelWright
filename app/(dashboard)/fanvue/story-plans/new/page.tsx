import Link from "next/link";
import { StoryPlanCreateForm } from "@/components/dashboard/content-forms";
import { ContentShell, SetupNeededCard } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAccess } from "@/lib/auth/session";
import { listPersonas, listStoryPlans } from "@/lib/content/loaders";
import type { Book, Character } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ searchParams }: PageProps<"/fanvue/story-plans/new">) {
  const viewer = await requireAccess("/fanvue/story-plans/new");
  const params = await searchParams;
  const [storyCheck, books, characters, personas] = await Promise.all([
    listStoryPlans(viewer, "fanvue"),
    Promise.resolve([] as Book[]),
    Promise.resolve([] as Character[]),
    listPersonas(viewer),
  ]);
  const requestedBook = typeof params.bookId === "string" && isUuid(params.bookId) ? params.bookId : "";
  const requestedPersona = typeof params.personaId === "string" && isUuid(params.personaId) ? params.personaId : "";
  const bookId = books.some((book) => book.id === requestedBook) ? requestedBook : "";
  const personaId = personas.some((persona) => persona.id === requestedPersona) ? requestedPersona : "";
  const today = new Date().toISOString().slice(0, 10);
  const missingLink = personas.length === 0;
  return (
    <ContentShell role="fanvue" activeHref="/fanvue/story-plans"
      title="Make promo and Fanvue story plan"
      subtitle="14 days is a good start. Public promo and Fanvue-only work stay separate.">
      {storyCheck.setupNeeded ? <SetupNeededCard /> : missingLink ? (
        <EmptyState
          title="Add a persona first"
          description="A Fanvue story plan needs a persona. Approval and age checks still control adult work."
          action={<Link href="/fanvue/personas/new" className={buttonStyles()}>Add a persona</Link>}
        />
      ) : (
        <Card>
          <StoryPlanCreateForm role="fanvue"
            values={{ title: "", destinationUrl: "", plannedDays: "14", startsOn: today, bookId, characterId: "", personaId }}
            books={books.map((book) => ({ id: book.id, title: book.title }))}
            characters={characters.map((character) => ({ id: character.id, title: character.name }))}
            personas={personas.map((persona) => ({ id: persona.id, title: persona.name }))} />
        </Card>
      )}
    </ContentShell>
  );
}
