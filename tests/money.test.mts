import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  addOneMonth,
  centsToPriceInput,
  checkLimit,
  checkoutReadiness,
  currentSubscription,
  effectiveLimits,
  formatPlanPrice,
  formatPrice,
  isMissingMoneyTableError,
  isSubscriptionCurrent,
  usageRows,
  validatePlanForm,
  FREE_PLAN_LIMITS,
  PLAN_CATALOG,
  type PlanFormInput,
  type PlanView,
  type SubscriptionView,
} from "../lib/money/validation.ts";
import {
  safeEventType,
  signWebhookBody,
  verifyWebhookSignature,
} from "../lib/money/webhook.ts";

function plan(overrides: Partial<PlanView> = {}): PlanView {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    code: "starter-monthly",
    name: "Starter",
    description: null,
    billingInterval: "month",
    priceCents: 1200,
    currency: "USD",
    trialDays: 0,
    limits: { storyPlans: 10, aiHelperDaily: 100, connectedAccounts: null },
    isActive: true,
    sortOrder: 0,
    ...overrides,
  };
}

function subscription(overrides: Partial<SubscriptionView> = {}): SubscriptionView {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    userId: "33333333-3333-4333-8333-333333333333",
    planId: "11111111-1111-4111-8111-111111111111",
    planName: "Starter",
    planCode: "starter-monthly",
    status: "active",
    provider: "manual",
    currentPeriodStart: "2026-12-01T00:00:00.000Z",
    currentPeriodEnd: "2027-01-01T00:00:00.000Z",
    trialEndsAt: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

const NOW = new Date("2026-12-15T12:00:00.000Z");

test("free defaults do not suddenly block existing users", () => {
  assert.deepEqual(FREE_PLAN_LIMITS, {
    storyPlans: 3,
    aiHelperDaily: 20,
    connectedAccounts: 3,
  });
  const effective = effectiveLimits(null, null, NOW);
  assert.equal(effective.planName, "Free");
  assert.equal(effective.isFree, true);
  assert.deepEqual(effective.limits, FREE_PLAN_LIMITS);
});

test("chosen plan catalog matches the seed migration", () => {
  assert.deepEqual(
    PLAN_CATALOG.map((entry) => [
      entry.code,
      entry.name,
      entry.priceCents,
      entry.currency,
      entry.billingInterval,
      entry.limits,
      entry.sortOrder,
    ]),
    [
      ["free", "Free", 0, "USD", "month", { storyPlans: 3, aiHelperDaily: 20, connectedAccounts: 3 }, 10],
      ["starter", "Starter", 1900, "USD", "month", { storyPlans: 10, aiHelperDaily: 100, connectedAccounts: 6 }, 20],
      ["pro", "Pro", 3900, "USD", "month", { storyPlans: null, aiHelperDaily: 300, connectedAccounts: 12 }, 30],
    ],
  );
  assert.deepEqual(PLAN_CATALOG[0].limits, FREE_PLAN_LIMITS);
  assert.equal(formatPlanPrice(PLAN_CATALOG[1]), "$19.00 per month");
  assert.equal(formatPlanPrice(PLAN_CATALOG[2]), "$39.00 per month");

  const sql = readFileSync(
    new URL("../supabase/migrations/0012_seed_subscription_plans.sql", import.meta.url),
    "utf8",
  );
  for (const needle of [
    "'free'",
    "'starter'",
    "'pro'",
    "1900",
    "3900",
    "on conflict (code) do update",
  ]) {
    assert.ok(sql.includes(needle), `migration 0012 should contain ${needle}`);
  }
  // No provider ids are seeded; checkout stays setup-needed.
  assert.ok(!/provider_price_id\s*=\s*excluded/.test(sql));
});

test("limit checks report allowed, remaining and plain reasons", () => {
  const under = checkLimit(FREE_PLAN_LIMITS, "storyPlans", 1);
  assert.equal(under.allowed, true);
  assert.equal(under.remaining, 2);
  assert.match(under.reason, /1 of 3/);

  const atLimit = checkLimit(FREE_PLAN_LIMITS, "aiHelperDaily", 20);
  assert.equal(atLimit.allowed, false);
  assert.equal(atLimit.remaining, 0);
  assert.match(atLimit.reason, /reached your plan limit/);

  const over = checkLimit(FREE_PLAN_LIMITS, "connectedAccounts", 9);
  assert.equal(over.allowed, false);
  assert.equal(over.remaining, 0);

  const unlimited = checkLimit(
    { storyPlans: null, aiHelperDaily: null, connectedAccounts: null },
    "storyPlans",
    999,
  );
  assert.equal(unlimited.allowed, true);
  assert.equal(unlimited.remaining, null);
  assert.match(unlimited.reason, /no limit/);

  // Junk usage counts are treated as zero, never as a block.
  assert.equal(checkLimit(FREE_PLAN_LIMITS, "storyPlans", Number.NaN).allowed, true);
  assert.equal(checkLimit(FREE_PLAN_LIMITS, "storyPlans", -5).used, 0);
});

test("usage rows cover all three limits", () => {
  const rows = usageRows(FREE_PLAN_LIMITS, {
    storyPlans: 3,
    aiHelperDaily: 0,
    connectedAccounts: 2,
  });
  assert.deepEqual(
    rows.map((row) => [row.key, row.check.allowed]),
    [
      ["storyPlans", false],
      ["aiHelperDaily", true],
      ["connectedAccounts", true],
    ],
  );
});

test("only active/trialing subscriptions inside their period count", () => {
  assert.equal(isSubscriptionCurrent(subscription(), NOW), true);
  assert.equal(isSubscriptionCurrent(subscription({ status: "trialing" }), NOW), true);
  assert.equal(isSubscriptionCurrent(subscription({ status: "past_due" }), NOW), false);
  assert.equal(isSubscriptionCurrent(subscription({ status: "cancelled" }), NOW), false);
  assert.equal(
    isSubscriptionCurrent(
      subscription({ currentPeriodEnd: "2026-12-01T00:00:00.000Z" }),
      NOW,
    ),
    false,
  );
  assert.equal(isSubscriptionCurrent(subscription({ currentPeriodEnd: null }), NOW), true);
});

test("effective limits come from the current plan, else free", () => {
  const paid = effectiveLimits(plan(), subscription(), NOW);
  assert.equal(paid.planName, "Starter");
  assert.equal(paid.isFree, false);
  assert.equal(paid.limits.storyPlans, 10);
  assert.equal(paid.limits.connectedAccounts, null);

  const ended = effectiveLimits(
    plan(),
    subscription({ currentPeriodEnd: "2026-12-01T00:00:00.000Z" }),
    NOW,
  );
  assert.equal(ended.planName, "Free");
  assert.deepEqual(ended.limits, FREE_PLAN_LIMITS);

  // Current subscription whose plan row is hidden: free limits, no crash.
  const hidden = effectiveLimits(null, subscription(), NOW);
  assert.deepEqual(hidden.limits, FREE_PLAN_LIMITS);
});

test("current subscription is the newest one still running", () => {
  const older = subscription({ id: "a", createdAt: "2026-11-01T00:00:00.000Z" });
  const newer = subscription({ id: "b", createdAt: "2026-12-01T00:00:00.000Z" });
  const cancelled = subscription({
    id: "c",
    status: "cancelled",
    createdAt: "2026-12-10T00:00:00.000Z",
  });
  assert.equal(currentSubscription([older, cancelled, newer], NOW)?.id, "b");
  assert.equal(currentSubscription([cancelled], NOW), null);
  assert.equal(currentSubscription([], NOW), null);
});

test("prices are formatted from cents, free stays free", () => {
  assert.equal(formatPrice(0, "USD"), "Free");
  assert.equal(formatPrice(1200, "USD"), "$12.00");
  assert.equal(formatPrice(950, "GBP"), "£9.50");
  assert.equal(formatPrice(1200, "usd"), "$12.00");
  assert.equal(formatPrice(1200, "not-a-currency"), "$12.00");
  assert.equal(formatPlanPrice(plan()), "$12.00 per month");
  assert.equal(
    formatPlanPrice(plan({ billingInterval: "year", priceCents: 12000 })),
    "$120.00 per year",
  );
  assert.equal(formatPlanPrice(plan({ priceCents: 0 })), "Free");
  assert.equal(centsToPriceInput(1250), "12.50");
  assert.equal(centsToPriceInput(1200), "12");
  assert.equal(centsToPriceInput(0), "0");
});

test("addOneMonth keeps the day where possible and clamps short months", () => {
  assert.equal(
    addOneMonth(new Date("2026-12-15T12:00:00.000Z")).toISOString(),
    "2027-01-15T12:00:00.000Z",
  );
  assert.equal(
    addOneMonth(new Date("2027-01-31T00:00:00.000Z")).toISOString(),
    "2027-02-28T00:00:00.000Z",
  );
  assert.equal(
    addOneMonth(new Date("2028-01-31T00:00:00.000Z")).toISOString(),
    "2028-02-29T00:00:00.000Z",
  );
});

function formInput(overrides: Partial<PlanFormInput> = {}): PlanFormInput {
  return {
    code: "starter-monthly",
    name: "Starter",
    description: "For a first story.",
    billingInterval: "month",
    price: "12.50",
    currency: "usd",
    trialDays: "7",
    storyPlanLimit: "10",
    aiHelperDailyLimit: "",
    connectedAccountLimit: "5",
    sortOrder: "1",
    isActive: true,
    ...overrides,
  };
}

test("plan form validation accepts a good plan and converts the price", () => {
  const result = validatePlanForm(formInput());
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.values.priceCents, 1250);
    assert.equal(result.values.currency, "USD");
    assert.equal(result.values.trialDays, 7);
    assert.deepEqual(result.values.limits, {
      storyPlans: 10,
      aiHelperDaily: null, // empty means no limit
      connectedAccounts: 5,
    });
    assert.equal(result.values.isActive, true);
  }
  const free = validatePlanForm(formInput({ price: "0", code: "FREE" }));
  assert.equal(free.ok, true);
  if (free.ok) assert.equal(free.values.code, "free");
});

