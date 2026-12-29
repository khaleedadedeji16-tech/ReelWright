// Pure helpers for the ReelWright PC Helper. No network, no file writes
// here — cli.mjs owns those — so everything in this file is unit-testable.
//
// The Helper only ever treats a claimed job as data for the locked
// ComfyUI recipe: blank values are written into mapped node inputs.
// Nothing from the server is executed as code or shell commands.

export const HELPER_VERSION = "0.1.0";
export const DEFAULT_COMFYUI_URL = "http://127.0.0.1:8188";
export const MAX_TEXT_CHARS = 4000;
export const MAX_CAST = 6;
export const MAX_SCENE_CHUNKS = 36;
export const MAX_DURATION_SECONDS = 180;

const MAX_PAYLOAD_BYTES = 512000;
const MAX_NEGATIVE_CHARS = 2000;
const MAX_STYLE_CHARS = 120;
const MAX_CHUNK_SECONDS = 15;
const LEGACY_MAX_LENGTH_SECONDS = 15;
const ASPECTS = new Set(["9:16", "1:1", "16:9", "4:5", "3:4", "21:9"]);
const MODES = new Set([
  "text_to_image",
  "image_to_image",
  "text_to_video",
  "image_to_video",
  "video_to_video",
]);
const IMAGE_MODES = new Set(["text_to_image", "image_to_image"]);
const VOICE_MODES = new Set(["none", "preset", "designed", "cloned"]);
const PLACEHOLDER_RE = /todo|placeholder|replace[_-]?me/i;
const NODE_ID_RE = /^\d{1,6}$/;
const FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// ReelWright ids only: never a URL, path or shell fragment.
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const LANGUAGE_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

// ReelWright story-job / generation input names -> blank names.
const INPUT_ALIASES = {
  scenePrompt: "scene",
  voiceoverText: "voiceover",
  character_image: "characterImage",
  lengthSeconds: "length",
  generationMode: "mode",
  positive_prompt: "positivePrompt",
  negative_prompt: "negativePrompt",
  duration_seconds: "durationSeconds",
  duration: "durationSeconds",
  max_duration_seconds: "maxDurationSeconds",
  scene_plan: "scenePlan",
  reference_file_id: "referenceFileId",
  source_file_id: "sourceFileId",
};

// Structured blanks: validated as objects/lists, never passed through raw.
const STRUCTURED_KEYS = new Set(["cast", "voice", "scenePlan"]);
// Id blanks that must be plain ReelWright ids, never URLs or paths.
const ID_KEYS = ["referenceFileId", "sourceFileId", "inputFileId"];
const CAST_FIELDS = { name: 80, role: 80, description: 500 };
const CAST_ID_FIELDS = ["referenceFileId", "characterId", "personaId"];
const VOICE_FIELDS = { description: 500, voiceName: 80 };
// Ready-voice catalog codes; keep in step with lib/generation/catalog.ts.
const PRESET_VOICE_CODES = new Set([
  "calm-narrator", "warm-storyteller", "young-woman", "deep-man",
  "book-trailer", "faceless-animation", "cartoon-character",
  "energetic-creator",
]);
// Designed-voice choices; age feel is adult only.
const VOICE_DESIGN_OPTIONS = {
  presentation: new Set(["woman", "man", "neutral"]),
  ageFeel: new Set(["young_adult", "adult", "mature_adult"]),
  tone: new Set(["calm", "warm", "happy", "serious", "cinematic", "playful", "scary", "energetic"]),
  speed: new Set(["slow", "natural", "fast"]),
  strength: new Set(["soft", "natural", "strong"]),
};
const SCENE_FIELDS = { title: 120, transition: 80, voiceText: MAX_TEXT_CHARS };

export class HelperError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** OS-appropriate config directory for the Helper token file. */
export function configDir({ platform, env, homeDir }) {
  if (platform === "win32") {
    const base = env.APPDATA || `${homeDir}\\AppData\\Roaming`;
    return `${base}\\ReelWrightHelper`;
  }
  if (platform === "darwin") {
    return `${homeDir}/Library/Application Support/ReelWrightHelper`;
  }
  const base = env.XDG_CONFIG_HOME || `${homeDir}/.config`;
  return `${base}/reelwright-helper`;
}

