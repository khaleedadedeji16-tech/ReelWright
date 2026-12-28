"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createStoryPlan,
  saveBook,
  saveCharacter,
  savePersona,
  saveProject,
  saveStoryDay,
  updateStoryPlan,
  type ContentFormState,
} from "@/lib/content/actions";

const initialState: ContentFormState = {};

type Action = (
  previous: ContentFormState,
  formData: FormData,
) => Promise<ContentFormState>;

function useContentForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  // Send the form ourselves so controlled choices are not cleared when
  // the server sends back an error (same pattern as onboarding).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function FormMessages({ state }: { state: ContentFormState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2.5 text-success-text">
          {state.saved}
        </p>
      ) : null}
    </>
  );
}

function FormShell({
  action,
  children,
  submitLabel,
}: {
  action: Action;
  children: (state: ContentFormState) => ReactNode;
  submitLabel: string;
}) {
  const { state, formAction, pending, handleSubmit } = useContentForm(action);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <FormMessages state={state} />
      {children(state)}
      <Button type="submit" loading={pending} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}

export function DeleteForm({
  action,
  id,
  role,
  label,
  confirmText,
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  role?: string;
  label: string;
  confirmText: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(confirmText)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {role ? <input type="hidden" name="role" value={role} /> : null}
      <Button type="submit" variant="ghost" size="sm">
        {label}
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ books
export type BookFormValues = {
  id?: string;
  title: string;
  authorName: string;
  genre: string;
  mood: string;
  summary: string;
  status: string;
};

export function BookForm({ values }: { values: BookFormValues }) {
  const [fields, setFields] = useState(values);
  const set = (name: keyof BookFormValues) => (value: string) =>
    setFields((current) => ({ ...current, [name]: value }));
  return (
    <FormShell action={saveBook} submitLabel={values.id ? "Save book" : "Add book"}>
      {(state) => (
        <>
          {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
          <Input label="Book title" name="title" value={fields.title} maxLength={200} required
            onChange={(e) => set("title")(e.target.value)} error={state.fieldErrors?.title} />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input label="Author name" name="authorName" value={fields.authorName} maxLength={120}
              onChange={(e) => set("authorName")(e.target.value)} error={state.fieldErrors?.authorName} />
            <Input label="Genre" name="genre" value={fields.genre} maxLength={80}
              placeholder="For example: fantasy romance"
              onChange={(e) => set("genre")(e.target.value)} error={state.fieldErrors?.genre} />
            <Input label="Mood" name="mood" value={fields.mood} maxLength={80}
              placeholder="For example: dark and hopeful"
              onChange={(e) => set("mood")(e.target.value)} error={state.fieldErrors?.mood} />
            <Select label="Status" name="status" value={fields.status}
              onChange={(e) => set("status")(e.target.value)} error={state.fieldErrors?.status}>
              <option value="draft">Draft</option>
              <option value="ready">Ready</option>
              <option value="archived">Archived</option>
            </Select>
          </div>
          <Textarea label="Book summary" name="summary" value={fields.summary} rows={5} maxLength={2000}
            placeholder="What is the book about? Who is it for? What is the big hook?"
            onChange={(e) => set("summary")(e.target.value)} error={state.fieldErrors?.summary} />
          <p className="text-muted">
            Cover and manuscript uploads come later. For now, the summary helps ReelWright
            plan story scenes.
          </p>
        </>
      )}
    </FormShell>
  );
}

// ------------------------------------------------------------- characters
export type CharacterFormValues = {
  id?: string;
  name: string;
  description: string;
  bookId: string;
};

export function CharacterForm({
  role,
  values,
  books,
}: {
  role: "author" | "creator";
  values: CharacterFormValues;
  books?: Array<{ id: string; title: string }>;
}) {
  const [fields, setFields] = useState(values);
  return (
    <FormShell action={saveCharacter} submitLabel={values.id ? "Save character" : "Add character"}>
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
          <Input label="Character name" name="name" value={fields.name} maxLength={120} required
            onChange={(e) => setFields({ ...fields, name: e.target.value })}
            error={state.fieldErrors?.name} />
          {role === "author" ? (
            <Select label="Book (optional)" name="bookId" value={fields.bookId}
              onChange={(e) => setFields({ ...fields, bookId: e.target.value })}
              error={state.fieldErrors?.bookId}>
              <option value="">No book yet</option>
              {(books ?? []).map((book) => (
                <option key={book.id} value={book.id}>{book.title}</option>
              ))}
            </Select>
          ) : null}
          <Textarea label="Character notes" name="description" value={fields.description} rows={5}
            maxLength={2000}
            placeholder="Face, hair, clothes, voice, personality. The same notes keep the character looking the same."
            onChange={(e) => setFields({ ...fields, description: e.target.value })}
            error={state.fieldErrors?.description} />
          <p className="text-muted">
            Reference picture uploads come later. Clear notes help the recipe keep one face.
          </p>
        </>
      )}
    </FormShell>
  );
}

// --------------------------------------------------------------- personas
export type PersonaFormValues = {
  id?: string;
  name: string;
  kind: string;
  lookDescription: string;
};

export function PersonaForm({ values }: { values: PersonaFormValues }) {
  const [fields, setFields] = useState(values);
  return (
    <FormShell action={savePersona} submitLabel={values.id ? "Save persona" : "Add persona"}>
      {(state) => (
        <>
          {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
          <Input label="Persona name" name="name" value={fields.name} maxLength={120} required
            onChange={(e) => setFields({ ...fields, name: e.target.value })}
            error={state.fieldErrors?.name} />
          <Select label="Kind of persona" name="kind" value={fields.kind}
            onChange={(e) => setFields({ ...fields, kind: e.target.value })}
            error={state.fieldErrors?.kind}>
            <option value="ai_character">AI character</option>
            <option value="verified_self">Verified self</option>
          </Select>
          <Textarea label="Look notes" name="lookDescription" value={fields.lookDescription} rows={5}
            maxLength={2000}
            placeholder="Face, hair, style and personality fans should recognise. Keep it safe for public promo rules."
            onChange={(e) => setFields({ ...fields, lookDescription: e.target.value })}
            error={state.fieldErrors?.lookDescription} />
          <p className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
            Saving changes sends the persona back to pending approval. Adult generation stays
            locked until age check, ID check and persona approval all pass.
          </p>
        </>
      )}
    </FormShell>
  );
}

// --------------------------------------------------------------- projects
export type ProjectFormValues = {
  id?: string;
  title: string;
  kind: string;
  status: string;
  aspectRatio: string;
  targetLengthSeconds: string;
  currentStep: string;
};

export function ProjectForm({ values }: { values: ProjectFormValues }) {
  const [fields, setFields] = useState(values);
  const set = (name: keyof ProjectFormValues) => (value: string) =>
    setFields((current) => ({ ...current, [name]: value }));
  return (
    <FormShell action={saveProject} submitLabel={values.id ? "Save project" : "Add project"}>
      {(state) => (
        <>
          {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
          <Input label="Project title" name="title" value={fields.title} maxLength={200} required
            onChange={(e) => set("title")(e.target.value)} error={state.fieldErrors?.title} />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Select label="Kind" name="kind" value={fields.kind}
              onChange={(e) => set("kind")(e.target.value)} error={state.fieldErrors?.kind}>
              <option value="short_video">Short video</option>
              <option value="trailer">Trailer</option>
              <option value="image_post">Image post</option>
              <option value="carousel">Carousel</option>
              <option value="thumbnail">Thumbnail</option>
              <option value="feed_post">Feed post</option>
              <option value="clip">Clip</option>
              <option value="teaser">Teaser</option>
              <option value="paid_set">Paid set</option>
            </Select>
            <Select label="Status" name="status" value={fields.status}
              onChange={(e) => set("status")(e.target.value)} error={state.fieldErrors?.status}>
              <option value="draft">Draft</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </Select>
            <Select label="Video shape" name="aspectRatio" value={fields.aspectRatio}
              onChange={(e) => set("aspectRatio")(e.target.value)}
              error={state.fieldErrors?.aspectRatio}>
              <option value="">Not chosen yet</option>
              <option value="9:16">Tall 9:16 (TikTok / Reels)</option>
              <option value="16:9">Wide 16:9 (YouTube)</option>
              <option value="1:1">Square 1:1</option>
              <option value="4:5">Portrait 4:5</option>
            </Select>
            <Input label="Length in seconds (optional)" name="targetLengthSeconds" type="number"
              min={1} max={600} value={fields.targetLengthSeconds}
              onChange={(e) => set("targetLengthSeconds")(e.target.value)}
              error={state.fieldErrors?.targetLengthSeconds} />
          </div>
          <Input label="Next step" name="currentStep" value={fields.currentStep} maxLength={200}
            placeholder="For example: write the hook"
            onChange={(e) => set("currentStep")(e.target.value)}
            error={state.fieldErrors?.currentStep} />
        </>
      )}
    </FormShell>
  );
}

// ------------------------------------------------------------ story plans
export type StoryLinkOption = { id: string; title: string };

export type StoryPlanFormValues = {
  id?: string;
  title: string;
  destinationUrl: string;
  plannedDays: string;
  startsOn: string;
  bookId: string;
  characterId: string;
  personaId: string;
};

function StoryLinkFields({
  role,
  fields,
  setFields,
  books,
  characters,
  personas,
  state,
}: {
  role: "author" | "creator" | "fanvue";
  fields: StoryPlanFormValues;
  setFields: (values: StoryPlanFormValues) => void;
  books: StoryLinkOption[];
  characters: StoryLinkOption[];
  personas: StoryLinkOption[];
  state: ContentFormState;
}) {
  if (role === "author") {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Select label="Book" name="bookId" value={fields.bookId} required
          onChange={(e) => setFields({ ...fields, bookId: e.target.value })}
          error={state.fieldErrors?.bookId}>
          <option value="">Choose a book</option>
          {books.map((book) => (
            <option key={book.id} value={book.id}>{book.title}</option>
          ))}
        </Select>
        <Select label="Character (optional)" name="characterId" value={fields.characterId}
          onChange={(e) => setFields({ ...fields, characterId: e.target.value })}
          error={state.fieldErrors?.characterId}>
          <option value="">No character yet</option>
          {characters.map((character) => (
            <option key={character.id} value={character.id}>{character.title}</option>
          ))}
        </Select>
      </div>
    );
  }
  if (role === "creator") {
    return (
      <Select label="Character (optional)" name="characterId" value={fields.characterId}
        onChange={(e) => setFields({ ...fields, characterId: e.target.value })}
        error={state.fieldErrors?.characterId}>
        <option value="">No character yet</option>
        {characters.map((character) => (
          <option key={character.id} value={character.id}>{character.title}</option>
        ))}
      </Select>
    );
  }
  return (
    <Select label="Persona" name="personaId" value={fields.personaId} required
      onChange={(e) => setFields({ ...fields, personaId: e.target.value })}
      error={state.fieldErrors?.personaId}>
      <option value="">Choose a persona</option>
      {personas.map((persona) => (
        <option key={persona.id} value={persona.id}>{persona.title}</option>
      ))}
    </Select>
  );
}

function destinationLabel(role: "author" | "creator" | "fanvue"): string {
  if (role === "author") return "Book buy link";
  if (role === "fanvue") return "Fanvue page link";
  return "Link people should visit (optional)";
}

export function StoryPlanCreateForm({
  role,
  values,
  books = [],
  characters = [],
  personas = [],
}: {
  role: "author" | "creator" | "fanvue";
  values: StoryPlanFormValues;
  books?: StoryLinkOption[];
  characters?: StoryLinkOption[];
  personas?: StoryLinkOption[];
}) {
  const [fields, setFields] = useState(values);
  const goalText =
    role === "author"
      ? "Goal: book sales. Each post will get its own tracked link to your book."
      : role === "creator"
        ? "Goal: new followers. One linked series, posted day by day."
        : "Goal: new paid fans. Public promo posts and Fanvue-only posts stay in separate boxes. Nothing adult is made here.";
  return (
    <FormShell action={createStoryPlan} submitLabel="Create story plan">
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          <p className="rounded-control bg-accent-soft px-3 py-2.5 text-accent-soft-text">{goalText}</p>
          <Input label="Story title" name="title" value={fields.title} maxLength={200} required
            placeholder={role === "creator" ? "For example: The Girl Who Hears Lies" : "For example: 14 days to launch day"}
            onChange={(e) => setFields({ ...fields, title: e.target.value })}
            error={state.fieldErrors?.title} />
          <StoryLinkFields role={role} fields={fields} setFields={setFields}
            books={books} characters={characters} personas={personas} state={state} />
          <Input label={destinationLabel(role)} name="destinationUrl" type="url"
            value={fields.destinationUrl} maxLength={500} required={role !== "creator"}
            placeholder="https://example.com/your-page"
            onChange={(e) => setFields({ ...fields, destinationUrl: e.target.value })}
            error={state.fieldErrors?.destinationUrl} />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Select label="How many days?" name="plannedDays" value={fields.plannedDays}
              onChange={(e) => setFields({ ...fields, plannedDays: e.target.value })}
              error={state.fieldErrors?.plannedDays}>
              <option value="7">7 days</option>
              <option value="14">14 days (recommended)</option>
              <option value="30">30 days</option>
            </Select>
            <Input label="Start date" name="startsOn" type="date" value={fields.startsOn} required
              onChange={(e) => setFields({ ...fields, startsOn: e.target.value })}
              error={state.fieldErrors?.startsOn} />
          </div>
          <p className="text-muted">
            ReelWright will create one editable day card for each day. You fill the scene
            words next. Nothing posts until you approve a finished video.
          </p>
        </>
      )}
    </FormShell>
  );
}

