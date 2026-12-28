"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelAdminSubscription,
  grantFreeMonth,
  saveAdminPlan,
  type MoneyActionState,
} from "@/lib/money/actions";
import type { AdminMoneyUser } from "@/lib/money/loaders";
import { centsToPriceInput, type PlanView } from "@/lib/money/validation";

const initialState: MoneyActionState = {};

type Action = (
  previous: MoneyActionState,
  formData: FormData,
) => Promise<MoneyActionState>;

// Controlled forms submit through onSubmit (see CLAUDE.md): otherwise the
// browser clears the choices when the server returns an error.
function useMoneyForm(action: Action) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function Messages({ state }: { state: MoneyActionState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2.5 text-success-text">
          {state.saved}
        </p>
      ) : null}
    </>
  );
}

function limitInput(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Create a plan, or edit the plan passed in. Metadata only, no provider. */
export function AdminPlanForm({ plan }: { plan?: PlanView }) {
  const { state, formAction, pending, handleSubmit } = useMoneyForm(saveAdminPlan);
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [billingInterval, setBillingInterval] = useState(plan?.billingInterval ?? "month");
  const [price, setPrice] = useState(plan ? centsToPriceInput(plan.priceCents) : "");
  const [currency, setCurrency] = useState(plan?.currency ?? "USD");
  const [trialDays, setTrialDays] = useState(String(plan?.trialDays ?? 0));
  const [storyPlanLimit, setStoryPlanLimit] = useState(limitInput(plan?.limits.storyPlans));
  const [aiHelperDailyLimit, setAiHelperDailyLimit] = useState(
    limitInput(plan?.limits.aiHelperDaily),
  );
  const [connectedAccountLimit, setConnectedAccountLimit] = useState(
    limitInput(plan?.limits.connectedAccounts),
  );
  const [sortOrder, setSortOrder] = useState(String(plan?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(plan?.isActive ?? false);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Plan name (people see this)"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
          maxLength={80}
          required
        />
        <Input
          label="Plan code (small letters, for example starter-monthly)"
          name="code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={errors.code}
          maxLength={64}
          required
        />
      </div>
      <Textarea
        label="Description (optional)"
        name="description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        error={errors.description}
        maxLength={500}
        rows={2}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Price (0 = free)"
          name="price"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          error={errors.price}
          inputMode="decimal"
          placeholder="12.50"
          required
        />
        <Input
          label="Currency (USD, GBP…)"
          name="currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          error={errors.currency}
          maxLength={3}
          required
        />
        <Select
          label="Paid every"
          name="billingInterval"
          value={billingInterval}
          onChange={(event) => setBillingInterval(event.target.value as "month" | "year")}
          error={errors.billingInterval}
        >
          <option value="month">Month</option>
          <option value="year">Year</option>
        </Select>
        <Input
          label="Free trial days (0–90)"
          name="trialDays"
          value={trialDays}
          onChange={(event) => setTrialDays(event.target.value)}
          error={errors.trialDays}
          inputMode="numeric"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Open story plans (empty = no limit)"
          name="storyPlanLimit"
          value={storyPlanLimit}
          onChange={(event) => setStoryPlanLimit(event.target.value)}
          error={errors.storyPlanLimit}
          inputMode="numeric"
        />
        <Input
          label="Ask Reel questions per day (empty = no limit)"
          name="aiHelperDailyLimit"
          value={aiHelperDailyLimit}
          onChange={(event) => setAiHelperDailyLimit(event.target.value)}
          error={errors.aiHelperDailyLimit}
          inputMode="numeric"
        />
        <Input
          label="Connected accounts (empty = no limit)"
          name="connectedAccountLimit"
          value={connectedAccountLimit}
          onChange={(event) => setConnectedAccountLimit(event.target.value)}
          error={errors.connectedAccountLimit}
          inputMode="numeric"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Order on the Plans page (smaller first)"
          name="sortOrder"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
          error={errors.sortOrder}
          inputMode="numeric"
        />
        <Checkbox
          label="Show this plan to users"
          name="isActive"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
        />
      </div>
      <p className="text-sm text-muted">
        Turning a plan on only shows it. Nobody can pay until a payment provider is
        connected, and prices here take no money by themselves.
      </p>
      <Button type="submit" loading={pending} className="self-start">
        {plan ? "Save plan" : "Create plan"}
      </Button>
    </form>
  );
}

/** Give one user one free month of one plan. No payment is taken. */
export function GrantFreeMonthForm({
  users,
  plans,
}: {
  users: AdminMoneyUser[];
  plans: PlanView[];
}) {
  const { state, formAction, pending, handleSubmit } = useMoneyForm(grantFreeMonth);
  const [userId, setUserId] = useState("");
  const [planId, setPlanId] = useState("");
  const disabled = users.length === 0 || plans.length === 0;
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Messages state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="User"
          name="userId"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          required
        >
          <option value="">Choose a user…</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.displayName ?? "No name"} ({user.role ?? "no role"} · {user.plan})
            </option>
          ))}
        </Select>
        <Select
          label="Plan"
          name="planId"
          value={planId}
          onChange={(event) => setPlanId(event.target.value)}
          required
        >
          <option value="">Choose a plan…</option>
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name} ({plan.code}){plan.isActive ? "" : " — hidden"}
            </option>
          ))}
        </Select>
      </div>
      <p className="text-sm text-muted">
        This creates or extends an owner-granted month. If the user already has granted
        time running, the month is added to the end of it. No payment is taken and no
        card is asked for.
      </p>
      <Button type="submit" loading={pending} disabled={disabled} className="self-start">
        Give a free month
      </Button>
      {disabled ? (
        <p className="text-sm text-muted">Create a plan first, then you can grant it.</p>
      ) : null}
    </form>
  );
}

/** Cancel one subscription record, with a confirm step. */
export function CancelSubscriptionForm({ subscriptionId }: { subscriptionId: string }) {
  const [confirming, setConfirming] = useState(false);
  const { state, formAction, pending, handleSubmit } = useMoneyForm(cancelAdminSubscription);
  if (!confirming && !state.error && !state.saved) {
    return (
      <Button type="button" size="sm" variant="secondary" onClick={() => setConfirming(true)}>
        Cancel
      </Button>
    );
  }
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-2" noValidate>
      <Messages state={state} />
      <input type="hidden" name="id" value={subscriptionId} />
      {confirming ? (
        <>
          <p className="text-muted">
            Cancel this subscription now? The user goes back to the free limits. Their
            work is not deleted.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={pending}>
              Yes, cancel it
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}
