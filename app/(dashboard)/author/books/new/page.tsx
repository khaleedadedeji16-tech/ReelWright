import { BookForm } from "@/components/dashboard/content-forms";
import { ContentShell } from "@/components/dashboard/content-shell";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";

export default async function Page() {
  await requireAccess("/author/books/new");
  return (
    <ContentShell role="author" activeHref="/author/books" title="Add a book"
      subtitle="Start with the title and summary. Cover uploads come later.">
      <Card>
        <BookForm values={{ title: "", authorName: "", genre: "", mood: "", summary: "", status: "draft" }} />
      </Card>
    </ContentShell>
  );
}
