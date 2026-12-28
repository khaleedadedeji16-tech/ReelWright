import { Card } from "@/components/ui/card";
import type { Viewer } from "@/lib/auth/session";
import { loadPowerPage } from "@/lib/power/loaders";
import type { PowerRole } from "@/lib/power/validation";
import { ContentShell, LoadFailedCard } from "./content-shell";
import {
  PcHelperCard,
  PcPairingForm,
  RunPodConnectionCard,
  RunPodForm,
  StatusPill,
} from "./power-forms";

const savedMessages: Record<string, string> = {
  runpod: "RunPod saved. It is not ready yet: press Test connection. Saved does not mean ready.",
  "runpod-ready": "RunPod test passed. Your endpoint is healthy. A full test video still needs the locked recipe and RunPod box.",
  "runpod-test-failed": "RunPod test did not pass. Read the red message on the connection, fix it, then test again.",
  "runpod-removed": "RunPod connection and its locked key were removed from ReelWright.",
  "runpod-missing": "That RunPod connection was not found in your account.",
  "pc-removed": "PC disconnected. Its pairing token no longer works.",
};

export async function PowerPage({
  role,
  viewer,
  saved,
}: {
  role: PowerRole;
  viewer: Viewer;
  saved?: string;
}) {
  const data = await loadPowerPage(viewer);
  const runPodReady = data.gpuConnections.some((c) => c.status === "active");
  const pcReady = data.pcHelpers.some((h) => h.status === "ready" && h.is_ready);
  const anyReady = runPodReady || pcReady;

  return (
    <ContentShell
      role={role}
      activeHref={`/${role}/power`}
      title="Connect your power"
      subtitle="Use your own RunPod or your own PC. ReelWright never uses the owner's RunPod for your videos."
    >
      <div className="flex flex-wrap items-center gap-3">
        <StatusPill
          ready={anyReady}
          label={
            pcReady
              ? "Your PC is ready"
              : runPodReady
                ? "Your RunPod is ready"
                : "No power ready yet"
          }
        />
        <p className="text-sm text-muted">
          Green means tested and ready. Saved but untested stays red.
        </p>
      </div>

      {saved && savedMessages[saved] ? (
        <p role="status" className="rounded-control bg-success-soft px-3 py-2 text-sm">
          {savedMessages[saved]}
        </p>
      ) : null}

      {data.setupNeeded ? (
        <Card title="Power setup needs one database step">
          <p className="text-muted">
            Power tables are not set up in this database yet. The owner needs to run migrations
            0009 and 0010 in the test Supabase project, then refresh this page. Do not paste a
            real RunPod key until that is done and secret locking is set on the server.
          </p>
        </Card>
      ) : data.failed ? (
        <LoadFailedCard what="your power connections" />
      ) : (
        <>
          <Card title="Use my RunPod">
            <div className="space-y-5">
              <p className="text-muted">
                Add the ReelWright endpoint to your own RunPod account, then save its endpoint ID
                and a key made only for ReelWright. Test checks the endpoint health on the
                official RunPod API. It does not make a test video yet.
              </p>
              {data.gpuConnections.map((connection) => (
                <RunPodConnectionCard key={connection.id} role={role} connection={connection} />
              ))}
              <RunPodForm role={role} encryptionReady={data.encryptionReady} />
            </div>
          </Card>

          <Card title="Use my PC">
            <div className="space-y-5">
              <p className="text-muted">
                Pair the ReelWright Helper app on your PC with a one-time code. The Helper checks
                in, says if the PC is ready, and picks up only your queued jobs.
              </p>
              {data.pcHelpers.map((helper) => (
                <PcHelperCard key={helper.id} role={role} helper={helper} />
              ))}
              <PcPairingForm role={role} />
            </div>
          </Card>
        </>
      )}
    </ContentShell>
  );
}
