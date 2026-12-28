import { Suspense } from "react";
import { AccountSettingsPage } from "@/components/dashboard/account-settings-page";
import { ContentShell } from "@/components/dashboard/content-shell";
import { loadAccountSettings } from "@/lib/account/loaders";
import { requireAccess } from "@/lib/auth/session";

function getTimeZones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

async function SettingsContent() {
  const viewer = await requireAccess("/creator/settings");
  const data = await loadAccountSettings(viewer);
  return (
    <ContentShell
      role="creator"
      activeHref="/creator/settings"
      title="Settings"
      subtitle="Your name, time zone, account status, password and safety reports."
    >
      <AccountSettingsPage
        role="creator"
        email={viewer.email}
        data={data}
        timeZones={getTimeZones()}
      />
    </ContentShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SettingsContent />
    </Suspense>
  );
}
