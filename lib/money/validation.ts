// Pure money helpers: plan view models, free-plan limits, price words,
// plan-form validation and checkout readiness.
//
// No server, database or Node imports, so Node's test runner can import
// this file directly and client forms can use it too. The string unions
// mirror the database enums in lib/database.types.ts (billing_interval,
// subscription_status, payment_status, refund_status); keep them in step
// if a migration changes an enum.
//
// Money honesty rules for this step:
// - No payment provider is connected yet. Checkout is never faked: the
//   readiness helper below can only say "setup needed" or "provider not
//   connected", never "ready to take money".
// - Card details are never collected, shown or stored by ReelWright.
//   When a provider is chosen, its hosted checkout page will take cards.

export type MoneyRole = "author" | "creator" | "fanvue";

export function isMoneyRole(value: unknown): value is MoneyRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export type BillingInterval = "month" | "year";
export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled"
  | "expired"
  | "incomplete";
export type PaymentStatus =
  | "pending"
  | "succeeded"
  | "failed"
  | "refunded"
  | "partially_refunded"
  | "cancelled";
export type RefundStatus = "pending" | "succeeded" | "failed" | "cancelled";

/** The three things a plan can limit. `null` means "no limit". */
export type PlanLimits = {
  /** Open story plans (draft, active or paused; finished ones do not count). */
  storyPlans: number | null;
  /** "Ask Reel" helper questions per UTC day. */
  aiHelperDaily: number | null;
  /** Connected social accounts (revoked ones do not count). */
  connectedAccounts: number | null;
};

export type LimitKey = keyof PlanLimits;

export const LIMIT_LABELS: Record<LimitKey, string> = {
  storyPlans: "Open story plans",
  aiHelperDaily: "Ask Reel questions per day",
  connectedAccounts: "Connected accounts",
};

/**
 * What everyone gets with no paid plan. Chosen so existing users are not
 * suddenly blocked: 3 open story plans, 20 helper questions a day (the
 * same default as REELWRIGHT_AI_HELPER_DAILY_LIMIT) and 3 connected
 * accounts. These are product decisions the owner can change later;
 * paid plans override them through subscription_plans limit columns.
 */
export const FREE_PLAN_LIMITS: PlanLimits = {
  storyPlans: 3,
  aiHelperDaily: 20,
  connectedAccounts: 3,
};

export const FREE_PLAN_NAME = "Free";

/**
 * The owner's chosen plan catalog (2026-12-29). Migration
 * 0012_seed_subscription_plans.sql seeds exactly these rows into
 * subscription_plans; keep the two in step. Prices never include GPU
 * time: users pay for their own RunPod or use their own PC. No payment
 * provider is connected yet, so showing a price never opens checkout.
 */
export type PlanCatalogEntry = {
  code: string;
  name: string;
  description: string;
  billingInterval: BillingInterval;
  priceCents: number;
  currency: string;
  trialDays: number;
  limits: PlanLimits;
  isActive: boolean;
  sortOrder: number;
};

export const PLAN_CATALOG: PlanCatalogEntry[] = [
  {
    code: "free",
    name: "Free",
    description:
      "Start your first linked story. You use your own RunPod or PC for videos.",
    billingInterval: "month",
    priceCents: 0,
    currency: "USD",
    trialDays: 0,
    limits: { storyPlans: 3, aiHelperDaily: 20, connectedAccounts: 3 },
    isActive: true,
    sortOrder: 10,
  },
  {
    code: "starter",
    name: "Starter",
    description:
      "For a steady story every week. You use your own RunPod or PC for videos.",
    billingInterval: "month",
    priceCents: 1900,
    currency: "USD",
    trialDays: 0,
    limits: { storyPlans: 10, aiHelperDaily: 100, connectedAccounts: 6 },
    isActive: true,
    sortOrder: 20,
  },
  {
    code: "pro",
    name: "Pro",
    description:
      "For daily stories across accounts. You use your own RunPod or PC for videos.",
    billingInterval: "month",
    priceCents: 3900,
    currency: "USD",
    trialDays: 0,
    limits: { storyPlans: null, aiHelperDaily: 300, connectedAccounts: 12 },
    isActive: true,
    sortOrder: 30,
  },
];

/** A subscription_plans row, as the pages need it. */
export type PlanView = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  billingInterval: BillingInterval;
  priceCents: number;
  currency: string;
  trialDays: number;
  limits: PlanLimits;
  isActive: boolean;
  sortOrder: number;
};

