"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createPcPairingCode,
  disconnectPcHelper,
  disconnectRunPod,
  renamePcHelper,
  saveRunPodConnection,
  testRunPodConnection,
  type PowerFormState,
} from "@/lib/power/actions";
import { plainPowerError, type PowerRole } from "@/lib/power/validation";
import type { GpuConnection, PcHelper } from "@/lib/power/loaders";

const initialState: PowerFormState = {};

function FormMessage({ state }: { state: PowerFormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger-text">
        {state.error}
      </p>
    );
  }
  if (state.saved) {
    return (
      <p role="status" className="rounded-control bg-success-soft px-3 py-2 text-sm">
        {state.saved}
      </p>
    );
  }
  return null;
}

export function StatusPill({ ready, label }: { ready: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
      <span
        aria-hidden="true"
        className={ready ? "rw-pulse-dot size-2.5 rounded-pill bg-success-text" : "size-2.5 rounded-pill bg-danger-text"}
      />
      {label}
    </span>
  );
}

export function RunPodForm({ role, encryptionReady }: { role: PowerRole; encryptionReady: boolean }) {
  const [state, action, pending] = useActionState(saveRunPodConnection, initialState);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="role" value={role} />
      <FormMessage state={state} />
      {!encryptionReady ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger-text">
          Secret locking is not set up on the server yet, so ReelWright will not save a RunPod key.
          The owner must set the encryption key first. No key is stored in plain text.
        </p>
      ) : null}
      <Input
        label="Name"
        name="displayName"
        placeholder="My RunPod"
        maxLength={80}
        error={state.fieldErrors?.displayName}
      />
      <Input
        label="RunPod endpoint ID"
        name="endpointId"
        placeholder="Paste only the ID, not a web address"
        autoComplete="off"
        required
        error={state.fieldErrors?.endpointId}
      />
      <div className="space-y-2">
        <Input
          label="Dedicated RunPod API key"
          name="apiKey"
          type="password"
          placeholder="Key made only for ReelWright"
          autoComplete="new-password"
          required
          error={state.fieldErrors?.apiKey}
        />
        <p className="text-sm text-muted">
          Make a new key in RunPod only for ReelWright. It is locked before saving, never shown
          again, and you can remove it here or delete it in RunPod at any time. You pay RunPod;
          ReelWright does not use the owner&apos;s RunPod for your videos.
        </p>
      </div>
      <Button type="submit" disabled={pending || !encryptionReady}>
        {pending ? "Saving…" : "Save my RunPod"}
      </Button>
    </form>
  );
}

export function RunPodConnectionCard({ role, connection }: { role: PowerRole; connection: GpuConnection }) {
  const ready = connection.status === "active";
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">{connection.display_name || "My RunPod"}</h3>
          <p className="text-sm text-muted">
            Endpoint ID: {connection.endpoint_id || "not saved"} · Key saved and locked (never shown)
          </p>
        </div>
        <StatusPill
          ready={ready}
          label={ready ? "RunPod tested and ready" : "Saved, not ready yet"}
        />
      </div>
      <p className="text-sm text-muted">
        {ready
          ? "The endpoint health test passed. A full test video still needs the locked recipe and RunPod box."
          : plainPowerError(connection.last_error_code)}
      </p>
      {connection.last_checked_at ? (
        <p className="text-xs text-muted">
          Last test: {new Date(connection.last_checked_at).toLocaleString()}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <form action={testRunPodConnection}>
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={connection.id} />
          <Button type="submit" variant="secondary">
            Test connection
          </Button>
        </form>
        <form
          action={disconnectRunPod}
          onSubmit={(event) => {
            if (!window.confirm("Remove this RunPod connection and its locked key from ReelWright?")) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={connection.id} />
          <Button type="submit" variant="ghost">
            Remove
          </Button>
        </form>
      </div>
    </Card>
  );
}

export function PcPairingForm({ role }: { role: PowerRole }) {
  const [state, action, pending] = useActionState(createPcPairingCode, initialState);
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="role" value={role} />
        <FormMessage state={state} />
        <Input
          label="PC name"
          name="name"
          placeholder="My PC"
          maxLength={80}
          error={state.fieldErrors?.name}
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Making code…" : "Make pairing code"}
        </Button>
      </form>
      {state.pairingCode ? (
        <div className="rounded-control border p-4 text-center">
          <p className="text-sm text-muted">
            Code for {state.pairingHelperName || "your PC"} — type it into the ReelWright Helper app.
          </p>
          <p className="py-2 font-mono text-3xl font-semibold tracking-widest">{state.pairingCode}</p>
          <p className="text-sm text-muted">
            Works once
            {state.pairingExpiresAt
              ? ` and expires at ${new Date(state.pairingExpiresAt).toLocaleTimeString()}`
              : ""}
            . Do not share it.
          </p>
        </div>
      ) : null}
      <p className="text-sm text-muted">
        The Helper app is not released yet. This code flow is ready for it: the app pairs once,
        then checks in and picks up only your queued jobs. Your PC must stay on and awake.
      </p>
    </div>
  );
}

export function PcHelperCard({ role, helper }: { role: PowerRole; helper: PcHelper }) {
  const [renameState, renameAction, renamePending] = useActionState(renamePcHelper, initialState);
  const [codeState, codeAction, codePending] = useActionState(createPcPairingCode, initialState);
  const ready = helper.status === "ready" && helper.is_ready;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">{helper.name}</h3>
          <p className="text-sm text-muted">
            {helper.gpu_name ? `${helper.gpu_name} · ` : ""}
            {helper.last_seen_at
              ? `Last seen ${new Date(helper.last_seen_at).toLocaleString()}`
              : "Never checked in yet"}
          </p>
        </div>
        <StatusPill ready={ready} label={ready ? "PC ready" : "PC not ready"} />
      </div>
      <p className="text-sm text-muted">
        {ready
          ? "Your PC Helper checked in and says it is ready."
          : helper.paired_at
            ? "Your PC is paired but not ready. Open the Helper app and keep the PC awake."
            : "Waiting for the Helper app to pair with a code."}
      </p>
      <FormMessage state={renameState} />
      <FormMessage state={codeState} />
      {codeState.pairingCode ? (
        <p className="rounded-control border p-3 text-center font-mono text-2xl font-semibold tracking-widest">
          {codeState.pairingCode}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <form action={renameAction} className="flex items-end gap-2">
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={helper.id} />
          <Input label="Name" name="name" defaultValue={helper.name} maxLength={80} />
          <Button type="submit" variant="secondary" disabled={renamePending}>
            Rename
          </Button>
        </form>
        <form action={codeAction}>
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="helperId" value={helper.id} />
          <input type="hidden" name="name" value={helper.name} />
          <Button type="submit" variant="secondary" disabled={codePending}>
            New pairing code
          </Button>
        </form>
        <form
          action={disconnectPcHelper}
          onSubmit={(event) => {
            if (!window.confirm("Disconnect this PC? Its pairing token will stop working.")) {
              event.preventDefault();
            }
          }}
        >
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="id" value={helper.id} />
          <Button type="submit" variant="ghost">
            Disconnect
          </Button>
        </form>
      </div>
    </Card>
  );
}
