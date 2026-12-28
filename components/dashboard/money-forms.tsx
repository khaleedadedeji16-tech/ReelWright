"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { startCheckout, type MoneyActionState } from "@/lib/money/actions";
import type { MoneyRole } from "@/lib/money/validation";

const initialState: MoneyActionState = {};

/**
 * Checkout button for one plan. Paid plans are not open yet, so the
 * button is disabled and says why; the form still points at the honest
 * server action, which refuses to fake a checkout even if called.
 * No card fields exist anywhere in ReelWright.
 */
export function CheckoutForm({
  role,
  planId,
  planName,
  message,
}: {
  role: MoneyRole;
  planId: string;
  planName: string;
  /** Plain setup-needed / provider-not-connected words from the server. */
  message: string;
}) {
  const [state, formAction, pending] = useActionState(startCheckout, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-2" noValidate>
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="planId" value={planId} />
      <Button type="submit" disabled loading={pending} aria-label={`Choose ${planName} (not open yet)`}>
        Choose {planName}
      </Button>
      <p className="text-sm text-muted">{message}</p>
      {state.error ? (
        <p role="alert" className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
