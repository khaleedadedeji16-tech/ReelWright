import "server-only";

import type { BillingEnvFlags } from "./validation";

// Billing environment, read as booleans only. Secret values are never
// returned to pages, forms or logs.
//
// Env vars (add to .env.example when integrating; see the step report):
// - REELWRIGHT_BILLING_PROVIDER        name of the chosen provider, later
// - REELWRIGHT_BILLING_API_KEY         SECRET, server only, later
// - REELWRIGHT_BILLING_WEBHOOK_SECRET  SECRET, server only; the webhook
//                                      route refuses everything without it
export function billingEnvFlags(): BillingEnvFlags {
  return {
    providerNamed: Boolean(process.env.REELWRIGHT_BILLING_PROVIDER?.trim()),
    apiKeySet: Boolean(process.env.REELWRIGHT_BILLING_API_KEY?.trim()),
    webhookSecretSet: Boolean(process.env.REELWRIGHT_BILLING_WEBHOOK_SECRET?.trim()),
  };
}