export function configPath(options) {
  const dir = configDir(options);
  return options.platform === "win32" ? `${dir}\\config.json` : `${dir}/config.json`;
}

/** Server must be HTTPS, except plain HTTP on this same computer. */
export function validateServerUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? ""));
  } catch {
    throw new HelperError("bad_server", "That server address is not a valid web address.");
  }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new HelperError(
      "bad_server",
      "Use the secure https ReelWright address (http is only allowed on this computer).",
    );
  }
  if (url.username || url.password) {
    throw new HelperError("bad_server", "The server address must not contain a password.");
  }
  return url.origin;
}

export function validateComfyuiUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? DEFAULT_COMFYUI_URL));
  } catch {
    throw new HelperError("bad_comfyui_url", "That ComfyUI address is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HelperError("bad_comfyui_url", "ComfyUI address must start with http:// or https://.");
  }
  return url.origin;
}

/** Never print a token. Use this anywhere a config might be shown. */
export function redactConfig(config) {
  if (!config || typeof config !== "object") return config;
  const { token, helperToken, ...rest } = config;
  return {
    ...rest,
    ...(token ? { token: "[hidden]" } : {}),
    ...(helperToken ? { helperToken: "[hidden]" } : {}),
  };
}

function bad(message) {
  return new HelperError("bad_input", message);
}

function cleanText(value, label, maxChars) {
  if (typeof value !== "string") throw bad(`Input '${label}' must be text.`);
  const text = value.trim();
  if (text.length > maxChars) throw bad(`Input '${label}' is too long.`);
  if (CONTROL_RE.test(text)) throw bad(`Input '${label}' has characters that are not allowed.`);
  return text;
}

function cleanId(value, label) {
  if (typeof value !== "string" || !ID_RE.test(value.trim())) {
    throw bad(`Input '${label}' must be a plain ReelWright id, not a link or file path.`);
  }
  return value.trim();
}

function cleanNumber(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw bad(`Input '${label}' must be a number.`);
  }
  return value;
}

function validateCast(raw) {
  if (!Array.isArray(raw)) throw bad("Cast must be a list of characters.");
  if (raw.length > MAX_CAST) throw bad(`A job can have at most ${MAX_CAST} characters in its cast.`);
  return raw.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw bad("Each cast character must be an object with a name or id.");
    }
    const allowed = new Set([...Object.keys(CAST_FIELDS), ...CAST_ID_FIELDS]);
    if (Object.keys(entry).some((key) => !allowed.has(key))) {
      throw bad("A cast character has fields ReelWright does not allow.");
    }
    const clean = {};
    for (const [field, cap] of Object.entries(CAST_FIELDS)) {
      if (entry[field] != null) clean[field] = cleanText(entry[field], `cast ${field}`, cap);
    }
    for (const field of CAST_ID_FIELDS) {
      if (entry[field] != null) clean[field] = cleanId(entry[field], `cast ${field}`);
    }
    if (!clean.name && !CAST_ID_FIELDS.some((field) => clean[field])) {
      throw bad("Each cast character needs a name or a character/persona/reference id.");
    }
    return clean;
  });
}

