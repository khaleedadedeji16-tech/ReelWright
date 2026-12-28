"use client";

import { useId, useState } from "react";
import { Field, controlStyles } from "@/components/ui/field";
import { cn } from "@/lib/cn";

function strengthOf(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ["Too short", "Weak", "Okay", "Good", "Strong", "Excellent"];
  return { score, label: labels[score] };
}

/**
 * Password input with a show/hide button and, for new passwords, plain
 * strength guidance. The value is only ever sent to the existing auth
 * server actions; nothing is stored or logged here.
 */
export function PasswordField({
  label,
  name,
  autoComplete,
  error,
  required = true,
  minLength,
  showStrength = false,
}: {
  label: string;
  name: string;
  autoComplete: string;
  error?: string;
  required?: boolean;
  minLength?: number;
  showStrength?: boolean;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");
  const strength = strengthOf(value);

  return (
    <Field label={label} htmlFor={id} error={error} errorId={errorId}>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error ? errorId : null, showStrength ? hintId : null]
            .filter(Boolean)
            .join(" ") || undefined}
          className={cn(controlStyles, "h-11 pr-20")}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute top-1/2 right-1 inline-flex min-h-11 -translate-y-1/2 items-center rounded-control px-3 font-medium text-accent-soft-text hover:bg-accent-soft"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {showStrength ? (
        <div id={hintId} className="mt-1">
          <div
            aria-hidden="true"
            className="flex gap-1.5"
          >
            {[0, 1, 2, 3, 4].map((index) => (
              <span
                key={index}
                className={cn(
                  "h-1.5 flex-1 rounded-pill transition-colors",
                  index < strength.score ? "bg-accent" : "bg-border",
                )}
              />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted" aria-live="polite">
            {value
              ? `Password strength: ${strength.label}. `
              : "Use at least 8 characters. "}
            Longer is stronger — a short sentence works well.
          </p>
        </div>
      ) : null}
    </Field>
  );
}
