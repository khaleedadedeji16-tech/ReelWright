import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountStatusBanner } from "@/components/dashboard/safety-banners";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CenteredPage } from "@/components/ui/centered-page";
import { Skeleton } from "@/components/ui/skeleton";
import { logOut } from "@/lib/auth/actions";
import { requireAccess } from "@/lib/auth/session";
import { loadAccountSafety } from "@/lib/safety/server";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Welcome | ReelWright" };

function getTimeZones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

async function Onboarding() {
  // Only for logged-in users who have not picked a role yet. An admin
  // with no role may also open this page, but is never forced here.
  const viewer = await requireAccess("/onboarding");
  const supabase = await createClient();
  const safety = await loadAccountSafety(supabase, viewer.id);
  const paused =
    !viewer.isAdmin &&
    (safety.accountStatus === "blocked" || safety.accountStatus === "closed");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-background px-3 py-2.5">
        <p className="text-muted">
          Signed in as{" "}
          <span className="font-medium text-foreground">
            {viewer.email ?? "your account"}
          </span>
          . Wrong account?
        </p>
        <form action={logOut}>
          <Button type="submit" variant="secondary" size="sm">
            Log out and switch account
          </Button>
        </form>
      </div>
      <AccountStatusBanner
        accountStatus={safety.accountStatus}
        warningCount={safety.warningCount}
        blockedReason={safety.blockedReason}
        setupNeeded={safety.setupNeeded}
      />
      {viewer.isAdmin ? (
        <p className="text-muted">
          This is an admin account. You can open the admin room without
          picking a role, or pick one below for your own dashboard.{" "}
          <Link href="/admin" className={buttonStyles({ variant: "secondary", size: "sm" })}>
            Open admin room
          </Link>
        </p>
      ) : null}
      {paused ? (
        <p className="text-muted">
          This account is {safety.accountStatus}, so setup is paused. Log out
          above, or contact the owner to appeal.
        </p>
      ) : (
        <OnboardingForm
          defaultDisplayName={viewer.displayName ?? ""}
          timeZones={getTimeZones()}
        />
      )}
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <CenteredPage wide>
      <Card>
        <h1 className="font-heading text-2xl font-semibold">Welcome to ReelWright</h1>
        <p className="mt-1 mb-6 text-muted">
          Tell us a little about you so we can set up the right dashboard.
        </p>
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <Onboarding />
        </Suspense>
      </Card>
    </CenteredPage>
  );
}