test("plan form validation rejects bad codes, prices and limits", () => {
  const bad = validatePlanForm(
    formInput({
      code: "1bad code!",
      name: " ",
      billingInterval: "weekly",
      price: "12.999",
      currency: "US",
      trialDays: "91",
      storyPlanLimit: "-1",
      aiHelperDailyLimit: "lots",
      connectedAccountLimit: "100001",
      sortOrder: "9999",
    }),
  );
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    for (const field of [
      "code",
      "name",
      "billingInterval",
      "price",
      "currency",
      "trialDays",
      "storyPlanLimit",
      "aiHelperDailyLimit",
      "connectedAccountLimit",
      "sortOrder",
    ]) {
      assert.ok(bad.fieldErrors[field], `expected an error for ${field}`);
    }
  }
  const tooDear = validatePlanForm(formInput({ price: "99999" }));
  assert.equal(tooDear.ok, false);
  if (!tooDear.ok) assert.ok(tooDear.fieldErrors.price);
});

test("checkout is never faked, whatever the env flags say", () => {
  const none = checkoutReadiness({
    providerNamed: false,
    apiKeySet: false,
    webhookSecretSet: false,
  });
  assert.equal(none.canCheckout, false);
  assert.equal(none.state, "setup-needed");
  assert.deepEqual(none.missing, [
    "REELWRIGHT_BILLING_PROVIDER",
    "REELWRIGHT_BILLING_API_KEY",
    "REELWRIGHT_BILLING_WEBHOOK_SECRET",
  ]);

  const some = checkoutReadiness({
    providerNamed: true,
    apiKeySet: false,
    webhookSecretSet: true,
  });
  assert.equal(some.canCheckout, false);
  assert.equal(some.state, "setup-needed");
  assert.deepEqual(some.missing, ["REELWRIGHT_BILLING_API_KEY"]);

  const all = checkoutReadiness({
    providerNamed: true,
    apiKeySet: true,
    webhookSecretSet: true,
  });
  assert.equal(all.canCheckout, false);
  assert.equal(all.state, "provider-not-connected");
  assert.deepEqual(all.missing, []);
  assert.match(all.message, /no payment provider is connected/);
});

