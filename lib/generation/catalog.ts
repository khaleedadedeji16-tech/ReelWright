// Pure generation catalog: modes, styles, plan entitlements, cast and
// voice rules, request validation and long-video scene chunking.
//
// Owner scope (2026-12-29): images are included for every plan in any
// offered style, by text-to-image or image-to-image. Video goes beyond
// trailers (films, faceless animation, book films, Fanvue) through
// text-to-video, image-to-video and video-to-video. Free video is
// text/image-to-video up to 10 seconds; Starter adds video-to-video up
// to 60 seconds; Pro up to 180 seconds. Multiple characters are
// supported (cast cap below), and a voice can be preset, designed or
// cloned with consent.
//
// Honesty: "images included on every plan" never means zero compute
// cost. Generation still runs on the user's own RunPod or PC, and no
// mode works until the matching ComfyUI workflow/models are supplied,
// tested and set live by the owner.

export type GenerationRole = "author" | "creator" | "fanvue";

export type GenerationMode =
  | "text_to_image"
  | "image_to_image"
  | "text_to_video"
  | "image_to_video"
  | "video_to_video";

export type GenerationDestination = "standard" | "public_promo" | "fanvue_only";
export type VoiceMode = "none" | "preset" | "designed" | "cloned";

export const MAX_CAST = 6;
export const MAX_SCENE_CLIP_SECONDS = 15;
export const VOICE_CONSENT_STATEMENT_VERSION = "voice-consent-v2";
export const VOICE_CONSENT_STATEMENT =
  "This is my own voice, or I have clear written permission from the voice owner to clone and use it in ReelWright. I understand my account can be blocked if I clone a voice without permission. I will not clone a celebrity, famous person, child, or a voice found online.";

export const VOICE_SAMPLE_MIN_SECONDS = 10;
export const VOICE_SAMPLE_BEST_MIN_SECONDS = 30;
export const VOICE_SAMPLE_BEST_MAX_SECONDS = 60;
export const VOICE_SAMPLE_MAX_SECONDS = 600;
export const VOICE_SAMPLE_MAX_BYTES = 25 * 1024 * 1024;
export const VOICE_READING_PARAGRAPH =
  "Hello, this is my voice. I am recording this sample in a quiet room so ReelWright can learn how I sound. The morning light came through the window, and the city slowly woke up. I can speak calmly, I can speak with energy, and I can tell a story clearly from beginning to end.";
export const VOICE_SAMPLE_GUIDANCE = [
  "Best: 30 to 60 seconds of clean speech. Minimum: 10 seconds.",
  "Use a quiet room. One person only. No music, TV, fan noise or echo if you can avoid it.",
  "Speak naturally, about one hand-span from the microphone. Do not whisper or shout.",
  "WAV is best. MP3 also works. Keep the file under 25 MB.",
  "Only your own voice, or a voice with clear written permission. No celebrity, famous, child or online-found voices.",
] as const;

export type PresetVoice = {
  code: string;
  label: string;
  description: string;
  presentation: string;
  tone: string;
  language: string;
};

/** Ready voices offered on every plan. The friend must supply/license/test
 * the actual voice assets or workflow settings behind each code before the
 * voice workflow can go live; these codes are the stable ReelWright names. */
export const PRESET_VOICES: PresetVoice[] = [
  { code: "calm-narrator", label: "Calm narrator", description: "Steady adult narration for stories and explainers.", presentation: "neutral adult", tone: "calm", language: "en" },
  { code: "warm-storyteller", label: "Warm storyteller", description: "Friendly book narration with gentle emotion.", presentation: "woman adult", tone: "warm", language: "en" },
  { code: "young-woman", label: "Young woman", description: "Bright young-adult woman for creator and promo videos.", presentation: "woman young adult", tone: "bright", language: "en" },
  { code: "deep-man", label: "Deep man", description: "Low, confident adult man for trailers and drama.", presentation: "man adult", tone: "deep", language: "en" },
  { code: "book-trailer", label: "Book trailer", description: "Cinematic trailer voice with pauses and weight.", presentation: "neutral adult", tone: "cinematic", language: "en" },
  { code: "faceless-animation", label: "Faceless animation", description: "Clear, lively narration for faceless animation.", presentation: "neutral adult", tone: "energetic", language: "en" },
  { code: "cartoon-character", label: "Cartoon character", description: "Playful adult cartoon character voice, never a child voice.", presentation: "neutral adult", tone: "playful", language: "en" },
  { code: "energetic-creator", label: "Energetic creator", description: "Fast, upbeat creator voice for hooks and promos.", presentation: "neutral adult", tone: "energetic", language: "en" },
];