function validateVoice(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("Voice must be an object.");
  const allowed = new Set([
    "mode", "voiceId", "presetCode", "design", "text", "language",
    "consentConfirmed", "consent", "hasConsent",
    ...Object.keys(VOICE_FIELDS),
  ]);
  if (Object.keys(raw).some((key) => !allowed.has(key))) {
    throw bad("Voice has fields ReelWright does not allow.");
  }
  const mode = raw.mode ?? "none";
  if (!VOICE_MODES.has(mode)) throw bad("Voice mode must be none, preset, designed or cloned.");
  const voice = { mode };
  if (raw.voiceId != null) voice.voiceId = cleanId(raw.voiceId, "voice voiceId");
  if (raw.presetCode != null) {
    if (!PRESET_VOICE_CODES.has(raw.presetCode)) {
      throw bad("That ready voice is not in the ReelWright voice list.");
    }
    voice.presetCode = raw.presetCode;
  }
  if (mode === "preset" && !voice.presetCode) {
    throw bad("A ready voice needs a presetCode from the ReelWright voice list.");
  }
  if (mode !== "preset" && voice.presetCode) {
    throw bad("Only a ready voice can carry a presetCode.");
  }
  if (raw.design != null) {
    if (typeof raw.design !== "object" || Array.isArray(raw.design)) {
      throw bad("Designed voice fields must be an object.");
    }
    const design = {};
    for (const key of Object.keys(raw.design)) {
      if (!(key in VOICE_DESIGN_OPTIONS) && key !== "accent") {
        throw bad("Designed voice has fields ReelWright does not allow.");
      }
    }
    for (const [field, options] of Object.entries(VOICE_DESIGN_OPTIONS)) {
      const value = raw.design[field];
      if (value != null) {
        if (!options.has(value)) throw bad(`Designed voice ${field} is not an allowed choice.`);
        design[field] = value;
      }
    }
    if (raw.design.accent != null) design.accent = cleanText(raw.design.accent, "voice accent", 60);
    if (Object.keys(design).length > 0) voice.design = design;
  }
  if (raw.text != null) voice.text = cleanText(raw.text, "voice text", MAX_TEXT_CHARS);
  if (raw.language != null) {
    const language = cleanText(raw.language, "voice language", 16);
    if (language && !LANGUAGE_RE.test(language)) {
      throw bad("Voice language must be a short code like en or en-GB.");
    }
    voice.language = language;
  }
  for (const [field, cap] of Object.entries(VOICE_FIELDS)) {
    if (raw[field] != null) voice[field] = cleanText(raw[field], `voice ${field}`, cap);
  }
  const consent = ["consentConfirmed", "consent", "hasConsent"].some((key) => raw[key] === true);
  if (consent) voice.consentConfirmed = true;
  if (mode === "cloned" && !consent) {
    // Consent foundation: a copied voice only ever runs with the voice
    // owner's recorded yes, which ReelWright sends as consentConfirmed.
    throw bad("A cloned voice needs the voice owner's consent before it can be used.");
  }
  return voice;
}

function validateScenePlan(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw bad("Scene plan must be a list of short scenes.");
  if (raw.length > MAX_SCENE_CHUNKS) {
    throw bad(`A scene plan can have at most ${MAX_SCENE_CHUNKS} scenes.`);
  }
  return raw.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw bad("Each scene in the scene plan must be an object.");
    }
    const allowed = new Set([
      "prompt", "scenePrompt", "positivePrompt", "durationSeconds", "duration", "length",
      ...Object.keys(SCENE_FIELDS),
    ]);
    if (Object.keys(entry).some((key) => !allowed.has(key))) {
      throw bad("A scene in the scene plan has fields ReelWright does not allow.");
    }
    const promptRaw = entry.prompt ?? entry.scenePrompt ?? entry.positivePrompt;
    const prompt = promptRaw != null ? cleanText(promptRaw, "scene prompt", MAX_TEXT_CHARS) : "";
    if (!prompt) throw bad("Each scene in the scene plan needs prompt words.");
    const durationRaw = entry.durationSeconds ?? entry.duration ?? entry.length;
    if (durationRaw == null) throw bad("Each scene in the scene plan needs a durationSeconds length.");
    const duration = cleanNumber(durationRaw, "scene durationSeconds");
    if (!(duration > 0 && duration <= MAX_CHUNK_SECONDS)) {
      throw bad(`Each scene must be ${MAX_CHUNK_SECONDS} seconds or less.`);
    }
    const clean = { prompt, durationSeconds: duration };
    for (const [field, cap] of Object.entries(SCENE_FIELDS)) {
      if (entry[field] != null) clean[field] = cleanText(entry[field], `scene ${field}`, cap);
    }
    return clean;
  });
}

