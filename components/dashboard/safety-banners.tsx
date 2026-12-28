import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  accountStatusLabel,
  accountStatusTone,
  checkFanvueAdultLock,
  idCheckLabel,
  personaApprovalLabel,
  type AccountStatus,
} from "@/lib/safety/validation";

/**
 * Plain account-status banner for Settings (and onboarding). Warned
 * accounts can still work; blocked/closed accounts are told what is
 * paused and that Settings/Help stay open for an appeal.
 */
export function AccountStatusBanner({
  accountStatus,
  warningCount,
  blockedReason,
  setupNeeded = false,
}: {
  accountStatus: AccountStatus;
  warningCount: number;
  blockedReason: string | null;
  setupNeeded?: boolean;
}) {
  if (setupNeeded) {
    return (
      <Card title="Account safety needs one setup step">
        <p className="text-muted">
          Account status is not set up in this database yet. The owner needs to
          run migration 0011 in the test Supabase project. Until then every
          account is treated as active.
        </p>
      </Card>
    );
  }
  if (accountStatus === "active" && warningCount === 0) return null;
  const tone =
    accountStatus === "warned"
      ? "bg-warning-soft text-warning-text"
      : accountStatus === "active"
        ? "bg-success-soft text-success-text"
        : "bg-danger-soft text-danger-text";
  return (
    <section
      aria-label="Account status"
      className={`rounded-card p-5 ${tone}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-heading text-base font-semibold">
          Account status: {accountStatusLabel(accountStatus)}
        </h3>
        <Badge variant={accountStatusTone(accountStatus)}>
          {warningCount} warning{warningCount === 1 ? "" : "s"}
        </Badge>
      </div>
      {accountStatus === "warned" ? (
        <p className="mt-2">
          You have a warning on this account. You can keep working, but please
          follow the safety rules. More problems can lead to a block.
        </p>
      ) : null}
      {accountStatus === "blocked" || accountStatus === "closed" ? (
        <p className="mt-2">
          Making videos and planning posts are paused for this account.
          Settings and Help stay open so you can contact the owner and appeal.
        </p>
      ) : null}
      {blockedReason ? (
        <p className="mt-2">
          <span className="font-medium">Reason given:</span> {blockedReason}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The two-boxes warning: public promo and Fanvue-only work never mix.
 * Shown on Fanvue settings/persona surfaces; Posts and story pages carry
 * their own wording and the server enforces the same rule.
 */
export function FanvueSeparationWarning() {
  return (
    <Card title="Keep the two boxes apart">
      <p className="text-muted">
        <span className="font-medium text-foreground">Public promo</span> posts
        go to public apps only and never include Fanvue.{" "}
        <span className="font-medium text-foreground">Fanvue-only</span> posts
        go to Fanvue only and never include public apps. ReelWright keeps them
        in separate boxes and will not save a post that mixes them.
      </p>
    </Card>
  );
}

/** Fanvue lock summary: 18+ declaration, age check, persona approval. */
export function FanvueLockSummary({
  ageConfirmed,
  idCheckStatus,
  approvedPersonaCount,
}: {
  ageConfirmed: boolean;
  idCheckStatus: string;
  approvedPersonaCount: number | null;
}) {
  const personaApproved = (approvedPersonaCount ?? 0) > 0;
  const lock = checkFanvueAdultLock({
    ageConfirmed,
    idCheckStatus,
    personaApprovalStatus: personaApproved ? "approved" : "pending",
  });
  return (
    <Card title="Fanvue safety lock">
      <ul className="flex flex-col gap-2">
        <li className="flex flex-wrap items-center gap-2">
          <Badge variant={ageConfirmed ? "success" : "warning"}>
            {ageConfirmed ? "18+ confirmed by you" : "18+ not confirmed"}
          </Badge>
          <span className="text-muted">
            Your own declaration. This is not an ID check.
          </span>
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <Badge variant={idCheckStatus === "passed" ? "success" : "warning"}>
            {idCheckLabel(idCheckStatus)}
          </Badge>
          <span className="text-muted">
            Only the result is stored here, never ID documents.
          </span>
        </li>
        <li className="flex flex-wrap items-center gap-2">
          <Badge variant={personaApproved ? "success" : "warning"}>
            {personaApprovalLabel(personaApproved ? "approved" : "pending")}
          </Badge>
          <span className="text-muted">
            {approvedPersonaCount === null
              ? "A persona must be approved by the owner."
              : `${approvedPersonaCount} approved persona${approvedPersonaCount === 1 ? "" : "s"}.`}
          </span>
        </li>
      </ul>
      <p className="mt-4 text-muted">
        {lock.ok
          ? "All three checks pass, so Fanvue-only making and posting are unlocked."
          : `Fanvue-only making and posting stay locked until you ${lock.missing.join(", ")}. Public promo planning still works.`}
      </p>
    </Card>
  );
}
