"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signUp, type AuthFormState } from "@/lib/auth/actions";
import { FormMessage } from "./form-message";
import { PasswordField } from "./password-field";

const initialState: AuthFormState = {};

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signUp, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error ? <FormMessage>{state.error}</FormMessage> : null}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state.email}
        error={state.fieldErrors?.email}
        required
      />
      <PasswordField
        label="Password (at least 8 characters)"
        name="password"
        autoComplete="new-password"
        minLength={8}
        error={state.fieldErrors?.password}
        showStrength
      />
      <Button type="submit" loading={pending} className="w-full">
        {pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-sm text-muted">
        Next you will pick who you are: author, creator, or Fanvue creator.
      </p>
    </form>
  );
}