/**
 * Validate job input blanks; return a clean object keyed by blank name.
 * Backward compatible: a story job (no `mode`) keeps scene words and a
 * 3-15 second length. A generation job (with `mode`) may run up to 180
 * seconds, never above `maxDurationSeconds` when ReelWright sends it
 * (10 Free / 60 Starter / 180 Pro, 0 = mode not allowed on this plan).
 * Cast/voice/scenePlan are validated, then handed over as JSON-text blanks
 * (plus simple voiceMode/voiceText/... blanks) so inputMap values stay
 * simple. Nothing here is ever executed as code or a shell command.
 * @returns {Record<string, any>}
 */
export function normalizeBlanks(rawInput) {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw bad("Job input must be an object of simple blanks.");
  }
  let serialized;
  try {
    serialized = JSON.stringify(rawInput);
  } catch {
    throw bad("Job input must be plain JSON data.");
  }
  if (!serialized || serialized.length > MAX_PAYLOAD_BYTES) {
    throw bad("This job input is too large.");
  }

  const blanks = {};
  const structured = {};
  for (const [key, value] of Object.entries(rawInput)) {
    const blankKey = INPUT_ALIASES[key] ?? key;
    if (STRUCTURED_KEYS.has(blankKey)) {
      if (value != null) structured[blankKey] = value;
    } else if (typeof value === "string") {
      blanks[blankKey] = cleanText(value, key, MAX_TEXT_CHARS);
    } else if (typeof value === "number") {
      blanks[blankKey] = cleanNumber(value, key);
    }
    // Other objects/lists/booleans/null are dropped: blanks are simple
    // values only, never structures the Helper would have to interpret.
  }

  const mode = blanks.mode;
  if (mode != null && !MODES.has(mode)) {
    throw bad(
      "Mode must be text_to_image, image_to_image, text_to_video, image_to_video or video_to_video.",
    );
  }

  // Prompt words: scene (story) and positivePrompt (generation) mirror.
  if (!blanks.scene && blanks.positivePrompt) blanks.scene = blanks.positivePrompt;
  if (!blanks.positivePrompt && blanks.scene) blanks.positivePrompt = blanks.scene;
  if (!blanks.scene) throw bad("This job has no scene words.");
  if (blanks.negativePrompt && blanks.negativePrompt.length > MAX_NEGATIVE_CHARS) {
    throw bad("Input 'negativePrompt' is too long.");
  }
  if (blanks.style && blanks.style.length > MAX_STYLE_CHARS) throw bad("Input 'style' is too long.");
  for (const key of ID_KEYS) {
    if (blanks[key]) blanks[key] = cleanId(blanks[key], key);
  }
  const characterImage = blanks.characterImage;
  if (
    characterImage &&
    (characterImage.includes("..") || characterImage.includes("/") || characterImage.includes("\\"))
  ) {
    throw bad("Input 'characterImage' must be a plain file name or id, not a path.");
  }

  blanks.aspect = blanks.aspect ?? "9:16";
  if (!ASPECTS.has(blanks.aspect)) {
    throw bad("Aspect must be 9:16, 1:1, 16:9, 4:5, 3:4 or 21:9.");
  }

  // Duration: length (story) and durationSeconds (generation) mirror.
  if (blanks.durationSeconds == null && blanks.length != null) blanks.durationSeconds = blanks.length;
  if (blanks.length == null && blanks.durationSeconds != null) blanks.length = blanks.durationSeconds;
  let cap = blanks.maxDurationSeconds;
  if (cap != null) {
    cap = cleanNumber(cap, "maxDurationSeconds");
    if (!(cap >= 0 && cap <= MAX_DURATION_SECONDS)) {
      throw bad(`maxDurationSeconds must be between 0 and ${MAX_DURATION_SECONDS}.`);
    }
    blanks.maxDurationSeconds = cap;
  }

  const scenePlan = "scenePlan" in structured ? validateScenePlan(structured.scenePlan) : null;
  if (scenePlan && blanks.durationSeconds == null) {
    const total = scenePlan.reduce((sum, chunk) => sum + chunk.durationSeconds, 0);
    blanks.durationSeconds = total;
    blanks.length = total;
  }

  if (!(IMAGE_MODES.has(mode) && blanks.durationSeconds == null)) {
    // Pictures have no length; do not invent one. Everything else is timed.
    const duration = cleanNumber(blanks.durationSeconds ?? 6, "durationSeconds");
    if (mode == null) {
      // Story job: the old rule, unchanged, unless a plan cap says less.
      if (!(duration >= 3 && duration <= LEGACY_MAX_LENGTH_SECONDS)) {
        throw bad("Length must be between 3 and 15 seconds.");
      }
    } else if (!(duration >= 1 && duration <= MAX_DURATION_SECONDS)) {
      throw bad(`Duration must be between 1 and ${MAX_DURATION_SECONDS} seconds.`);
    }
    if (cap != null && duration > cap) throw bad("This video is longer than your plan allows.");
    blanks.durationSeconds = duration;
    blanks.length = duration;
  }

  if (scenePlan) {
    const total = scenePlan.reduce((sum, chunk) => sum + chunk.durationSeconds, 0);
    const duration = blanks.durationSeconds ?? total;
    if (Math.abs(total - duration) > Math.max(2, duration * 0.05)) {
      throw bad("The scene plan lengths do not add up to the video length.");
    }
    blanks.scenePlan = JSON.stringify(scenePlan);
    blanks.sceneCount = scenePlan.length;
  }

  if ("cast" in structured) {
    const cast = validateCast(structured.cast);
    blanks.cast = JSON.stringify(cast);
    blanks.castCount = cast.length;
  }

  if ("voice" in structured) {
    const voice = validateVoice(structured.voice);
    if (!voice.text && blanks.voiceover) voice.text = blanks.voiceover;
    blanks.voice = JSON.stringify(voice);
    blanks.voiceMode = voice.mode;
    if (voice.voiceId) blanks.voiceId = voice.voiceId;
    if (voice.presetCode) blanks.voicePresetCode = voice.presetCode;
    if (voice.design) blanks.voiceDesign = JSON.stringify(voice.design);
    if (voice.text) blanks.voiceText = voice.text;
    if (voice.language) blanks.voiceLanguage = voice.language;
  }

  blanks.seed = blanks.seed ?? 0;
  if (!Number.isInteger(blanks.seed) || blanks.seed < 0 || blanks.seed > 2147483647) {
    throw bad("Seed must be a whole number from 0 to 2147483647.");
  }
  return blanks;
}

