// Recipe 1 pack — the single source of truth in code.
//
// recipes/recipe-1/pack.json mirrors this object for people and tools
// outside the app, and recipes/recipe-1/workflow-template.json mirrors
// RECIPE_1_PACK.workflow. A test keeps the mirrors honest.
//
// This is a TEMPLATE. Model names, checksums and ComfyUI node ids are
// placeholders that still need real model choice and node-by-node
// validation in ComfyUI. Importing it creates a "testing", inactive
// recipe only — never a live one.

import type { RecipePack } from "./recipe-pack";

export const RECIPE_1_PACK: RecipePack = {
  packFormatVersion: 1,
  recipeKey: "recipe-1",
  name: "Recipe 1 — Character story shot",
  kind: "video_shot",
  version: 1,
  status: "testing",
  isActive: false,
  minHelperVersion: "0.1.0",
  summary:
    "One consistent character in one short scene: make a still picture first, check the face, then animate that still into a short vertical video with a hook and voiceover line.",
  inputBlanks: [
    {
      key: "characterImage",
      label: "Character image",
      kind: "image",
      required: true,
      help: "The saved character/persona reference image. The same image is used for every day of a story so the face stays the same.",
    },
    {
      key: "scene",
      label: "Scene",
      kind: "text",
      required: true,
      help: "Plain words for what happens in this shot: place, action, mood, camera. One scene only.",
    },
    {
      key: "voiceover",
      label: "Voiceover",
      kind: "text",
      required: true,
      help: "The spoken line for this shot. Keep it short enough to say inside the clip length.",
    },
    {
      key: "hook",
      label: "Hook",
      kind: "text",
      required: true,
      help: "The first-seconds on-screen hook text that makes a viewer stop scrolling.",
    },
    {
      key: "aspect",
      label: "Aspect",
      kind: "choice",
      required: true,
      help: "Shape of the video. 9:16 is the default for short-form feeds.",
      options: ["9:16", "1:1", "16:9"],
    },
    {
      key: "length",
      label: "Length (seconds)",
      kind: "number",
      required: true,
      help: "Clip length in seconds.",
      min: 3,
      max: 15,
    },
    {
      key: "seed",
      label: "Seed",
      kind: "number",
      required: true,
      help: "Random seed. The same seed + same blanks should give the same result on the same power; change it to get a new take.",
      min: 0,
      max: 2147483647,
    },
  ],
  negativePrompt:
    "blurry, low quality, deformed hands, extra fingers, distorted face, changing face, different person, watermark, text artifacts, logo, cropped head, duplicate person",
  stages: [
    {
      id: "still",
      label: "Still picture first",
      description:
        "Generate one still image of the character in the scene. This is the face/identity checkpoint: if the still is wrong, do not spend GPU time animating it.",
      nodeIds: ["TODO_STILL_CHARACTER_IMAGE_NODE", "TODO_STILL_SCENE_PROMPT_NODE", "TODO_STILL_SAMPLER_NODE"],
    },
    {
      id: "animate",
      label: "Then animate",
      description:
        "Animate the approved still into the short clip, add the hook text and voiceover line, and save the final video file.",
      nodeIds: ["TODO_ANIMATE_STILL_INPUT_NODE", "TODO_ANIMATE_SAMPLER_NODE", "TODO_ANIMATE_SAVE_VIDEO_NODE"],
    },
  ],
  output: {
    kind: "video",
    container: "mp4",
    aspects: ["9:16", "1:1", "16:9"],
    fps: 24,
    minLengthSeconds: 3,
    maxLengthSeconds: 15,
    audio: "voiceover line carried in the job input; whether the workflow speaks it or it is added after is a model-choice decision still to make",
  },
  workflow: {
    templateStatus: "placeholder_needs_validation",
    warning:
      "TEMPLATE ONLY. This is not a runnable ComfyUI workflow yet. Replace every TODO node id with the real node id from a workflow exported from ComfyUI in API format, choose the real models, hash them, then run the 20-video test before anyone sets this recipe live.",
    comfyui: {
      apiFormat: true,
      exportHow:
        "In ComfyUI: build the graph, then Save (API Format). Paste that JSON here as prompt, keeping the blank wiring in inputMap.",
      prompt: {
        TODO_STILL_CHARACTER_IMAGE_NODE: {
          class_type: "TODO_LoadImage_or_identity_node",
          inputs: { image: "{{characterImage}}" },
          _meta: { title: "Character reference image (placeholder)" },
        },
        TODO_STILL_SCENE_PROMPT_NODE: {
          class_type: "TODO_CLIPTextEncode",
          inputs: { text: "{{scene}}" },
          _meta: { title: "Scene prompt (placeholder)" },
        },
        TODO_STILL_NEGATIVE_PROMPT_NODE: {
          class_type: "TODO_CLIPTextEncode",
          inputs: { text: "{{negativePrompt}}" },
          _meta: { title: "Negative prompt (placeholder)" },
        },
        TODO_STILL_SAMPLER_NODE: {
          class_type: "TODO_KSampler",
          inputs: { seed: "{{seed}}", aspect: "{{aspect}}" },
          _meta: { title: "Still sampler (placeholder)" },
        },
        TODO_ANIMATE_STILL_INPUT_NODE: {
          class_type: "TODO_image_to_video_input",
          inputs: { image: ["TODO_STILL_SAMPLER_NODE", 0], length_seconds: "{{length}}" },
          _meta: { title: "Animate the still (placeholder)" },
        },
        TODO_ANIMATE_HOOK_TEXT_NODE: {
          class_type: "TODO_hook_text_overlay",
          inputs: { text: "{{hook}}" },
          _meta: { title: "Hook text (placeholder)" },
        },
        TODO_ANIMATE_VOICEOVER_NODE: {
          class_type: "TODO_voiceover",
          inputs: { text: "{{voiceover}}" },
          _meta: { title: "Voiceover line (placeholder)" },
        },
        TODO_ANIMATE_SAMPLER_NODE: {
          class_type: "TODO_video_sampler",
          inputs: { seed: "{{seed}}" },
          _meta: { title: "Video sampler (placeholder)" },
        },
        TODO_ANIMATE_SAVE_VIDEO_NODE: {
          class_type: "TODO_SaveVideo",
          inputs: { filename_prefix: "reelwright/recipe-1" },
          _meta: { title: "Save final mp4 (placeholder)" },
        },
      },
    },
  },
  inputMap: {
    characterImage: { nodeId: "TODO_STILL_CHARACTER_IMAGE_NODE", input: "image" },
    scene: { nodeId: "TODO_STILL_SCENE_PROMPT_NODE", input: "text" },
    voiceover: { nodeId: "TODO_ANIMATE_VOICEOVER_NODE", input: "text" },
    hook: { nodeId: "TODO_ANIMATE_HOOK_TEXT_NODE", input: "text" },
    aspect: { nodeId: "TODO_STILL_SAMPLER_NODE", input: "aspect" },
    length: { nodeId: "TODO_ANIMATE_STILL_INPUT_NODE", input: "length_seconds" },
    seed: { nodeId: "TODO_STILL_SAMPLER_NODE", input: "seed" },
  },
  modelManifest: {
    manifestVersion: 1,
    models: [
      {
        role: "still_image_model",
        name: "TODO_choose_still_image_model.safetensors",
        folder: "checkpoints",
        checksumSha256: "TODO_SHA256_OF_THE_REAL_FILE",
        source: "TODO_where_the_file_came_from",
        license: "TODO_check_the_model_licence_allows_commercial_use",
      },
      {
        role: "character_identity_model",
        name: "TODO_choose_identity_or_lora_model.safetensors",
        folder: "loras",
        checksumSha256: "TODO_SHA256_OF_THE_REAL_FILE",
        source: "TODO_where_the_file_came_from",
        license: "TODO_check_the_model_licence_allows_commercial_use",
      },
      {
        role: "animate_video_model",
        name: "TODO_choose_image_to_video_model.safetensors",
        folder: "diffusion_models",
        checksumSha256: "TODO_SHA256_OF_THE_REAL_FILE",
        source: "TODO_where_the_file_came_from",
        license: "TODO_check_the_model_licence_allows_commercial_use",
      },
      {
        role: "voiceover_model",
        name: "TODO_choose_voice_model_or_none",
        folder: "TODO_folder_or_remove_this_entry",
        checksumSha256: "TODO_SHA256_OF_THE_REAL_FILE",
        source: "TODO_where_the_file_came_from",
        license: "TODO_check_the_model_licence_allows_commercial_use",
      },
    ],
    customNodes: [
      {
        name: "TODO_custom_node_pack_name",
        version: "TODO_pin_exact_version_or_commit",
        source: "TODO_repository_url",
      },
    ],
  },
  versioning: {
    rule: "Never edit a live recipe in place. Any change to the workflow, models, blanks or negative prompt is a new version (version + 1) with its own 20-video test. Stories keep the version they started with.",
    changelog: [
      {
        version: 1,
        date: "2026-12-28",
        notes: "Template pack created. Models, node graph and checksums still to choose and validate; status testing, not live.",
      },
    ],
  },
};

/** The workflow_templates row values for importing this pack. Never live. */
export function recipe1ImportValues() {
  return {
    name: RECIPE_1_PACK.name,
    kind: RECIPE_1_PACK.kind,
    recipe_key: RECIPE_1_PACK.recipeKey,
    version: RECIPE_1_PACK.version,
    status: "testing" as const,
    is_active: false,
    min_helper_version: RECIPE_1_PACK.minHelperVersion,
    workflow: RECIPE_1_PACK.workflow,
    input_map: RECIPE_1_PACK.inputMap,
    model_manifest: RECIPE_1_PACK.modelManifest,
  };
}
