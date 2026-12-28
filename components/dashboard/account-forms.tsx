"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  requestAccountDeletion,
  updateAccountSettings,
  type AccountFormState,
} from "@/lib/account/actions";
import {
  DELETE_REASON_MAX,
  DISPLAY_NAME_MAX,
  type AccountRole,
} from "@/lib/account/validation";

const initialState: AccountFormState = {};

function useAccountForm(
  action: (
    previous: AccountFormState,
    formData: FormData,
  ) => Promise<AccountFormState>,
) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function FormMessages({ state }: { state: AccountFormState }) {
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

export function AccountSettingsForm({
  role,
  displayName,
  timeZone,
  timeZones,
}: {
  role: AccountRole;
  displayName: string;
  timeZone: string;
  timeZones: string[];
}) {
  const { state, formAction, pending, handleSubmit } =
    useAccountForm(updateAccountSettings);
  const [name, setName] = useState(displayName);
  const [zone, setZone] = useState(timeZone);
  const zones = timeZones.includes(timeZone) ? timeZones : [timeZone, ...timeZones];
  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      noValidate
    >
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <Input
        label="Display name"
        name="displayName"
        value={name}
        maxLength={DISPLAY_NAME_MAX}
        required
        autoComplete="name"
        onChange={(event) => setName(event.target.value)}
        error={state.fieldErrors?.displayName}
      />
      <Select
        label="Time zone"
        name="timeZone"
        value={zone}
        onChange={(event) => setZone(event.target.value)}
        error={state.fieldErrors?.timeZone}
      >
        {zones.map((item) => (
          <option key={item} value={item}>
            {item.replaceAll("_", " ")}
          </option>
        ))}
      </Select>
      <p className="text-muted">
        Your time zone is used for planned post times and dates.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        Save settings
      </Button>
    </form>
  );
}

export function DeleteAccountRequestForm({
  role,
  alreadyRequested,
}: {
  role: AccountRole;
  alreadyRequested: boolean;
}) {
  const { state, formAction, pending, handleSubmit } =
    useAccountForm(requestAccountDeletion);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("");
  if (alreadyRequested && !state.saved) {
    return (
      <p className="text-muted">
        Your delete request is already with the owner. Nothing has been
        deleted yet. You can follow it on the Help page, and the owner will
        reply there before anything is removed.
      </p>
    );
  }
  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      noValidate
    >
      <FormMessages state={state} />
      <input type="hidden" name="role" value={role} />
      <p className="text-muted">
        This sends a request to the owner. It does not delete anything
        straight away. The owner will reply on the Help page first, so you
        can change your mind.
      </p>
      <Textarea
        label="Reason (optional)"
        name="reason"
        value={reason}
        rows={3}
        maxLength={DELETE_REASON_MAX}
        placeholder="You do not have to say why."
        onChange={(event) => setReason(event.target.value)}
        error={state.fieldErrors?.reason}
      />
      <Checkbox
        label="I understand this asks the owner to delete my account, and nothing is deleted until they reply."
        name="confirmDelete"
        checked={confirmed}
        onChange={(event) => setConfirmed(event.target.checked)}
        error={state.fieldErrors?.confirmDelete}
      />
      <Button type="submit" variant="secondary" loading={pending} className="self-start">
        Ask the owner to delete my account
      </Button>
    </form>
  );
}
