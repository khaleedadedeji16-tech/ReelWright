// Safe auth diagnostics for server logs (for example Vercel runtime logs).
// User-facing messages stay anti-enumeration; this helper only records the
// operation plus Supabase's code/status/message. It deliberately never
// receives or logs email addresses, passwords, codes, or tokens, and it
// redacts anything that looks like one if a provider message contains it.

export type AuthOperation =
  | "login"
  | "signup"
  | "password_reset_request"
  | "password_update"
  | "password_update_sign_out_others"
  | "logout"
  | "google_oauth"
  | "auth_callback_code"
  | "auth_callback_otp"
  | "get_user";

export type AuthErrorLog = {
  operation: AuthOperation;
  code?: string;
  status?: number;
  name?: string;
  message: string;
};

function redactSensitiveText(value: string): string {
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email redacted]")
    .replace(/https?:\/\/[^\s]+/gi, "[url redacted]")
    .replace(/\b(?:sb_secret_|sb_publishable_|eyJ)[A-Za-z0-9._-]{8,}\b/g, "[token redacted]")
    .replace(/\b[A-Za-z0-9_-]{48,}\b/g, "[token redacted]")
    .slice(0, 500);
}

export function formatAuthErrorLog(
  operation: AuthOperation,
  error: unknown,
): AuthErrorLog {
  if (!error || typeof error !== "object") {
    return { operation, message: redactSensitiveText(String(error || "Unknown auth error")) };
  }
  const record = error as Record<string, unknown>;
  const code = typeof record.code === "string" ? record.code.slice(0, 100) : undefined;
  const status = typeof record.status === "number" ? record.status : undefined;
  const name = typeof record.name === "string" ? record.name.slice(0, 100) : undefined;
  const message =
    typeof record.message === "string" && record.message.trim()
      ? redactSensitiveText(record.message.trim())
      : "Unknown auth error";
  return {
    operation,
    ...(code ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(name ? { name } : {}),
    message,
  };
}

export function logAuthError(operation: AuthOperation, error: unknown): void {
  console.error("[auth] operation failed", formatAuthErrorLog(operation, error));
}
