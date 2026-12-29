import Link from "next/link";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import type { Viewer } from "@/lib/auth/session";
import { formatDashboardDate } from "@/lib/dashboard/view-models";
import { planGenerationLines } from "@/lib/generation/catalog";
import { loadMoneyPage } from "@/lib/money/loaders";
import {
  formatPlanPrice,
  formatPrice,
  paymentStatusLabel,
  refundStatusLabel,
  subscriptionStatusLabel,
  usageRows,
  type MoneyRole,
  type PaymentStatus,
  type PlanView,
  type RefundStatus,
  type SubscriptionStatus,
} from "@/lib/money/validation";
import { ContentShell, LoadFailedCard } from "./content-shell";
import { CheckoutForm } from "./money-forms";

// Shared Plans page for all three roles. It only shows loader data:
// the user's current plan and limits, how much they have used, the
// active plans, and their own payment/refund history. Checkout stays
// closed and honest until a payment provider is connected.

function subscriptionTone(status: SubscriptionStatus): BadgeVariant {
  if (status === "active" || status === "trialing") return "success";
  if (status === "past_due" || status === "incomplete") return "warning";
  return "neutral";
}

function paymentTone(status: PaymentStatus): BadgeVariant {
  if (status === "succeeded") return "success";
  if (status === "failed") return "danger";
  if (status === "pending") return "warning";
  return "neutral";
}

function refundTone(status: RefundStatus): BadgeVariant {
  if (status === "succeeded") return "success";
  if (status === "failed") return "danger";
  if (status === "pending") return "warning";
  return "neutral";
}

function limitWords(value: number | null, noun: string): string {
  return value === null ? `No limit on ${noun}` : `${value} ${noun}`;
}

