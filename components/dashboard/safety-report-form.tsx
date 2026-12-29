"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createSafetyReport,
  type SafetyReportState,
} from "@/lib/safety/actions";
import {
  REPORT_CATEGORIES,
  REPORT_DETAILS_MAX,
  type ReportCategory,
} from "@/lib/safety/validation";

const initialState: SafetyReportState = {};

export type SafetyReportContext = {
  storyPlanId?: string | null;
  scheduledPostId?: string | null;
  jobId?: string | null;
  personaId?: string | null;
  voiceId?: string | null;
};

/**
 * "Report a safety problem" form. Used on Settings, and ready to drop
 * onto a story/persona/post page with that item as context. The server
 * checks the context is the reporter's own work.
 */
export function SafetyReportForm({
  role,
  context = {},
  defaultCategory = "other",
}: {
  role: "author" | "creator" | "fanvue";
  context?: SafetyReportContext;
  defaultCategory?: ReportCategory;
}) {
  const [state, formAction, pending] = useActionState(
    createSafetyReport,
    initialState,
  );
  const [category, setCategory] = useState<ReportCategory>(defaultCategory);
  const [details, setDetails] = useState("");

  // Send the form ourselves so controlled choices are not cleared when
  // the server sends back an error (same pattern as onboarding).
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      noValidate
    >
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
      <input type="hidden" name="role" value={role} />
      {context.storyPlanId ? (
        <input type="hidden" name="storyPlanId" value={context.storyPlanId} />
      ) : null}
      {context.scheduledPostId ? (
        <input type="hidden" name="scheduledPostId" value={context.scheduledPostId} />
      ) : null}
      {context.jobId ? <input type="hidden" name="jobId" value={context.jobId} /> : null}
      {context.personaId ? (
        <input type="hidden" name="personaId" value={context.personaId} />
      ) : null}
      {context.voiceId ? (
        <input type="hidden" name="voiceId" value={context.voiceId} />
      ) : null}
      <Select
        label="What kind of problem is this?"
        name="category"
        value={category}
        onChange={(event) => setCategory(event.target.value as ReportCategory)}
        error={state.fieldErrors?.category}
      >
        {REPORT_CATEGORIES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.label}
          </option>
        ))}
      </Select>
      <Textarea
        label="What is wrong?"
        name="details"
        value={details}
        rows={5}
        maxLength={REPORT_DETAILS_MAX}
        required
        placeholder="Tell the owner what you saw, where, and why it worries you. Do not paste passwords or keys."
        onChange={(event) => setDetails(event.target.value)}
        error={state.fieldErrors?.details}
      />
      <p className="text-muted">
        The owner reads every report in the safety queue. Reporting does not
        change your account.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        Send report to the owner
      </Button>
    </form>
  );
}
