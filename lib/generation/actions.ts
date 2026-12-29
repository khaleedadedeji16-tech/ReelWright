"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth/session";
import { formText, isUuid } from "@/lib/content/validation";
import { loadMoneyPage } from "@/lib/money/loaders";
import { accountUseError, loadFanvueAdultLock } from "@/lib/safety/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  checkVoiceEntitlement,
  generationEntitlement,
  generationModeInfo,
  generationStyleLabel,
  isMissingGenerationTableError,
  presetVoice,
  validateGenerationRequest,
  validateVoiceInput,
  VOICE_CONSENT_STATEMENT_VERSION,
  type CastSelection,
  type GenerationRole,
} from "./catalog";

export type GenerationActionState = {
  error?: string;
  saved?: string;
  fieldErrors?: Record<string, string>;
};

const SETUP_NEEDED =
  "Studio tables are not in this database yet. The owner needs to run migrations 0013 and 0014 in the test Supabase project, then refresh.";

function roleFrom(formData: FormData): GenerationRole | null {
  const value = formData.get("role");
  return value === "author" || value === "creator" || value === "fanvue" ? value : null;
}

function logError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown error",
        }
      : { message: String(error) };
  console.error(`[generation action] ${label} failed`, detail);
}

function parseCast(formData: FormData): CastSelection[] {
  const raw = formData.getAll("cast").filter((value): value is string => typeof value === "string");
  const cast: CastSelection[] = [];
  for (const entry of raw) {
    // Client sends "character:<uuid>:<name>" or "persona:<uuid>:<name>".
    const [kind, id, ...nameParts] = entry.split(":");
    if ((kind !== "character" && kind !== "persona") || !isUuid(id ?? "")) continue;
    cast.push({
      characterId: kind === "character" ? id : null,
      personaId: kind === "persona" ? id : null,
      displayName: nameParts.join(":").trim() || "Character",
      roleInScene: null,
    });
  }
  const extraNames = formText(formData, "extraCastNames")
    .split(/[\n,]+/)
    .map((name) => name.trim())
    .filter(Boolean);
  for (const name of extraNames) {
    cast.push({ characterId: null, personaId: null, displayName: name, roleInScene: null });
  }
  return cast;
}