function PlanCard({
  role,
  plan,
  isCurrent,
  checkoutMessage,
}: {
  role: MoneyRole;
  plan: PlanView;
  isCurrent: boolean;
  checkoutMessage: string;
}) {
  return (
    <Card
      title={plan.name}
      action={isCurrent ? <Badge variant="success">Your plan now</Badge> : undefined}
    >
      <div className="flex flex-col gap-3">
        <p className="font-heading text-2xl font-semibold">{formatPlanPrice(plan)}</p>
        {plan.description ? <p className="text-muted">{plan.description}</p> : null}
        {plan.trialDays > 0 && plan.priceCents > 0 ? (
          <p className="text-sm text-muted">{plan.trialDays} days free at the start.</p>
        ) : null}
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{limitWords(plan.limits.storyPlans, "open story plans")}</li>
          <li>{limitWords(plan.limits.aiHelperDaily, "Ask Reel questions per day")}</li>
          <li>{limitWords(plan.limits.connectedAccounts, "connected accounts")}</li>
          {planGenerationLines(plan.code).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          Images are included on every plan, in any style. You always use your own RunPod or PC
          for generation, so plan prices never include graphics-card time.
        </p>
        {isCurrent ? (
          <p className="text-sm text-success-text">This is the plan you are on now.</p>
        ) : plan.priceCents <= 0 ? (
          <p className="text-sm text-muted">Everyone starts here. Nothing to pay.</p>
        ) : (
          <CheckoutForm
            role={role}
            planId={plan.id}
            planName={plan.name}
            message={checkoutMessage}
          />
        )}
      </div>
    </Card>
  );
}

export async function MoneyPage({ role, viewer }: { role: MoneyRole; viewer: Viewer }) {
  const data = await loadMoneyPage(viewer);
  const rows = usageRows(data.limits, data.usage);
  const helpHref = `/${role}/help?kind=money&pagePath=${encodeURIComponent(`/${role}/plans`)}`;

  return (
    <ContentShell
      role={role}
      activeHref={`/${role}/plans`}
      title="Plans and money"
      subtitle="Your plan, what you have used, and your payment history. Paid plans are not open yet."
    >
      {data.setupNeeded ? (
        <Card title="Plans need one setup step">
          <p className="text-muted">
            Plan tables are not set up in this database yet. The owner needs to run migration
            0009 in the test Supabase project, then refresh this page. You are on the free
            limits below in the meantime, and nothing is blocked by this.
          </p>
        </Card>
      ) : data.failed ? (
        <LoadFailedCard what="your plan details" />
      ) : null}

      <Card title="Your plan now">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-heading text-2xl font-semibold">{data.limitsPlanName}</p>
            {data.current ? (
              <Badge variant={subscriptionTone(data.current.status)}>
                {subscriptionStatusLabel(data.current.status)}
              </Badge>
            ) : (
              <Badge variant="info">Free limits</Badge>
            )}
            {data.current?.provider === "manual" ? (
              <Badge variant="neutral">Given by the owner</Badge>
            ) : null}
          </div>
          {data.current?.currentPeriodEnd ? (
            <p className="text-muted">
              {data.current.cancelAtPeriodEnd
                ? "This plan stops on "
                : "This plan runs until "}
              {formatDashboardDate(data.current.currentPeriodEnd, viewer.timeZone)}. After
              that you go back to the free limits. Your work is never deleted.
            </p>
          ) : data.isFree ? (
            <p className="text-muted">
              You are on the free limits. Paid plans are not open yet, so there is nothing
              to pay and no card is asked for.
            </p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            {rows.map(({ key, label, check }) => (
              <div key={key} className="flex flex-col gap-2">
                <p className="text-sm font-medium">{label}</p>
                {check.limit === null ? (
                  <p className="text-muted">No limit. Used so far: {check.used}.</p>
                ) : (
                  <>
                    <ProgressBar
                      value={Math.min(check.used, check.limit)}
                      max={Math.max(check.limit, 1)}
                      label={`${label}: ${check.used} of ${check.limit} used`}
                    />
                    <p className={check.allowed ? "text-muted" : "text-warning-text"}>
                      {check.used} of {check.limit} used
                      {check.allowed
                        ? check.remaining !== null
                          ? ` · ${check.remaining} left`
                          : ""
                        : " · limit reached"}
                    </p>
                  </>
                )}
              </div>
            ))}
          </div>
          <p className="text-sm text-muted">
            Open story plans are drafts, active and paused plans; finished ones do not
            count. Ask Reel questions reset each day (UTC). Revoked connected accounts do
            not count.
          </p>
        </div>
      </Card>

      <div className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-semibold">Plans</h2>
        {data.plans.length === 0 ? (
          <EmptyState
            title="No paid plans to show yet"
            description="The owner has not published any plans. You keep the free limits above."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.plans.map((plan) => (
              <PlanCard
                key={plan.id}
                role={role}
                plan={plan}
                isCurrent={data.currentPlan?.id === plan.id}
                checkoutMessage={data.checkout.message}
              />
            ))}
          </div>
        )}
      </div>

      <Card title="Payments">
        {data.payments.length === 0 ? (
          <p className="text-muted">
            No payments yet. When paid plans open, every payment and receipt will be listed
            here. ReelWright never stores your card details.
          </p>
        ) : (
          <Table label="Your payments">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Receipt</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    {formatDashboardDate(payment.paidAt ?? payment.createdAt, viewer.timeZone)}
                  </TableCell>
                  <TableCell>{formatPrice(payment.amountCents, payment.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={paymentTone(payment.status)}>
                      {paymentStatusLabel(payment.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {payment.receiptUrl ? (
                      <a
                        href={payment.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        Receipt
                      </a>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card title="Refunds">
        {data.refunds.length === 0 ? (
          <p className="text-muted">No refunds. If money is ever sent back to you, it will be listed here.</p>
        ) : (
          <Table label="Your refunds">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Amount</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Reason</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.refunds.map((refund) => (
                <TableRow key={refund.id}>
                  <TableCell>
                    {formatDashboardDate(refund.processedAt ?? refund.createdAt, viewer.timeZone)}
                  </TableCell>
                  <TableCell>{formatPrice(refund.amountCents, refund.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={refundTone(refund.status)}>
                      {refundStatusLabel(refund.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>{refund.reason ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card title="Money problem?">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-muted">
            Charged by mistake, plan looks wrong, or a refund is missing? Message the owner
            directly and it will be looked at.
          </p>
          <Link href={helpHref} className={buttonStyles({ variant: "secondary" })}>
            Ask for money help
          </Link>
        </div>
      </Card>
    </ContentShell>
  );
}
