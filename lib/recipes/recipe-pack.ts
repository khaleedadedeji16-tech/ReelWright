// Pure validation for locked recipe packs (for example Recipe 1).
//
// No server-only import here: this module is safe in tests, in the admin
// server action, and anywhere else that needs to check a pack.
//
// Two different questions are kept apart on purpose:
//   1. Is the pack structurally valid? (all blanks, stages, output spec and
//      manifest fields are present and the right shape)
//   2. Is the pack ready/live? (real model names, real SHA-256 checksums
//      and real ComfyUI node ids — no placeholders left)
// A template pack can pass question 1 and still fail question 2. Placeholder
// checksums are never treated as validated, and importing a pack never
// makes a recipe live.

export const REQUIRED_INPUT_BLANKS = [
  "characterImage",
  "scene",
  "voiceover",
  "hook",
  "aspect",
  "length",
  "seed",
] as const;
export type RequiredInputBlank = (typeof REQUIRED_INPUT_BLANKS)[number];

export const REQUIRED_STAGE_IDS = ["still", "animate"] as const;

export type RecipePackInputBlank = {
  key: string;
  label: string;
  kind: "image" | "text" | "choice" | "number";
  required: boolean;
  help: string;
  options?: string[];
  min?: number;
  max?: number;
};

export type RecipePackStage = {
  id: string;
  label: string;
  description: string;
  /** ComfyUI node ids this stage owns. Placeholders until validated. */
  nodeIds: string[];
};

export type RecipePackModel = {
  role: string;
  /** File name as it must exist in the ComfyUI models folder. */
  name: string;
  folder: string;
  /** SHA-256 hex of the file, or a clearly marked placeholder. */
  checksumSha256: string;
  source: string;
  license: string;
};

export type RecipePack = {
  packFormatVersion: number;
  recipeKey: string;
  name: string;
  kind: "video_shot" | "image";
  version: number;
  /** Import status only. A pack may never declare itself live. */
  status: "draft" | "testing";
  isActive: false;
  minHelperVersion: string;
  summary: string;
  inputBlanks: RecipePackInputBlank[];
  negativePrompt: string;
  stages: RecipePackStage[];
  output: {
    kind: "video" | "image";
    container: string;
    aspects: string[];
    fps: number;
    minLengthSeconds: number;
    maxLengthSeconds: number;
    audio: string;
  };
  workflow: Record<string, unknown>;
  inputMap: Record<string, { nodeId: string; input: string }>;
  modelManifest: {
    manifestVersion: number;
    models: RecipePackModel[];
    customNodes: Array<{ name: string; version: string; source: string }>;
  };
  versioning: {
    rule: string;
    changelog: Array<{ version: number; date: string; notes: string }>;
  };
};

export type RecipePackValidation = {
  /** Structurally valid template (shape is right). */
  ok: boolean;
  errors: string[];
  /** True only when no placeholders remain. Never true for a template. */
  ready: boolean;
  readinessBlockers: string[];
};

const PLACEHOLDER_PATTERN = /todo|placeholder|replace[_-]?me|example|xxx|tbd/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const COMFY_NODE_ID_PATTERN = /^\d{1,6}$/;