export function StoryPlanEditForm({
  role,
  values,
  books = [],
  characters = [],
  personas = [],
}: {
  role: "author" | "creator" | "fanvue";
  values: StoryPlanFormValues;
  books?: StoryLinkOption[];
  characters?: StoryLinkOption[];
  personas?: StoryLinkOption[];
}) {
  const [fields, setFields] = useState(values);
  return (
    <FormShell action={updateStoryPlan} submitLabel="Save story plan">
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={values.id} />
          <Input label="Story title" name="title" value={fields.title} maxLength={200} required
            onChange={(e) => setFields({ ...fields, title: e.target.value })}
            error={state.fieldErrors?.title} />
          <StoryLinkFields role={role} fields={fields} setFields={setFields}
            books={books} characters={characters} personas={personas} state={state} />
          <Input label={destinationLabel(role)} name="destinationUrl" type="url"
            value={fields.destinationUrl} maxLength={500} required={role !== "creator"}
            onChange={(e) => setFields({ ...fields, destinationUrl: e.target.value })}
            error={state.fieldErrors?.destinationUrl} />
          <Input label="Start date" name="startsOn" type="date" value={fields.startsOn} required
            onChange={(e) => setFields({ ...fields, startsOn: e.target.value })}
            error={state.fieldErrors?.startsOn} />
          <p className="text-muted">
            The number of days stays as created, so day cards are never lost by mistake.
          </p>
        </>
      )}
    </FormShell>
  );
}

