"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createHelpTicket,
  createIdea,
  deleteOwnIdea,
  replyHelpTicket,
  setOwnTicketStatus,
  toggleIdeaVote,
  type SupportFormState,
} from "@/lib/support/actions";
import type { SupportRole, UserTicketKind } from "@/lib/support/validation";

const initialState: SupportFormState = {};

type Action = (
  previous: SupportFormState,
  formData: FormData,
) => Promise<SupportFormState>;

function useSupportForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  // Send the form ourselves so controlled choices are not cleared when
  // the server sends back an error (same pattern as onboarding/content).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function FormMessages({ state }: { state: SupportFormState }) {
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
  children: (state: SupportFormState) => ReactNode;
  submitLabel: string;
}) {
  const { state, formAction, pending, handleSubmit } = useSupportForm(action);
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

// ------------------------------------------------------------ help tickets

export type HelpTicketContext = {
  pagePath?: string | null;
  jobId?: string | null;
  storyPlanId?: string | null;
  scheduledPostId?: string | null;
  powerSource?: string | null;
  powerReady?: boolean | null;
};

export function HelpTicketForm({
  role,
  initialKind = "help",
  context = {},
}: {
  role: SupportRole;
  initialKind?: UserTicketKind;
  context?: HelpTicketContext;
}) {
  const [kind, setKind] = useState<UserTicketKind>(initialKind);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  return (
    <FormShell action={createHelpTicket} submitLabel="Send to the owner">
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          {context.pagePath ? (
            <input type="hidden" name="pagePath" value={context.pagePath} />
          ) : null}
          {context.jobId ? <input type="hidden" name="jobId" value={context.jobId} /> : null}
          {context.storyPlanId ? (
            <input type="hidden" name="storyPlanId" value={context.storyPlanId} />
          ) : null}
          {context.scheduledPostId ? (
            <input type="hidden" name="scheduledPostId" value={context.scheduledPostId} />
          ) : null}
          {context.powerSource ? (
            <input type="hidden" name="powerSource" value={context.powerSource} />
          ) : null}
          {context.powerReady !== null && context.powerReady !== undefined ? (
            <input type="hidden" name="powerReady" value={String(context.powerReady)} />
          ) : null}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-heading text-base font-semibold">
              What kind of message is this?
            </legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ChoiceCard
                name="kind"
                value="help"
                title="I need help"
                description="Something is not working, or you are stuck."
                checked={kind === "help"}
                onChange={() => setKind("help")}
              />
              <ChoiceCard
                name="kind"
                value="money"
                title="Money problem"
                description="A payment, plan or charge looks wrong."
                checked={kind === "money"}
                onChange={() => setKind("money")}
              />
            </div>
            {state.fieldErrors?.kind ? (
              <p role="alert" className="text-danger-text">
                {state.fieldErrors.kind}
              </p>
            ) : null}
          </fieldset>
          <Input
            label="Subject"
            name="subject"
            value={subject}
            maxLength={200}
            required
            placeholder="One short line, for example: My video job is stuck"
            onChange={(event) => setSubject(event.target.value)}
            error={state.fieldErrors?.subject}
          />
          <Textarea
            label="Your message"
            name="body"
            value={body}
            rows={6}
            maxLength={10000}
            required
            placeholder="What did you press? What did you expect? What happened instead? Paste the exact error words if you saw any."
            onChange={(event) => setBody(event.target.value)}
            error={state.fieldErrors?.body}
          />
          {context.pagePath ? (
            <p className="text-muted">
              We will include the page you came from ({context.pagePath}) so the owner can
              find the problem faster.
            </p>
          ) : null}
          <p className="text-muted">
            Never paste API keys, passwords or card numbers. The owner never needs them to
            help you.
          </p>
        </>
      )}
    </FormShell>
  );
}

