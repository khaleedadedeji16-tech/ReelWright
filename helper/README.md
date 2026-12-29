# ReelWright PC Helper (skeleton CLI)

The Helper lets a user make videos on **their own PC**: ReelWright sends
one locked-recipe job, the Helper runs it in the ComfyUI on that PC, and
reports the result. ReelWright never pays for GPU time.

> **Skeleton status:** pairing, heartbeat, claim, local ComfyUI run and
> complete/fail reporting are wired to the real Helper API. Two gaps
> remain: (1) Recipe 1 is still a placeholder template, so real jobs are
> refused with `recipe_not_ready` until models/graph are validated;
> (2) file upload/return is not built yet — `complete` reports the local
> output filename as `externalId`, and the video stays in the PC's
> ComfyUI output folder. There is no installer/auto-updater yet; this is
> a plain Node CLI (Node 20+, no dependencies).

## Commands

```sh
# 1. In ReelWright > Connect power, make a pairing code (15 minutes, one use).
# 2. Pair this PC (start ComfyUI first so it can be marked ready):
node src/cli.mjs pair --code <code> --server https://your-reelwright-address

# Tell ReelWright this PC is here / ComfyUI is ready:
node src/cli.mjs heartbeat

# Claim one waiting job, run it in local ComfyUI, report complete/fail:
node src/cli.mjs run-once

# Simulate a job from a file — no network, no ComfyUI, nothing claimed:
node src/cli.mjs dry-run --mock-job examples/mock-job.json
# (same thing: run-once --dry-run --mock-job examples/mock-job.json)
```

Options: `--comfy-url <url>` at pair time (default
`http://127.0.0.1:8188`), `--skip-comfy-check` to pair before ComfyUI is
installed, `--timeout-seconds <n>` for `run-once` (default 600, max 1800).

## How it talks to ReelWright

Exactly the existing `/api/helper/*` contract:

| Call | Auth | Body | Reply used |
| --- | --- | --- | --- |
| `POST /api/helper/pair` | pairing code | `{ code, appVersion, operatingSystem, comfyuiVersion?, isReady }` | `{ ok, helperId, helperToken }` (token shown once) |
| `POST /api/helper/heartbeat` | Bearer token | `{ isReady, appVersion, operatingSystem, comfyuiVersion? }` | `{ ok, isReady, serverTime }` |
| `POST /api/helper/jobs/claim` | Bearer token | `{}` | `{ ok, job }` or `{ ok, job: null, message }` |
| `POST /api/helper/jobs/complete` | Bearer token | `{ jobId, externalId, gpuSeconds }` | `{ ok, jobId, status }` |
| `POST /api/helper/jobs/fail` | Bearer token | `{ jobId, errorCode, errorMessage }` | `{ ok, jobId, status, willRetry }` |

A claimed job carries only the frozen workflow snapshot + input blanks —
never secrets, never code. The Helper writes blank values into the
mapped ComfyUI node inputs, posts to local ComfyUI `/prompt`, polls
`/history/<id>`, and returns the output filename reference. Placeholder
recipes, bad blanks and unsafe output filenames are refused with plain
error codes. Nothing from the server is run as shell or code.

Blank validation matches the RunPod worker exactly. Story jobs (no
`mode`) keep scene words and a 3–15 second length. Generation jobs add
`mode` (`text_to_image`, `image_to_image`, `text_to_video`,
`image_to_video`, `video_to_video`), `positivePrompt`, `negativePrompt`,
`style`, `durationSeconds` (1–180; images need none),
`maxDurationSeconds` (plan cap ReelWright sends — 10 Free / 60 Starter /
180 Pro, 0 = mode not allowed), `cast` (max 6), `voice`
(`none`/`preset`/`designed`/`cloned`; cloned refused without
`consentConfirmed: true`) and `scenePlan` (max 36 chunks of ≤15s adding
up to about the duration). Cast/voice/scenePlan reach the workflow as
JSON-text blanks plus simple `castCount`/`sceneCount`/`voiceMode`/
`voiceText` blanks. Specs: `recipes/generation/` (no real generation
workflow supplied yet). Try it with
`node src/cli.mjs dry-run --mock-job examples/mock-generation-job.json`.

## Token storage

The pairing token is saved in `config.json` in the OS config folder:

- Linux: `$XDG_CONFIG_HOME/reelwright-helper/` or `~/.config/reelwright-helper/`
- macOS: `~/Library/Application Support/ReelWrightHelper/`
- Windows: `%APPDATA%\ReelWrightHelper\`

On Linux/macOS the folder is `0700` and the file `0600` (owner only).
The token is never printed. To disconnect, delete the PC in ReelWright >
Connect power (that revokes the token server-side) and delete the config
file. The server address must be `https://` (`http://` only for
localhost development).

## Files

| File | What it is |
| --- | --- |
| `src/cli.mjs` | Commands, network and config file handling. |
| `src/lib.mjs` | Pure validation/prompt-building helpers (unit-tested from `tests/helper-cli.test.mts`). |
| `examples/mock-job.json` | A claim-shaped mock story job for `dry-run`. |
| `examples/mock-generation-job.json` | A claim-shaped mock generation job (60s text-to-video, cast, voice, scene plan) for `dry-run`. Mock only — not a real recipe. |
| `package.json` | No dependencies; `npm run dry-run` tries the mock job. |