export function presetVoice(code: string | null | undefined): PresetVoice | null {
  return PRESET_VOICES.find((voice) => voice.code === code) ?? null;
}
export function isPresetVoiceCode(value: unknown): value is string {
  return typeof value === "string" && PRESET_VOICES.some((voice) => voice.code === value);
}

export const DESIGNED_VOICE_PRESENTATIONS = [
  { code: "woman", label: "Woman" },
  { code: "man", label: "Man" },
  { code: "neutral", label: "Neutral" },
] as const;
/** Adult only: ReelWright does not design or clone child voices. */
export const DESIGNED_VOICE_AGE_FEELS = [
  { code: "young_adult", label: "Young adult" },
  { code: "adult", label: "Adult" },
  { code: "mature_adult", label: "Mature adult" },
] as const;
export const DESIGNED_VOICE_TONES = [
  { code: "calm", label: "Calm" },
  { code: "warm", label: "Warm" },
  { code: "happy", label: "Happy" },
  { code: "serious", label: "Serious" },
  { code: "cinematic", label: "Cinematic" },
  { code: "playful", label: "Playful" },
  { code: "scary", label: "Scary / dark" },
  { code: "energetic", label: "Energetic" },
] as const;
export const DESIGNED_VOICE_SPEEDS = [
  { code: "slow", label: "Slow" },
  { code: "natural", label: "Natural" },
  { code: "fast", label: "Fast" },
] as const;
export const DESIGNED_VOICE_STRENGTHS = [
  { code: "soft", label: "Soft" },
  { code: "natural", label: "Natural" },
  { code: "strong", label: "Strong" },
] as const;

export type DesignedVoiceFields = {
  presentation: string;
  ageFeel: string;
  tone: string;
  speed: string;
  strength: string;
  accent: string;
};

function optionLabel(options: readonly { code: string; label: string }[], code: string): string {
  return options.find((option) => option.code === code)?.label ?? code;
}

export function designedVoiceDescription(fields: DesignedVoiceFields, language: string): string {
  return [
    `${optionLabel(DESIGNED_VOICE_AGE_FEELS, fields.ageFeel)} ${optionLabel(DESIGNED_VOICE_PRESENTATIONS, fields.presentation).toLowerCase()} voice`,
    `${optionLabel(DESIGNED_VOICE_TONES, fields.tone).toLowerCase()} tone`,
    `${optionLabel(DESIGNED_VOICE_SPEEDS, fields.speed).toLowerCase()} speed`,
    `${optionLabel(DESIGNED_VOICE_STRENGTHS, fields.strength).toLowerCase()} strength`,
    fields.accent ? `${fields.accent} accent` : null,
    language ? `speaking ${language}` : null,
  ].filter(Boolean).join(", ");
}

export const GENERATION_ASPECTS = ["9:16", "1:1", "16:9", "4:5", "3:4", "21:9"] as const;
export type GenerationAspect = (typeof GENERATION_ASPECTS)[number];

export type GenerationModeInfo = {
  mode: GenerationMode;
  label: string;
  shortLabel: string;
  kind: "image" | "video";
  description: string;
  needsReference: boolean;
  needsSourceVideo: boolean;
  recipeKey: string;
};

export const GENERATION_MODES: GenerationModeInfo[] = [
  {
    mode: "text_to_image",
    label: "Text to image",
    shortLabel: "Text → image",
    kind: "image",
    description:
      "Describe the picture with a positive prompt (what you want) and a negative prompt (what you do not want). No reference character is needed. Pick any style.",
    needsReference: false,
    needsSourceVideo: false,
    recipeKey: "generation-text-to-image",
  },
  {
    mode: "image_to_image",
    label: "Image to image",
    shortLabel: "Image → image",
    kind: "image",
    description:
      "Start from a reference character or image, then change the background, outfit, pose or even the character with positive and negative prompts.",
    needsReference: true,
    needsSourceVideo: false,
    recipeKey: "generation-image-to-image",
  },
  {
    mode: "text_to_video",
    label: "Text to video",
    shortLabel: "Text → video",
    kind: "video",
    description:
      "Describe a scene and ReelWright plans it as short clips joined into one video: a trailer, a faceless animation, a book film scene, or a Fanvue promo.",
    needsReference: false,
    needsSourceVideo: false,
    recipeKey: "generation-text-to-video",
  },
  {
    mode: "image_to_video",
    label: "Image to video",
    shortLabel: "Image → video",
    kind: "video",
    description:
      "Animate a reference character or image into a moving scene, with your cast kept consistent across clips.",
    needsReference: true,
    needsSourceVideo: false,
    recipeKey: "generation-image-to-video",
  },
  {
    mode: "video_to_video",
    label: "Video to video",
    shortLabel: "Video → video",
    kind: "video",
    description:
      "Restyle or transform an existing video: new look, new background, new character, same movement and timing.",
    needsReference: false,
    needsSourceVideo: true,
    recipeKey: "generation-video-to-video",
  },
];

