import { notFound } from "next/navigation";
import { BookForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { getBook } from "@/lib/content/loaders";
import { isUuid } from "@/lib/content/validation";

export default async function Page({ params }: PageProps<"/author/books/[id]">) {
  const { id } = await params;
  const viewer = await requireAccess(`/author/books/${id}`);
  if (!isUuid(id)) notFound();
  const book = await getBook(viewer, id);
  if (!book) notFound();
  return (
    <ContentShell role="author" activeHref="/author/books" title="Edit book" subtitle={book.title}>
      <Card>
        <BookForm values={{
          id: book.id, title: book.title, authorName: book.author_name ?? "",
          genre: book.genre ?? "", mood: book.mood ?? "", summary: book.summary ?? "",
          status: book.status,
        }} />
      </Card>
    </ContentShell>
  );
}
