import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { Viewer } from "@/lib/auth/session";
import { formatDashboardDate } from "@/lib/dashboard/view-models";
import {
  GENERATION_MODES,
  PRESET_VOICES,
  generationModeInfo,
  generationStyleLabel,
  planGenerationLines,
  presetVoice,
  voicePlanLine,
  type GenerationRole,
} from "@/lib/generation/catalog";
import { loadStudioData } from "@/lib/generation/loaders";
import { ContentShell, LoadFailedCard } from "./content-shell";
import { SafetyReportForm } from "./safety-report-form";
import { DeleteVoiceForm, GenerationForm, VoiceForm } from "./studio-forms";

const ROLE_COPY: Record<GenerationRole, { title: string; subtitle: string }> = {
  author: {
    title: "Studio — images and book films",
    subtitle:
      "Make book art, trailers and full film scenes with your whole cast, not only one character.",
  },
  creator: {
    title: "Studio — images and animation",
    subtitle:
      "Make images, faceless animation and films from text, images or existing video.",
  },
  fanvue: {
    title: "Studio — promo and Fanvue media",
    subtitle:
      "Public promo and Fanvue-only work stay in separate boxes. Fanvue-only generation stays locked until age/ID check and persona approval pass.",
  },
};

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export async function StudioPage({ role, viewer }: { role: GenerationRole; viewer: Viewer }) {
  const data = await loadStudioData(viewer, role);
  const copy = ROLE_COPY[role];

  return (
    <ContentShell
      role={role}
      activeHref={`/${role}/studio`}
      title={copy.title}
      subtitle={copy.subtitle}
    >
      {data.setupNeeded ? (
        <Card title="Studio needs one setup step">
          <p className="text-muted">
            Studio tables are not in this database yet. The owner needs to run migrations 0013
            and 0014 in the test Supabase project, then refresh. You can still read your plan limits
            below; saving requests and voices will work after that setup.
          </p>
        </Card>
      ) : data.failed ? (
        <LoadFailedCard what="your Studio requests" />
      ) : null}

      <Card
        title={`Your ${data.planName} generation plan`}
        action={
          <Link href={`/${role}/plans`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            See plans
          </Link>
        }
      >
        <ul className="grid gap-2 sm:grid-cols-2">
          {planGenerationLines(data.planCode).map((line) => (
            <li key={line} className="flex items-center gap-2.5">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-pill bg-accent" />
              {line}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted">
          Images are included on every plan. Generation still runs on your own RunPod or PC, so
          that computer time is yours to control. A request only queues when the matching
          ComfyUI workflow is live and your power is tested ready.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {GENERATION_MODES.map((entry) => (
            <Badge
              key={entry.mode}
              variant={data.liveRecipeKeys.includes(entry.recipeKey) ? "success" : "neutral"}
            >
              {entry.shortLabel}: {data.liveRecipeKeys.includes(entry.recipeKey) ? "live" : "not live yet"}
            </Badge>
          ))}
          <Badge variant={data.readyPower ? "success" : "warning"}>
            {data.readyPower ? "Power ready" : "Power not tested ready"}
          </Badge>
        </div>
      </Card>

      <Card title="Create image or video">
        <GenerationForm
          role={role}
          entitlement={data.entitlement}
          castOptions={data.castOptions}
          voices={data.voices}
          liveRecipeKeys={data.liveRecipeKeys}
          readyPower={data.readyPower}
        />
      </Card>

      <Card title="Voices">
        <p className="mb-4 text-muted">
          Three choices: ready voices on every plan, a designed voice, or your
          own cloned voice with permission. {voicePlanLine(data.planCode)}{" "}
          Sample upload/storage and the voice workflow are still being
          connected, so saved voices are honestly marked “waiting for
          sample”, not ready. No audio is stored in the database.
        </p>

        <h3 className="font-heading text-base font-semibold">
          Ready voices (every plan)
        </h3>
        <ul className="mb-6 mt-3 grid gap-3 sm:grid-cols-2">
          {PRESET_VOICES.map((voice) => (
            <li key={voice.code} className="rounded-card border p-4">
              <p className="font-medium">{voice.label}</p>
              <p className="mt-1 text-sm text-muted">{voice.description}</p>
              <p className="mt-1 text-sm text-muted">
                {voice.presentation} · {voice.tone}
              </p>
            </li>
          ))}
        </ul>
        <p className="mb-6 text-sm text-muted">
          Choose a ready voice in the generation form above. The actual voice
          sounds still need the tested voice workflow before they can speak
          in a finished video.
        </p>

        <h3 className="font-heading text-base font-semibold">Your saved voices</h3>
        <p className="mb-4 mt-1 text-sm text-muted">
          {data.entitlement.maxClonedVoices === 0
            ? "Free includes ready voices only."
            : `Cloned voices used: ${data.voices.filter((voice) => voice.kind === "cloned").length} of ${data.entitlement.maxClonedVoices} on ${data.planName}.`}{" "}
          You can delete a saved voice at any time. Deleting clears its sample
          details and stops it being chosen for new videos.
        </p>
        {data.voices.length === 0 ? (
          <EmptyState
            title="No saved voices yet"
            description={
              data.entitlement.maxClonedVoices === 0
                ? "Use a ready voice above. Designed and cloned voices start on Starter."
                : "Design a voice for narration, or save your own cloned voice with its permission statement."
            }
          />
        ) : (
          <ul className="mb-6 flex flex-col gap-3">
            {data.voices.map((voice) => (
              <li key={voice.id} className="rounded-card border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{voice.name}</p>
                    <p className="text-sm text-muted">
                      {voice.kind} ·{" "}
                      {voice.status === "disabled"
                        ? "blocked"
                        : statusLabel(voice.status)}
                      {voice.language ? ` · ${voice.language}` : ""}
                      {voice.consent_attested_at ? " · permission saved" : ""}
                    </p>
                    {voice.description ? (
                      <p className="mt-1 text-sm text-muted">{voice.description}</p>
                    ) : null}
                    {voice.status === "disabled" ? (
                      <p className="mt-1 text-sm text-danger-text">
                        This voice is blocked and cannot be used.
                        {voice.blocked_reason ? ` Reason: ${voice.blocked_reason}` : ""}{" "}
                        Contact the owner through Help if you think this is wrong.
                      </p>
                    ) : null}
                  </div>
                  <DeleteVoiceForm role={role} voice={voice} />
                </div>
                <details className="mt-3">
                  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-accent">
                    Report this voice
                  </summary>
                  <p className="mb-3 text-sm text-muted">
                    Use this if this voice should not be here — for example, it
                    is not your voice or permission was not given. The owner
                    can block the voice.
                  </p>
                  <SafetyReportForm
                    role={role}
                    context={{ voiceId: voice.id }}
                    defaultCategory="voice_without_permission"
                  />
                </details>
              </li>
            ))}
          </ul>
        )}
        <VoiceForm
          role={role}
          entitlement={data.entitlement}
          clonedCount={data.voices.filter((voice) => voice.kind === "cloned").length}
        />
      </Card>

      <Card title="Recent Studio requests">
        {data.requests.length === 0 ? (
          <EmptyState
            title="Nothing here yet"
            description="Your saved image and video requests will appear here with their waiting, queued or finished state."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {data.requests.map((request) => {
              const info = generationModeInfo(request.mode);
              return (
                <li key={request.id} className="rounded-card border p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{request.title || info.label}</p>
                    <Badge variant={request.status === "queued" ? "success" : "warning"}>
                      {statusLabel(request.status)}
                    </Badge>
                    <Badge variant="neutral">{info.shortLabel}</Badge>
                    <Badge variant="neutral">{generationStyleLabel(request.style)}</Badge>
                    {request.duration_seconds ? (
                      <Badge variant="neutral">{request.duration_seconds} seconds</Badge>
                    ) : null}
                    {request.voice_mode !== "none" ? (
                      <Badge variant="neutral">
                        Voice: {request.voice_mode}
                        {request.voice_preset_code
                          ? ` · ${presetVoice(request.voice_preset_code)?.label ?? request.voice_preset_code}`
                          : ""}
                      </Badge>
                    ) : null}
                    {request.destination === "fanvue_only" ? (
                      <Badge variant="warning">Fanvue only</Badge>
                    ) : request.destination === "public_promo" ? (
                      <Badge variant="info">Public promo</Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-muted">{request.positive_prompt}</p>
                  <p className="mt-2 text-sm text-muted">
                    {formatDashboardDate(request.created_at, viewer.timeZone)}
                    {request.status === "waiting_setup"
                      ? " · Waiting safely: workflow, upload or tested power is not ready yet. Nothing was generated."
                      : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </ContentShell>
  );
}