export function TicketReplyForm({ role, ticketId }: { role: SupportRole; ticketId: string }) {
  const { state, formAction, pending, handleSubmit } = useSupportForm(replyHelpTicket);
  const [body, setBody] = useState("");
  const [clearedFor, setClearedFor] = useState<SupportFormState | null>(null);
  // Clear the box once the server confirms the reply was sent.
  if (state.saved && clearedFor !== state) {
    setClearedFor(state);
    setBody("");
  }
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="id" value={ticketId} />
      <Textarea
        label="Reply to the owner"
        name="body"
        value={body}
        rows={4}
        maxLength={10000}
        required
        placeholder="Add anything that helps: what you tried, and the exact error words."
        onChange={(event) => setBody(event.target.value)}
        error={state.fieldErrors?.body}
      />
      <Button type="submit" loading={pending} className="self-start">
        Send reply
      </Button>
    </form>
  );
}

export function TicketStatusForms({
  role,
  ticketId,
  status,
}: {
  role: SupportRole;
  ticketId: string;
  status: string;
}) {
  const choices: Array<{ status: string; label: string; confirm?: string }> =
    status === "resolved" || status === "closed"
      ? [{ status: "open", label: "Reopen this ticket" }]
      : [
          { status: "resolved", label: "Mark as sorted" },
          {
            status: "closed",
            label: "Close ticket",
            confirm: "Close this ticket? You can reopen it later by replying.",
          },
        ];
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <form
          key={choice.status}
          action={setOwnTicketStatus}
          onSubmit={(event) => {
            if (choice.confirm && !window.confirm(choice.confirm)) event.preventDefault();
          }}
        >
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={ticketId} />
          <input type="hidden" name="status" value={choice.status} />
          <Button type="submit" variant="secondary" size="sm">
            {choice.label}
          </Button>
        </form>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------- ideas

export function IdeaForm({ role }: { role: SupportRole }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("role");
  return (
    <FormShell action={createIdea} submitLabel="Share my idea">
      {(state) => (
        <>
          <input type="hidden" name="role" value={role} />
          <Input
            label="Idea title"
            name="title"
            value={title}
            maxLength={200}
            required
            placeholder="One short line, for example: Let me reuse a caption"
            onChange={(event) => setTitle(event.target.value)}
            error={state.fieldErrors?.title}
          />
          <Textarea
            label="Tell us more"
            name="body"
            value={body}
            rows={4}
            maxLength={10000}
            required
            placeholder="What would it do? How would it help you? When would you use it?"
            onChange={(event) => setBody(event.target.value)}
            error={state.fieldErrors?.body}
          />
          <Select
            label="Who is this idea for?"
            name="audience"
            value={audience}
            onChange={(event) => setAudience(event.target.value)}
          >
            <option value="role">People like me</option>
            <option value="all">Everyone on ReelWright</option>
          </Select>
          <p className="text-muted">
            Ideas are visible to other signed-in users so they can vote. Please do not put
            private details, keys or passwords in an idea.
          </p>
        </>
      )}
    </FormShell>
  );
}

export function IdeaVoteForm({
  role,
  ideaId,
  myVote,
  voteCount,
}: {
  role: SupportRole;
  ideaId: string;
  myVote: boolean;
  voteCount: number;
}) {
  return (
    <form action={toggleIdeaVote}>
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="ideaId" value={ideaId} />
      <Button
        type="submit"
        variant={myVote ? "primary" : "secondary"}
        size="sm"
        aria-pressed={myVote}
        aria-label={myVote ? "Remove your vote from this idea" : "Vote for this idea"}
      >
        {myVote ? "You voted" : "Vote"} · {voteCount}
      </Button>
    </form>
  );
}

export function DeleteIdeaForm({
  role,
  ideaId,
  title,
}: {
  role: SupportRole;
  ideaId: string;
  title: string;
}) {
  return (
    <form
      action={deleteOwnIdea}
      onSubmit={(event) => {
        if (!window.confirm(`Delete your idea “${title}”? Its votes go too.`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="id" value={ideaId} />
      <Button type="submit" variant="ghost" size="sm">
        Delete my idea
      </Button>
    </form>
  );
}
