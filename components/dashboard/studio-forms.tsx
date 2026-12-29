"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  GENERATION_ASPECTS,
  GENERATION_MODES,
  GENERATION_STYLES,
  MAX_CAST,
  VOICE_CONSENT_STATEMENT,
  generationModeInfo,
  planSceneChunks,
  type GenerationEntitlement,
  type GenerationMode,
  type GenerationRole,
  type VoiceMode,
} from "@/lib/generation/catalog";
import {
  createGenerationRequest,
  createVoice,
  deleteVoice,
  type GenerationActionState,
} from "@/lib/generation/actions";
import type { StudioCastOption, Voice } from "@/lib/generation/loaders";

const initialState: GenerationActionState = {};

function useServerForm(action: typeof createGenerationRequest) {
  const [state, formAction, pending] = useActionState(action, initialState);
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }
  return { state, formAction, pending, handleSubmit };
}

function StateMessage({ state }: { state: GenerationActionState }) {
  return (
    <>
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
    </>
  );
}

export function GenerationForm({
  role,
  entitlement,
  castOptions,
  voices,
  liveRecipeKeys,
  readyPower,
}: {
  role: GenerationRole;
  entitlement: GenerationEntitlement;
  castOptions: StudioCastOption[];
  voices: Voice[];
  liveRecipeKeys: string[];
  readyPower: boolean;
}) {
  const { state, formAction, pending, handleSubmit } = useServerForm(createGenerationRequest);
  const [mode, setMode] = useState<GenerationMode>("text_to_image");
  const [duration, setDuration] = useState(Math.min(10, entitlement.maxVideoSeconds));
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("none");
  const info = generationModeInfo(mode);
  const modeAllowed =
    info.kind === "image" || entitlement.videoModes.includes(mode);
  const recipeLive = liveRecipeKeys.includes(info.recipeKey);
  const chunks = info.kind === "video" ? planSceneChunks(duration) : [];
  const usableVoices = voices.filter(
    (voice) => voiceMode !== "none" && voiceMode !== "preset" && voice.kind === voiceMode,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="role" value={role} />
      <StateMessage state={state} />

      <div className="grid gap-4 md:grid-cols-2">
        <Select
          label="What do you want to make?"
          name="mode"
          value={mode}
          onChange={(event) => setMode(event.target.value as GenerationMode)}
          error={errors.mode}
        >
          {GENERATION_MODES.map((entry) => {
            const allowed =
              entry.kind === "image" || entitlement.videoModes.includes(entry.mode);
            return (
              <option key={entry.mode} value={entry.mode} disabled={!allowed}>
                {entry.label}
                {allowed ? "" : " — Starter and Pro"}
              </option>
            );
          })}
        </Select>
        <Select label="Style" name="style" defaultValue="cinematic" error={errors.style}>
          {GENERATION_STYLES.map((style) => (
            <option key={style.code} value={style.code}>
              {style.label}
            </option>
          ))}
        </Select>
      </div>

      <div className="rounded-control bg-accent-soft px-4 py-3 text-accent-soft-text">
        <p className="font-medium">{info.label}</p>
        <p className="mt-1 text-sm">{info.description}</p>
        <p className="mt-2 text-sm">
          {info.kind === "image"
            ? "Images are included on every plan, in any style. They still run on your own RunPod or PC, so that computer time is yours."
            : `Your ${entitlement.planName} plan allows up to ${entitlement.maxVideoSeconds} seconds. Long videos are made as short scenes, checked, then joined.`}{" "}
          {recipeLive && readyPower
            ? "This workflow is live and your power is ready, so submitting queues a real job."
            : "Submitting saves the request safely. It only queues when this workflow is live and your power is tested ready — no fake generation."}
        </p>
      </div>

      {role === "fanvue" ? (
        <Select
          label="Where will this go?"
          name="destination"
          defaultValue="public_promo"
          error={errors.destination}
        >
          <option value="public_promo">Public promo — TikTok, Instagram, X, Threads</option>
          <option value="fanvue_only">Fanvue only — locked until age/ID check and persona approval pass</option>
        </Select>
      ) : (
        <input type="hidden" name="destination" value="standard" />
      )}

      <Input
        label="Title (optional)"
        name="title"
        maxLength={120}
        placeholder={
          role === "author"
            ? "Chapter 1 film scene"
            : role === "creator"
              ? "Faceless animation episode 1"
              : "Promo teaser"
        }
        error={errors.title}
      />

      <Textarea
        label="Positive prompt — what you want"
        name="positivePrompt"
        rows={4}
        required
        placeholder="Two friends, Maya in a blue coat and Jonah with curly hair, run through a rainy neon market at night, laughing, cinematic light"
        error={errors.positivePrompt}
      />
      <Textarea
        label="Negative prompt — what you do not want"
        name="negativePrompt"
        rows={3}
        placeholder="blurry, extra fingers, changing faces, watermark, text, duplicate people"
        error={errors.negativePrompt}
      />

      {mode === "image_to_image" ? (
        <Textarea
          label="What should change?"
          name="editInstruction"
          rows={3}
          placeholder="Change the background to a beach at sunset. Change the outfit to a red dress. Keep the same face."
          error={errors.editInstruction}
        />
      ) : (
        <input type="hidden" name="editInstruction" value="" />
      )}

      {mode === "video_to_video" ? (
        <Textarea
          label="Source video"
          name="sourceDescription"
          rows={3}
          placeholder="Describe the video you will transform. Source-video upload is still being built, so this request will wait safely."
          error={errors.sourceDescription}
        />
      ) : (
        <input type="hidden" name="sourceDescription" value="" />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Select label="Shape" name="aspect" defaultValue="9:16" error={errors.aspect}>
          {GENERATION_ASPECTS.map((aspect) => (
            <option key={aspect} value={aspect}>
              {aspect}
              {aspect === "9:16" ? " — phone / short video" : aspect === "16:9" ? " — film / YouTube" : ""}
            </option>
          ))}
        </Select>
        {info.kind === "video" ? (
          <Input
            label={`Length in seconds (max ${entitlement.maxVideoSeconds} on ${entitlement.planName})`}
            name="durationSeconds"
            type="number"
            min={1}
            max={entitlement.maxVideoSeconds}
            step={1}
            value={duration}
            onChange={(event) => setDuration(Number(event.target.value))}
            error={errors.durationSeconds}
          />
        ) : (
          <input type="hidden" name="durationSeconds" value="" />
        )}
      </div>

      {info.kind === "video" && chunks.length > 0 ? (
        <p className="rounded-control bg-surface px-4 py-3 text-sm text-muted">
          Scene plan: {chunks.length} clip{chunks.length === 1 ? "" : "s"} (
          {chunks.map((chunk) => `${chunk.durationSeconds}s`).join(" + ")}), made separately,
          checked for the same cast and style, then joined with voice and captions.
        </p>
      ) : null}

      <fieldset className="flex flex-col gap-3">
        <legend className="font-heading text-base font-semibold">
          Cast — up to {MAX_CAST} characters
        </legend>
        <p className="text-sm text-muted">
          ReelWright is not limited to one character. Pick saved{" "}
          {role === "fanvue" ? "personas" : "characters"} for this scene, and add extra named
          characters below. The first picked cast member can also be the reference.
        </p>
        {castOptions.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {castOptions.map((option) => (
              <Checkbox
                key={option.id}
                name="cast"
                value={`${option.kind}:${option.id}:${option.name}`}
                label={
                  <>
                    {option.name}
                    {option.approvalStatus ? ` (${option.approvalStatus})` : ""}
                    {option.detail ? (
                      <span className="block text-muted">{option.detail}</span>
                    ) : null}
                  </>
                }
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">
            No saved {role === "fanvue" ? "personas" : "characters"} yet. Add one from the menu,
            or name extra characters below.
          </p>
        )}
        <Textarea
          label="Extra character names (optional, one per line)"
          name="extraCastNames"
          rows={2}
          placeholder={"Maya — brave older sister\nJonah — funny best friend"}
          error={errors.cast}
        />
        {info.needsReference ? (
          <p className="text-sm text-warning-text">
            This mode needs a reference: tick at least one saved{" "}
            {role === "fanvue" ? "persona" : "character"} above. Reference-image upload is still
            being built.
          </p>
        ) : null}
        {errors.reference ? (
          <p role="alert" className="text-sm text-danger-text">
            {errors.reference}
          </p>
        ) : null}
        {/* Reference ids are derived server-side from cast when needed in
            later workflow wiring; explicit fields stay empty until upload. */}
        <input type="hidden" name="referenceCharacterId" value="" />
        <input type="hidden" name="referencePersonaId" value="" />
      </fieldset>

      {info.kind === "video" ? (
        <fieldset className="flex flex-col gap-4">
          <legend className="font-heading text-base font-semibold">Voice</legend>
          <div className="grid gap-4 md:grid-cols-2">
            <Select
              label="Voice type"
              name="voiceMode"
              value={voiceMode}
              onChange={(event) => setVoiceMode(event.target.value as VoiceMode)}
              error={errors.voiceMode}
            >
              <option value="none">No voice</option>
              <option value="preset">Preset voice</option>
              <option value="designed">Designed voice</option>
              <option value="cloned">My cloned voice (permission saved)</option>
            </Select>
            {voiceMode === "designed" || voiceMode === "cloned" ? (
              <Select label="Saved voice" name="voiceId" defaultValue="" error={errors.voiceId}>
                <option value="">Choose a saved voice</option>
                {usableVoices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name} — {voice.status.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            ) : (
              <input type="hidden" name="voiceId" value="" />
            )}
          </div>
          {voiceMode !== "none" ? (
            <Textarea
              label="Words the voice should say"
              name="voiceText"
              rows={3}
              placeholder="Maya: “We made it. Now run!”"
              error={errors.voiceText}
            />
          ) : (
            <input type="hidden" name="voiceText" value="" />
          )}
          <p className="text-sm text-muted">
            Cloned voices are only for your own voice or a voice with written permission. Never
            clone a celebrity or another person without permission.
          </p>
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="voiceMode" value="none" />
          <input type="hidden" name="voiceId" value="" />
          <input type="hidden" name="voiceText" value="" />
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} disabled={!modeAllowed}>
          {recipeLive && readyPower ? "Queue generation job" : "Save generation request"}
        </Button>
        <Badge variant={recipeLive ? "success" : "warning"}>
          {recipeLive ? "Workflow live" : "Workflow not live yet"}
        </Badge>
        <Badge variant={readyPower ? "success" : "neutral"}>
          {readyPower ? "Power ready" : "Power not tested ready"}
        </Badge>
      </div>
    </form>
  );
}

export function VoiceForm({ role }: { role: GenerationRole }) {
  const { state, formAction, pending, handleSubmit } = useServerForm(createVoice);
  const [kind, setKind] = useState<"designed" | "cloned">("designed");
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="role" value={role} />
      <StateMessage state={state} />
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Voice name" name="name" required maxLength={80} error={errors.name} />
        <Select
          label="Voice type"
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as "designed" | "cloned")}
          error={errors.kind}
        >
          <option value="designed">Design a new voice</option>
          <option value="cloned">Clone a voice I have permission for</option>
        </Select>
      </div>
      {kind === "cloned" ? (
        <>
          <Select label="Whose voice is it?" name="ownershipBasis" defaultValue="own_voice" error={errors.ownershipBasis}>
            <option value="own_voice">My own voice</option>
            <option value="licensed_voice">Licensed / written permission</option>
          </Select>
          <Checkbox
            name="consentAttested"
            label={VOICE_CONSENT_STATEMENT}
            error={errors.consentAttested}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label="Sample file name (upload coming)"
              name="sampleFileName"
              placeholder="my-voice-sample.wav"
              error={errors.sampleFileName}
            />
            <Input
              label="Sample length in seconds"
              name="sampleDurationSeconds"
              type="number"
              min={1}
              max={600}
              error={errors.sampleDurationSeconds}
            />
          </div>
          <p className="text-sm text-muted">
            No audio is uploaded or stored in the database yet. This saves the voice record and
            permission statement; sample upload/storage is the next wiring step.
          </p>
        </>
      ) : (
        <>
          <input type="hidden" name="ownershipBasis" value="own_voice" />
          <input type="hidden" name="sampleFileName" value="" />
          <input type="hidden" name="sampleDurationSeconds" value="" />
        </>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Language" name="language" placeholder="English" error={errors.language} />
        <Textarea
          label={kind === "designed" ? "Describe the voice" : "Notes (optional)"}
          name="description"
          rows={3}
          placeholder="Warm adult storyteller, calm, clear, a little playful"
          error={errors.description}
        />
      </div>
      <Button type="submit" variant="secondary" loading={pending}>
        Save voice
      </Button>
    </form>
  );
}

export function DeleteVoiceForm({ role, voice }: { role: GenerationRole; voice: Voice }) {
  const { state, formAction, pending, handleSubmit } = useServerForm(deleteVoice);
  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="role" value={role} />
      <input type="hidden" name="voiceId" value={voice.id} />
      <StateMessage state={state} />
      <Button type="submit" variant="ghost" size="sm" loading={pending}>
        Delete voice
      </Button>
    </form>
  );
}