export function generationModeInfo(mode: GenerationMode): GenerationModeInfo {
  return GENERATION_MODES.find((entry) => entry.mode === mode) ?? GENERATION_MODES[0];
}

export function isGenerationMode(value: unknown): value is GenerationMode {
  return GENERATION_MODES.some((entry) => entry.mode === value);
}

export const IMAGE_MODES: GenerationMode[] = ["text_to_image", "image_to_image"];
export const VIDEO_MODES: GenerationMode[] = [
  "text_to_video",
  "image_to_video",
  "video_to_video",
];

/** Styles are recipe/style-LoRA choices; every plan may use every style. */
export const GENERATION_STYLES = [
  { code: "photorealistic", label: "Photorealistic" },
  { code: "cinematic", label: "Cinematic film" },
  { code: "anime", label: "Anime" },
  { code: "cartoon-2d", label: "2D cartoon / faceless animation" },
  { code: "animation-3d", label: "3D animation" },
  { code: "comic-book", label: "Comic book / graphic novel" },
  { code: "fantasy-painterly", label: "Fantasy painterly" },
  { code: "watercolour", label: "Watercolour" },
  { code: "pixel-art", label: "Pixel art" },
  { code: "noir", label: "Film noir" },
  { code: "custom", label: "Custom (describe it in the prompt)" },
] as const;

export type GenerationStyleCode = (typeof GENERATION_STYLES)[number]["code"];

export function isGenerationStyle(value: unknown): value is GenerationStyleCode {
  return GENERATION_STYLES.some((style) => style.code === value);
}

export function generationStyleLabel(code: string): string {
  return GENERATION_STYLES.find((style) => style.code === code)?.label ?? code;
}

// ------------------------------------------------------------ entitlements

export type GenerationEntitlement = {
  planCode: string;
  planName: string;
  /** Images are included on every plan, in every offered style. */
  imageModes: GenerationMode[];
  videoModes: GenerationMode[];
  maxVideoSeconds: number;
  maxCast: number;
  voiceModes: VoiceMode[];
  maxClonedVoices: number;
};

export const GENERATION_ENTITLEMENTS: Record<string, GenerationEntitlement> = {
  free: {
    planCode: "free",
    planName: "Free",
    imageModes: [...IMAGE_MODES],
    videoModes: ["text_to_video", "image_to_video"],
    maxVideoSeconds: 10,
    maxCast: MAX_CAST,
    voiceModes: ["none", "preset"],
    maxClonedVoices: 0,
  },
  starter: {
    planCode: "starter",
    planName: "Starter",
    imageModes: [...IMAGE_MODES],
    videoModes: [...VIDEO_MODES],
    maxVideoSeconds: 60,
    maxCast: MAX_CAST,
    voiceModes: ["none", "preset", "designed", "cloned"],
    maxClonedVoices: 2,
  },
  pro: {
    planCode: "pro",
    planName: "Pro",
    imageModes: [...IMAGE_MODES],
    videoModes: [...VIDEO_MODES],
    maxVideoSeconds: 180,
    maxCast: MAX_CAST,
    voiceModes: ["none", "preset", "designed", "cloned"],
    maxClonedVoices: 10,
  },
};

/** Unknown/custom plan codes fall back to Free generation rights. */
export function generationEntitlement(planCode: string | null | undefined): GenerationEntitlement {
  if (planCode && GENERATION_ENTITLEMENTS[planCode]) {
    return GENERATION_ENTITLEMENTS[planCode];
  }
  return GENERATION_ENTITLEMENTS.free;
}