function isPlaceholder(value) {
  return typeof value !== "string" || !value.trim() || PLACEHOLDER_RE.test(value);
}

/** Pull the ComfyUI API prompt out of a frozen snapshot; refuse templates. */
export function extractPrompt(workflow) {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) {
    throw new HelperError("recipe_not_ready", "This recipe has no workflow yet.");
  }
  if (workflow.templateStatus === "placeholder_needs_validation") {
    throw new HelperError(
      "recipe_not_ready",
      "This recipe is still a template. Real models and a checked ComfyUI graph are needed first.",
    );
  }
  const prompt =
    workflow.comfyui && typeof workflow.comfyui === "object"
      ? workflow.comfyui.prompt
      : (workflow.prompt ?? workflow);
  if (!prompt || typeof prompt !== "object" || Array.isArray(prompt) || Object.keys(prompt).length === 0) {
    throw new HelperError("recipe_not_ready", "This recipe workflow is empty.");
  }
  for (const [nodeId, node] of Object.entries(prompt)) {
    if (!NODE_ID_RE.test(nodeId)) {
      throw new HelperError(
        "recipe_not_ready",
        "This recipe still has placeholder ComfyUI node ids and is not ready to run.",
      );
    }
    if (!node || typeof node !== "object" || isPlaceholder(node.class_type)) {
      throw new HelperError("recipe_not_ready", "This recipe has placeholder ComfyUI nodes.");
    }
  }
  return prompt;
}

