import Link from "next/link";
import { BookList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listBooks } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author/books");
  const books = await listBooks(viewer);
  return (
    <ContentShell role="author" activeHref="/author/books" title="My books"
      subtitle="Add a book, then make a linked story that sends readers to its buy link."
      actions={<Link href="/author/books/new" className={buttonStyles()}>Add a book</Link>}>
      <BookList books={books} timeZone={viewer.timeZone} />
    </ContentShell>
  );
}