export function planGenerationLines(planCode: string): string[] {
  const entitlement = generationEntitlement(planCode);
  const videoLabels = entitlement.videoModes
    .map((mode) => generationModeInfo(mode).shortLabel)
    .join(", ");
  return [
    "Images included: text → image and image → image, any style",
    `Video: ${videoLabels}`,
    `Longest video: ${entitlement.maxVideoSeconds} seconds`,
    `Up to ${entitlement.maxCast} characters in one scene`,
    entitlement.maxClonedVoices === 0
      ? "Voice: ready voices included"
      : `Voice: ready + designed voices, up to ${entitlement.maxClonedVoices} cloned voices (own/licensed only)`,
  ];
}

export type EntitlementCheck = { ok: true } | { ok: false; reason: string };

export function checkGenerationEntitlement(
  planCode: string | null | undefined,
  mode: GenerationMode,
  durationSeconds: number | null,
): EntitlementCheck {
  const entitlement = generationEntitlement(planCode);
  const info = generationModeInfo(mode);
  if (info.kind === "image") return { ok: true };
  if (!entitlement.videoModes.includes(mode)) {
    return {
      ok: false,
      reason: `${info.label} is on Starter and Pro. Your ${entitlement.planName} plan includes text-to-video and image-to-video up to ${entitlement.maxVideoSeconds} seconds.`,
    };
  }
  if (durationSeconds === null || durationSeconds < 1) {
    return { ok: false, reason: "Choose how long the video should be, in seconds." };
  }
  if (durationSeconds > entitlement.maxVideoSeconds) {
    return {
      ok: false,
      reason: `Your ${entitlement.planName} plan allows videos up to ${entitlement.maxVideoSeconds} seconds. Shorten it, or move to a bigger plan when paid plans open.`,
    };
  }
  return { ok: true };
}

export function checkVoiceEntitlement(
  planCode: string | null | undefined,
  voiceMode: VoiceMode,
  currentClonedVoices = 0,
): EntitlementCheck {
  const entitlement = generationEntitlement(planCode);
  if (!entitlement.voiceModes.includes(voiceMode)) {
    return {
      ok: false,
      reason:
        voiceMode === "cloned"
          ? `Cloned voices are on Starter (up to 2) and Pro (up to 10). Your ${entitlement.planName} plan includes ready voices.`
          : `Designed voices are on Starter and Pro. Your ${entitlement.planName} plan includes ready voices.`,
    };
  }
  if (voiceMode === "cloned" && currentClonedVoices >= entitlement.maxClonedVoices) {
    return {
      ok: false,
      reason: `Your ${entitlement.planName} plan allows up to ${entitlement.maxClonedVoices} cloned voices. Delete one cloned voice first, or move to a bigger plan when paid plans open.`,
    };
  }
  return { ok: true };
}

export function voicePlanLine(planCode: string | null | undefined): string {
  const entitlement = generationEntitlement(planCode);
  return entitlement.maxClonedVoices === 0
    ? "Ready voices only on Free. Designed and cloned voices start on Starter."
    : `Ready and designed voices, plus up to ${entitlement.maxClonedVoices} cloned voices on ${entitlement.planName}.`;
}

// ------------------------------------------------------------- scene plan

export type SceneChunk = {
  index: number;
  startSecond: number;
  durationSeconds: number;
  prompt?: string;
};

/**
 * A 60/180-second video is never one giant generation. It is planned
 * as short clips (at most MAX_SCENE_CLIP_SECONDS each) that are made
 * separately, checked, then stitched with one audio/caption timeline.
 */
export function planSceneChunks(durationSeconds: number): SceneChunk[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 1) return [];
  const total = Math.min(180, Math.floor(durationSeconds));
  const chunks: SceneChunk[] = [];
  let start = 0;
  while (start < total) {
    const duration = Math.min(MAX_SCENE_CLIP_SECONDS, total - start);
    chunks.push({ index: chunks.length, startSecond: start, durationSeconds: duration });
    start += duration;
  }
  return chunks;
}

// -------------------------------------------------------------- validation

export type CastSelection = {
  characterId: string | null;
  personaId: string | null;
  displayName: string;
  roleInScene: string | null;
};

