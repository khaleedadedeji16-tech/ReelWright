import { CharacterForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import type { Book } from "@/lib/content/loaders";

export default async function Page() {
  await requireAccess("/creator/characters/new");
  const books: Book[] = [];
  return (
    <ContentShell role="creator" activeHref="/creator/characters" title="Add a character"
      subtitle="Clear notes keep the character looking the same.">
      <Card>
        <CharacterForm role="creator" values={{ name: "", description: "", bookId: "" }}
          books={books.map((book) => ({ id: book.id, title: book.title }))} />
      </Card>
    </ContentShell>
  );
}
