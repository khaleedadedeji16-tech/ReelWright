import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AccountSettingsData } from "@/lib/account/loaders";
import type { AccountRole } from "@/lib/account/validation";
import { logOut } from "@/lib/auth/actions";
import { ROLE_LABELS } from "@/lib/auth/roles";
import {
  accountStatusLabel,
  accountStatusTone,
  idCheckLabel,
} from "@/lib/safety/validation";
import {
  AccountSettingsForm,
  DeleteAccountRequestForm,
} from "./account-forms";
import {
  AccountStatusBanner,
  FanvueLockSummary,
  FanvueSeparationWarning,
} from "./safety-banners";
import { SafetyReportForm } from "./safety-report-form";

/**
 * Shared Settings page body for all three roles: name/time zone, account
 * summary, password and log-out, safety report, and delete request.
 * Email, role, plan, age and account status are read-only here; they
 * change only through their own safe steps or the owner.
 */
export function AccountSettingsPage({
  role,
  email,
  data,
  timeZones,
}: {
  role: AccountRole;
  email: string | null;
  data: AccountSettingsData;
  timeZones: string[];
}) {
  const safety = data.safety;
  return (
    <>
      <AccountStatusBanner
        accountStatus={safety.accountStatus}
        warningCount={safety.warningCount}
        blockedReason={safety.blockedReason}
        setupNeeded={safety.setupNeeded}
      />

      <Card title="Your details">
        <AccountSettingsForm
          role={role}
          displayName={data.displayName}
          timeZone={data.timeZone}
          timeZones={timeZones}
        />
      </Card>

      <Card title="Account summary">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-medium">Email</dt>
            <dd className="text-muted">
              {email ?? "No email on this account."} Email cannot be changed
              here yet; contact the owner through Help if it is wrong.
            </dd>
          </div>
          <div>
            <dt className="font-medium">Role</dt>
            <dd className="text-muted">
              {data.role && data.role in ROLE_LABELS
                ? ROLE_LABELS[data.role as AccountRole]
                : "Not picked yet"}
              . Roles are picked once; contact the owner through Help to
              change yours.
            </dd>
          </div>
          <div>
            <dt className="font-medium">Plan</dt>
            <dd className="text-muted">{data.plan}</dd>
          </div>
          <div>
            <dt className="font-medium">Account status</dt>
            <dd>
              <Badge variant={accountStatusTone(safety.accountStatus)}>
                {accountStatusLabel(safety.accountStatus)}
              </Badge>{" "}
              <span className="text-muted">
                {safety.warningCount} warning
                {safety.warningCount === 1 ? "" : "s"}
              </span>
            </dd>
          </div>
          <div>
            <dt className="font-medium">Age</dt>
            <dd className="text-muted">
              {safety.ageConfirmed
                ? "You confirmed you are 18 or older."
                : "18+ not confirmed."}{" "}
              {idCheckLabel(safety.idCheckStatus)}. Only the result is
              stored, never ID documents.
            </dd>
          </div>
          {data.isAdmin ? (
            <div>
              <dt className="font-medium">Admin</dt>
              <dd className="text-muted">This account can open the admin room.</dd>
            </div>
          ) : null}
        </dl>
      </Card>

      {role === "fanvue" ? (
        <>
          <FanvueLockSummary
            ageConfirmed={safety.ageConfirmed}
            idCheckStatus={safety.idCheckStatus}
            approvedPersonaCount={data.approvedPersonaCount}
          />
          <FanvueSeparationWarning />
        </>
      ) : null}

      <Card title="Password and sessions">
        <p className="mb-4 text-muted">
          Set a new password now. Changing your password ends your other
          signed-in sessions. If this session is too old, you will be asked
          to log out and use the “Forgot password” email link instead.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/reset-password" className={buttonStyles({ variant: "secondary" })}>
            Set a new password
          </Link>
          <form action={logOut}>
            <Button type="submit" variant="secondary">
              Log out everywhere
            </Button>
          </form>
        </div>
        <p className="mt-4 text-muted">
          Log out everywhere ends your session on every device, including
          this one.
        </p>
      </Card>

      <Card title="Report a safety problem">
        <SafetyReportForm role={role} />
      </Card>

      <Card title="Delete my account">
        <DeleteAccountRequestForm
          role={role}
          alreadyRequested={data.deleteRequested}
        />
      </Card>
    </>
  );
}
