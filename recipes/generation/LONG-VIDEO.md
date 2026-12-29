# Long videos — how 60-second and 180-second videos are built

> **Status: plan only.** No workflow has been supplied or tested yet, and the
> stitching step is not built. This page fixes the shape of the work so the
> ComfyUI workflows, the worker/Helper validation and the ReelWright pages
> all agree before anything goes live. Nothing here promises a user a
> 3-minute film today.

## The simple idea

Video models make **short clips** well and long clips badly (faces drift,
memory runs out, one bad second ruins the whole take). So ReelWright never
asks a workflow for 60 or 180 seconds in one run.

Instead, a long video is a **scene list**: short chunks, each **15 seconds or
less**, made one at a time by the locked recipe, then **stitched** in order
into one file with one voice track and captions.

- Free: up to 10 seconds — normally one chunk, no stitching needed.
- Starter: up to 60 seconds — e.g. 6 chunks of 10s, or 12 chunks of 5s.
- Pro: up to 180 seconds — e.g. 18 chunks of 10s, or 36 chunks of 5s.

That is why the job limits are what they are: a `scenePlan` holds **at most
36 chunks**, each chunk **15 seconds or less**, and the chunk lengths must
add up to about the full `durationSeconds`. The worker and PC Helper check
all of this before anything runs, and refuse a job longer than the plan cap
(`maxDurationSeconds`: 10 / 60 / 180) ReelWright sends with it.

## The scene list (`scenePlan`)

One entry per chunk, in order:

```json
[
  { "prompt": "Ada opens the lighthouse door at dawn, wide shot",
    "durationSeconds": 10, "voiceText": "Some doors only open once." },
  { "prompt": "Ada climbs the spiral stairs, lantern in hand",
    "durationSeconds": 10, "voiceText": "She had waited ten years for this light." }
]
```

- `prompt` (required): what happens in this chunk — place, action, camera.
- `durationSeconds` (required): this chunk's length, more than 0, at most 15.
- `voiceText` (optional): the words spoken during this chunk.
- `title` / `transition` (optional, short): a label for the user, and how this
  chunk joins the next (cut, fade…). Until the stitching step supports
  transitions, only a plain cut is promised.

The whole job also carries the shared blanks from `README.md`: `mode`,
`positivePrompt` (the overall film idea), `negativePrompt`, `style`,
`aspect`, `seed`, `cast` (up to 6 characters), `voice`, and for
image/video-to-video the starting file.

## Keeping it looking like one film (continuity)

The hard part is not length, it is sameness. Every chunk job carries the same
continuity pack, frozen when the user starts the film:

- **Cast**: the same cast list (names, roles, descriptions and reference
  picture ids) in every chunk, so "Ada" is the same person throughout.
  Reference pictures are the main identity anchor; names alone drift.
- **Style**: the same `style` words (and the same style LoRA, once supplied)
  and the same locked negative prompt in every chunk.
- **Seed family**: one base `seed` for the film; chunk *n* uses a seed derived
  from it in a fixed way (for example base + n), recorded per chunk so any
  chunk can be remade exactly. Same blanks + same seed + same power = same
  chunk.
- **Reference frames**: chunk 1 may start from the user's picture
  (image-to-video). Later chunks should start from, or be guided by, the
  **last frame of the chunk before** (or a chosen key frame), so place,
  clothes and light carry over. Whether the supplied workflow supports
  last-frame chaining is a handoff question
  (`FRIEND-HANDOFF-CHECKLIST.md`); until it is proven, ReelWright must not
  promise seamless joins — plain cuts between scenes are the honest default,
  like shots in a film.
- **Aspect and size** never change mid-film.

## Sound: one audio timeline

- The voice script is split across chunks (`voiceText` per chunk) but made as
  **one timeline**: either the voice workflow speaks the whole script and
  ReelWright cuts it at chunk boundaries, or it speaks chunk by chunk with
  the same voice settings. The handoff must say which, and whether sentence
  timings are available.
- Music/sound effects, if added later, sit under the voice on the same
  timeline. Video-to-video may keep the original sound instead — only where
  the workflow proves it can.
- A chunk with no speech still has a place on the timeline (silence or
  music), so picture and sound never drift apart.

## Captions

- Captions come from the known script (`voiceText`) plus timings — never from
  guessing what the audio says. If the voice workflow gives sentence timings,
  use them; if not, spread each chunk's words evenly across that chunk and
  say captions are approximate.
- Captions are a separate track/file the user can turn off or download, not
  burned into the picture by default. Burning in is a later choice, and the
  hook text on story posts stays its own thing.

## Stitching

After every chunk passes its checks, ReelWright (or a locked stitching
recipe on the user's power — to be decided when workflows arrive) joins:

1. Chunk videos in scene-list order, same aspect/size/frame rate; mismatched
   chunks are refused, not silently stretched.
2. The one audio timeline over the joined picture.
3. The caption track beside it.

The user gets **one final MP4** (plus the caption file), and can still see
and download the single chunks. Stitching must never re-encode so hard that
quality visibly drops; the exact tool/settings are part of the handoff tests.

## When a chunk fails (partial retry)

A 180-second film must not die because chunk 14 melted a face.

- Each chunk is its own job with its own status. Finished chunks are kept.
- **Retry one chunk** with the same blanks (same seed = same take) or a new
  seed (new take) — the user picks. Only that chunk re-runs on their power,
  so only that chunk costs GPU time again.
- If a chunk's last frame feeds the next chunk, remaking it warns that the
  next chunk may no longer match, and offers to remake that one too. It never
  silently remakes the whole film.
- The film is "done" only when every chunk is done and stitching succeeds.
  Until then it shows plain progress ("14 of 18 scenes done, 1 needs a
  retry"), never a fake finished video.
- Plan caps still apply to retries: a retry cannot make the film longer than
  `maxDurationSeconds`, and changing the scene list after starting means a
  new film version, not a quiet edit.

## Costs and time, said plainly

Longer film = more chunks = more of the user's own GPU time. Before a user
starts a 60/180-second film, ReelWright shows the chunk count and a time
range based on the handoff VRAM/time tests for their power type. No time
promise is shown until those tests exist.

## Test bar for long video (before Starter/Pro lengths go live)

- One full 60-second and one full 180-second film per video mode, from a
  written scene list, with a 2+ character cast and a spoken voice track.
- Same faces, clothes, style and aspect from first chunk to last; joins are
  clean cuts (or better, if chaining is proven).
- Voice and captions stay in step to the final second.
- Kill one chunk on purpose, retry only it, and the film completes.
- Total time and peak VRAM recorded on a mid-size GPU for both power types
  (RunPod worker and PC Helper).
