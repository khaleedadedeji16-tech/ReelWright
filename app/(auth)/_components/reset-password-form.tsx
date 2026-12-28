"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { updatePassword, type AuthFormState } from "@/lib/auth/actions";
import { FormMessage } from "./form-message";
import { PasswordField } from "./password-field";

const initialState: AuthFormState = {};

export function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState(updatePassword, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error ? <FormMessage>{state.error}</FormMessage> : null}
      <PasswordField
        label="New password (at least 8 characters)"
        name="password"
        autoComplete="new-password"
        minLength={8}
        error={state.fieldErrors?.password}
        showStrength
      />
      <PasswordField
        label="Repeat new password"
        name="confirmPassword"
        autoComplete="new-password"
        error={state.fieldErrors?.confirmPassword}
      />
      <Button type="submit" loading={pending} className="w-full">
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
