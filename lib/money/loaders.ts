import "server-only";

import type { Viewer } from "@/lib/auth/session";
import type { Tables } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import { billingEnvFlags } from "./env";
import {
  checkoutReadiness,
  currentSubscription,
  effectiveLimits,
  isMissingMoneyTableError,
  EMPTY_USAGE,
  type CheckoutReadiness,
  type PaymentView,
  type PlanLimits,
  type PlanView,
  type RefundView,
  type SubscriptionView,
  type UsageCounts,
} from "./validation";

// Bounded, read-only money loaders.
//
// Rules kept here:
// - Role pages read with the normal server client, so row level security
//   applies, and every own-data query also filters user_id = viewer.id.
// - Provider ids (customer/subscription/payment/refund ids) are never
//   selected: pages do not need them and they stay server-side.
// - Missing money tables (migration 0009 not run yet) become
//   "setupNeeded"; other failures become "failed". Neither crashes.
// - Env secrets are only ever read as booleans (see ./env).

export const MONEY_PLAN_LIMIT = 50;
export const MONEY_HISTORY_LIMIT = 20;
export const ADMIN_MONEY_LIST_LIMIT = 100;

// Only the columns the pages need. Provider ids are never selected.
type PlanRow = Pick<
  Tables<"subscription_plans">,
  | "id" | "code" | "name" | "description" | "billing_interval" | "price_cents"
  | "currency" | "trial_days" | "story_plan_limit" | "ai_helper_daily_limit"
  | "connected_account_limit" | "is_active" | "sort_order"
>;
type SubscriptionRow = Pick<
  Tables<"subscriptions">,
  | "id" | "user_id" | "subscription_plan_id" | "status" | "provider"
  | "current_period_start" | "current_period_end" | "trial_ends_at"
  | "cancel_at_period_end" | "cancelled_at" | "created_at"
>;
type PaymentRow = Pick<
  Tables<"payments">,
  | "id" | "user_id" | "subscription_id" | "provider" | "status"
  | "amount_cents" | "currency" | "paid_at" | "receipt_url" | "created_at"
>;
type RefundRow = Pick<
  Tables<"refunds">,
  | "id" | "payment_id" | "user_id" | "provider" | "status" | "amount_cents"
  | "currency" | "reason" | "processed_at" | "created_at"
>;

