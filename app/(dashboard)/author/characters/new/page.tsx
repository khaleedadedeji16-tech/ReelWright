import { CharacterForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { listBooks } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author/characters/new");
  const books = await listBooks(viewer);
  return (
    <ContentShell role="author" activeHref="/author/characters" title="Add a character"
      subtitle="Clear notes keep the character looking the same.">
      <Card>
        <CharacterForm role="author" values={{ name: "", description: "", bookId: "" }}
          books={books.map((book) => ({ id: book.id, title: book.title }))} />
      </Card>
    </ContentShell>
  );
}