export type SubscriptionView = {
  id: string;
  userId: string;
  planId: string;
  /** Null when the plan row is hidden from this reader (inactive plan). */
  planName: string | null;
  planCode: string | null;
  status: SubscriptionStatus;
  /** "manual" for owner-granted time; a provider name once one is chosen. */
  provider: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  createdAt: string;
};

export type PaymentView = {
  id: string;
  userId: string;
  subscriptionId: string | null;
  provider: string | null;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  paidAt: string | null;
  receiptUrl: string | null;
  createdAt: string;
};

export type RefundView = {
  id: string;
  paymentId: string;
  userId: string;
  provider: string | null;
  status: RefundStatus;
  amountCents: number;
  currency: string;
  reason: string | null;
  processedAt: string | null;
  createdAt: string;
};

export type UsageCounts = {
  storyPlans: number;
  aiHelperDaily: number;
  connectedAccounts: number;
};

export const EMPTY_USAGE: UsageCounts = {
  storyPlans: 0,
  aiHelperDaily: 0,
  connectedAccounts: 0,
};

// ---------------------------------------------------------------- prices

/**
 * Plain price words, for example "Free", "$12.00" or "£9.50".
 * Amounts are stored in cents (the smallest coin) so maths stays exact.
 */
export function formatPrice(priceCents: number, currency: string): string {
  if (!Number.isFinite(priceCents) || priceCents <= 0) return "Free";
  const code = /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(priceCents / 100);
  } catch {
    return `${(priceCents / 100).toFixed(2)} ${code}`;
  }
}

/** "$12.00 per month", "Free", "$120.00 per year". */
export function formatPlanPrice(plan: {
  priceCents: number;
  currency: string;
  billingInterval: BillingInterval;
}): string {
  if (plan.priceCents <= 0) return "Free";
  const per = plan.billingInterval === "year" ? "per year" : "per month";
  return `${formatPrice(plan.priceCents, plan.currency)} ${per}`;
}

/** Cents as the plain number an admin types back in, for example "12.50". */
export function centsToPriceInput(priceCents: number): string {
  if (!Number.isFinite(priceCents) || priceCents <= 0) return "0";
  return (priceCents / 100).toFixed(2).replace(/\.00$/, "");
}

// ---------------------------------------------------------------- limits

export type LimitCheck = {
  allowed: boolean;
  /** How many more fit. Null when there is no limit. */
  remaining: number | null;
  limit: number | null;
  used: number;
  /** Plain words for the user, always safe to show. */
  reason: string;
};

/**
 * Can the user do one more of `key`? `used` is how many they already
 * have (for story plans and connected accounts) or have used today
 * (for the helper). This only decides; callers still do the real work
 * and must re-check on the server before saving anything.
 */
export function checkLimit(
  limits: PlanLimits,
  key: LimitKey,
  used: number,
): LimitCheck {
  const limit = limits[key];
  const safeUsed = Number.isFinite(used) && used > 0 ? Math.floor(used) : 0;
  const label = LIMIT_LABELS[key].toLowerCase();
  if (limit === null) {
    return {
      allowed: true,
      remaining: null,
      limit: null,
      used: safeUsed,
      reason: `Your plan has no limit on ${label}.`,
    };
  }
  const remaining = Math.max(0, limit - safeUsed);
  if (safeUsed < limit) {
    return {
      allowed: true,
      remaining,
      limit,
      used: safeUsed,
      reason: `You have used ${safeUsed} of ${limit} ${label}.`,
    };
  }
  return {
    allowed: false,
    remaining: 0,
    limit,
    used: safeUsed,
    reason:
      `You have reached your plan limit for ${label} (${safeUsed} of ${limit}). ` +
      "Finish or remove one, or move to a bigger plan when paid plans open.",
  };
}

/** Usage rows for the plans page: used, limit and the check for each key. */
export function usageRows(
  limits: PlanLimits,
  usage: UsageCounts,
): Array<{ key: LimitKey; label: string; check: LimitCheck }> {
  return (Object.keys(LIMIT_LABELS) as LimitKey[]).map((key) => ({
    key,
    label: LIMIT_LABELS[key],
    check: checkLimit(limits, key, usage[key]),
  }));
}

/**
 * Is this subscription giving the user its plan right now? Only
 * "active"/"trialing" count, and a period that has already ended does
 * not count even if nobody updated the status yet (owner-granted months
 * simply run out). "past_due" falls back to the free limits until the
 * payment problem is fixed.
 */
export function isSubscriptionCurrent(
  subscription: Pick<SubscriptionView, "status" | "currentPeriodEnd">,
  now: Date = new Date(),
): boolean {
  if (subscription.status !== "active" && subscription.status !== "trialing") {
    return false;
  }
  if (!subscription.currentPeriodEnd) return true;
  const end = new Date(subscription.currentPeriodEnd).getTime();
  return Number.isNaN(end) || end > now.getTime();
}

