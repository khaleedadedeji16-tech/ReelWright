"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { writeAdminAudit } from "@/lib/admin/audit";
import { requireAccess, type Viewer } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { billingEnvFlags } from "./env";
import {
  addOneMonth,
  checkoutReadiness,
  formatPlanPrice,
  isMissingMoneyTableError,
  isMoneyRole,
  validatePlanForm,
} from "./validation";

// Money server actions.
//
// - Checkout is honest: it never creates a payment, a subscription or a
//   fake "success". Until a provider adapter is built it only explains
//   that paid plans are not open. No card data is accepted anywhere.
// - Admin actions re-check admin access for /admin/money, validate input,
//   write with the admin client (subscriptions are server-controlled;
//   users have read-only access), and record an audit row with no
//   secrets, provider ids or card details.

export type MoneyActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  saved?: string;
};

const SAVE_FAILED = "We could not save that. Please try again.";
const SETUP_NEEDED =
  "Money tables are not set up in this database yet. Run migration 0009 in the test Supabase project first.";

async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireAccess("/admin/money");
  if (!viewer.isAdmin) notFound();
  return viewer;
}

function logActionError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[money] ${label} failed`, detail);
}

function failure(label: string, error: unknown): MoneyActionState {
  logActionError(label, error);
  return { error: isMissingMoneyTableError(error) ? SETUP_NEEDED : SAVE_FAILED };
}

function revalidateMoneyPages() {
  revalidatePath("/admin/money");
  revalidatePath("/author/plans");
  revalidatePath("/creator/plans");
  revalidatePath("/fanvue/plans");
}

// --------------------------------------------------------------- checkout

/**
 * The checkout button's action. It re-checks the user's access to their
 * own Plans page, then honestly reports that checkout is closed. When a
 * provider is chosen, this is where its hosted checkout session starts;
 * ReelWright itself must never take card details.
 */
export async function startCheckout(
  _previous: MoneyActionState,
  formData: FormData,
): Promise<MoneyActionState> {
  const role = formText(formData, "role");
  if (!isMoneyRole(role)) return { error: SAVE_FAILED };
  await requireAccess(`/${role}/plans`);
  const planId = formText(formData, "planId");
  if (planId && !isUuid(planId)) return { error: SAVE_FAILED };

  const readiness = checkoutReadiness(billingEnvFlags());
  // canCheckout is always false in this step, whatever the env says.
  return { error: readiness.message };
}

// ------------------------------------------------------------ admin plans

/** Create a plan (no id) or edit one (id given). Metadata only. */
export async function saveAdminPlan(
  _previous: MoneyActionState,
  formData: FormData,
): Promise<MoneyActionState> {
  const viewer = await requireAdmin();
  const id = formText(formData, "id");
  if (id && !isUuid(id)) return { error: SAVE_FAILED };

  const result = validatePlanForm({
    code: formText(formData, "code"),
    name: formText(formData, "name"),
    description: formText(formData, "description"),
    billingInterval: formText(formData, "billingInterval"),
    price: formText(formData, "price"),
    currency: formText(formData, "currency"),
    trialDays: formText(formData, "trialDays"),
    storyPlanLimit: formText(formData, "storyPlanLimit"),
    aiHelperDailyLimit: formText(formData, "aiHelperDailyLimit"),
    connectedAccountLimit: formText(formData, "connectedAccountLimit"),
    sortOrder: formText(formData, "sortOrder"),
    isActive: formData.get("isActive") === "on",
  });
  if (!result.ok) {
    return { error: "Check the plan details and try again.", fieldErrors: result.fieldErrors };
  }
  const values = result.values;
  const row = {
    code: values.code,
    name: values.name,
    description: values.description,
    billing_interval: values.billingInterval,
    price_cents: values.priceCents,
    currency: values.currency,
    trial_days: values.trialDays,
    story_plan_limit: values.limits.storyPlans,
    ai_helper_daily_limit: values.limits.aiHelperDaily,
    connected_account_limit: values.limits.connectedAccounts,
    sort_order: values.sortOrder,
    is_active: values.isActive,
  };

  try {
    const admin = createAdminClient();
    let planId = id;
    if (id) {
      const { data: updated, error } = await admin
        .from("subscription_plans")
        .update(row)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) {
        if (error.code === "23505") {
          return {
            error: "Another plan already uses that code. Pick a different code.",
            fieldErrors: { code: "That code is already used by another plan." },
          };
        }
        return failure("update plan", error);
      }
      if (!updated) return { error: "That plan was not found. Refresh and try again." };
    } else {
      const { data: created, error } = await admin
        .from("subscription_plans")
        .insert(row)
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") {
          return {
            error: "Another plan already uses that code. Pick a different code.",
            fieldErrors: { code: "That code is already used by another plan." },
          };
        }
        return failure("create plan", error);
      }
      planId = created.id;
    }

    await writeAdminAudit(
      admin,
      viewer,
      id ? "money.plan_update" : "money.plan_create",
      "subscription_plans",
      planId,
      {
        code: values.code,
        priceCents: values.priceCents,
        currency: values.currency,
        billingInterval: values.billingInterval,
        isActive: values.isActive,
      },
    );
    revalidateMoneyPages();
    return {
      saved: id
        ? `Plan saved: ${values.name} (${formatPlanPrice(values)}${values.isActive ? ", shown to users" : ", hidden from users"}).`
        : `Plan created: ${values.name} (${formatPlanPrice(values)}${values.isActive ? ", shown to users" : ", hidden until you turn it on"}).`,
    };
  } catch (error) {
    return failure("save plan", error);
  }
}

// ------------------------------------------------- admin grant / cancel

/**
 * Give a user one free month of a plan. Creates or extends their
 * owner-granted ("manual") subscription record; no payment is created
 * and no provider is involved. Extending adds a month to whichever is
 * later: now, or the current period end.
 */
export async function grantFreeMonth(
  _previous: MoneyActionState,
  formData: FormData,
): Promise<MoneyActionState> {
  const viewer = await requireAdmin();
  const userId = formText(formData, "userId");
  const planId = formText(formData, "planId");
  if (!isUuid(userId) || !isUuid(planId)) {
    return { error: "Choose a user and a plan first." };
  }

  try {
    const admin = createAdminClient();
    const [profileResult, planResult, existingResult] = await Promise.all([
      admin.from("profiles").select("id, display_name").eq("id", userId).maybeSingle(),
      admin
        .from("subscription_plans")
        .select("id, name, code, is_active")
        .eq("id", planId)
        .maybeSingle(),
      admin
        .from("subscriptions")
        .select("id, status, current_period_start, current_period_end, subscription_plan_id")
        .eq("user_id", userId)
        .eq("provider", "manual")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (profileResult.error) return failure("grant user lookup", profileResult.error);
    if (planResult.error) return failure("grant plan lookup", planResult.error);
    if (existingResult.error) return failure("grant lookup", existingResult.error);
    if (!profileResult.data) return { error: "That user was not found." };
    if (!planResult.data) return { error: "That plan was not found." };

    const now = new Date();
    const existing = existingResult.data;
    const existingEnd = existing?.current_period_end
      ? new Date(existing.current_period_end)
      : null;
    const stillRunning =
      existing !== null &&
      (existing.status === "active" || existing.status === "trialing") &&
      existingEnd !== null &&
      existingEnd.getTime() > now.getTime();
    const base = stillRunning && existingEnd ? existingEnd : now;
    const periodEnd = addOneMonth(base);
    const periodStart =
      stillRunning && existing?.current_period_start
        ? existing.current_period_start
        : now.toISOString();

    let subscriptionId: string;
    if (existing) {
      const { data: updated, error } = await admin
        .from("subscriptions")
        .update({
          subscription_plan_id: planId,
          status: "active",
          provider: "manual",
          current_period_start: periodStart,
          current_period_end: periodEnd.toISOString(),
          trial_ends_at: null,
          cancel_at_period_end: false,
          cancelled_at: null,
        })
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();
      if (error) return failure("grant extend", error);
      if (!updated) return { error: "That subscription changed. Refresh and try again." };
      subscriptionId = updated.id;
    } else {
      const { data: created, error } = await admin
        .from("subscriptions")
        .insert({
          user_id: userId,
          subscription_plan_id: planId,
          status: "active",
          provider: "manual",
          current_period_start: periodStart,
          current_period_end: periodEnd.toISOString(),
          cancel_at_period_end: false,
        })
        .select("id")
        .single();
      if (error) return failure("grant create", error);
      subscriptionId = created.id;
    }

    await writeAdminAudit(admin, viewer, "money.grant_free_month", "subscriptions", subscriptionId, {
      userId,
      planCode: planResult.data.code,
      extended: Boolean(existing),
      periodEnd: periodEnd.toISOString(),
    });
    revalidateMoneyPages();
    const who = profileResult.data.display_name ?? "That user";
    return {
      saved: `${who} now has ${planResult.data.name} until ${periodEnd.toISOString().slice(0, 10)}. No payment was taken.`,
    };
  } catch (error) {
    return failure("grant free month", error);
  }
}

/**
 * Cancel a subscription record. This only changes ReelWright's record:
 * if a real provider ever owns the subscription, it must be cancelled
 * there too (the saved message says so).
 */
export async function cancelAdminSubscription(
  _previous: MoneyActionState,
  formData: FormData,
): Promise<MoneyActionState> {
  const viewer = await requireAdmin();
  const id = formText(formData, "id");
  if (!isUuid(id)) return { error: SAVE_FAILED };

  try {
    const admin = createAdminClient();
    const { data: subscription, error: loadError } = await admin
      .from("subscriptions")
      .select("id, user_id, status, provider")
      .eq("id", id)
      .maybeSingle();
    if (loadError) return failure("cancel subscription lookup", loadError);
    if (!subscription) return { error: "That subscription was not found." };
    if (subscription.status === "cancelled" || subscription.status === "expired") {
      return { error: "That subscription has already ended." };
    }

    const now = new Date().toISOString();
    const { data: updated, error } = await admin
      .from("subscriptions")
      .update({ status: "cancelled", cancelled_at: now, cancel_at_period_end: false })
      .eq("id", id)
      .eq("status", subscription.status)
      .select("id")
      .maybeSingle();
    if (error) return failure("cancel subscription", error);
    if (!updated) {
      return { error: "That subscription changed while you were looking at it. Refresh and try again." };
    }

    await writeAdminAudit(admin, viewer, "money.subscription_cancel", "subscriptions", id, {
      userId: subscription.user_id,
      fromStatus: subscription.status,
      provider: subscription.provider ?? "none",
    });
    revalidateMoneyPages();
    const providerNote =
      subscription.provider && subscription.provider !== "manual"
        ? " This only changed ReelWright's record — cancel it with the payment provider too, or the user may still be charged."
        : "";
    return { saved: `Subscription cancelled. The user goes back to the free limits.${providerNote}` };
  } catch (error) {
    return failure("cancel subscription", error);
  }
}
