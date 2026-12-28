# Recipe 1 — Character story shot (template pack)

> **Status: template, testing only — not live, not runnable yet.**
> Model names, checksums and ComfyUI node ids in this pack are placeholders.
> Nothing here has been validated in ComfyUI. Importing this pack in the
> admin room creates/updates a `testing`, inactive recipe row only; user
> jobs cannot use it until a real graph passes the 20-video test and the
> owner sets it live by hand.

## What Recipe 1 is for

One consistent character in one short scene, for all three audiences
(authors, content creators, Fanvue creators — Fanvue generation stays
locked behind its own safety checks). It is the locked recipe behind a
story day: the user fills simple blanks, ReelWright freezes the recipe
into the job, and the user's own power (their RunPod or their PC Helper)
runs it. Users never see or edit the node graph.

## Files in this pack

| File | What it is |
| --- | --- |
| `pack.json` | The whole pack as JSON. Mirrors `RECIPE_1_PACK` in `lib/recipes/recipe-1.ts` (a test keeps them equal). |
| `workflow-template.json` | Just the workflow template. Mirrors `RECIPE_1_PACK.workflow`. |
| `README.md` | This file. |
| `TEST-CHECKLIST.md` | The 20-video test checklist and scoring sheet to fill in before going live. |

The code copy in `lib/recipes/recipe-1.ts` is the source of truth for the
admin import. If you change the pack, change it there first, then update
the JSON mirrors (the test will fail until they match).

## Input blanks (what each job fills in)

| Blank | Kind | Notes |
| --- | --- | --- |
| `characterImage` | image | Saved character/persona reference. Same image every story day = same face. |
| `scene` | text | One scene: place, action, mood, camera. |
| `voiceover` | text | Spoken line; short enough for the clip length. |
| `hook` | text | First-seconds on-screen hook text. |
| `aspect` | choice | `9:16` (default), `1:1`, or `16:9`. |
| `length` | number | Clip length in seconds, 3–15. |
| `seed` | number | Same seed + same blanks = same take on the same power. Change for a new take. |

Negative prompt (locked in the recipe, not user-editable): see
`negativePrompt` in the pack — blur, deformed hands, changing face,
watermarks and similar failure modes.

## Stages: still first, then animate

1. **Still picture first** (`still`) — generate one still of the character
   in the scene. This is the identity checkpoint: a wrong face is caught
   here, before spending GPU time on video.
2. **Then animate** (`animate`) — animate the approved still into the
   clip, apply hook text and voiceover, save the final file.

## Output spec

- One video file, `mp4`, 24 fps, 3–15 seconds.
- Aspect `9:16` by default (`1:1`, `16:9` allowed).
- Voiceover: the line travels in the job input. Whether the workflow
  speaks it (a voice model) or it is added after generation is still an
  open model-choice decision — the manifest has a placeholder entry for it.

## Turning the template into a real recipe

1. **Choose the models** for the four manifest roles (still image,
   character identity/LoRA, image-to-video, voiceover or none). Check each
   licence allows commercial use, and that the models fit the GPU sizes
   users will realistically rent/own.
2. **Build the graph in ComfyUI** with the still-then-animate stages, then
   export **Save (API Format)**. Replace `workflow.comfyui.prompt` with
   that JSON and remove `templateStatus: placeholder_needs_validation`.
3. **Wire the blanks**: set every `inputMap` entry and stage `nodeIds` to
   the real numeric node ids from the export. The worker/Helper only ever
   write blank values into those node inputs — payloads never carry code.
4. **Hash the model files** (`sha256sum <file>`) and put the real names,
   folders, checksums, sources and licences in `modelManifest`. Pin any
   custom node packs to an exact version/commit.
5. **Validate**: `validateRecipePack` in `lib/recipes/recipe-pack.ts` must
   report `ok: true` **and** `ready: true` (no placeholders left). A
   placeholder checksum is never treated as validated.
6. **Run the 20-video test** (`TEST-CHECKLIST.md`) on both power types
   (RunPod worker and PC Helper), record it in Admin → Recipes, and only
   then set the recipe live by hand.

## Versioning

Never edit a live recipe in place. Any change to the workflow, models,
blanks or negative prompt is a new version (`version + 1`) with its own
20-video test. Stories keep the recipe version they started with, and
every job freezes a snapshot, so old jobs stay reproducible.

## Importing into ReelWright

Admin → Recipes → **Import Recipe 1 pack**. This inserts or updates the
`workflow_templates` row with `recipe_key = recipe-1`, `version = 1`,
`status = testing`, `is_active = false`, plus the workflow, input map and
model manifest from the pack, and writes an audit log row. If that recipe
is already live, the import changes nothing and says so. Import never
makes a recipe live.