/** The newest subscription that is giving its plan now, if any. */
export function currentSubscription(
  subscriptions: SubscriptionView[],
  now: Date = new Date(),
): SubscriptionView | null {
  const current = subscriptions.filter((sub) => isSubscriptionCurrent(sub, now));
  current.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return current[0] ?? null;
}

/**
 * The limits that apply to a user: their current plan's limits, or the
 * free defaults when they have no current paid/granted plan (or its plan
 * row cannot be read). A null limit on a paid plan means "no limit".
 */
export function effectiveLimits(
  plan: PlanView | null,
  subscription: SubscriptionView | null,
  now: Date = new Date(),
): { limits: PlanLimits; planName: string; isFree: boolean } {
  if (plan && subscription && isSubscriptionCurrent(subscription, now)) {
    return { limits: plan.limits, planName: plan.name, isFree: plan.priceCents <= 0 };
  }
  return { limits: FREE_PLAN_LIMITS, planName: FREE_PLAN_NAME, isFree: true };
}

export function subscriptionStatusLabel(status: SubscriptionStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "trialing":
      return "Free trial";
    case "past_due":
      return "Payment problem";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Ended";
    case "incomplete":
      return "Not finished";
  }
}

export function paymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case "succeeded":
      return "Paid";
    case "pending":
      return "Waiting";
    case "failed":
      return "Failed";
    case "refunded":
      return "Refunded";
    case "partially_refunded":
      return "Partly refunded";
    case "cancelled":
      return "Cancelled";
  }
}