export type GenerationRequestInput = {
  role: GenerationRole;
  mode: string;
  destination: string;
  title: string;
  positivePrompt: string;
  negativePrompt: string;
  style: string;
  aspect: string;
  durationSeconds: string;
  editInstruction: string;
  sourceDescription: string;
  referenceCharacterId: string;
  referencePersonaId: string;
  cast: CastSelection[];
  voiceMode: string;
  voiceId: string;
  voicePresetCode: string;
  voiceText: string;
};

export type GenerationRequestValues = {
  role: GenerationRole;
  mode: GenerationMode;
  destination: GenerationDestination;
  title: string | null;
  positivePrompt: string;
  negativePrompt: string | null;
  style: GenerationStyleCode;
  aspect: GenerationAspect;
  durationSeconds: number | null;
  editInstruction: string | null;
  sourceDescription: string | null;
  referenceCharacterId: string | null;
  referencePersonaId: string | null;
  cast: CastSelection[];
  voiceMode: VoiceMode;
  voiceId: string | null;
  voicePresetCode: string | null;
  voiceText: string | null;
  sceneChunks: SceneChunk[];
};

export type GenerationValidationResult =
  | { ok: true; values: GenerationRequestValues }
  | { ok: false; fieldErrors: Record<string, string> };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function optionalUuid(value: string): string | null {
  return value && UUID_RE.test(value) ? value : null;
}

