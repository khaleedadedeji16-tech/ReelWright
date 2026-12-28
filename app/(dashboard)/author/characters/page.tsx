import Link from "next/link";
import { CharacterList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listBooks, listCharacters } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/author/characters");
  const [characters, books] = await Promise.all([
    listCharacters(viewer),
    listBooks(viewer),
  ]);
  return (
    <ContentShell role="author" activeHref="/author/characters" title="My characters"
      subtitle="The same face and personality in every video."
      actions={<Link href="/author/characters/new" className={buttonStyles()}>Add a character</Link>}>
      <CharacterList role="author" characters={characters} books={books} timeZone={viewer.timeZone} />
    </ContentShell>
  );
}