export async function createGenerationRequest(
  _previous: GenerationActionState,
  formData: FormData,
): Promise<GenerationActionState> {
  const role = roleFrom(formData);
  if (!role) return { error: "We could not find your Studio." };
  const viewer = await requireAccess(`/${role}/studio`);
  const supabase = await createClient();

  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };

  const money = await loadMoneyPage(viewer);
  const planCode = money.currentPlan?.code ?? "free";
  const entitlement = generationEntitlement(planCode);

  const result = validateGenerationRequest(
    {
      role,
      mode: formText(formData, "mode"),
      destination: formText(formData, "destination"),
      title: formText(formData, "title"),
      positivePrompt: formText(formData, "positivePrompt"),
      negativePrompt: formText(formData, "negativePrompt"),
      style: formText(formData, "style"),
      aspect: formText(formData, "aspect"),
      durationSeconds: formText(formData, "durationSeconds"),
      editInstruction: formText(formData, "editInstruction"),
      sourceDescription: formText(formData, "sourceDescription"),
      referenceCharacterId: formText(formData, "referenceCharacterId"),
      referencePersonaId: formText(formData, "referencePersonaId"),
      cast: parseCast(formData),
      voiceMode: formText(formData, "voiceMode"),
      voiceId: formText(formData, "voiceId"),
      voicePresetCode: formText(formData, "voicePresetCode"),
      voiceText: formText(formData, "voiceText"),
    },
    planCode,
  );
  if (!result.ok) {
    return { error: "Check the highlighted fields, then try again.", fieldErrors: result.fieldErrors };
  }
  const values = result.values;
  const info = generationModeInfo(values.mode);

  // Fanvue separation: public promo planning/generation stays in the
  // public box; Fanvue-only generation keeps the full adult lock.
  if (role === "fanvue" && values.destination === "fanvue_only") {
    const personaId =
      values.referencePersonaId ??
      values.cast.find((member) => member.personaId)?.personaId ??
      null;
    const lock = await loadFanvueAdultLock(supabase, viewer.id, personaId);
    if (!lock.ok) return { error: lock.message };
  }

  // Fanvue voice cloning needs the full Fanvue lock, even for a public
  // promo destination: the clone itself is Fanvue persona work.
  if (role === "fanvue" && values.voiceMode === "cloned" && values.destination !== "fanvue_only") {
    const personaId =
      values.referencePersonaId ??
      values.cast.find((member) => member.personaId)?.personaId ??
      null;
    const lock = await loadFanvueAdultLock(supabase, viewer.id, personaId);
    if (!lock.ok) {
      return {
        error: `Cloned voices for Fanvue stay locked until the Fanvue checks pass. ${lock.message}`,
      };
    }
  }

  // Ownership: every referenced character/persona/voice must be the
  // viewer's own. Names in cast rows are snapshots for continuity.
  const characterIds = [
    ...new Set(
      [values.referenceCharacterId, ...values.cast.map((member) => member.characterId)].filter(
        (id): id is string => Boolean(id),
      ),
    ),
  ];
  const personaIds = [
    ...new Set(
      [values.referencePersonaId, ...values.cast.map((member) => member.personaId)].filter(
        (id): id is string => Boolean(id),
      ),
    ),
  ];
  if (characterIds.length > 0) {
    const { data, error } = await supabase
      .from("characters")
      .select("id, name")
      .eq("user_id", viewer.id)
      .in("id", characterIds)
      .limit(20);
    if (error) {
      logError("check characters", error);
      return { error: "We could not check your characters. Try again." };
    }
    if ((data ?? []).length !== characterIds.length) {
      return { error: "One of those characters could not be found in your account." };
    }
    const names = new Map((data ?? []).map((row) => [row.id, row.name]));
    for (const member of values.cast) {
      if (member.characterId) member.displayName = names.get(member.characterId) ?? member.displayName;
    }
  }
  if (personaIds.length > 0) {
    const { data, error } = await supabase
      .from("personas")
      .select("id, name, approval_status")
      .eq("user_id", viewer.id)
      .in("id", personaIds)
      .limit(20);
    if (error) {
      logError("check personas", error);
      return { error: "We could not check your personas. Try again." };
    }
    if ((data ?? []).length !== personaIds.length) {
      return { error: "One of those personas could not be found in your account." };
    }
    const names = new Map((data ?? []).map((row) => [row.id, row.name]));
    for (const member of values.cast) {
      if (member.personaId) member.displayName = names.get(member.personaId) ?? member.displayName;
    }
  }

  let voiceName: string | null =
    values.voiceMode === "preset" ? (presetVoice(values.voicePresetCode)?.label ?? null) : null;
  let voiceConsentConfirmed = false;
  let voiceDesign: Record<string, string | null> | null = null;
  let voiceLanguage: string | null = null;
  let voiceDescription: string | null = null;
  if (values.voiceId) {
    const { data: voice, error } = await supabase
      .from("voices")
      .select("id, name, kind, status, consent_attested_at, blocked_reason, language, description, designed_presentation, designed_age_feel, designed_tone, designed_speed, designed_strength, designed_accent")
      .eq("id", values.voiceId)
      .eq("user_id", viewer.id)
      .neq("status", "deleted")
      .maybeSingle();
    if (error) {
      logError("check voice", error);
      return { error: isMissingGenerationTableError(error) ? SETUP_NEEDED : "We could not check that voice." };
    }
    if (!voice || voice.kind !== values.voiceMode) {
      return { error: "Choose one of your saved voices for this voice type." };
    }
    if (voice.status === "disabled") {
      return {
        error: voice.blocked_reason
          ? `This voice is blocked and cannot be used. Reason: ${voice.blocked_reason}`
          : "This voice is blocked and cannot be used. Contact the owner through Help if you think this is wrong.",
      };
    }
    if (values.voiceMode === "cloned" && !voice.consent_attested_at) {
      return { error: "This cloned voice has no permission statement saved, so it cannot be used." };
    }
    voiceName = voice.name;
    voiceConsentConfirmed = Boolean(voice.consent_attested_at);
    voiceLanguage =
      voice.language && /^[A-Za-z]{2,3}(-[A-Za-z]{2})?$/.test(voice.language)
        ? voice.language
        : null;
    voiceDescription = voice.description;
    if (voice.kind === "designed") {
      voiceDesign = {
        presentation: voice.designed_presentation,
        ageFeel: voice.designed_age_feel,
        tone: voice.designed_tone,
        speed: voice.designed_speed,
        strength: voice.designed_strength,
        accent: voice.designed_accent,
      };
    }
  }

  // A job is only queued when a live recipe for this exact mode exists
  // AND ready power exists. Otherwise the request is saved honestly as
  // waiting_setup: no fake generation, no lost prompt.
  const [{ data: templates, error: templateError }, { data: helpers }, { data: gpu }] =
    await Promise.all([
      supabase
        .from("workflow_templates")
        .select("id, name, kind, version, workflow, input_map, recipe_key, status, model_manifest, is_active")
        .eq("recipe_key", info.recipeKey)
        .eq("status", "live")
        .eq("is_active", true)
        .limit(1),
      supabase
        .from("pc_helpers")
        .select("id, name")
        .eq("user_id", viewer.id)
        .eq("status", "ready")
        .eq("is_ready", true)
        .order("last_seen_at", { ascending: false })
        .limit(1),
      supabase
        .from("gpu_connections")
        .select("id")
        .eq("user_id", viewer.id)
        .eq("provider", "runpod")
        .eq("status", "active")
        .order("last_checked_at", { ascending: false })
        .limit(1),
    ]);
  if (templateError) logError("load generation recipe", templateError);
  const template = templates?.[0] ?? null;
  const helper = helpers?.[0] ?? null;
  const gpuConnection = gpu?.[0] ?? null;
  const canQueue = Boolean(template && (helper || gpuConnection));
  const waitingReason = !template
    ? `the ${info.label.toLowerCase()} workflow is not live yet`
    : "your power is not connected and tested yet";

  const admin = createAdminClient();
  const requestId = randomUUID();
  const { error: requestError } = await admin.from("generation_requests").insert({
    id: requestId,
    user_id: viewer.id,
    audience: role,
    mode: values.mode,
    status: canQueue ? "queued" : "waiting_setup",
    destination: values.destination,
    title: values.title,
    positive_prompt: values.positivePrompt,
    negative_prompt: values.negativePrompt,
    style: values.style,
    aspect: values.aspect,
    duration_seconds: values.durationSeconds,
    plan_code_snapshot: planCode,
    max_duration_seconds: info.kind === "video" ? entitlement.maxVideoSeconds : null,
    edit_instruction: values.editInstruction,
    reference_character_id: values.referenceCharacterId,
    reference_persona_id: values.referencePersonaId,
    source_description: values.sourceDescription,
    voice_id: values.voiceId,
    voice_mode: values.voiceMode,
    voice_preset_code: values.voicePresetCode,
    voice_text: values.voiceText,
    workflow_template_id: template?.id ?? null,
    recipe_key: info.recipeKey,
    recipe_version: template?.version ?? null,
    error_code: canQueue ? null : "waiting_setup",
    idempotency_key: `studio:${requestId}`,
  });
  if (requestError) {
    logError("create generation request", requestError);
    return {
      error: isMissingGenerationTableError(requestError)
        ? SETUP_NEEDED
        : "We could not save this request. Try again.",
    };
  }

  if (values.cast.length > 0) {
    const { error: castError } = await admin.from("generation_request_cast").insert(
      values.cast.map((member, index) => ({
        generation_request_id: requestId,
        user_id: viewer.id,
        character_id: member.characterId,
        persona_id: member.personaId,
        display_name: member.displayName,
        role_in_scene: member.roleInScene,
        position: index,
      })),
    );
    if (castError) {
      logError("create generation cast", castError);
      await admin.from("generation_requests").delete().eq("id", requestId).eq("user_id", viewer.id);
      return { error: "We could not save the cast for this request. Try again." };
    }
  }

  if (canQueue && template) {
    const input = {
      generationRequestId: requestId,
      audience: role,
      destination: values.destination,
      mode: values.mode,
      title: values.title,
      positivePrompt: values.positivePrompt,
      scene: values.positivePrompt,
      negativePrompt: values.negativePrompt,
      style: values.style,
      styleLabel: generationStyleLabel(values.style),
      aspect: values.aspect,
      durationSeconds: values.durationSeconds,
      length: values.durationSeconds,
      maxDurationSeconds: entitlement.maxVideoSeconds,
      editInstruction: values.editInstruction,
      sourceDescription: values.sourceDescription,
      referenceCharacterId: values.referenceCharacterId,
      referencePersonaId: values.referencePersonaId,
      cast: values.cast.map((member) => ({
        name: member.displayName,
        role: member.roleInScene,
        characterId: member.characterId,
        personaId: member.personaId,
      })),
      voice: {
        mode: values.voiceMode,
        voiceId: values.voiceId,
        presetCode: values.voicePresetCode,
        voiceName,
        language: voiceLanguage,
        description: voiceDescription,
        design: voiceDesign,
        consentConfirmed: voiceConsentConfirmed,
        text: values.voiceText,
      },
      voiceoverText: values.voiceText,
      scenePlan: values.sceneChunks,
      seed: 0,
    };
    const workflowSnapshot = {
      recipeKey: template.recipe_key,
      recipeName: template.name,
      recipeVersion: template.version,
      kind: template.kind,
      mode: values.mode,
      workflow: template.workflow,
      inputMap: template.input_map,
      modelManifest: template.model_manifest,
    };
    const { data: job, error: jobError } = await admin
      .from("jobs")
      .insert({
        user_id: viewer.id,
        kind: info.kind === "image" ? "image" : "video_shot",
        status: "queued",
        gpu_source: helper ? "own_pc" : "own_runpod",
        priority: 0,
        input,
        attempt_count: 0,
        max_attempts: 3,
        idempotency_key: `generation:${requestId}`,
        workflow_template_id: template.id,
        recipe_version: template.version,
        workflow_snapshot: workflowSnapshot,
        pc_helper_id: helper?.id ?? null,
        gpu_connection_id: helper ? null : (gpuConnection?.id ?? null),
      })
      .select("id")
      .single();
    if (jobError || !job) {
      logError("create generation job", jobError);
      await admin
        .from("generation_requests")
        .update({ status: "waiting_setup", error_code: "job_queue_failed" })
        .eq("id", requestId)
        .eq("user_id", viewer.id);
      revalidatePath(`/${role}/studio`);
      return {
        saved:
          "Your request is saved, but the job could not be queued yet. It will wait safely in Studio; nothing was generated.",
      };
    }
    await admin
      .from("generation_requests")
      .update({ job_id: job.id })
      .eq("id", requestId)
      .eq("user_id", viewer.id);
    revalidatePath(`/${role}/studio`);
    return {
      saved: helper
        ? `Queued. Your PC (${helper.name}) will pick up this ${info.label.toLowerCase()} job when the Helper checks in. Keep the PC on and awake.`
        : `Queued for your tested RunPod connection. The RunPod runner will pick it up when that step is connected.`,
    };
  }

  revalidatePath(`/${role}/studio`);
  return {
    saved: `Saved in Studio. It is waiting because ${waitingReason}. Your prompt, cast and voice choice are kept; nothing was generated or charged on your RunPod/PC yet.`,
  };
}