export function validateGenerationRequest(
  input: GenerationRequestInput,
  planCode: string | null | undefined,
): GenerationValidationResult {
  const fieldErrors: Record<string, string> = {};

  const mode = isGenerationMode(input.mode) ? input.mode : null;
  if (!mode) fieldErrors.mode = "Choose what to make: an image or a video, and how.";

  const destination: GenerationDestination =
    input.role === "fanvue"
      ? input.destination === "fanvue_only"
        ? "fanvue_only"
        : "public_promo"
      : "standard";

  const title = input.title.trim();
  if (title.length > 120) fieldErrors.title = "Keep the title to 120 characters or fewer.";

  const positivePrompt = input.positivePrompt.trim();
  if (!positivePrompt) {
    fieldErrors.positivePrompt =
      "Write the positive prompt: what you want to see. For example: “a brave girl with red hair standing in a rainy market, smiling”.";
  } else if (positivePrompt.length > 4000) {
    fieldErrors.positivePrompt = "Keep the positive prompt to 4000 characters or fewer.";
  }

  const negativePrompt = input.negativePrompt.trim();
  if (negativePrompt.length > 2000) {
    fieldErrors.negativePrompt = "Keep the negative prompt to 2000 characters or fewer.";
  }

  const style = isGenerationStyle(input.style) ? input.style : null;
  if (!style) fieldErrors.style = "Choose a style.";

  const aspect = (GENERATION_ASPECTS as readonly string[]).includes(input.aspect)
    ? (input.aspect as GenerationAspect)
    : null;
  if (!aspect) fieldErrors.aspect = "Choose a shape: 9:16, 1:1, 16:9, 4:5, 3:4 or 21:9.";

  const editInstruction = input.editInstruction.trim();
  if (editInstruction.length > 2000) {
    fieldErrors.editInstruction = "Keep the change instruction to 2000 characters or fewer.";
  }
  if (mode === "image_to_image" && !editInstruction && !positivePrompt) {
    fieldErrors.editInstruction =
      "Say what should change, for example: “new background: a beach at sunset; new outfit: a blue coat”.";
  }

  const sourceDescription = input.sourceDescription.trim();
  if (sourceDescription.length > 1000) {
    fieldErrors.sourceDescription = "Keep the source video note to 1000 characters or fewer.";
  }
  if (mode === "video_to_video" && !sourceDescription) {
    fieldErrors.sourceDescription =
      "Describe the source video you will use. Uploading source videos is still being built, so this request will wait safely until upload and the video-to-video workflow are ready.";
  }

  const referenceCharacterId = optionalUuid(input.referenceCharacterId.trim());
  const referencePersonaId = optionalUuid(input.referencePersonaId.trim());
  if (input.referenceCharacterId.trim() && !referenceCharacterId) {
    fieldErrors.reference = "That reference character could not be found.";
  }
  if (input.referencePersonaId.trim() && !referencePersonaId) {
    fieldErrors.reference = "That reference persona could not be found.";
  }

  const cast = input.cast
    .map((member) => ({
      characterId: member.characterId && UUID_RE.test(member.characterId) ? member.characterId : null,
      personaId: member.personaId && UUID_RE.test(member.personaId) ? member.personaId : null,
      displayName: member.displayName.trim().slice(0, 80),
      roleInScene: member.roleInScene?.trim() ? member.roleInScene.trim().slice(0, 500) : null,
    }))
    .filter((member) => member.displayName);
  if (cast.length > MAX_CAST) {
    fieldErrors.cast = `Choose at most ${MAX_CAST} characters for one scene. More characters make faces and story harder to keep consistent.`;
  }
  const castKeys = new Set<string>();
  for (const member of cast) {
    const key = member.characterId ?? member.personaId ?? member.displayName.toLowerCase();
    if (castKeys.has(key)) {
      fieldErrors.cast = "The same character is in the cast twice. Keep each character once.";
      break;
    }
    castKeys.add(key);
  }

  if (
    mode &&
    generationModeInfo(mode).needsReference &&
    !referenceCharacterId &&
    !referencePersonaId &&
    cast.length === 0
  ) {
    fieldErrors.reference =
      input.role === "fanvue"
        ? "Choose your persona as the reference, or add cast members. Image upload is still being built."
        : "Choose a saved character as the reference, or add cast members. Image upload is still being built.";
  }

  let durationSeconds: number | null = null;
  if (mode && generationModeInfo(mode).kind === "video") {
    const raw = input.durationSeconds.trim();
    if (!/^\d+$/.test(raw)) {
      fieldErrors.durationSeconds = "Choose the video length in whole seconds.";
    } else {
      durationSeconds = Number(raw);
      const check = checkGenerationEntitlement(planCode, mode, durationSeconds);
      if (!check.ok) fieldErrors.durationSeconds = check.reason;
    }
  } else if (mode) {
    const check = checkGenerationEntitlement(planCode, mode, null);
    if (!check.ok) fieldErrors.mode = check.reason;
  }

  const voiceMode: VoiceMode =
    input.voiceMode === "preset" || input.voiceMode === "designed" || input.voiceMode === "cloned"
      ? input.voiceMode
      : "none";
  const voiceId = optionalUuid(input.voiceId.trim());
  if (input.voiceId.trim() && !voiceId) fieldErrors.voiceId = "That voice could not be found.";
  const voicePresetCode = input.voicePresetCode.trim();
  const voiceCheck = checkVoiceEntitlement(planCode, voiceMode);
  if (!voiceCheck.ok) fieldErrors.voiceMode = voiceCheck.reason;
  if (voiceMode === "preset" && !isPresetVoiceCode(voicePresetCode)) {
    fieldErrors.voicePresetCode = "Choose a ready voice.";
  }
  const voiceText = input.voiceText.trim();
  if (voiceText.length > 2000) {
    fieldErrors.voiceText = "Keep the spoken words to 2000 characters or fewer.";
  }
  if (voiceMode !== "none" && mode && generationModeInfo(mode).kind === "image") {
    fieldErrors.voiceMode = "Voice is for videos. Images do not need a voice.";
  }
  if (voiceMode !== "none" && !voiceText) {
    fieldErrors.voiceText = "Write the words the voice should say.";
  }
  if ((voiceMode === "designed" || voiceMode === "cloned") && !voiceId) {
    fieldErrors.voiceId =
      voiceMode === "cloned"
        ? "Choose one of your saved cloned voices, or add a voice below first."
        : "Choose one of your saved designed voices, or add a voice below first.";
  }

  if (Object.keys(fieldErrors).length > 0 || !mode || !style || !aspect) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    values: {
      role: input.role,
      mode,
      destination,
      title: title || null,
      positivePrompt,
      negativePrompt: negativePrompt || null,
      style,
      aspect,
      durationSeconds,
      editInstruction: editInstruction || null,
      sourceDescription: sourceDescription || null,
      referenceCharacterId,
      referencePersonaId,
      cast,
      voiceMode,
      voiceId: voiceMode === "none" || voiceMode === "preset" ? null : voiceId,
      voicePresetCode: voiceMode === "preset" ? voicePresetCode : null,
      voiceText: voiceMode === "none" ? null : voiceText || null,
      sceneChunks: durationSeconds
        ? planSceneChunks(durationSeconds).map((chunk) => ({
            ...chunk,
            prompt: positivePrompt,
          }))
        : [],
    },
  };
}

// ------------------------------------------------------------------ voices