export function isPlaceholderValue(value: unknown): boolean {
  return typeof value !== "string" || value.trim() === "" || PLACEHOLDER_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validate a recipe pack. Structural problems go in `errors`; placeholder
 * models/checksums/node ids go in `readinessBlockers` and keep
 * `ready` false without making the template structurally invalid.
 */
export function validateRecipePack(input: unknown): RecipePackValidation {
  const errors: string[] = [];
  const readinessBlockers: string[] = [];

  if (!isRecord(input)) {
    return { ok: false, errors: ["Recipe pack must be a JSON object."], ready: false, readinessBlockers: [] };
  }
  const pack = input;

  if (pack.packFormatVersion !== 1) errors.push("packFormatVersion must be 1.");
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(text(pack.recipeKey))) {
    errors.push("recipeKey must be small letters, numbers, dashes or underscores.");
  }
  if (!text(pack.name) || text(pack.name).length > 120) errors.push("name is required (120 characters or fewer).");
  if (pack.kind !== "video_shot" && pack.kind !== "image") errors.push('kind must be "video_shot" or "image".');
  if (!Number.isInteger(pack.version) || (pack.version as number) < 1) {
    errors.push("version must be a whole number like 1.");
  }
  // Importing a pack must never switch a recipe on.
  if (pack.status !== "draft" && pack.status !== "testing") {
    errors.push('status in a pack must be "draft" or "testing" — a pack can never import as live.');
  }
  if (pack.isActive !== false) errors.push("isActive in a pack must be false.");
  if (!text(pack.negativePrompt)) errors.push("negativePrompt is required.");

  // Input blanks: every required blank must be declared exactly once.
  const blanks = Array.isArray(pack.inputBlanks) ? pack.inputBlanks : [];
  if (!Array.isArray(pack.inputBlanks)) errors.push("inputBlanks must be a list.");
  const blankKeys = blanks.map((blank) => (isRecord(blank) ? text(blank.key) : ""));
  for (const required of REQUIRED_INPUT_BLANKS) {
    if (!blankKeys.includes(required)) errors.push(`inputBlanks is missing the "${required}" blank.`);
  }
  if (new Set(blankKeys).size !== blankKeys.length) errors.push("inputBlanks keys must not repeat.");
  for (const blank of blanks) {
    if (!isRecord(blank) || !text(blank.key) || !text(blank.label) || !text(blank.help)) {
      errors.push("Every input blank needs a key, a label and plain help text.");
      break;
    }
  }

  // Stages: still first, then animate, in that order.
  const stages = Array.isArray(pack.stages) ? pack.stages : [];
  if (!Array.isArray(pack.stages)) errors.push("stages must be a list.");
  const stageIds = stages.map((stage) => (isRecord(stage) ? text(stage.id) : ""));
  REQUIRED_STAGE_IDS.forEach((required, index) => {
    if (stageIds[index] !== required) {
      errors.push(`stages must start with "still" then "animate" (stage ${index + 1} should be "${required}").`);
    }
  });
  for (const stage of stages) {
    if (!isRecord(stage) || !Array.isArray(stage.nodeIds) || stage.nodeIds.length === 0) {
      errors.push("Every stage needs at least one ComfyUI node id (a placeholder is fine for a template).");
      break;
    }
    for (const nodeId of stage.nodeIds as unknown[]) {
      if (typeof nodeId !== "string" || !nodeId.trim()) {
        errors.push("Stage node ids must be non-empty text.");
      } else if (!COMFY_NODE_ID_PATTERN.test(nodeId.trim())) {
        readinessBlockers.push(
          `Stage "${text(stage.id)}" node id "${nodeId}" is a placeholder — replace it with the real ComfyUI node id.`,
        );
      }
    }
  }

  // Output spec.
  const output = isRecord(pack.output) ? pack.output : null;
  if (!output) {
    errors.push("output spec is required.");
  } else {
    if (output.kind !== "video" && output.kind !== "image") errors.push('output.kind must be "video" or "image".');
    if (!text(output.container)) errors.push("output.container is required (for example mp4).");
    if (!Array.isArray(output.aspects) || output.aspects.length === 0) {
      errors.push("output.aspects must list at least one aspect, like 9:16.");
    }
    if (typeof output.fps !== "number" || output.fps <= 0) errors.push("output.fps must be a positive number.");
    if (
      typeof output.minLengthSeconds !== "number" ||
      typeof output.maxLengthSeconds !== "number" ||
      output.minLengthSeconds <= 0 ||
      output.maxLengthSeconds < output.minLengthSeconds
    ) {
      errors.push("output length bounds must be positive, with max at least min.");
    }
  }

  // Workflow template + input map.
  const workflow = isRecord(pack.workflow) ? pack.workflow : null;
  if (!workflow || Object.keys(workflow).length === 0) {
    errors.push("workflow template is required.");
  } else if (workflow.templateStatus === "placeholder_needs_validation") {
    readinessBlockers.push(
      "Workflow is still a placeholder template — it needs a real ComfyUI node graph, checked node by node.",
    );
  }
  const inputMap = isRecord(pack.inputMap) ? pack.inputMap : null;
  if (!inputMap) {
    errors.push("inputMap is required.");
  } else {
    for (const required of REQUIRED_INPUT_BLANKS) {
      const mapping = inputMap[required];
      if (!isRecord(mapping) || !text(mapping.nodeId) || !text(mapping.input)) {
        errors.push(`inputMap is missing where the "${required}" blank goes (nodeId + input).`);
      } else if (!COMFY_NODE_ID_PATTERN.test(text(mapping.nodeId))) {
        readinessBlockers.push(
          `inputMap "${required}" points at placeholder node "${text(mapping.nodeId)}" — replace it with the real ComfyUI node id.`,
        );
      }
    }
  }

  // Model manifest: fields must exist; placeholders block readiness only.
  const manifest = isRecord(pack.modelManifest) ? pack.modelManifest : null;
  const models = manifest && Array.isArray(manifest.models) ? manifest.models : [];
  if (!manifest || models.length === 0) {
    errors.push("modelManifest.models must list at least one model.");
  }
  for (const model of models) {
    if (!isRecord(model)) {
      errors.push("Every model in the manifest must be an object.");
      continue;
    }
    const role = text(model.role) || "(no role)";
    for (const field of ["role", "name", "folder", "checksumSha256", "source", "license"] as const) {
      if (!text(model[field])) errors.push(`Model "${role}" is missing "${field}".`);
    }
    if (text(model.name) && isPlaceholderValue(model.name)) {
      readinessBlockers.push(`Model "${role}" name is a placeholder — choose the real model file first.`);
    }
    const checksum = text(model.checksumSha256);
    if (checksum && !SHA256_PATTERN.test(checksum)) {
      readinessBlockers.push(
        `Model "${role}" checksum is a placeholder, not a real SHA-256 — it is not validated until the real file is hashed.`,
      );
    }
    if (text(model.source) && isPlaceholderValue(model.source)) {
      readinessBlockers.push(`Model "${role}" source is a placeholder — record where the file came from.`);
    }
  }
  const customNodes = manifest && Array.isArray(manifest.customNodes) ? manifest.customNodes : [];
  for (const node of customNodes) {
    if (isRecord(node) && (isPlaceholderValue(node.name) || isPlaceholderValue(node.version))) {
      readinessBlockers.push("A custom node entry is still a placeholder — pin the real name and version.");
    }
  }

  const ok = errors.length === 0;
  return { ok, errors, ready: ok && readinessBlockers.length === 0, readinessBlockers };
}