export async function createVoice(
  _previous: GenerationActionState,
  formData: FormData,
): Promise<GenerationActionState> {
  const role = roleFrom(formData);
  if (!role) return { error: "We could not find your Studio." };
  const viewer = await requireAccess(`/${role}/studio`);
  const supabase = await createClient();
  const accountError = await accountUseError(supabase, viewer);
  if (accountError) return { error: accountError };

  const result = validateVoiceInput({
    name: formText(formData, "name"),
    kind: formText(formData, "kind"),
    ownershipBasis: formText(formData, "ownershipBasis"),
    language: formText(formData, "language"),
    description: formText(formData, "description"),
    consentAttested: formData.get("consentAttested") === "on",
    sampleFileName: formText(formData, "sampleFileName"),
    sampleDurationSeconds: formText(formData, "sampleDurationSeconds"),
    sampleFileSizeBytes: formText(formData, "sampleFileSizeBytes"),
    sampleMimeType: formText(formData, "sampleMimeType"),
    designedPresentation: formText(formData, "designedPresentation"),
    designedAgeFeel: formText(formData, "designedAgeFeel"),
    designedTone: formText(formData, "designedTone"),
    designedSpeed: formText(formData, "designedSpeed"),
    designedStrength: formText(formData, "designedStrength"),
    designedAccent: formText(formData, "designedAccent"),
  });
  if (!result.ok) {
    return { error: "Check the voice fields, then try again.", fieldErrors: result.fieldErrors };
  }
  const values = result.values;

  // Plan voice rights: Free ready voices only; Starter designed + up to
  // 2 cloned; Pro designed + up to 10 cloned. Count every non-deleted
  // cloned voice (including blocked ones) so blocking cannot be used to
  // quietly make room for another clone.
  const money = await loadMoneyPage(viewer);
  const planCode = money.currentPlan?.code ?? "free";
  let currentClonedVoices = 0;
  if (values.kind === "cloned") {
    const { count, error: countError } = await supabase
      .from("voices")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.id)
      .eq("kind", "cloned")
      .neq("status", "deleted");
    if (countError) {
      logError("count cloned voices", countError);
      return {
        error: isMissingGenerationTableError(countError)
          ? SETUP_NEEDED
          : "We could not check your cloned voice limit. Try again.",
      };
    }
    currentClonedVoices = count ?? 0;
  }
  const voiceCheck = checkVoiceEntitlement(planCode, values.kind, currentClonedVoices);
  if (!voiceCheck.ok) return { error: voiceCheck.reason };

  // Fanvue cloning needs the full Fanvue lock first: 18+ declaration,
  // ID check passed, and an approved persona.
  if (role === "fanvue" && values.kind === "cloned") {
    const lock = await loadFanvueAdultLock(supabase, viewer.id, null);
    if (!lock.ok) {
      return {
        error: `Fanvue voice cloning stays locked until the Fanvue checks pass. ${lock.message}`,
      };
    }
  }

  const admin = createAdminClient();
  const { error } = await admin.from("voices").insert({
    user_id: viewer.id,
    name: values.name,
    kind: values.kind,
    // Honest foundation state: private sample upload/storage and the
    // Chatterbox voice workflow are not connected yet, so a saved voice
    // is not "ready". No audio was uploaded by this form.
    status: "pending_sample",
    ownership_basis: values.ownershipBasis,
    language: values.language,
    description: values.description,
    consent_attested_at: values.consentAttested ? new Date().toISOString() : null,
    consent_statement_version: values.consentAttested
      ? VOICE_CONSENT_STATEMENT_VERSION
      : null,
    designed_presentation: values.designed?.presentation ?? null,
    designed_age_feel: values.designed?.ageFeel ?? null,
    designed_tone: values.designed?.tone ?? null,
    designed_speed: values.designed?.speed ?? null,
    designed_strength: values.designed?.strength ?? null,
    designed_accent: values.designed?.accent || null,
    sample_metadata: values.sampleMetadata,
  });
  if (error) {
    logError("create voice", error);
    return {
      error: isMissingGenerationTableError(error)
        ? SETUP_NEEDED
        : "We could not save this voice. Try again.",
    };
  }
  revalidatePath(`/${role}/studio`);
  const entitlement = generationEntitlement(planCode);
  return {
    saved:
      values.kind === "cloned"
        ? `Cloned voice saved with your permission statement (${currentClonedVoices + 1} of ${entitlement.maxClonedVoices} on ${entitlement.planName}). No audio was uploaded yet: private sample storage and voice cloning are still being connected, so it is marked “waiting for sample”, not ready yet.`
        : "Designed voice saved. The voice workflow is still being connected, so it is marked “waiting for sample”, not ready yet.",
  };
}

export async function deleteVoice(
  _previous: GenerationActionState,
  formData: FormData,
): Promise<GenerationActionState> {
  const role = roleFrom(formData);
  const voiceId = formText(formData, "voiceId");
  if (!role || !isUuid(voiceId)) return { error: "We could not find that voice." };
  const viewer = await requireAccess(`/${role}/studio`);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("voices")
    .update({
      status: "deleted",
      deleted_at: new Date().toISOString(),
      sample_file_id: null,
      sample_metadata: {},
      provider_voice_id: null,
    })
    .eq("id", voiceId)
    .eq("user_id", viewer.id)
    .neq("status", "deleted")
    .select("id")
    .maybeSingle();
  if (error) {
    logError("delete voice", error);
    return { error: isMissingGenerationTableError(error) ? SETUP_NEEDED : "We could not delete that voice." };
  }
  if (!data) return { error: "We could not find that voice." };
  revalidatePath(`/${role}/studio`);
  return {
    saved:
      "Voice deleted. It can no longer be chosen for new videos, and its sample details were cleared. When private sample storage is connected, deleting will also remove the stored sample file.",
  };
}