export type VoiceInput = {
  name: string;
  kind: string;
  ownershipBasis: string;
  language: string;
  description: string;
  consentAttested: boolean;
  sampleFileName: string;
  sampleDurationSeconds: string;
  sampleFileSizeBytes?: string;
  sampleMimeType?: string;
  designedPresentation?: string;
  designedAgeFeel?: string;
  designedTone?: string;
  designedSpeed?: string;
  designedStrength?: string;
  designedAccent?: string;
};

export type VoiceValues = {
  name: string;
  kind: "designed" | "cloned";
  ownershipBasis: "own_voice" | "licensed_voice";
  language: string | null;
  description: string | null;
  consentAttested: boolean;
  designed: DesignedVoiceFields | null;
  sampleMetadata: Record<string, string | number | boolean>;
};

export type VoiceValidationResult =
  | { ok: true; values: VoiceValues }
  | { ok: false; fieldErrors: Record<string, string> };

export type VoiceSampleMetadataInput = {
  fileName: string;
  mimeType?: string;
  sizeBytes?: number | null;
  durationSeconds?: number | null;
};

/** Shared browser/server sample checks. This checks metadata only; it does
 * not prove one speaker, quiet room, or permission. Those need the consent
 * statement now and audio checks when private upload/storage is connected. */
export function validateVoiceSampleMetadata(
  input: VoiceSampleMetadataInput,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  const fileName = input.fileName.trim();
  if (fileName) {
    if (fileName.length > 200 || /[/\\]/.test(fileName)) {
      fieldErrors.sampleFileName = "Write only the sample file name, with no folder path.";
    } else if (!/\.(wav|mp3)$/i.test(fileName)) {
      fieldErrors.sampleFileName = "Use a WAV or MP3 voice sample. WAV is best.";
    }
  }
  const mime = (input.mimeType ?? "").trim().toLowerCase();
  if (mime && !["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3"].includes(mime)) {
    fieldErrors.sampleFileName = "Use a WAV or MP3 voice sample. WAV is best.";
  }
  if (input.sizeBytes != null) {
    if (!Number.isFinite(input.sizeBytes) || input.sizeBytes < 1) {
      fieldErrors.sampleFileName = "That voice sample file looks empty.";
    } else if (input.sizeBytes > VOICE_SAMPLE_MAX_BYTES) {
      fieldErrors.sampleFileName = "Keep the voice sample under 25 MB.";
    }
  }
  if (input.durationSeconds != null) {
    if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < VOICE_SAMPLE_MIN_SECONDS) {
      fieldErrors.sampleDurationSeconds = `Record at least ${VOICE_SAMPLE_MIN_SECONDS} seconds. Best is ${VOICE_SAMPLE_BEST_MIN_SECONDS} to ${VOICE_SAMPLE_BEST_MAX_SECONDS} seconds of clean speech.`;
    } else if (input.durationSeconds > VOICE_SAMPLE_MAX_SECONDS) {
      fieldErrors.sampleDurationSeconds = `Keep the sample to ${VOICE_SAMPLE_MAX_SECONDS} seconds or fewer. Best is ${VOICE_SAMPLE_BEST_MIN_SECONDS} to ${VOICE_SAMPLE_BEST_MAX_SECONDS} seconds.`;
    }
  }
  return fieldErrors;
}

function validOption(
  options: readonly { code: string; label: string }[],
  value: string | undefined,
): string | null {
  const code = (value ?? "").trim();
  return options.some((option) => option.code === code) ? code : null;
}

