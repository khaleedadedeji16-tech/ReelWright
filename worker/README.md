# ReelWright RunPod worker (skeleton)

This is the code that will run **on the user's own RunPod account** as a
serverless endpoint: ReelWright sends one locked-recipe job, the worker
runs it in ComfyUI beside it, and returns an output file reference.
ReelWright never pays for the GPU time.

> **Skeleton status:** the handler logic (validation, ComfyUI
> `/prompt` + `/history` polling, plain error codes) is real and tested,
> but the image does not contain ComfyUI or models yet, and Recipe 1 is
> still a placeholder template. Placeholder workflows are refused with
> `recipe_not_ready`. Do not tell users to deploy this until the
> Dockerfile TODOs are done and the 20-video test passes on the image.

## Files

| File | What it is |
| --- | --- |
| `handler.py` | Stdlib-only handler. `handler(event)` is the RunPod entrypoint; run directly, it reads one job JSON from stdin (handy for dry runs). |
| `test_handler.py` | `python3 -m unittest discover worker` from the repo root. |
| `Dockerfile` | Skeleton image with the owner TODOs listed at the top. |
| `requirements.txt` | Empty on purpose (stdlib only); pin `runpod` here for the real image. |

## Job contract

RunPod wraps the job as `{"input": { ...job... }}`. The job is:

```json
{
  "job_id": "uuid",
  "recipe_key": "recipe-1",
  "recipe_version": 1,
  "workflow_snapshot": {
    "workflow": { "comfyui": { "prompt": { "6": {"class_type": "...", "inputs": {}} } } },
    "inputMap": { "scene": { "nodeId": "6", "input": "text" } }
  },
  "input": { "scenePrompt": "...", "voiceoverText": "...", "hook": "...", "seed": 42 },
  "dry_run": false
}
```

- `input` accepts the story-job names ReelWright freezes (`scenePrompt`,
  `voiceoverText`, `hook`, …) or the recipe blank names (`scene`,
  `voiceover`, `hook`, `aspect`, `length`, `seed`, `characterImage`).
  Story jobs (no `mode`) keep the old rules: length 3–15 seconds.
- Generation jobs add `mode` (`text_to_image`, `image_to_image`,
  `text_to_video`, `image_to_video`, `video_to_video`), `positivePrompt`,
  `negativePrompt`, `style`, `durationSeconds` (1–180; images need none),
  `maxDurationSeconds` (the plan cap ReelWright sends — 10 Free / 60
  Starter / 180 Pro, 0 = mode not allowed; longer jobs are refused),
  `cast` (max 6 characters), `voice` (`none`/`preset`/`designed`/`cloned`;
  cloned is refused without `consentConfirmed: true`) and `scenePlan`
  (max 36 chunks of ≤15s adding up to about the duration). Aspects:
  `9:16`, `1:1`, `16:9`, `4:5`, `3:4`, `21:9`. Specs live in
  `recipes/generation/`; no generation workflow is supplied yet, so real
  generation recipes stay `recipe_not_ready` until the friend's handoff
  pack passes its tests.
- Cast/voice/scenePlan are validated, then passed to the workflow as
  JSON-text blanks (`cast`, `voice`, `scenePlan`) plus simple blanks
  (`castCount`, `sceneCount`, `voiceMode`, `voiceId`, `voiceText`,
  `voiceLanguage`), so `inputMap` values stay simple. Reference/source
  file ids must be plain ReelWright ids — never URLs or paths.
- The worker writes blank values into the mapped node inputs only.
  Payloads are data: no shell commands, no downloads, no code execution,
  size and text-length limits, aspect/length/seed bounds checked.
- Success returns `{ ok, job_id, recipe_key, recipe_version, prompt_id,
  output: { filename, subfolder, type }, gpu_seconds }` — a reference
  only. Uploading the file to ReelWright storage is a later step.
- Failure returns `{ ok: false, error: { code, message } }` with plain
  codes: `bad_request`, `bad_input`, `bad_workflow`, `recipe_not_ready`,
  `comfyui_unreachable`, `comfyui_rejected`, `comfyui_failed`,
  `comfyui_no_output`, `job_timeout`, `worker_failed`.
- `"dry_run": true` validates the job and returns a mock output
  reference without touching ComfyUI.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | ComfyUI beside the handler. Keep it on localhost inside the worker. |
| `REELWRIGHT_JOB_TIMEOUT_SECONDS` | `600` | Hard cap per job (clamped 10–1800). |

No secrets belong in this code or image. The user's RunPod API key stays
in ReelWright's encrypted storage and is only used to call their endpoint.

## User RunPod template setup (once the real image exists)

1. In RunPod, create a **Serverless endpoint** from the ReelWright worker
   template/image the owner publishes (exact image tag from the owner —
   never a random community template).
2. Pick a GPU with enough VRAM for the recipe manifest (the owner states
   the minimum after the 20-video test), set workers min 0 so it costs
   nothing while idle, and set an execution timeout at or above
   `REELWRIGHT_JOB_TIMEOUT_SECONDS`.
3. Copy the **endpoint ID** and create a RunPod **API key** scoped to
   serverless use.
4. In ReelWright → Connect power, save the endpoint ID + API key and run
   the test. Only a passed test marks the connection ready.
5. Queue a story video; ReelWright sends the frozen recipe job to this
   endpoint. (The sending runner is a later build step — today RunPod
   jobs wait safely in the queue.)

## Security notes

- One job per call, frozen recipe snapshot only; the worker never fetches
  URLs, models or code named by a payload.
- Output filenames are validated (no paths/traversal) before returning.
- Errors never include tracebacks, environment values or keys.
- The image should run non-root, with models baked in and checksum-
  verified at build time (see Dockerfile TODOs).
