"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonStyles } from "@/components/ui/button";
import { queueStoryDayJob, type QueueJobState } from "@/lib/jobs/actions";
import type { DashboardRole } from "./role-nav";

const initialState: QueueJobState = {};

export function QueueJobForm({
  role,
  storyPlanId,
  storyDayId,
  alreadyActive,
}: {
  role: DashboardRole;
  storyPlanId: string;
  storyDayId: string;
  alreadyActive: boolean;
}) {
  const [state, action, pending] = useActionState(queueStoryDayJob, initialState);
  return (
    <div className="mt-5 space-y-3 border-t pt-4">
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
      {alreadyActive ? (
        <p className="text-muted">
          This video is already waiting or being made. You do not need to queue it again.
        </p>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="role" value={role} />
          <input type="hidden" name="storyPlanId" value={storyPlanId} />
          <input type="hidden" name="storyDayId" value={storyDayId} />
          <Button type="submit" disabled={pending}>
            {pending ? "Queueing…" : "Make this video"}
          </Button>
          <Link href={`/${role}/power`} className={buttonStyles({ variant: "secondary" })}>
            Connect power
          </Link>
        </form>
      )}
      <p className="text-sm text-muted">
        This queues one job on your own PC or tested RunPod. Nothing posts until you approve a
        finished video.
      </p>
    </div>
  );
}
