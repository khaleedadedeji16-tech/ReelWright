# Friend handoff checklist — exactly what to hand over for each mode

This is the list to give the friend who builds the ComfyUI workflows.
ReelWright cannot plug in a workflow from a screenshot or a video of it
working. For **each mode** below, hand over **every** item in the shared list,
plus that mode's extra items. If an item does not apply, write "does not
apply because …" — do not leave it blank.

Modes: `text_to_image`, `image_to_image`, `text_to_video`,
`image_to_video`, `video_to_video`, and voice (`preset` / `designed` /
`cloned`). One folder per mode is perfect, e.g. `text-to-image/`.

> Nothing is supplied yet. Every item below is still needed. Do not send real
> API keys, passwords or private samples of anyone's face/voice in the pack.

## Shared list — needed for every mode

### 1. The two workflow files

- [ ] **API-format workflow JSON** — in ComfyUI: enable Dev mode, then
  "Save (API Format)". This is the file ReelWright actually runs. Node ids
  must be the real numbers from the export, no renamed placeholders.
- [ ] **UI workflow JSON** — the normal "Save" file, so a human can open the
  graph, see the layout and fix it later.
- [ ] A one-page note: what the workflow does, stage by stage, in plain words.

### 2. Input and output map (the most important page)

A table with one row per ReelWright blank (see `README.md` in this folder):

| ReelWright blank | Node id | Node class (`class_type`) | Input field | Example value |
| --- | --- | --- | --- | --- |
| `positivePrompt` | _fill in_ | _fill in_ | _fill in_ | "a lighthouse at dawn" |
| `negativePrompt` | | | | |
| `style` | | | | |
| `aspect` | | | | `9:16` |
| `durationSeconds` | | | | `10` |
| `seed` | | | | `42` |
| `cast` (JSON text) | | | | `[{"name":"Ada","role":"hero"}]` |
| `voice` (JSON text) / `voiceText` | | | | |
| `scenePlan` (JSON text) | | | | |
| `referenceFileId` / `sourceFileId` | | | | which node loads the starting file, and what filename it expects in ComfyUI's input folder |

- [ ] Say clearly which blanks the workflow **cannot** use yet (for example
  "cast reference faces are ignored, only names go into the prompt"). Honest
  limits are fine; silent ignoring is not.
- [ ] **Output node**: node id + class that saves the final file, the folder
  it saves to, the filename pattern, and the file kind (PNG/JPG/MP4/WAV…).
  If voice audio is a separate file, name that output node too.
- [ ] Any fixed settings ReelWright must never change (steps, CFG, sampler,
  frame rate, resolution per aspect) and the safe range for any setting a
  blank controls.

### 3. Model manifest — one row per model file

| File name (exact) | What it is for | Where to get it (source page) | Licence (can we use it commercially? link) | Size | SHA-256 checksum | Folder it goes in |
| --- | --- | --- | --- | --- | --- | --- |
| _fill in_ | | | | | | e.g. `models/checkpoints/` |

- [ ] Every model the workflow loads: checkpoints, VAEs, text encoders,
  LoRAs (including negative/style LoRAs — see below), ControlNets, voice
  models, upscalers. If it is loaded, it is in the table.
- [ ] Checksum means the SHA-256 of the exact file (`sha256sum <file>` on
  Linux/Mac, `Get-FileHash` on Windows), so ReelWright can prove the right
  file is installed and refuse a swapped one.
- [ ] Licence must allow commercial use (users will sell books/fan pages with
  these). If a model is "research only" or unclear, say so loudly — it cannot
  go live.
- [ ] Total disk size for the mode, and whether models can be shared between
  modes (same file reused) or each mode needs its own copy.

### 4. Custom nodes and versions

- [ ] Every custom node pack: name, GitHub (or other) repo address, and the
  **exact commit hash** tested (not "latest"). Plus how it was installed
  (ComfyUI Manager or manual) and any extra Python packages it needs, with
  versions.
- [ ] **ComfyUI version** tested (exact version/commit), Python version, and
  PyTorch/CUDA version.
- [ ] Which operating systems were tested (Windows / Linux). ReelWright users
  run their own PC or RunPod (Linux), so both matter.

### 5. Install steps

- [ ] Step-by-step install from a clean ComfyUI: where each model file goes,
  which node packs to install, any settings to change, and how to check it
  worked (the exact test job to run).
- [ ] Steps for the RunPod worker image too (models baked into the image),
  if anything differs from a home PC.
- [ ] How to update safely later, and what breaks if a node pack updates.

### 6. Sample inputs and outputs (proof, not promises)

- [ ] At least the test set from the mode's test criteria in `README.md`:
  the exact blanks used (prompt, negative, style, aspect, seed, cast, voice
  text) **and** the output files they produced, good and bad takes included.
- [ ] For image/video modes with a starting file: the starting file used for
  each sample (only files you have the right to share).
- [ ] Seed/settings for every sample, so ReelWright can repeat it and get the
  same result on the same power.

### 7. Speed and size tests (VRAM / time)

VRAM = graphics-card memory. Users pay for their own GPU, so honest numbers
decide what they rent.

- [ ] GPU model + VRAM used for tests, and the **smallest** GPU that worked.
- [ ] Peak VRAM during a run, for the biggest settings (largest aspect,
  longest chunk, 6-character cast).