/** Write blank values into mapped node inputs. Returns a fresh prompt. */
export function buildComfyPrompt(snapshot, rawInput) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new HelperError("bad_workflow", "The frozen recipe snapshot is invalid.");
  }
  const blanks = normalizeBlanks(rawInput);
  const prompt = JSON.parse(JSON.stringify(extractPrompt(snapshot.workflow ?? snapshot)));
  const inputMap = snapshot.inputMap ?? snapshot.input_map ?? {};
  if (!inputMap || typeof inputMap !== "object" || Array.isArray(inputMap)) {
    throw new HelperError("bad_workflow", "The recipe input map is invalid.");
  }
  for (const [blankKey, mapping] of Object.entries(inputMap)) {
    if (!(blankKey in blanks)) continue;
    let nodeId;
    let inputName;
    if (mapping && typeof mapping === "object") {
      nodeId = String(mapping.nodeId ?? "");
      inputName = mapping.input;
    } else if (typeof mapping === "string" && mapping.includes(".")) {
      const dot = mapping.lastIndexOf(".");
      nodeId = mapping.slice(0, dot);
      inputName = mapping.slice(dot + 1);
    } else {
      throw new HelperError("bad_workflow", "The recipe input map is invalid.");
    }
    if (!NODE_ID_RE.test(nodeId) || typeof inputName !== "string" || !inputName) {
      throw new HelperError("recipe_not_ready", "The recipe input map still has placeholder nodes.");
    }
    const node = prompt[nodeId];
    if (!node || typeof node !== "object") {
      throw new HelperError("bad_workflow", "The recipe input map points at a missing node.");
    }
    node.inputs = { ...(node.inputs ?? {}), [inputName]: blanks[blankKey] };
  }
  return { prompt, blanks };
}

/**
 * Validate a job as returned by POST /api/helper/jobs/claim
 * ({ id, kind, recipeVersion, workflowSnapshot, input, ... }).
 */
export function validateClaimedJob(job) {
  if (!job || typeof job !== "object" || Array.isArray(job)) {
    throw new HelperError("bad_job", "The claimed job is not valid.");
  }
  if (typeof job.id !== "string" || !UUID_RE.test(job.id)) {
    throw new HelperError("bad_job", "The claimed job has no valid id.");
  }
  const { prompt, blanks } = buildComfyPrompt(job.workflowSnapshot, job.input);
  return { id: job.id, recipeVersion: job.recipeVersion ?? null, prompt, blanks };
}

/** First safe output file reference from a ComfyUI /history entry. */
export function extractOutputReference(history, promptId) {
  const outputs = history?.[promptId]?.outputs;
  if (!outputs || typeof outputs !== "object") {
    throw new HelperError("comfyui_no_output", "ComfyUI finished without an output file.");
  }
  for (const nodeOutput of Object.values(outputs)) {
    if (!nodeOutput || typeof nodeOutput !== "object") continue;
    for (const kind of ["videos", "gifs", "images"]) {
      const files = nodeOutput[kind];
      if (!Array.isArray(files)) continue;
      for (const file of files) {
        const filename = file?.filename;
        if (
          typeof filename === "string" &&
          FILENAME_RE.test(filename) &&
          !filename.includes("..") &&
          !filename.includes("/") &&
          !filename.includes("\\")
        ) {
          return {
            filename,
            subfolder: typeof file.subfolder === "string" ? file.subfolder : "",
            type: typeof file.type === "string" ? file.type : "output",
          };
        }
      }
    }
  }
  throw new HelperError("comfyui_no_output", "ComfyUI finished without an output file.");
}

/** Plain error code safe to send to /api/helper/jobs/fail. */
export function plainErrorCode(error) {
  const code = error instanceof HelperError ? error.code : "helper_failed";
  return /^[a-z][a-z0-9_]{1,63}$/.test(code) ? code : "helper_failed";
}

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg.startsWith("--")) {
      throw new HelperError("bad_args", `Unexpected argument: ${arg}`);
    }
    const name = arg.slice(2);
    if (["dry-run", "skip-comfy-check", "help"].includes(name)) {
      options[name] = true;
    } else {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new HelperError("bad_args", `--${name} needs a value.`);
      }
      options[name] = value;
      i += 1;
    }
  }
  return { command: command ?? "help", options };
}
