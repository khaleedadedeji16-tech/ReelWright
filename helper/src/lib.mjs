// Pure helpers for the ReelWright PC Helper. No network, no file writes
// here — cli.mjs owns those — so everything in this file is unit-testable.
//
// The Helper only ever treats a claimed job as data for the locked
// ComfyUI recipe: blank values are written into mapped node inputs.
// Nothing from the server is executed as code or shell commands.

export const HELPER_VERSION = "0.1.0";
export const DEFAULT_COMFYUI_URL = "http://127.0.0.1:8188";
export const MAX_TEXT_CHARS = 4000;

const ASPECTS = new Set(["9:16", "1:1", "16:9"]);
const PLACEHOLDER_RE = /todo|placeholder|replace[_-]?me/i;
const NODE_ID_RE = /^\d{1,6}$/;
const FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ReelWright story-job input names -> Recipe 1 blank names.
const INPUT_ALIASES = {
  scenePrompt: "scene",
  voiceoverText: "voiceover",
  character_image: "characterImage",
  lengthSeconds: "length",
};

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

export function normalizeBlanks(rawInput) {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw new HelperError("bad_input", "Job input must be an object of simple blanks.");
  }
  const blanks = {};
  for (const [key, value] of Object.entries(rawInput)) {
    const blankKey = INPUT_ALIASES[key] ?? key;
    if (typeof value === "string") {
      if (value.length > MAX_TEXT_CHARS) {
        throw new HelperError("bad_input", `Input '${key}' is too long.`);
      }
      blanks[blankKey] = value.trim();
    } else if (typeof value === "number" && Number.isFinite(value)) {
      blanks[blankKey] = value;
    }
    // Objects/lists/booleans/null are dropped: blanks are simple values.
  }
  if (!blanks.scene) throw new HelperError("bad_input", "This job has no scene words.");
  blanks.aspect = blanks.aspect ?? "9:16";
  if (!ASPECTS.has(blanks.aspect)) {
    throw new HelperError("bad_input", "Aspect must be 9:16, 1:1 or 16:9.");
  }
  blanks.length = blanks.length ?? 6;
  if (typeof blanks.length !== "number" || blanks.length < 3 || blanks.length > 15) {
    throw new HelperError("bad_input", "Length must be between 3 and 15 seconds.");
  }
  blanks.seed = blanks.seed ?? 0;
  if (!Number.isInteger(blanks.seed) || blanks.seed < 0 || blanks.seed > 2147483647) {
    throw new HelperError("bad_input", "Seed must be a whole number from 0 to 2147483647.");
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