export function refundStatusLabel(status: RefundStatus): string {
  switch (status) {
    case "succeeded":
      return "Refunded";
    case "pending":
      return "Waiting";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

/** One month later, keeping the day of the month where possible. */
export function addOneMonth(date: Date): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

// ------------------------------------------------------- checkout honesty

/** Booleans only — secret values never reach this helper or the browser. */
export type BillingEnvFlags = {
  /** REELWRIGHT_BILLING_PROVIDER is set to something. */
  providerNamed: boolean;
  /** REELWRIGHT_BILLING_API_KEY is set. */
  apiKeySet: boolean;
  /** REELWRIGHT_BILLING_WEBHOOK_SECRET is set. */
  webhookSecretSet: boolean;
};

export type CheckoutReadiness = {
  /** Always false in this step: no provider adapter exists yet. */
  canCheckout: false;
  state: "setup-needed" | "provider-not-connected";
  /** Plain words, safe to show to users. */
  message: string;
  /** Env var names still missing (names only, never values). */
  missing: string[];
};

export const BILLING_ENV_VARS = {
  provider: "REELWRIGHT_BILLING_PROVIDER",
  apiKey: "REELWRIGHT_BILLING_API_KEY",
  webhookSecret: "REELWRIGHT_BILLING_WEBHOOK_SECRET",
} as const;

/**
 * Whether checkout could open. Even with every env var set this stays
 * "provider not connected": setting variables must never pretend a
 * payment provider exists. When a provider is chosen and its adapter is
 * built and tested, this is the one place that learns to say yes.
 */
export function checkoutReadiness(flags: BillingEnvFlags): CheckoutReadiness {
  const missing: string[] = [];
  if (!flags.providerNamed) missing.push(BILLING_ENV_VARS.provider);
  if (!flags.apiKeySet) missing.push(BILLING_ENV_VARS.apiKey);
  if (!flags.webhookSecretSet) missing.push(BILLING_ENV_VARS.webhookSecret);
  if (missing.length > 0) {
    return {
      canCheckout: false,
      state: "setup-needed",
      message:
        "Paid plans are not open yet. The owner still needs to connect a payment provider, " +
        "so there is nothing to pay today and no card is asked for.",
      missing,
    };
  }
  return {
    canCheckout: false,
    state: "provider-not-connected",
    message:
      "Paid plans are not open yet. Payment settings exist on the server, but no payment " +
      "provider is connected in the code, so checkout stays closed and no card is asked for.",
    missing: [],
  };
}

// ------------------------------------------------------------ plan forms

export type PlanFormInput = {
  code: string;
  name: string;
  description: string;
  billingInterval: string;
  /** What the admin typed, in whole currency units: "12", "12.50", "0". */
  price: string;
  currency: string;
  trialDays: string;
  /** Empty means "no limit". */
  storyPlanLimit: string;
  aiHelperDailyLimit: string;
  connectedAccountLimit: string;
  sortOrder: string;
  isActive: boolean;
};

export type PlanFormValues = {
  code: string;
  name: string;
  description: string | null;
  billingInterval: BillingInterval;
  priceCents: number;
  currency: string;
  trialDays: number;
  limits: PlanLimits;
  sortOrder: number;
  isActive: boolean;
};

export type PlanFormResult =
  | { ok: true; values: PlanFormValues }
  | { ok: false; fieldErrors: Record<string, string> };

/** Highest price an admin can set: 10,000.00 in the plan currency. */
export const PLAN_PRICE_MAX_CENTS = 1_000_000;
export const PLAN_LIMIT_MAX = 100_000;

function parseLimitField(
  raw: string,
  label: string,
  fieldErrors: Record<string, string>,
  field: string,
): number | null {
  const text = raw.trim();
  if (!text) return null; // Empty means "no limit".
  if (!/^\d+$/.test(text)) {
    fieldErrors[field] = `${label} must be a whole number, or empty for no limit.`;
    return null;
  }
  const value = Number(text);
  if (value > PLAN_LIMIT_MAX) {
    fieldErrors[field] = `${label} must be ${PLAN_LIMIT_MAX} or fewer.`;
    return null;
  }
  return value;
}

/** Validate the admin plan form. Mirrors the database checks in 0009. */
export function validatePlanForm(input: PlanFormInput): PlanFormResult {
  const fieldErrors: Record<string, string> = {};

  const code = input.code.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(code)) {
    fieldErrors.code =
      "Use 2 to 64 small letters, numbers, dashes or underscores, starting with a letter. For example: starter-monthly.";
  }

  const name = input.name.trim();
  if (!name) fieldErrors.name = "Give the plan a name people will see.";
  else if (name.length > 80) fieldErrors.name = "Keep the name to 80 characters or fewer.";

  const description = input.description.trim();
  if (description.length > 500) {
    fieldErrors.description = "Keep the description to 500 characters or fewer.";
  }

  const billingInterval: BillingInterval | null =
    input.billingInterval === "month" || input.billingInterval === "year"
      ? input.billingInterval
      : null;
  if (!billingInterval) fieldErrors.billingInterval = "Choose monthly or yearly.";

  // Price is typed in whole units ("12.50") and stored in cents.
  let priceCents = 0;
  const priceText = input.price.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(priceText)) {
    fieldErrors.price = "Write the price like 12 or 12.50. Use 0 for a free plan.";
  } else {
    priceCents = Math.round(Number(priceText) * 100);
    if (priceCents > PLAN_PRICE_MAX_CENTS) {
      fieldErrors.price = "That price is too high. Check for an extra zero.";
    }
  }

  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    fieldErrors.currency = "Use a 3-letter currency code, for example USD or GBP.";
  }

  let trialDays = 0;
  const trialText = input.trialDays.trim() || "0";
  if (!/^\d+$/.test(trialText) || Number(trialText) > 90) {
    fieldErrors.trialDays = "Trial days must be a whole number from 0 to 90.";
  } else {
    trialDays = Number(trialText);
  }

  const storyPlans = parseLimitField(
    input.storyPlanLimit,
    "Story plan limit",
    fieldErrors,
    "storyPlanLimit",
  );
  const aiHelperDaily = parseLimitField(
    input.aiHelperDailyLimit,
    "Helper limit",
    fieldErrors,
    "aiHelperDailyLimit",
  );
  const connectedAccounts = parseLimitField(
    input.connectedAccountLimit,
    "Connected account limit",
    fieldErrors,
    "connectedAccountLimit",
  );

  let sortOrder = 0;
  const sortText = input.sortOrder.trim() || "0";
  if (!/^-?\d+$/.test(sortText) || Math.abs(Number(sortText)) > 1000) {
    fieldErrors.sortOrder = "Order must be a whole number from -1000 to 1000.";
  } else {
    sortOrder = Number(sortText);
  }

  if (Object.keys(fieldErrors).length > 0 || !billingInterval) {
    return { ok: false, fieldErrors };
  }
  return {
    ok: true,
    values: {
      code,
      name,
      description: description || null,
      billingInterval,
      priceCents,
      currency,
      trialDays,
      limits: { storyPlans, aiHelperDaily, connectedAccounts },
      sortOrder,
      isActive: input.isActive,
    },
  };
}

/**
 * True when a database error means the money tables are not in this
 * database yet — migration 0009 has not been run there.
 */
export function isMissingMoneyTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    (message.includes("could not find the") && message.includes("column"))
  );
}