function logLoadError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[money] ${label} load failed`, detail);
}

type LoadFlags = { setupNeeded: boolean; failed: boolean };

function flagsFor(error: unknown): LoadFlags {
  return isMissingMoneyTableError(error)
    ? { setupNeeded: true, failed: false }
    : { setupNeeded: false, failed: true };
}

function mergeFlags(...flags: LoadFlags[]): LoadFlags {
  return {
    setupNeeded: flags.some((flag) => flag.setupNeeded),
    failed: flags.some((flag) => flag.failed),
  };
}

export function planView(row: PlanRow): PlanView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    billingInterval: row.billing_interval,
    priceCents: row.price_cents,
    currency: row.currency,
    trialDays: row.trial_days,
    limits: {
      storyPlans: row.story_plan_limit,
      aiHelperDaily: row.ai_helper_daily_limit,
      connectedAccounts: row.connected_account_limit,
    },
    isActive: row.is_active,
    sortOrder: row.sort_order,
  };
}

function subscriptionView(
  row: SubscriptionRow,
  plansById: Map<string, PlanView>,
): SubscriptionView {
  const plan = plansById.get(row.subscription_plan_id) ?? null;
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.subscription_plan_id,
    planName: plan?.name ?? null,
    planCode: plan?.code ?? null,
    status: row.status,
    provider: row.provider,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    trialEndsAt: row.trial_ends_at,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    cancelledAt: row.cancelled_at,
    createdAt: row.created_at,
  };
}

function paymentView(row: PaymentRow): PaymentView {
  return {
    id: row.id,
    userId: row.user_id,
    subscriptionId: row.subscription_id,
    provider: row.provider,
    status: row.status,
    amountCents: row.amount_cents,
    currency: row.currency,
    paidAt: row.paid_at,
    receiptUrl: row.receipt_url,
    createdAt: row.created_at,
  };
}

function refundView(row: RefundRow): RefundView {
  return {
    id: row.id,
    paymentId: row.payment_id,
    userId: row.user_id,
    provider: row.provider,
    status: row.status,
    amountCents: row.amount_cents,
    currency: row.currency,
    reason: row.reason,
    processedAt: row.processed_at,
    createdAt: row.created_at,
  };
}

const PLAN_COLUMNS =
  "id, code, name, description, billing_interval, price_cents, currency, trial_days, story_plan_limit, ai_helper_daily_limit, connected_account_limit, is_active, sort_order";
const SUBSCRIPTION_COLUMNS =
  "id, user_id, subscription_plan_id, status, provider, current_period_start, current_period_end, trial_ends_at, cancel_at_period_end, cancelled_at, created_at";
const PAYMENT_COLUMNS =
  "id, user_id, subscription_id, provider, status, amount_cents, currency, paid_at, receipt_url, created_at";
const REFUND_COLUMNS =
  "id, payment_id, user_id, provider, status, amount_cents, currency, reason, processed_at, created_at";

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function loadUsageCounts(
  supabase: Supabase,
  viewer: Viewer,
): Promise<{ usage: UsageCounts; flags: LoadFlags }> {
  // Helper usage is counted in UTC days (see ai_helper_usage_daily).
  const todayUtc = new Date().toISOString().slice(0, 10);
  const [storyPlans, helper, connected] = await Promise.all([
    supabase
      .from("story_plans")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.id)
      .in("status", ["draft", "active", "paused"]),
    supabase
      .from("ai_helper_usage_daily")
      .select("user_message_count")
      .eq("user_id", viewer.id)
      .eq("usage_date", todayUtc)
      .maybeSingle(),
    supabase
      .from("connected_accounts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.id)
      .neq("status", "revoked"),
  ]);

  let flags: LoadFlags = { setupNeeded: false, failed: false };
  for (const [label, result] of [
    ["story plan usage", storyPlans],
    ["helper usage", helper],
    ["connected account usage", connected],
  ] as const) {
    if (result.error) {
      logLoadError(label, result.error);
      flags = mergeFlags(flags, flagsFor(result.error));
    }
  }

  return {
    usage: {
      storyPlans: storyPlans.count ?? 0,
      aiHelperDaily: helper.data?.user_message_count ?? 0,
      connectedAccounts: connected.count ?? 0,
    },
    flags,
  };
}

export type MoneyPageData = {
  /** Active plans people can see, in display order. */
  plans: PlanView[];
  subscriptions: SubscriptionView[];
  current: SubscriptionView | null;
  currentPlan: PlanView | null;
  limits: PlanLimits;
  limitsPlanName: string;
  isFree: boolean;
  usage: UsageCounts;
  payments: PaymentView[];
  refunds: RefundView[];
  checkout: CheckoutReadiness;
  setupNeeded: boolean;
  failed: boolean;
};

/** Everything a role Plans page shows. Own data only, bounded. */
export async function loadMoneyPage(viewer: Viewer): Promise<MoneyPageData> {
  const supabase = await createClient();
  const [plansResult, subsResult, paymentsResult, refundsResult, usageResult] =
    await Promise.all([
      supabase
        .from("subscription_plans")
        .select(PLAN_COLUMNS)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("price_cents", { ascending: true })
        .limit(MONEY_PLAN_LIMIT),
      supabase
        .from("subscriptions")
        .select(SUBSCRIPTION_COLUMNS)
        .eq("user_id", viewer.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("payments")
        .select(PAYMENT_COLUMNS)
        .eq("user_id", viewer.id)
        .order("created_at", { ascending: false })
        .limit(MONEY_HISTORY_LIMIT),
      supabase
        .from("refunds")
        .select(REFUND_COLUMNS)
        .eq("user_id", viewer.id)
        .order("created_at", { ascending: false })
        .limit(MONEY_HISTORY_LIMIT),
      loadUsageCounts(supabase, viewer),
    ]);

  let flags = usageResult.flags;
  for (const [label, result] of [
    ["plans", plansResult],
    ["subscriptions", subsResult],
    ["payments", paymentsResult],
    ["refunds", refundsResult],
  ] as const) {
    if (result.error) {
      logLoadError(label, result.error);
      flags = mergeFlags(flags, flagsFor(result.error));
    }
  }

  const plans = (plansResult.data ?? []).map(planView);
  const plansById = new Map(plans.map((plan) => [plan.id, plan]));

  // A current subscription may point at a plan that is no longer active
  // (hidden from normal readers). Try to read those plan rows too; row
  // level security decides, and a hidden plan just shows as "Your plan"
  // with free limits rather than crashing.
  const missingPlanIds = [
    ...new Set(
      (subsResult.data ?? [])
        .map((row) => row.subscription_plan_id)
        .filter((id) => !plansById.has(id)),
    ),
  ].slice(0, 10);
  if (missingPlanIds.length > 0 && !flags.setupNeeded) {
    const extra = await supabase
      .from("subscription_plans")
      .select(PLAN_COLUMNS)
      .in("id", missingPlanIds)
      .limit(10);
    if (extra.error) {
      logLoadError("subscription plans", extra.error);
    } else {
      for (const row of extra.data ?? []) {
        const view = planView(row);
        plansById.set(view.id, view);
      }
    }
  }

  const subscriptions = (subsResult.data ?? []).map((row) =>
    subscriptionView(row, plansById),
  );
  const current = currentSubscription(subscriptions);
  const currentPlan = current ? (plansById.get(current.planId) ?? null) : null;
  const effective = effectiveLimits(currentPlan, current);

  return {
    plans,
    subscriptions,
    current,
    currentPlan,
    limits: effective.limits,
    limitsPlanName: current && !currentPlan ? "Your plan" : effective.planName,
    isFree: effective.isFree,
    usage: flags.setupNeeded ? EMPTY_USAGE : usageResult.usage,
    payments: (paymentsResult.data ?? []).map(paymentView),
    refunds: (refundsResult.data ?? []).map(refundView),
    checkout: checkoutReadiness(billingEnvFlags()),
    setupNeeded: flags.setupNeeded,
    failed: flags.failed && !flags.setupNeeded,
  };
}

/**
 * Just the limits that apply to this user, for future server-side checks
 * (story-plan creation, helper questions, connecting accounts). Falls
 * back to the free defaults when the money tables are not set up yet,
 * so existing users are never blocked by missing setup.
 */
export async function loadEffectiveLimits(
  viewer: Viewer,
): Promise<{ limits: PlanLimits; planName: string; isFree: boolean }> {
  const data = await loadMoneyPage(viewer);
  return { limits: data.limits, planName: data.limitsPlanName, isFree: data.isFree };
}

// ------------------------------------------------------------------ admin

export type AdminMoneyUser = {
  id: string;
  displayName: string | null;
  role: string | null;
  plan: string;
};

export type AdminMoneyData = {
  plans: PlanView[];
  plansCapped: boolean;
  subscriptions: Array<SubscriptionView & { userName: string | null }>;
  subscriptionsCapped: boolean;
  payments: Array<PaymentView & { userName: string | null }>;
  paymentsCapped: boolean;
  refunds: Array<RefundView & { userName: string | null }>;
  refundsCapped: boolean;
  /** Bounded user list for the "grant a free month" picker. */
  users: AdminMoneyUser[];
  usersCapped: boolean;
  checkout: CheckoutReadiness;
  webhookSecretSet: boolean;
  setupNeeded: boolean;
  failed: boolean;
};

/** Everything the admin Money page shows. Admin only, bounded lists. */
export async function loadAdminMoney(viewer: Viewer): Promise<AdminMoneyData> {
  if (!viewer.isAdmin) throw new Error("Admin access required.");
  const supabase = await createClient();
  const [plansResult, subsResult, paymentsResult, refundsResult, usersResult] =
    await Promise.all([
      supabase
        .from("subscription_plans")
        .select(PLAN_COLUMNS)
        .order("sort_order", { ascending: true })
        .order("price_cents", { ascending: true })
        .limit(MONEY_PLAN_LIMIT),
      supabase
        .from("subscriptions")
        .select(SUBSCRIPTION_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(ADMIN_MONEY_LIST_LIMIT),
      supabase
        .from("payments")
        .select(PAYMENT_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(ADMIN_MONEY_LIST_LIMIT),
      supabase
        .from("refunds")
        .select(REFUND_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(ADMIN_MONEY_LIST_LIMIT),
      supabase
        .from("profiles")
        .select("id, display_name, role, plan")
        .order("created_at", { ascending: false })
        .limit(ADMIN_MONEY_LIST_LIMIT),
    ]);

  let flags: LoadFlags = { setupNeeded: false, failed: false };
  for (const [label, result] of [
    ["admin plans", plansResult],
    ["admin subscriptions", subsResult],
    ["admin payments", paymentsResult],
    ["admin refunds", refundsResult],
    ["admin money users", usersResult],
  ] as const) {
    if (result.error) {
      logLoadError(label, result.error);
      flags = mergeFlags(flags, flagsFor(result.error));
    }
  }

  const plans = (plansResult.data ?? []).map(planView);
  const plansById = new Map(plans.map((plan) => [plan.id, plan]));
  const users: AdminMoneyUser[] = (usersResult.data ?? []).map((row) => ({
    id: row.id,
    displayName: row.display_name,
    role: row.role,
    plan: row.plan,
  }));
  const namesById = new Map(users.map((user) => [user.id, user.displayName]));

  // Names for people outside the bounded picker list.
  const extraIds = [
    ...new Set(
      [
        ...(subsResult.data ?? []).map((row) => row.user_id),
        ...(paymentsResult.data ?? []).map((row) => row.user_id),
        ...(refundsResult.data ?? []).map((row) => row.user_id),
      ].filter((id) => !namesById.has(id)),
    ),
  ].slice(0, 200);
  if (extraIds.length > 0 && !flags.setupNeeded) {
    const extra = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", extraIds)
      .limit(200);
    if (extra.error) {
      logLoadError("admin money names", extra.error);
    } else {
      for (const row of extra.data ?? []) namesById.set(row.id, row.display_name);
    }
  }

  const envFlags = billingEnvFlags();
  return {
    plans,
    plansCapped: plans.length >= MONEY_PLAN_LIMIT,
    subscriptions: (subsResult.data ?? []).map((row) => ({
      ...subscriptionView(row, plansById),
      userName: namesById.get(row.user_id) ?? null,
    })),
    subscriptionsCapped: (subsResult.data ?? []).length >= ADMIN_MONEY_LIST_LIMIT,
    payments: (paymentsResult.data ?? []).map((row) => ({
      ...paymentView(row),
      userName: namesById.get(row.user_id) ?? null,
    })),
    paymentsCapped: (paymentsResult.data ?? []).length >= ADMIN_MONEY_LIST_LIMIT,
    refunds: (refundsResult.data ?? []).map((row) => ({
      ...refundView(row),
      userName: namesById.get(row.user_id) ?? null,
    })),
    refundsCapped: (refundsResult.data ?? []).length >= ADMIN_MONEY_LIST_LIMIT,
    users,
    usersCapped: users.length >= ADMIN_MONEY_LIST_LIMIT,
    checkout: checkoutReadiness(envFlags),
    webhookSecretSet: envFlags.webhookSecretSet,
    setupNeeded: flags.setupNeeded,
    failed: flags.failed && !flags.setupNeeded,
  };
}
