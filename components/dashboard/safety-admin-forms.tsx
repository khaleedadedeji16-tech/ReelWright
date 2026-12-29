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
import {
  setAccountStatus,
  setIdCheckStatus,
  setPersonaApproval,
  setVoiceBlocked,
  type SafetyAdminState,
} from "@/lib/safety/admin-actions";
import {
  ACCOUNT_REASON_MAX,
  ID_CHECK_STATUSES,
  idCheckLabel,
  type AccountAdminAction,
  type IdCheckStatus,
} from "@/lib/safety/validation";

const initialState: SafetyAdminState = {};

type Action = (
  previous: SafetyAdminState,
  formData: FormData,
) => Promise<SafetyAdminState>;

function useSafetyForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function FormMessages({ state }: { state: SafetyAdminState }) {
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

function Shell({
  action,
  submitLabel,
  children,
}: {
  action: Action;
  submitLabel: string;
  children: (state: SafetyAdminState) => ReactNode;
}) {
  const { state, formAction, pending, handleSubmit } = useSafetyForm(action);
  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      className="flex flex-col gap-4"
      noValidate
    >
      <FormMessages state={state} />
      {children(state)}
      <Button type="submit" loading={pending} size="sm" className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}

export function PersonaApprovalForm({
  personaId,
  approvalStatus,
}: {
  personaId: string;
  approvalStatus: string;
}) {
  const [decision, setDecision] = useState<"approved" | "rejected">(
    approvalStatus === "approved" ? "rejected" : "approved",
  );
  return (
    <Shell action={setPersonaApproval} submitLabel="Save persona decision">
      {() => (
        <>
          <input type="hidden" name="id" value={personaId} />
          <Select
            label="Persona decision"
            name="decision"
            value={decision}
            onChange={(event) =>
              setDecision(event.target.value as "approved" | "rejected")
            }
          >
            <option value="approved">Approve persona</option>
            <option value="rejected">Do not approve persona</option>
          </Select>
        </>
      )}
    </Shell>
  );
}

export function IdCheckStatusForm({
  userId,
  idCheckStatus,
}: {
  userId: string;
  idCheckStatus: IdCheckStatus;
}) {
  const [status, setStatus] = useState<IdCheckStatus>(idCheckStatus);
  return (
    <Shell action={setIdCheckStatus} submitLabel="Save age-check status">
      {() => (
        <>
          <input type="hidden" name="userId" value={userId} />
          <Select
            label="Age-check status (status only, never documents)"
            name="status"
            value={status}
            onChange={(event) => setStatus(event.target.value as IdCheckStatus)}
          >
            {ID_CHECK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {idCheckLabel(value)}
              </option>
            ))}
          </Select>
        </>
      )}
    </Shell>
  );
}

const ACCOUNT_ACTION_LABELS: Record<AccountAdminAction, string> = {
  warn: "Warn account",
  block: "Block account",
  close: "Close account",
  reactivate: "Reactivate account",
};

export function AccountStatusForm({
  userId,
  isAdmin,
}: {
  userId: string;
  isAdmin: boolean;
}) {
  const [action, setAction] = useState<AccountAdminAction>("warn");
  const [reason, setReason] = useState("");
  if (isAdmin) {
    return (
      <p className="text-muted">
        Admin account. It cannot be warned, blocked or closed here, so the
        admin room can never be locked out.
      </p>
    );
  }
  return (
    <Shell action={setAccountStatus} submitLabel="Save account action">
      {(state) => (
        <>
          <input type="hidden" name="userId" value={userId} />
          <Select
            label="Account action"
            name="action"
            value={action}
            onChange={(event) =>
              setAction(event.target.value as AccountAdminAction)
            }
          >
            {(Object.keys(ACCOUNT_ACTION_LABELS) as AccountAdminAction[]).map(
              (value) => (
                <option key={value} value={value}>
                  {ACCOUNT_ACTION_LABELS[value]}
                </option>
              ),
            )}
          </Select>
          <Input
            label="Plain reason (needed to block or close; the user sees it)"
            name="reason"
            value={reason}
            maxLength={ACCOUNT_REASON_MAX}
            placeholder="For example: Repeated spam posts after a warning"
            onChange={(event) => setReason(event.target.value)}
            error={state.fieldErrors?.reason}
          />
        </>
      )}
    </Shell>
  );
}


export function VoiceBlockForm({
  voiceId,
  blocked,
}: {
  voiceId: string;
  blocked: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <Shell
      action={setVoiceBlocked}
      submitLabel={blocked ? "Unblock voice" : "Block voice"}
    >
      {(state) => (
        <>
          <input type="hidden" name="voiceId" value={voiceId} />
          <input
            type="hidden"
            name="voiceAction"
            value={blocked ? "unblock" : "block"}
          />
          {blocked ? (
            <p className="text-sm text-text-secondary">
              Unblocking returns this voice to “waiting for sample”. It still
              cannot make audio until private sample storage and the voice
              workflow are connected.
            </p>
          ) : (
            <Input
              label="Reason for blocking (the user will see this)"
              name="reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                required
                placeholder="Example: reported as another person's voice without permission"
              error={state.fieldErrors?.reason}
            />
          )}
        </>
      )}
    </Shell>
  );
}
