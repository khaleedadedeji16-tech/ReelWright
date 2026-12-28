import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import { formatDashboardDate } from "@/lib/dashboard/view-models";
import type { AdminMoneyData } from "@/lib/money/loaders";
import {
  formatPlanPrice,
  formatPrice,
  paymentStatusLabel,
  refundStatusLabel,
  subscriptionStatusLabel,
  FREE_PLAN_LIMITS,
} from "@/lib/money/validation";
import { LoadFailedCard } from "./content-shell";
import {
  AdminPlanForm,
  CancelSubscriptionForm,
  GrantFreeMonthForm,
} from "./money-admin-forms";

// Admin Money view: plans, subscriptions, payments and refunds, plus the
// honest state of checkout. Lists are bounded by the loader; when a cap
// is hit the page says so instead of pretending to show everything.

function statusTone(status: string): BadgeVariant {
  if (status === "active" || status === "trialing" || status === "succeeded") {
    return "success";
  }
  if (status === "past_due" || status === "pending" || status === "incomplete") {
    return "warning";
  }
  if (status === "failed") return "danger";
  return "neutral";
}

function cappedNote(capped: boolean, what: string) {
  return capped ? (
    <p className="mt-3 text-sm text-muted">
      Showing the newest {what} only — the list hit its limit.
    </p>
  ) : null;
}

export function AdminMoneyView({
  data,
  timeZone,
}: {
  data: AdminMoneyData;
  timeZone: string;
}) {
  return (
    <>
      {data.setupNeeded ? (
        <Card title="Money needs one setup step">
          <p className="text-muted">
            Money tables are not set up in this database yet. Run migration 0009 in the
            test Supabase project, then refresh this page. Plans, grants and history will
            work after that.
          </p>
        </Card>
      ) : data.failed ? (
        <LoadFailedCard what="money details" />
      ) : null}

      <Card title="Can people pay yet?">
        <div className="flex flex-col gap-2">
          <p>
            <Badge variant="warning">Checkout closed</Badge>
          </p>
          <p className="text-muted">{data.checkout.message}</p>
          {data.checkout.missing.length > 0 ? (
            <p className="text-sm text-muted">
              Still missing on the server: {data.checkout.missing.join(", ")}. Setting
              these alone does not open checkout — a payment provider still has to be
              chosen and connected in code.
            </p>
          ) : null}
          <p className="text-sm text-muted">
            Billing webhook: {data.webhookSecretSet
              ? "secret is set, so signed events are accepted but not applied (no provider adapter yet)."
              : "no secret set, so the webhook route refuses everything with a setup-needed answer."}{" "}
            ReelWright never takes or stores card details.
          </p>
          <p className="text-sm text-muted">
            Free limits for everyone with no plan: {FREE_PLAN_LIMITS.storyPlans} open
            story plans, {FREE_PLAN_LIMITS.aiHelperDaily} Ask Reel questions per day,{" "}
            {FREE_PLAN_LIMITS.connectedAccounts} connected accounts.
          </p>
        </div>
      </Card>

      <Card title="Plans">
        {data.plans.length === 0 ? (
          <EmptyState
            title="No plans yet"
            description="Create your first plan below. It stays hidden until you turn it on, and nobody can pay until a provider is connected."
          />
        ) : (
          <div className="flex flex-col gap-6">
            {data.plans.map((plan) => (
              <div key={plan.id} className="rounded-card border p-4">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <p className="font-heading text-base font-semibold">{plan.name}</p>
                  <Badge variant={plan.isActive ? "success" : "neutral"}>
                    {plan.isActive ? "Shown to users" : "Hidden"}
                  </Badge>
                  <span className="text-muted">
                    {plan.code} · {formatPlanPrice(plan)}
                  </span>
                </div>
                <AdminPlanForm plan={plan} />
              </div>
            ))}
          </div>
        )}
        {cappedNote(data.plansCapped, "plans")}
      </Card>

      <Card title="Create a plan">
        <AdminPlanForm />
      </Card>

      <Card title="Give a free month">
        <GrantFreeMonthForm users={data.users} plans={data.plans} />
        {cappedNote(data.usersCapped, "users in this picker")}
      </Card>

      <Card title="Subscriptions">
        {data.subscriptions.length === 0 ? (
          <p className="text-muted">
            No subscriptions yet. Granted free months and, later, paid plans will appear
            here.
          </p>
        ) : (
          <Table label="Subscriptions">
            <TableHead>
              <TableRow>
                <TableHeaderCell>User</TableHeaderCell>
                <TableHeaderCell>Plan</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>From</TableHeaderCell>
                <TableHeaderCell>Runs until</TableHeaderCell>
                <TableHeaderCell>Action</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.subscriptions.map((subscription) => (
                <TableRow key={subscription.id}>
                  <TableCell>{subscription.userName ?? "No name"}</TableCell>
                  <TableCell>
                    {subscription.planName ?? "Plan hidden"}
                    {subscription.provider === "manual" ? " (granted)" : ""}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusTone(subscription.status)}>
                      {subscriptionStatusLabel(subscription.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {formatDashboardDate(subscription.currentPeriodStart, timeZone)}
                  </TableCell>
                  <TableCell>
                    {formatDashboardDate(subscription.currentPeriodEnd, timeZone)}
                  </TableCell>
                  <TableCell>
                    {subscription.status === "cancelled" ||
                    subscription.status === "expired" ? (
                      "—"
                    ) : (
                      <CancelSubscriptionForm subscriptionId={subscription.id} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {cappedNote(data.subscriptionsCapped, "subscriptions")}
      </Card>

      <Card title="Payments">
        {data.payments.length === 0 ? (
          <p className="text-muted">No payments yet. Paid plans are not open.</p>
        ) : (
          <Table label="Payments">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>User</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Provider</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    {formatDashboardDate(payment.paidAt ?? payment.createdAt, timeZone)}
                  </TableCell>
                  <TableCell>{payment.userName ?? "No name"}</TableCell>
                  <TableCell>{formatPrice(payment.amountCents, payment.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={statusTone(payment.status)}>
                      {paymentStatusLabel(payment.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{payment.provider ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {cappedNote(data.paymentsCapped, "payments")}
      </Card>

      <Card title="Refunds">
        {data.refunds.length === 0 ? (
          <p className="text-muted">No refunds.</p>
        ) : (
          <Table label="Refunds">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>User</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Reason</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.refunds.map((refund) => (
                <TableRow key={refund.id}>
                  <TableCell>
                    {formatDashboardDate(refund.processedAt ?? refund.createdAt, timeZone)}
                  </TableCell>
                  <TableCell>{refund.userName ?? "No name"}</TableCell>
                  <TableCell>{formatPrice(refund.amountCents, refund.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={statusTone(refund.status)}>
                      {refundStatusLabel(refund.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{refund.reason ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {cappedNote(data.refundsCapped, "refunds")}
      </Card>
    </>
  );
}