test("webhook signatures verify, and bad ones are refused", () => {
  const secret = "test-secret-not-real";
  const body = JSON.stringify({ type: "subscription.updated", id: "evt_1" });
  const now = new Date("2026-12-15T12:00:00.000Z");
  const timestamp = Math.floor(now.getTime() / 1000);
  const header = signWebhookBody(secret, body, timestamp);

  assert.deepEqual(
    verifyWebhookSignature({ secret, rawBody: body, signatureHeader: header, now }),
    { ok: true, timestamp },
  );
  // Wrong secret, changed body, missing and malformed headers.
  assert.equal(
    verifyWebhookSignature({ secret: "other", rawBody: body, signatureHeader: header, now }).ok,
    false,
  );
  assert.equal(
    verifyWebhookSignature({
      secret,
      rawBody: `${body} `,
      signatureHeader: header,
      now,
    }).ok,
    false,
  );
  assert.deepEqual(
    verifyWebhookSignature({ secret, rawBody: body, signatureHeader: null, now }),
    { ok: false, reason: "missing" },
  );
  assert.deepEqual(
    verifyWebhookSignature({ secret, rawBody: body, signatureHeader: "hello", now }),
    { ok: false, reason: "malformed" },
  );
  assert.deepEqual(
    verifyWebhookSignature({
      secret,
      rawBody: body,
      signatureHeader: `t=${timestamp},v1=xyz`,
      now,
    }),
    { ok: false, reason: "malformed" },
  );
  // A correctly signed but old request is refused (replay guard).
  const oldHeader = signWebhookBody(secret, body, timestamp - 3600);
  assert.deepEqual(
    verifyWebhookSignature({ secret, rawBody: body, signatureHeader: oldHeader, now }),
    { ok: false, reason: "stale" },
  );
  // Inside the 5-minute window it still passes.
  const recentHeader = signWebhookBody(secret, body, timestamp - 240);
  assert.equal(
    verifyWebhookSignature({ secret, rawBody: body, signatureHeader: recentHeader, now }).ok,
    true,
  );
});

test("safe event types only keep short code-shaped labels", () => {
  assert.equal(safeEventType({ type: "invoice.paid" }), "invoice.paid");
  assert.equal(safeEventType({ event: "refund_created" }), "refund_created");
  assert.equal(safeEventType({ type: "x".repeat(101) }), "unknown");
  assert.equal(safeEventType({ type: "has spaces and secrets" }), "unknown");
  assert.equal(safeEventType({ type: 42 }), "unknown");
  assert.equal(safeEventType(null), "unknown");
  assert.equal(safeEventType([1, 2]), "unknown");
});

test("missing money tables are recognised as setup-needed", () => {
  assert.equal(isMissingMoneyTableError({ code: "42P01", message: "nope" }), true);
  assert.equal(isMissingMoneyTableError({ code: "PGRST205", message: "nope" }), true);
  assert.equal(
    isMissingMoneyTableError({ message: 'relation "subscriptions" does not exist' }),
    true,
  );
  assert.equal(isMissingMoneyTableError({ code: "23505", message: "duplicate" }), false);
  assert.equal(isMissingMoneyTableError(null), false);
  assert.equal(isMissingMoneyTableError("boom"), false);
});