export type StoryDayFormValues = {
  id: string;
  storyPlanId: string;
  title: string;
  scenePrompt: string;
  voiceoverLine: string;
  hook: string;
  caption: string;
  hashtags: string;
};

export function StoryDayForm({
  role,
  values,
}: {
  role: "author" | "creator" | "fanvue";
  values: StoryDayFormValues;
}) {
  const [fields, setFields] = useState(values);
  const set = (name: keyof StoryDayFormValues) => (value: string) =>
    setFields((current) => ({ ...current, [name]: value }));
  return (
    <FormShell action={saveStoryDay} submitLabel="Save day">
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={values.id} />
          <input type="hidden" name="storyPlanId" value={values.storyPlanId} />
          <Input label="Day title" name="title" value={fields.title} maxLength={200}
            onChange={(e) => set("title")(e.target.value)} error={state.fieldErrors?.title} />
          <Textarea label="Scene words" name="scenePrompt" value={fields.scenePrompt} rows={4}
            maxLength={4000}
            placeholder="Who is in the scene? Where are they? What happens? How should it feel?"
            onChange={(e) => set("scenePrompt")(e.target.value)}
            error={state.fieldErrors?.scenePrompt} />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input label="Hook (first line)" name="hook" value={fields.hook} maxLength={300}
              placeholder="The line that makes people stop and watch"
              onChange={(e) => set("hook")(e.target.value)} error={state.fieldErrors?.hook} />
            <Input label="Voice words" name="voiceoverLine" value={fields.voiceoverLine}
              maxLength={1000} placeholder="Words spoken in the video"
              onChange={(e) => set("voiceoverLine")(e.target.value)}
              error={state.fieldErrors?.voiceoverLine} />
          </div>
          <Textarea label="Caption" name="caption" value={fields.caption} rows={3} maxLength={2000}
            placeholder="Text under the post"
            onChange={(e) => set("caption")(e.target.value)} error={state.fieldErrors?.caption} />
          <Input label="Hashtags" name="hashtags" value={fields.hashtags} maxLength={500}
            placeholder="#booktok #fantasy"
            onChange={(e) => set("hashtags")(e.target.value)} />
        </>
      )}
    </FormShell>
  );
}
