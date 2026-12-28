import Link from "next/link";
import { CharacterList } from "@/components/dashboard/content-pages";
import { ContentShell } from "@/components/dashboard/content-shell";
import { buttonStyles } from "@/components/ui/button";
import { requireAccess } from "@/lib/auth/session";
import { listCharacters } from "@/lib/content/loaders";
import type { Book } from "@/lib/content/loaders";

export default async function Page() {
  const viewer = await requireAccess("/creator/characters");
  const [characters, books] = await Promise.all([
    listCharacters(viewer),
    Promise.resolve([] as Book[]),
  ]);
  return (
    <ContentShell role="creator" activeHref="/creator/characters" title="My characters"
      subtitle="The same face and personality in every video."
      actions={<Link href="/creator/characters/new" className={buttonStyles()}>Add a character</Link>}>
      <CharacterList role="creator" characters={characters} books={books} timeZone={viewer.timeZone} />
    </ContentShell>
  );
}
