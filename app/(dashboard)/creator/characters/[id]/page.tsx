import { notFound } from "next/navigation";
import { CharacterForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { getCharacter } from "@/lib/content/loaders";
import type { Book } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ params }: PageProps<"/creator/characters/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/creator/characters/${id}`);
  if (!isUuid(id)) notFound();
  const [character, books] = await Promise.all([
    getCharacter(viewer, id),
    Promise.resolve([] as Book[]),
  ]);
  if (!character) notFound();
  return (
    <ContentShell role="creator" activeHref="/creator/characters" title="Edit character" subtitle={character.name}>
      <Card>
        <CharacterForm role="creator"
          values={{ id: character.id, name: character.name, description: character.description ?? "", bookId: character.book_id ?? "" }}
          books={books.map((book) => ({ id: book.id, title: book.title }))} />
      </Card>
    </ContentShell>
  );
}