export function validateVoiceInput(input: VoiceInput): VoiceValidationResult {
  const fieldErrors: Record<string, string> = {};
  const name = input.name.trim();
  if (!name) fieldErrors.name = "Give the voice a name, for example “My narrator voice”.";
  else if (name.length > 80) fieldErrors.name = "Keep the voice name to 80 characters or fewer.";

  const kind = input.kind === "cloned" ? "cloned" : input.kind === "designed" ? "designed" : null;
  if (!kind) fieldErrors.kind = "Choose: design a new voice, or clone a voice you have permission for.";

  const ownershipBasis =
    input.ownershipBasis === "own_voice" || input.ownershipBasis === "licensed_voice"
      ? input.ownershipBasis
      : null;
  if (kind === "cloned" && !ownershipBasis) {
    fieldErrors.ownershipBasis =
      "Cloning is only for your own voice, or a voice with clear written permission. No celebrity, famous, child or online-found voices.";
  }
  if (kind === "cloned" && !input.consentAttested) {
    fieldErrors.consentAttested =
      "Tick the permission box first. ReelWright will not save a cloned voice without it.";
  }

  const language = input.language.trim();
  if (language.length > 35) fieldErrors.language = "Keep the language name short, for example English or Yoruba.";
  const notes = input.description.trim();
  if (notes.length > 1000) fieldErrors.description = "Keep the voice notes to 1000 characters or fewer.";

  let designed: DesignedVoiceFields | null = null;
  if (kind === "designed") {
    const presentation = validOption(DESIGNED_VOICE_PRESENTATIONS, input.designedPresentation);
    const ageFeel = validOption(DESIGNED_VOICE_AGE_FEELS, input.designedAgeFeel);
    const tone = validOption(DESIGNED_VOICE_TONES, input.designedTone);
    const speed = validOption(DESIGNED_VOICE_SPEEDS, input.designedSpeed);
    const strength = validOption(DESIGNED_VOICE_STRENGTHS, input.designedStrength);
    const accent = (input.designedAccent ?? "").trim();
    if (!presentation) fieldErrors.designedPresentation = "Choose woman, man or neutral.";
    if (!ageFeel) fieldErrors.designedAgeFeel = "Choose an adult age feel. Child voices are not allowed.";
    if (!tone) fieldErrors.designedTone = "Choose the voice tone or emotion.";
    if (!speed) fieldErrors.designedSpeed = "Choose slow, natural or fast.";
    if (!strength) fieldErrors.designedStrength = "Choose soft, natural or strong.";
    if (accent.length > 60) fieldErrors.designedAccent = "Keep the accent name short.";
    if (presentation && ageFeel && tone && speed && strength) {
      designed = { presentation, ageFeel, tone, speed, strength, accent };
    }
  }

  const sampleFileName = input.sampleFileName.trim();
  let sampleDuration: number | null = null;
  if (input.sampleDurationSeconds.trim()) {
    const parsed = Number(input.sampleDurationSeconds.trim());
    if (!Number.isFinite(parsed)) {
      fieldErrors.sampleDurationSeconds = "Sample length must be a number of seconds.";
    } else {
      sampleDuration = Math.round(parsed * 10) / 10;
    }
  }
  let sampleSize: number | null = null;
  if ((input.sampleFileSizeBytes ?? "").trim()) {
    const parsed = Number((input.sampleFileSizeBytes ?? "").trim());
    if (!Number.isFinite(parsed)) fieldErrors.sampleFileName = "That voice sample file could not be checked.";
    else sampleSize = Math.round(parsed);
  }
  if (kind === "cloned") {
    Object.assign(
      fieldErrors,
      validateVoiceSampleMetadata({
        fileName: sampleFileName,
        mimeType: input.sampleMimeType,
        sizeBytes: sampleSize,
        durationSeconds: sampleDuration,
      }),
    );
  }

  if (Object.keys(fieldErrors).length > 0 || !kind) return { ok: false, fieldErrors };
  const designedDescription = designed ? designedVoiceDescription(designed, language) : null;
  const description = [designedDescription, notes].filter(Boolean).join(". ") || null;
  return {
    ok: true,
    values: {
      name,
      kind,
      ownershipBasis: ownershipBasis ?? "own_voice",
      language: language || null,
      description,
      consentAttested: kind === "cloned" ? input.consentAttested : false,
      designed,
      sampleMetadata: {
        ...(sampleFileName ? { sampleFileName } : {}),
        ...(sampleDuration ? { sampleDurationSeconds: sampleDuration } : {}),
        ...(sampleSize ? { sampleFileSizeBytes: sampleSize } : {}),
        ...((input.sampleMimeType ?? "").trim()
          ? { sampleMimeType: (input.sampleMimeType ?? "").trim().toLowerCase() }
          : {}),
        ...(kind === "cloned"
          ? {
              sampleGuidanceVersion: "voice-sample-v1",
              bestDurationSeconds: `${VOICE_SAMPLE_BEST_MIN_SECONDS}-${VOICE_SAMPLE_BEST_MAX_SECONDS}`,
            }
          : {}),
        storage: "not_uploaded_yet",
      },
    },
  };
}

export function isMissingGenerationTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    (message.includes("could not find the") && message.includes("column"))
  );
}
