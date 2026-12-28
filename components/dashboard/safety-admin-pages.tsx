import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDashboardDate } from "@/lib/dashboard/view-models";
import type {
  AccountSafetyData,
  PersonaQueueData,
} from "@/lib/safety/loaders";
import {
  accountStatusLabel,
  accountStatusTone,
  idCheckLabel,
  personaApprovalLabel,
} from "@/lib/safety/validation";
import {
  AccountStatusForm,
  IdCheckStatusForm,
  PersonaApprovalForm,
} from "./safety-admin-forms";

function shortId(value: string): string {
  return value.length > 8 ? value.slice(0, 8) : value;
}

function SetupCard({ what }: { what: string }) {
  return (
    <Card title={`${what} needs one setup step`}>
      <p className="text-muted">
        This part is not set up in this database yet. Run migration 0011 in
        the test Supabase project, then refresh this page.
      </p>
    </Card>
  );
}

function FailedCard({ what }: { what: string }) {
  return (
    <Card title={`We could not load ${what}`}>
      <p className="text-muted">
        Something went wrong while loading. Please refresh the page.
      </p>
    </Card>
  );
}

/** Persona approval queue: waiting personas first. */
export function PersonaQueueView({
  data,
  timeZone,
}: {
  data: PersonaQueueData;
  timeZone: string;
}) {
  if (data.state === "setupNeeded") return <SetupCard what="Persona approval" />;
  if (data.state === "failed") return <FailedCard what="personas" />;
  return (
    <section aria-labelledby="persona-queue" className="flex flex-col gap-4">
      <div>
        <h3 id="persona-queue" className="font-heading text-lg font-semibold">
          Persona approval queue
        </h3>
        <p className="mt-1 text-muted">
          Waiting personas first. Approving a persona is one of the three
          Fanvue locks; the age check must also pass before Fanvue-only work
          unlocks. Editing a persona sends it back to waiting.
        </p>
        {data.capped ? (
          <p className="mt-1 text-muted">
            Showing the newest 100 personas. Older ones are not shown.
          </p>
        ) : null}
      </div>
      {data.personas.length === 0 ? (
        <EmptyState
          title="No personas yet"
          description="Fanvue personas will appear here for approval."
        />
      ) : (
        data.personas.map((persona) => (
          <Card
            key={persona.id}
            title={`${persona.name} · ${formatDashboardDate(persona.createdAt, timeZone)}`}
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  persona.approvalStatus === "approved"
                    ? "success"
                    : persona.approvalStatus === "rejected"
                      ? "danger"
                      : "warning"
                }
              >
                {personaApprovalLabel(persona.approvalStatus)}
              </Badge>
              <Badge variant={persona.ageConfirmed ? "success" : "warning"}>
                {persona.ageConfirmed ? "18+ confirmed" : "18+ not confirmed"}
              </Badge>
              <Badge
                variant={persona.idCheckStatus === "passed" ? "success" : "warning"}
              >
                {idCheckLabel(persona.idCheckStatus)}
              </Badge>
              <Badge variant="neutral">
                {persona.kind === "verified_self" ? "Verified self" : "AI character"}
              </Badge>
            </div>
            <dl className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="font-medium">Owner</dt>
                <dd className="text-muted">
                  {persona.ownerName ?? "No name yet"} ({shortId(persona.userId)})
                  {persona.ownerRole ? ` · ${persona.ownerRole}` : ""}
                </dd>
              </div>
              <div>
                <dt className="font-medium">Last changed</dt>
                <dd className="text-muted">
                  {formatDashboardDate(persona.updatedAt, timeZone)}
                </dd>
              </div>
            </dl>
            {persona.lookDescription ? (
              <p className="mb-4 whitespace-pre-wrap rounded-control bg-background px-3 py-2.5">
                {persona.lookDescription}
              </p>
            ) : (
              <p className="mb-4 text-muted">No look description written yet.</p>
            )}
            <PersonaApprovalForm
              personaId={persona.id}
              approvalStatus={persona.approvalStatus}
            />
          </Card>
        ))
      )}
    </section>
  );
}

/**
 * Account safety list: age-check status plus warn/block/close/reactivate
 * for every account. Used on Admin Safety and Admin Users.
 */
export function AccountSafetyListView({
  data,
  timeZone,
}: {
  data: AccountSafetyData;
  timeZone: string;
}) {
  if (data.state === "setupNeeded") return <SetupCard what="Account safety" />;
  if (data.state === "failed") return <FailedCard what="account safety" />;
  return (
    <section aria-labelledby="account-safety" className="flex flex-col gap-4">
      <div>
        <h3 id="account-safety" className="font-heading text-lg font-semibold">
          Account safety
        </h3>
        <p className="mt-1 text-muted">
          Record age-check results and warn, block, close or reactivate
          accounts. Blocked and closed accounts cannot make or post, but
          Settings and Help stay open so they can appeal. Every change is
          written to the audit log. Only the age-check status is stored,
          never ID documents.
        </p>
        {data.capped ? (
          <p className="mt-1 text-muted">
            Showing the newest 100 accounts. Older ones are not shown.
          </p>
        ) : null}
      </div>
      {data.users.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          description="People will appear here after they sign up."
        />
      ) : (
        data.users.map((user) => (
          <Card
            key={user.id}
            title={`${user.displayName ?? "No name yet"} · joined ${formatDashboardDate(user.createdAt, timeZone)}`}
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge variant={accountStatusTone(user.accountStatus)}>
                {accountStatusLabel(user.accountStatus)}
              </Badge>
              <Badge variant="neutral">
                {user.warningCount} warning{user.warningCount === 1 ? "" : "s"}
              </Badge>
              <Badge variant={user.ageConfirmed ? "success" : "neutral"}>
                {user.ageConfirmed ? "18+ confirmed" : "18+ not confirmed"}
              </Badge>
              <Badge variant={user.idCheckStatus === "passed" ? "success" : "warning"}>
                {idCheckLabel(user.idCheckStatus)}
              </Badge>
              {user.isAdmin ? <Badge variant="info">Admin</Badge> : null}
              {user.deleteRequestedAt ? (
                <Badge variant="danger">Delete requested</Badge>
              ) : null}
            </div>
            <dl className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="font-medium">Account</dt>
                <dd className="text-muted">
                  {shortId(user.id)} · {user.role ?? "No role picked yet"} ·{" "}
                  {user.plan} plan
                </dd>
              </div>
              <div>
                <dt className="font-medium">Block / close reason</dt>
                <dd className="text-muted">
                  {user.blockedReason ?? "No reason recorded."}
                  {user.blockedAt
                    ? ` Blocked ${formatDashboardDate(user.blockedAt, timeZone)}.`
                    : ""}
                  {user.closedAt
                    ? ` Closed ${formatDashboardDate(user.closedAt, timeZone)}.`
                    : ""}
                  {user.deleteRequestedAt
                    ? ` Delete asked ${formatDashboardDate(user.deleteRequestedAt, timeZone)}.`
                    : ""}
                </dd>
              </div>
            </dl>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <IdCheckStatusForm userId={user.id} idCheckStatus={user.idCheckStatus} />
              <AccountStatusForm userId={user.id} isAdmin={user.isAdmin} />
            </div>
          </Card>
        ))
      )}
    </section>
  );
}