- [ ] Time per run: one image; one 5s, 10s and 15s video chunk; 60 seconds
  of voice. Cold start (first run, models loading) and warm runs separately.
- [ ] What happens when VRAM runs out or a model is missing: the exact error
  ComfyUI shows, so ReelWright can turn it into plain words.

### 8. Negative prompt and style LoRAs

- [ ] The locked negative prompt built into the workflow (exact words), and
  which failure modes it fights (blur, bad hands, face changing, watermark…).
- [ ] Every style LoRA: style name users will see, file (in the manifest),
  strength/weight used, trigger words if any, and a sample picture/clip per
  style. Say which styles are **not** ready.
- [ ] How a user's own `negativePrompt` and `style` blanks combine with the
  locked ones (added, replaced, ignored?).

## Extra items per mode

### Text-to-image
- [ ] Pixel size for each aspect (`9:16`, `1:1`, `16:9`, `4:5`, `3:4`, `21:9`).
- [ ] 6-character cast test result: can it keep 6 different people distinct?
  Honest count from the samples.

### Image-to-image / edit
- [ ] Separate proof for **background change**, **outfit change** and
  **character change** (samples for each), and whether they are one workflow
  or three. If one workflow needs an `editKind` blank, say so here.
- [ ] How strong the change is (denoise/strength setting), whether users may
  control it later, and the safe range.
- [ ] Mask needs: does it need a mask (painted area) to work well? If yes,
  how would ReelWright make that mask without asking users to paint?
- [ ] Starting picture limits: file kinds, smallest/biggest size.

### Text-to-video and image-to-video
- [ ] Longest single chunk that stays good quality (ReelWright plans chunks
  of 15s or less — confirm or correct), frame rate, resolution per aspect.
- [ ] How character consistency works across chunks: reference picture, seed,
  last-frame chaining, LoRA? What exactly must ReelWright send per chunk?
- [ ] Faceless animation samples (no people) — a main use case.
- [ ] Does the workflow make sound/voice itself, or is voice a separate step?
  If separate, how are picture and voice lined up (timings)?

### Video-to-video
- [ ] Starting video limits: file kinds, biggest size/length per chunk,
  frame rates handled.
- [ ] Sound choices: keep original, replace with voice, silent — which work?
- [ ] Style-change strength setting and flicker test samples.

### Voice (ready / designed / cloned) — see `VOICE-PLAN.md`

Owner-approved plan (2026-12-29): ready voices on every plan; Starter adds
designed voices and up to 2 cloned voices; Pro up to 10 cloned. Cloning is
own voice or clear written permission only — no celebrity, famous, child or
online-found voices. **First engine to test: Chatterbox (MIT/commercial).
Do not build on F5-TTS main weights (non-commercial licence).** Narration
and captions first; lip-sync is phase 2.

- [ ] Chatterbox: exact version/commit, licence file, model files (name,
  source, folder, size, licence, SHA-256), custom nodes (repo, exact
  version/commit, licence, extra Python packages), ComfyUI/Python/PyTorch/
  CUDA versions tested.
- [ ] Workflow JSON in API format and UI format for preset, designed and
  cloned voice (three graphs, or one graph with differences marked).
- [ ] Input map with exact node IDs/fields for: preset code, designed
  fields (presentation, age feel — adult only, tone, speed, strength,
  accent), language, spoken words, voice sample file, emotion/strength
  controls, seed.
- [ ] Output map: audio node, format (WAV preferred), sample rate, how
  duration and any sentence timings are reported.
- [ ] Ready voices for each ReelWright preset code (calm-narrator,
  warm-storyteller, young-woman, deep-man, book-trailer,
  faceless-animation, cartoon-character, energetic-creator): assets or
  fixed settings, licence per voice, language(s), sample clip each.
- [ ] Designed voice: how each choice maps to real workflow inputs. If the
  model cannot truly design a voice, say so and map to closest preset +
  settings. How is a designed voice saved/reused (settings, embedding,
  file — size/format)?
- [ ] Cloned voice: sample needs confirmed against ReelWright guidance
  (best 30–60s, minimum 10s, quiet room, one person, WAV/MP3), how the
  clone is stored, how it is deleted, proof it only runs from a consented
  sample. Never send a real person's sample in the pack beyond consented
  test samples.
- [ ] Test pack: 10 voice samples (consented), good and bad outputs,
  settings/seeds, time per 10s of speech, GPU/VRAM, cold vs warm start,
  failure examples (noise, two speakers, too short, music).
- [ ] Languages that really work (tested, with samples), emotion control
  range, longest text per run, sentence splitting/pauses, and whether
  sentence timings come out for captions.
- [ ] Lip-sync: phase 2 only. Honest sample if a workflow exists; "not
  yet" is a fine answer. Do not block voice on lip-sync.

## How ReelWright will check the pack

1. Install from the steps on a clean machine/RunPod image. Missing file,
   wrong checksum or unpinned node = pack sent back.
2. Run the samples with the recorded blanks/seeds; results must match.
3. Run the mode's test criteria from `README.md` (20+ outputs, all aspects,
   plan lengths 10/60/180 where they apply, both power types).
4. Only then: recipe saved as testing, owner reviews, owner sets it live.
   A change to workflow/models/nodes after that = new recipe version + new
   test run. Live recipes are never edited in place.
