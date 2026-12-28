"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addHelpInternalNote,
  addHelpReply,
  cancelAdminJob,
  retryAdminJob,
  saveSafetyDecision,
  updateHelpTicket,
  updateIdeaStatus,
  type AdminActionState,
} from "@/lib/admin/control-actions";
import {
  HELP_PRIORITIES,
  HELP_TICKET_STATUSES,
  IDEA_STATUSES,
  SAFETY_DECISIONS,
  SAFETY_REPORT_STATUSES,
  humanizeCode,
} from "@/lib/admin/control-validation";

const initialState: AdminActionState = {};

type Action = (
  previous: AdminActionState,
  formData: FormData,
) => Promise<AdminActionState>;

// Controlled forms submit through onSubmit (see CLAUDE.md): otherwise the
// browser clears the choices when the server returns an error.
function useAdminForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function Messages({ state }: { state: AdminActionState }) {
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

// ----------------------------------------------------------------- jobs

export function JobRetryForm({
  jobId,
  attemptCount,
  maxAttempts,
}: {
  jobId: string;
  attemptCount: number;
  maxAttempts: number;
}) {
  const exhausted = attemptCount >= maxAttempts;
  const [resetAttempts, setResetAttempts] = useState(exhausted);
  const { state, formAction, pending, handleSubmit } = useAdminForm(retryAdminJob);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-2" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={jobId} />
      <Checkbox
        label={
          exhausted
            ? "Reset attempts to 0 (this job used all its attempts)"
            : "Reset attempts to 0"
        }
        name="resetAttempts"
        checked={resetAttempts}
        onChange={(event) => setResetAttempts(event.target.checked)}
      />
      <Button type="submit" size="sm" loading={pending} className="self-start">
        Retry job
      </Button>
    </form>
  );
}

export function JobCancelForm({ jobId }: { jobId: string }) {
  const [confirming, setConfirming] = useState(false);
  const { state, formAction, pending, handleSubmit } = useAdminForm(cancelAdminJob);
  if (!confirming && !state.error && !state.saved) {
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => setConfirming(true)}
      >
        Cancel job
      </Button>
    );
  }
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-2" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={jobId} />
      {confirming ? (
        <>
          <p className="text-muted">
            Cancel this job? The story day goes back to draft so the user can try again.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Yes, cancel it
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setConfirming(false)}
            >
              Keep job
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}

// --------------------------------------------------------------- safety

export function SafetyDecisionForm({
  reportId,
  status,
  decision,
  decisionNote,
}: {
  reportId: string;
  status: string;
  decision: string | null;
  decisionNote: string | null;
}) {
  const [fields, setFields] = useState({
    status,
    decision: decision ?? "",
    decisionNote: decisionNote ?? "",
  });
  const { state, formAction, pending, handleSubmit } = useAdminForm(saveSafetyDecision);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={reportId} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Report status"
          name="status"
          value={fields.status}
          onChange={(event) => setFields((f) => ({ ...f, status: event.target.value }))}
          error={state.fieldErrors?.status}
        >
          {SAFETY_REPORT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {humanizeCode(value)}
            </option>
          ))}
        </Select>
        <Select
          label="Decision"
          name="decision"
          value={fields.decision}
          onChange={(event) => setFields((f) => ({ ...f, decision: event.target.value }))}
          error={state.fieldErrors?.decision}
        >
          <option value="">No decision yet</option>
          {SAFETY_DECISIONS.map((value) => (
            <option key={value} value={value}>
              {humanizeCode(value)}
            </option>
          ))}
        </Select>
      </div>
      <Textarea
        label="Decision note"
        name="decisionNote"
        value={fields.decisionNote}
        rows={3}
        maxLength={2000}
        placeholder="Why was this decided? Plain words, for the record."
        onChange={(event) => setFields((f) => ({ ...f, decisionNote: event.target.value }))}
        error={state.fieldErrors?.decisionNote}
      />
      <Button type="submit" loading={pending} className="self-start">
        Save decision
      </Button>
    </form>
  );
}

// ----------------------------------------------------------------- help

export function HelpReplyForm({ ticketId }: { ticketId: string }) {
  const [body, setBody] = useState("");
  const { state, formAction, pending, handleSubmit } = useAdminForm(addHelpReply);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={ticketId} />
      <Textarea
        label="Reply to the user"
        name="body"
        value={body}
        rows={5}
        maxLength={5000}
        required
        placeholder="Write in plain words. The user will see this in their Help section."
        onChange={(event) => setBody(event.target.value)}
        error={state.fieldErrors?.body}
      />
      <Button type="submit" loading={pending} className="self-start">
        Send reply
      </Button>
    </form>
  );
}

export function HelpInternalNoteForm({ ticketId }: { ticketId: string }) {
  const [body, setBody] = useState("");
  const { state, formAction, pending, handleSubmit } = useAdminForm(addHelpInternalNote);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={ticketId} />
      <Textarea
        label="Internal note (only admins see this)"
        name="body"
        value={body}
        rows={3}
        maxLength={5000}
        required
        placeholder="For example: checked their RunPod endpoint, it was deleted."
        onChange={(event) => setBody(event.target.value)}
        error={state.fieldErrors?.body}
      />
      <Button type="submit" variant="secondary" loading={pending} className="self-start">
        Save internal note
      </Button>
    </form>
  );
}

export function HelpTicketUpdateForm({
  ticketId,
  status,
  priority,
}: {
  ticketId: string;
  status: string;
  priority: string;
}) {
  const [fields, setFields] = useState({ status, priority });
  const { state, formAction, pending, handleSubmit } = useAdminForm(updateHelpTicket);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={ticketId} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Ticket status"
          name="status"
          value={fields.status}
          onChange={(event) => setFields((f) => ({ ...f, status: event.target.value }))}
          error={state.fieldErrors?.status}
        >
          {HELP_TICKET_STATUSES.map((value) => (
            <option key={value} value={value}>
              {humanizeCode(value)}
            </option>
          ))}
        </Select>
        <Select
          label="Priority"
          name="priority"
          value={fields.priority}
          onChange={(event) => setFields((f) => ({ ...f, priority: event.target.value }))}
          error={state.fieldErrors?.priority}
        >
          {HELP_PRIORITIES.map((value) => (
            <option key={value} value={value}>
              {humanizeCode(value)}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit" loading={pending} className="self-start">
        Save ticket
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- ideas

export function IdeaStatusForm({
  ideaId,
  status,
}: {
  ideaId: string;
  status: string;
}) {
  const [value, setValue] = useState(status);
  const { state, formAction, pending, handleSubmit } = useAdminForm(updateIdeaStatus);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={ideaId} />
      <Select
        label="Idea status"
        name="status"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={state.fieldErrors?.status}
      >
        {IDEA_STATUSES.map((option) => (
          <option key={option} value={option}>
            {humanizeCode(option)}
          </option>
        ))}
      </Select>
      <Button type="submit" size="sm" loading={pending} className="self-start">
        Save status
      </Button>
    </form>
  );
}
