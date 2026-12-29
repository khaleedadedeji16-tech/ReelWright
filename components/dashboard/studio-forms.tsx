"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DESIGNED_VOICE_AGE_FEELS,
  DESIGNED_VOICE_PRESENTATIONS,
  DESIGNED_VOICE_SPEEDS,
  DESIGNED_VOICE_STRENGTHS,
  DESIGNED_VOICE_TONES,
  GENERATION_ASPECTS,
  GENERATION_MODES,
  GENERATION_STYLES,
  MAX_CAST,
  PRESET_VOICES,
  VOICE_CONSENT_STATEMENT,
  VOICE_READING_PARAGRAPH,
  VOICE_SAMPLE_GUIDANCE,
  generationModeInfo,
  planSceneChunks,
  validateVoiceSampleMetadata,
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
  const [voicePresetCode, setVoicePresetCode] = useState(PRESET_VOICES[0].code);
  const info = generationModeInfo(mode);
  const modeAllowed =
    info.kind === "image" || entitlement.videoModes.includes(mode);
  const recipeLive = liveRecipeKeys.includes(info.recipeKey);
  const chunks = info.kind === "video" ? planSceneChunks(duration) : [];
  const usableVoices = voices.filter(
    (voice) =>
      voiceMode !== "none" &&
      voiceMode !== "preset" &&
      voice.kind === voiceMode &&
      voice.status !== "disabled",
  );
  const canDesignOrClone = entitlement.maxClonedVoices > 0;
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
          <p className="text-sm text-muted">
            {canDesignOrClone
              ? `Your ${entitlement.planName} plan: ready voices, designed voices, and up to ${entitlement.maxClonedVoices} cloned voices (own/licensed only).`
              : "Your Free plan includes ready voices. Designed and cloned voices start on Starter."}{" "}
            Voice is narration plus captions first; lip-sync comes later.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Select
              label="Voice type"
              name="voiceMode"
              value={voiceMode}
              onChange={(event) => setVoiceMode(event.target.value as VoiceMode)}
              error={errors.voiceMode}
            >
              <option value="none">No voice</option>
              <option value="preset">Ready voice (every plan)</option>
              <option value="designed" disabled={!canDesignOrClone}>
                Designed voice{canDesignOrClone ? "" : " — Starter and Pro"}
              </option>
              <option value="cloned" disabled={!canDesignOrClone}>
                My cloned voice (permission saved)
                {canDesignOrClone ? "" : " — Starter and Pro"}
              </option>
            </Select>
            {voiceMode === "preset" ? (
              <Select
                label="Ready voice"
                name="voicePresetCode"
                value={voicePresetCode}
                onChange={(event) => setVoicePresetCode(event.target.value)}
                error={errors.voicePresetCode}
              >
                {PRESET_VOICES.map((voice) => (
                  <option key={voice.code} value={voice.code}>
                    {voice.label} — {voice.description}
                  </option>
                ))}
              </Select>
            ) : voiceMode === "designed" || voiceMode === "cloned" ? (
              <Select label="Saved voice" name="voiceId" defaultValue="" error={errors.voiceId}>
                <option value="">Choose a saved voice</option>
                {usableVoices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name} — {voice.status.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
          {voiceMode !== "preset" ? (
            <input type="hidden" name="voicePresetCode" value="" />
          ) : (
            <input type="hidden" name="voiceId" value="" />
          )}
          {voiceMode === "none" ? <input type="hidden" name="voiceId" value="" /> : null}
          {(voiceMode === "designed" || voiceMode === "cloned") && usableVoices.length === 0 ? (
            <p className="text-sm text-warning-text">
              No usable saved {voiceMode} voice yet. Add one in the Voices card below first.
              Blocked voices cannot be chosen.
            </p>
          ) : null}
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
            Cloned voices are only for your own voice or a voice with clear written permission.
            Never clone a celebrity, famous person, child, or a voice found online. Accounts can
            be blocked for cloning without permission.
          </p>
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="voiceMode" value="none" />
          <input type="hidden" name="voiceId" value="" />
          <input type="hidden" name="voicePresetCode" value="" />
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

type SampleMeta = {
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  durationSeconds: number | null;
};

/**
 * Local-only sample practice: record in the browser, listen back, and
 * download the file to keep. Nothing is uploaded, and nothing is stored
 * in the database or browser storage. The recording lives only in this
 * page's memory until the user leaves or clears it.
 */
function VoiceSampleRecorder({
  onSample,
}: {
  onSample: (meta: SampleMeta | null) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number>(0);
  const urlRef = useRef<string | null>(null);

  function clearAudio() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setAudioUrl(null);
  }

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  async function startRecording() {
    setMessage(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMessage(
        "This browser cannot record here. Record WAV or MP3 on your phone or computer, then choose the file below.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        const seconds = Math.max(
          0,
          Math.round(((Date.now() - startedAtRef.current) / 1000) * 10) / 10,
        );
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        clearAudio();
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setAudioUrl(url);
        onSample({
          fileName: "reelwright-voice-sample.webm",
          mimeType: blob.type,
          sizeBytes: blob.size,
          durationSeconds: seconds,
        });
        setMessage(
          seconds < 10
            ? `That was ${seconds} seconds. Record at least 10 seconds; best is 30 to 60 seconds.`
            : `Recorded ${seconds} seconds. Listen back below. This recording stays on this device only — download it to keep it, then save the voice record. Private upload is not connected yet.`,
        );
      };
      startedAtRef.current = Date.now();
      recorder.start();
      setRecording(true);
    } catch {
      setMessage(
        "Microphone permission was not given, so nothing was recorded. You can allow the microphone, or record WAV/MP3 another way and choose the file below.",
      );
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
  }

  return (
    <div className="flex flex-col gap-3 rounded-control bg-surface px-4 py-3">
      <p className="text-sm font-medium">Practise your sample here (optional)</p>
      <p className="text-sm text-muted">
        Read the paragraph above out loud. Recording happens only in your
        browser: nothing is uploaded, and ReelWright does not store the audio.
      </p>
      <div className="flex flex-wrap gap-3">
        {recording ? (
          <Button type="button" variant="secondary" onClick={stopRecording}>
            Stop recording
          </Button>
        ) : (
          <Button type="button" variant="secondary" onClick={startRecording}>
            Record in browser
          </Button>
        )}
        {audioUrl ? (
          <>
            <a
              href={audioUrl}
              download="reelwright-voice-sample.webm"
              className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-accent underline"
            >
              Download my recording
            </a>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                clearAudio();
                onSample(null);
                setMessage("Recording cleared from this page.");
              }}
            >
              Clear recording
            </Button>
          </>
        ) : null}
      </div>
      {recording ? (
        <p role="status" className="text-sm text-warning-text">
          Recording… read the paragraph now, then press Stop.
        </p>
      ) : null}
      {audioUrl ? (
        <audio controls src={audioUrl} className="w-full" />
      ) : null}
      {message ? (
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function VoiceForm({
  role,
  entitlement,
  clonedCount,
}: {
  role: GenerationRole;
  entitlement: GenerationEntitlement;
  clonedCount: number;
}) {
  const { state, formAction, pending, handleSubmit } = useServerForm(createVoice);
  const canDesignOrClone = entitlement.maxClonedVoices > 0;
  const cloneLimitReached = clonedCount >= entitlement.maxClonedVoices;
  const [kind, setKind] = useState<"designed" | "cloned">("designed");
  const [sample, setSample] = useState<SampleMeta | null>(null);
  const [sampleErrors, setSampleErrors] = useState<Record<string, string>>({});
  const errors = { ...sampleErrors, ...(state.fieldErrors ?? {}) };

  function applySample(meta: SampleMeta | null) {
    setSample(meta);
    setSampleErrors(
      meta
        ? validateVoiceSampleMetadata({
            fileName: meta.fileName,
            mimeType: meta.mimeType.startsWith("audio/webm") ? "" : meta.mimeType,
            sizeBytes: meta.sizeBytes,
            durationSeconds: meta.durationSeconds,
          })
        : {},
    );
  }

  function handleFile(file: File | null) {
    if (!file) {
      applySample(null);
      return;
    }
    const meta: SampleMeta = {
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      durationSeconds: null,
    };
    applySample(meta);
    // Read duration locally in the browser. The file itself is not sent.
    const url = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration)
        ? Math.round(audio.duration * 10) / 10
        : null;
      URL.revokeObjectURL(url);
      applySample({ ...meta, durationSeconds: duration });
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      setSampleErrors((current) => ({
        ...current,
        sampleDurationSeconds:
          "We could not read this file's length in the browser. Check it plays, and that it is at least 10 seconds.",
      }));
    };
    audio.src = url;
  }

  if (!canDesignOrClone) {
    return (
      <div className="rounded-control bg-surface px-4 py-3 text-sm text-muted">
        <p>
          Your <strong className="text-foreground">Free</strong> plan includes the
          ready voices above. Designed voices and cloned voices (up to 2) start
          on Starter; Pro allows up to 10 cloned voices.
        </p>
        <p className="mt-2">
          Paid plans are not open for payment yet, so there is nothing to buy
          today. You can still use a ready voice in the generation form above.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="role" value={role} />
      <StateMessage state={state} />
      <p className="text-sm text-muted">
        Your {entitlement.planName} plan: ready + designed voices, and cloned
        voices {clonedCount} of {entitlement.maxClonedVoices} used.
        {cloneLimitReached
          ? " Delete a cloned voice below before cloning another, or move to a bigger plan when paid plans open."
          : ""}
      </p>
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
          <option value="cloned" disabled={cloneLimitReached}>
            Clone a voice I have permission for
            {cloneLimitReached ? " — limit reached" : ""}
          </option>
        </Select>
      </div>

      {kind === "designed" ? (
        <>
          <input type="hidden" name="ownershipBasis" value="own_voice" />
          <input type="hidden" name="sampleFileName" value="" />
          <input type="hidden" name="sampleDurationSeconds" value="" />
          <input type="hidden" name="sampleFileSizeBytes" value="" />
          <input type="hidden" name="sampleMimeType" value="" />
          <div className="grid gap-4 md:grid-cols-2">
            <Select label="Presentation" name="designedPresentation" defaultValue="neutral" error={errors.designedPresentation}>
              {DESIGNED_VOICE_PRESENTATIONS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <Select label="Age feel (adult only)" name="designedAgeFeel" defaultValue="adult" error={errors.designedAgeFeel}>
              {DESIGNED_VOICE_AGE_FEELS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <Select label="Tone / emotion" name="designedTone" defaultValue="calm" error={errors.designedTone}>
              {DESIGNED_VOICE_TONES.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <Select label="Speed" name="designedSpeed" defaultValue="natural" error={errors.designedSpeed}>
              {DESIGNED_VOICE_SPEEDS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <Select label="Strength" name="designedStrength" defaultValue="natural" error={errors.designedStrength}>
              {DESIGNED_VOICE_STRENGTHS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </Select>
            <Input
              label="Accent (optional)"
              name="designedAccent"
              maxLength={60}
              placeholder="Example: British, Nigerian, American"
              error={errors.designedAccent}
            />
          </div>
          <p className="text-sm text-muted">
            Designed voices are adult voices only. ReelWright does not design
            child voices.
          </p>
        </>
      ) : (
        <>
          <input type="hidden" name="designedPresentation" value="" />
          <input type="hidden" name="designedAgeFeel" value="" />
          <input type="hidden" name="designedTone" value="" />
          <input type="hidden" name="designedSpeed" value="" />
          <input type="hidden" name="designedStrength" value="" />
          <input type="hidden" name="designedAccent" value="" />
          {role === "fanvue" ? (
            <p className="rounded-control bg-warning-soft px-4 py-3 text-sm text-warning-text">
              Fanvue voice cloning stays locked until your 18+ declaration, ID
              check and persona approval all pass. Saving will be refused
              until then.
            </p>
          ) : null}
          <Select label="Whose voice is it?" name="ownershipBasis" defaultValue="own_voice" error={errors.ownershipBasis}>
            <option value="own_voice">My own voice</option>
            <option value="licensed_voice">Licensed / clear written permission</option>
          </Select>
          <div className="rounded-control bg-accent-soft px-4 py-3 text-accent-soft-text">
            <p className="font-medium">Read this paragraph for your sample</p>
            <p className="mt-2 text-sm">“{VOICE_READING_PARAGRAPH}”</p>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            {VOICE_SAMPLE_GUIDANCE.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <VoiceSampleRecorder onSample={applySample} />
          <div className="flex flex-col gap-2">
            <label htmlFor="voice-sample-file" className="text-sm font-medium">
              Or choose a WAV/MP3 sample file to check
            </label>
            <input
              id="voice-sample-file"
              type="file"
              accept=".wav,.mp3,audio/wav,audio/x-wav,audio/mpeg"
              className="min-h-11 rounded-control border border-border bg-surface px-3 py-2 text-sm"
              onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
            />
            <p className="text-sm text-muted">
              The file is checked in your browser only (name, type, size,
              length). It is <strong>not uploaded yet</strong>: private sample
              storage is still being connected, so keep your file safe. Saving
              below stores the voice record, permission statement and these
              small file facts only — never the audio in the database.
            </p>
            {sample ? (
              <p role="status" className="text-sm text-muted">
                Checked: {sample.fileName}
                {sample.durationSeconds != null ? ` · ${sample.durationSeconds} seconds` : ""}
                {sample.sizeBytes != null
                  ? ` · ${Math.max(1, Math.round(sample.sizeBytes / 1024))} KB`
                  : ""}
              </p>
            ) : null}
            {errors.sampleFileName ? (
              <p role="alert" className="text-sm text-danger-text">{errors.sampleFileName}</p>
            ) : null}
            {errors.sampleDurationSeconds ? (
              <p role="alert" className="text-sm text-danger-text">{errors.sampleDurationSeconds}</p>
            ) : null}
          </div>
          {/* Browser recordings are usually WebM, which is practice only:
              only WAV/MP3 file facts are saved with the voice record. */}
          <input
            type="hidden"
            name="sampleFileName"
            value={
              sample && !sample.mimeType.startsWith("audio/webm")
                ? sample.fileName
                : ""
            }
          />
          <input
            type="hidden"
            name="sampleDurationSeconds"
            value={sample?.durationSeconds ?? ""}
          />
          <input
            type="hidden"
            name="sampleFileSizeBytes"
            value={
              sample && !sample.mimeType.startsWith("audio/webm")
                ? (sample.sizeBytes ?? "")
                : ""
            }
          />
          <input
            type="hidden"
            name="sampleMimeType"
            value={
              sample && !sample.mimeType.startsWith("audio/webm")
                ? sample.mimeType
                : ""
            }
          />
          <Checkbox
            name="consentAttested"
            label={VOICE_CONSENT_STATEMENT}
            error={errors.consentAttested}
          />
        </>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Language" name="language" placeholder="English" error={errors.language} />
        <Textarea
          label={kind === "designed" ? "Extra notes (optional)" : "Notes (optional)"}
          name="description"
          rows={3}
          placeholder={
            kind === "designed"
              ? "A little playful, clear pauses between sentences"
              : "My narration voice for book trailers"
          }
          error={errors.description}
        />
      </div>
      <p className="text-sm text-muted">
        Saved voices stay “waiting for sample” until private upload/storage
        and the voice workflow (Chatterbox first) are connected and tested.
        You can delete a saved voice at any time below.
      </p>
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
