import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  deleteBook,
  deleteCharacter,
  deletePersona,
  deleteProject,
  deleteStoryPlan,
} from "@/lib/content/actions";
import type {
  Book,
  Character,
  Persona,
  Project,
  StoryDay,
  StoryPlan,
} from "@/lib/content/loaders";
import { formatHashtags } from "@/lib/content/validation";
import { formatDashboardDate, humanizeStatus, statusTone } from "@/lib/dashboard/view-models";
import { DeleteForm, StoryDayForm, StoryPlanEditForm, type StoryLinkOption } from "./content-forms";
import { SetupNeededCard } from "./content-shell";
import type { TrackedLinkView } from "@/lib/engagement/loaders";
import { CreateTrackedLinkForm, DisableTrackedLinkForm } from "./engagement-forms";
import { QueueJobForm } from "./job-forms";
import type { DashboardRole } from "./role-nav";

function snippet(value: string | null | undefined, fallback: string): string {
  const text = value?.trim();
  if (!text) return fallback;
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

function ItemActions({
  editHref,
  deleteForm,
}: {
  editHref: string;
  deleteForm: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={editHref} className={buttonStyles({ variant: "secondary", size: "sm" })}>
        Edit
      </Link>
      {deleteForm}
    </div>
  );
}

export function BookList({ books, timeZone }: { books: Book[]; timeZone: string }) {
  if (books.length === 0) {
    return (
      <EmptyState
        title="No books yet"
        description="Add your first book, then make a linked story that sends readers to its buy link."
        action={<Link href="/author/books/new" className={buttonStyles()}>Add a book</Link>}
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {books.map((book) => (
        <Card key={book.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-heading text-lg font-semibold">{book.title}</p>
              <p className="mt-1 text-muted">
                {[book.author_name, book.genre, book.mood].filter(Boolean).join(" · ") ||
                  "Book details not filled in yet"}
              </p>
            </div>
            <Badge variant={statusTone(book.status)}>{humanizeStatus(book.status)}</Badge>
          </div>
          <p className="mt-3 text-muted">{snippet(book.summary, "No summary yet.")}</p>
          <p className="mt-3 text-xs text-muted">
            Updated {formatDashboardDate(book.updated_at, timeZone)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/author/story-plans/new?bookId=${book.id}`} className={buttonStyles({ size: "sm" })}>
              Make a story for this book
            </Link>
            <ItemActions
              editHref={`/author/books/${book.id}`}
              deleteForm={
                <DeleteForm action={deleteBook} id={book.id} label="Delete"
                  confirmText={`Delete “${book.title}”? Story plans keep their days, but lose the book link.`} />
              }
            />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function CharacterList({
  role,
  characters,
  books,
  timeZone,
}: {
  role: "author" | "creator";
  characters: Character[];
  books?: Book[];
  timeZone: string;
}) {
  const bookTitle = new Map((books ?? []).map((book) => [book.id, book.title]));
  if (characters.length === 0) {
    return (
      <EmptyState
        title="No characters yet"
        description="Add the face and personality that should stay the same across every video."
        action={
          <Link href={`/${role}/characters/new`} className={buttonStyles()}>
            Add a character
          </Link>
        }
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {characters.map((character) => (
        <Card key={character.id}>
          <p className="font-heading text-lg font-semibold">{character.name}</p>
          <p className="mt-1 text-muted">
            {character.book_id
              ? `Book: ${bookTitle.get(character.book_id) ?? "Linked book"}`
              : "Not linked to a book"}
          </p>
          <p className="mt-3 text-muted">{snippet(character.description, "No character notes yet.")}</p>
          <p className="mt-3 text-xs text-muted">
            Updated {formatDashboardDate(character.updated_at, timeZone)}
          </p>
          <div className="mt-4">
            <ItemActions
              editHref={`/${role}/characters/${character.id}`}
              deleteForm={
                <DeleteForm action={deleteCharacter} id={character.id} role={role} label="Delete"
                  confirmText={`Delete character “${character.name}”?`} />
              }
            />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function FanvueSafetyBanner({
  ageConfirmed,
  idCheckStatus,
  personas,
}: {
  ageConfirmed: boolean;
  idCheckStatus: string;
  personas: Persona[];
}) {
  const approved = personas.some((persona) => persona.approval_status === "approved");
  const ready = ageConfirmed && idCheckStatus === "passed" && approved;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-heading text-lg font-semibold">
            {ready ? "Safety checks passed" : "Adult work is locked"}
          </p>
          <p className="mt-1 text-muted">
            Age confirmed: {ageConfirmed ? "yes" : "no"} · ID check:{" "}
            {humanizeStatus(idCheckStatus)} · Persona: {approved ? "approved" : "not approved yet"}.
            No adult generation happens on these pages. Public promo posts and Fanvue-only
            posts always stay in separate boxes.
          </p>
        </div>
        <Badge variant={ready ? "success" : "warning"}>Safety</Badge>
      </div>
    </Card>
  );
}

export function PersonaList({ personas, timeZone }: { personas: Persona[]; timeZone: string }) {
  if (personas.length === 0) {
    return (
      <EmptyState
        title="No persona yet"
        description="Add the public character fans recognise. Approval is checked before adult work can open."
        action={<Link href="/fanvue/personas/new" className={buttonStyles()}>Add a persona</Link>}
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {personas.map((persona) => (
        <Card key={persona.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-heading text-lg font-semibold">{persona.name}</p>
              <p className="mt-1 text-muted">{humanizeStatus(persona.kind)}</p>
            </div>
            <Badge variant={statusTone(persona.approval_status)}>
              {humanizeStatus(persona.approval_status)}
            </Badge>
          </div>
          <p className="mt-3 text-muted">{snippet(persona.look_description, "No look notes yet.")}</p>
          <p className="mt-3 text-xs text-muted">
            Updated {formatDashboardDate(persona.updated_at, timeZone)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/fanvue/story-plans/new?personaId=${persona.id}`}
              className={buttonStyles({ size: "sm" })}>
              Make a story plan
            </Link>
            <ItemActions
              editHref={`/fanvue/personas/${persona.id}`}
              deleteForm={
                <DeleteForm action={deletePersona} id={persona.id} label="Delete"
                  confirmText={`Delete persona “${persona.name}”?`} />
              }
            />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function ProjectList({ projects, timeZone }: { projects: Project[]; timeZone: string }) {
  if (projects.length === 0) {
    return (
      <EmptyState
        title="No projects yet"
        description="Projects are single pieces of work. Use a series when videos link day by day."
        action={<Link href="/creator/projects/new" className={buttonStyles()}>Add a project</Link>}
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {projects.map((project) => (
        <Card key={project.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-heading text-lg font-semibold">{project.title}</p>
              <p className="mt-1 text-muted">
                {humanizeStatus(project.kind)}
                {project.aspect_ratio ? ` · ${project.aspect_ratio}` : ""}
                {project.target_length_seconds ? ` · ${project.target_length_seconds}s` : ""}
              </p>
            </div>
            <Badge variant={statusTone(project.status)}>{humanizeStatus(project.status)}</Badge>
          </div>
          <p className="mt-3 text-muted">
            {project.current_step ? `Next: ${project.current_step}` : "No next step written yet."}
          </p>
          <p className="mt-3 text-xs text-muted">
            Updated {formatDashboardDate(project.updated_at, timeZone)}
          </p>
          <div className="mt-4">
            <ItemActions
              editHref={`/creator/projects/${project.id}`}
              deleteForm={
                <DeleteForm action={deleteProject} id={project.id} label="Delete"
                  confirmText={`Delete project “${project.title}”?`} />
              }
            />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function StoryPlanList({
  role,
  plans,
  setupNeeded,
  failed,
}: {
  role: DashboardRole;
  plans: StoryPlan[];
  setupNeeded: boolean;
  failed: boolean;
}) {
  if (setupNeeded) return <SetupNeededCard />;
  if (failed) {
    return (
      <Card title="We could not load story plans">
        <p className="text-muted">Please refresh the page and try again.</p>
      </Card>
    );
  }
  const noun = role === "creator" ? "series" : "story plan";
  if (plans.length === 0) {
    return (
      <EmptyState
        title={`No ${noun} yet`}
        description={
          role === "author"
            ? "Make one linked story for a book. Each day gets scene words and, later, its own tracked link."
            : role === "creator"
              ? "Make one linked series. Part 1, Part 2, Part 3, posted day by day."
              : "Make one linked story for a persona. Public promo and Fanvue-only posts stay separate."
        }
        action={
          <Link href={`/${role}/story-plans/new`} className={buttonStyles()}>
            {role === "creator" ? "Make a new series" : "Make a story plan"}
          </Link>
        }
      />
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {plans.map((plan) => (
        <Card key={plan.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-heading text-lg font-semibold">{plan.title}</p>
              <p className="mt-1 text-muted">
                {plan.planned_days}-day story · Goal: {humanizeStatus(plan.goal)}
              </p>
            </div>
            <Badge variant={statusTone(plan.status)}>{humanizeStatus(plan.status)}</Badge>
          </div>
          <p className="mt-3 text-muted">
            {plan.starts_on ? `Starts ${plan.starts_on}` : "Start date not set"}
            {plan.ends_on ? ` · Ends ${plan.ends_on}` : ""}
          </p>
          {plan.destination_url ? (
            <p className="mt-1 break-all text-muted">Link: {plan.destination_url}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/${role}/story-plans/${plan.id}`} className={buttonStyles({ size: "sm" })}>
              Open days
            </Link>
            <DeleteForm action={deleteStoryPlan} id={plan.id} role={role} label="Delete"
              confirmText={`Delete story plan “${plan.title}” and its day cards?`} />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function StoryPlanDetail({
  role,
  plan,
  days,
  activeJobDayIds = [],
  trackedLinks = [],
  siteOrigin = "",
  books,
  characters,
  personas,
}: {
  role: DashboardRole;
  plan: StoryPlan;
  days: StoryDay[];
  activeJobDayIds?: string[];
  trackedLinks?: TrackedLinkView[];
  siteOrigin?: string;
  books: StoryLinkOption[];
  characters: StoryLinkOption[];
  personas: StoryLinkOption[];
}) {
  const linkByDayId = new Map(
    trackedLinks
      .filter((link) => link.storyDayId && link.status === "active")
      .map((link) => [link.storyDayId as string, link]),
  );
  return (
    <>
      <Card title="Story plan details">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Badge variant={statusTone(plan.status)}>{humanizeStatus(plan.status)}</Badge>
          <Badge variant="info">{plan.planned_days} days</Badge>
          <Badge variant="neutral">Goal: {humanizeStatus(plan.goal)}</Badge>
          {plan.starts_on ? <Badge variant="neutral">Starts {plan.starts_on}</Badge> : null}
          {plan.ends_on ? <Badge variant="neutral">Ends {plan.ends_on}</Badge> : null}
        </div>
        {role === "fanvue" ? (
          <p className="mb-5 rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
            Keep the two boxes apart: public promo posts go to public apps only, and
            Fanvue-only posts go to Fanvue only. This page only plans words. It does not
            make or post adult content.
          </p>
        ) : null}
        <StoryPlanEditForm
          role={role}
          values={{
            id: plan.id,
            title: plan.title,
            destinationUrl: plan.destination_url ?? "",
            plannedDays: String(plan.planned_days),
            startsOn: plan.starts_on ?? "",
            bookId: plan.book_id ?? "",
            characterId: plan.character_id ?? "",
            personaId: plan.persona_id ?? "",
          }}
          books={books}
          characters={characters}
          personas={personas}
        />
        <div className="mt-5 flex flex-wrap gap-2 border-t pt-4">
          <Link href={`/${role}/posts`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            Plan posts
          </Link>
          <Link href={`/${role}/results`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            See results
          </Link>
          <DeleteForm action={deleteStoryPlan} id={plan.id} role={role}
            label="Delete this story plan"
            confirmText={`Delete story plan “${plan.title}” and its day cards?`} />
        </div>
      </Card>

      <section aria-label="Story days" className="flex flex-col gap-4">
        <div>
          <h2 className="font-heading text-xl font-semibold">Day cards</h2>
          <p className="mt-1 text-muted">
            Fill the scene words for each day. Status shows where each day is in making and
            posting. Nothing posts until you approve a finished video.
          </p>
        </div>
        {days.length === 0 ? (
          <Card title="No day cards found">
            <p className="text-muted">
              This plan has no day cards. Delete it and create the story plan again, or
              contact the owner if this keeps happening.
            </p>
          </Card>
        ) : (
          days.map((day) => (
            <Card key={day.id}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-heading text-lg font-semibold">
                    Day {day.day_number}
                    {day.title ? `: ${day.title}` : ""}
                  </p>
                  <p className="mt-1 text-muted">
                    {day.scheduled_for ? `Planned for ${day.scheduled_for}` : "No date set"}
                  </p>
                </div>
                <Badge variant={statusTone(day.status)}>{humanizeStatus(day.status)}</Badge>
              </div>
              <StoryDayForm
                role={role}
                values={{
                  id: day.id,
                  storyPlanId: plan.id,
                  title: day.title ?? "",
                  scenePrompt: day.scene_prompt ?? "",
                  voiceoverLine: day.voiceover_line ?? "",
                  hook: day.hook ?? "",
                  caption: day.caption ?? "",
                  hashtags: formatHashtags(day.hashtags),
                }}
              />
              <QueueJobForm
                role={role}
                storyPlanId={plan.id}
                storyDayId={day.id}
                alreadyActive={activeJobDayIds.includes(day.id)}
              />
              <div className="mt-5 space-y-3 border-t pt-4">
                <p className="font-medium">Tracked link and post</p>
                {linkByDayId.get(day.id) ? (
                  <>
                    <p className="break-all text-muted">
                      {siteOrigin}/r/{linkByDayId.get(day.id)?.code} ·{" "}
                      {linkByDayId.get(day.id)?.clickCount} clicks ·{" "}
                      {linkByDayId.get(day.id)?.conversionCount} conversions. Put this
                      link in the post so ReelWright can count taps. No visitor IP
                      address is stored.
                    </p>
                    <DisableTrackedLinkForm
                      role={role}
                      trackedLinkId={linkByDayId.get(day.id)?.id ?? ""}
                    />
                  </>
                ) : (
                  <CreateTrackedLinkForm
                    role={role}
                    initialStoryPlanId={plan.id}
                    initialStoryDayId={day.id}
                    initialDestinationUrl={plan.destination_url ?? ""}
                  />
                )}
                <Link
                  href={`/${role}/posts?storyDayId=${day.id}`}
                  className={buttonStyles({ variant: "secondary", size: "sm" })}
                >
                  Plan post for Day {day.day_number}
                </Link>
                <p className="text-sm text-muted">
                  ReelWright does not post directly yet. Plan the post, copy or
                  download the caption pack, post by hand, then mark it posted.
                </p>
              </div>
            </Card>
          ))
        )}
      </section>
    </>
  );
}
