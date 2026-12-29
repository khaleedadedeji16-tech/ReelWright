# Generation recipes — images, video and voice (specs, not runnable yet)

> **Status: honest placeholders. Nothing in this folder can make a picture,
> video or voice today.** No ComfyUI workflow, model file or custom node has
> been supplied or checked yet. These pages are the exact shopping list and
> test rules for the friend who builds the ComfyUI workflows, so what he hands
> over can be plugged into ReelWright without guessing.
>
> Until a workflow for a mode is supplied, checked and passed its tests,
> ReelWright must say that mode is "in build" and must not queue a real job
> for it. Never fake a result, never show a sample as if the user made it.

## The deal for users (already decided)

- **Images are free on every plan** — Free, Starter and Pro. "Free" means no
  extra ReelWright charge and no plan lock. The user still pays for their own
  power: their own RunPod account or their own PC. ReelWright never pays for
  user GPU time.
- **Video length depends on the plan:**

  | Plan | Text-to-video | Image-to-video | Video-to-video | Longest video |
  | --- | --- | --- | --- | --- |
  | Free | yes | yes | no | 10 seconds |
  | Starter ($19/month) | yes | yes | yes | 60 seconds (1 minute) |
  | Pro ($39/month) | yes | yes | yes | 180 seconds (3 minutes) |

- **More than one character** can be in a picture or video. The cast list is
  capped at **6 characters** per job (more than that gets muddled and slow;
  the cap can be raised later only after tests prove it works).
- **Voice**: ready voices on every plan; designed voices and up to 2 cloned
  voices on Starter, up to 10 cloned on Pro — cloning only the user's own
  voice or one with clear written permission. See "Voice" below and
  `VOICE-PLAN.md`.
- Every job runs a **locked recipe**: the user fills simple blanks (words,
  choices, reference files). Users never see or edit the node graph, and a
  job payload never carries code, shell commands or download links.

## How a job reaches the workflow

ReelWright freezes one recipe version into each job and sends simple input
blanks to the user's power (RunPod worker in `worker/`, or PC Helper in
`helper/`). Both validate the same blanks the same way, then write each blank
into the ComfyUI node input named by the recipe's `inputMap`. So every
workflow the friend supplies must name, for each blank below, the exact node
id and input field it goes into (see `FRIEND-HANDOFF-CHECKLIST.md`).

Shared blanks (all modes, unless noted):

| Blank | Kind | Rules |
| --- | --- | --- |
| `mode` | choice | `text_to_image`, `image_to_image`, `text_to_video`, `image_to_video` or `video_to_video`. |
| `positivePrompt` (also sent as `scene`) | text | What to make. Required, up to 4,000 characters. |
| `negativePrompt` | text | What to avoid. Optional, up to 2,000 characters. The recipe may add its own locked negative words on top. |
| `style` | text | Short style words, e.g. "cinematic, warm light". Optional, up to 120 characters. A recipe may map known styles to LoRAs (small style add-on files); unknown style words stay plain prompt words. |
| `aspect` | choice | `9:16` (default), `1:1`, `16:9`, `4:5`, `3:4`, `21:9`. |
| `durationSeconds` (also sent as `length`) | number | Video only. 1–180 seconds, and never above `maxDurationSeconds`. |
| `maxDurationSeconds` | number | The plan cap ReelWright sends with the job (10 / 60 / 180, or 0 = mode not allowed on this plan). Worker and Helper refuse any job longer than this. |
| `seed` | number | Whole number 0–2,147,483,647. Same seed + same blanks + same power = same take. |
| `cast` | JSON text | Up to 6 characters: `[{name, role, description?, referenceFileId? / characterId? / personaId?}]`. Sent as one JSON string blank, plus `castCount`. Ids are ReelWright file/character ids, never web addresses or file paths. |
| `voice` | JSON text | `{mode, voiceId?, presetCode?, design?, voiceName?, text?, language?, description?, consentConfirmed?}` — see Voice and `VOICE-PLAN.md`. Also sent as simple blanks `voiceMode`, `voiceId`, `voicePresetCode`, `voiceDesign`, `voiceText`, `voiceLanguage`. |
| `scenePlan` | JSON text | Long videos only: up to 36 short chunks, each 15 seconds or less, adding up to about the full duration. See `LONG-VIDEO.md`. Also sent as `sceneCount`. |
| `referenceFileId` / `sourceFileId` | id | The starting picture (`image_to_image`, `image_to_video`) or starting video (`video_to_video`), as a ReelWright file id. How the file reaches ComfyUI (upload into its input folder) is a later build step; the workflow must say which node loads it. |

Old story jobs keep working exactly as before: no `mode`, `scenePrompt` /
`voiceoverText` / `hook` words, `length` 3–15 seconds.

Safety rules for every mode:

- Fanvue (adult) generation stays behind its own lock: 18+ declaration, ID
  check passed, persona approved. These specs do not unlock it.
- No real person's face or voice without their consent. A cast reference or a
  cloned voice that belongs to someone else needs that person's clear yes,
  recorded by ReelWright before the job is queued.
- No children in sexual or unsafe content, ever; no non-consensual intimate
  images of real people. ReelWright's server checks and refusal words come
  first; the workflow's negative prompt is a backstop, not the main guard.
- Output files are checked before they are shown as done (right kind of file,
  safe filename, no paths). A failed job says so plainly; it never returns a
  stock or sample file as if it were the user's result.

---

## 1. Text-to-image (`text_to_image`)

Make a picture from words only. No reference picture needed. Free on all plans.

- **Inputs:** `positivePrompt`, `negativePrompt`, `style`, `aspect`, `seed`,
  `cast` (names/descriptions; reference ids optional — if given, the workflow
  should use them to keep faces consistent, or say clearly that it cannot).
- **Outputs:** one image file (PNG or JPG). The recipe states the pixel size
  for each aspect. Optional later: several takes per job — not in this spec;
  one job = one picture until tests say otherwise.
- **Safety:** shared rules above. Prompt words are checked by ReelWright
  before queueing; the workflow must not fetch anything from the internet.
- **Test criteria (before it can go live):** at least 20 test pictures across
  all six aspects and at least three styles; faces/hands checked by eye;
  same seed twice gives the same picture on the same power; a 6-character cast
  picture is tried and the honest result recorded (how many faces stayed
  distinct); run time and VRAM (graphics-card memory) recorded on a mid-size
  GPU; every failure mode (out of memory, missing model) gives a plain error,
  not a hang.

## 2. Image-to-image / edit (`image_to_image`)

Start from a picture and change it: new background, new outfit, or swap/change
the character, keeping the rest as close as possible. Free on all plans.

- **Inputs:** `referenceFileId` (the starting picture), `positivePrompt`
  (the change wanted, e.g. "same woman, red dress, beach at sunset"),
  `negativePrompt`, `style`, `aspect` (default: keep the starting picture's
  shape), `seed`, `cast` (who should be in the result; a cast reference id
  says whose face to use when the character changes).
- **Edit kinds the workflow must support and name separately** (one workflow
  with a mode switch, or separate workflows — the friend says which):
  1. **Background change** — person stays, place changes.
  2. **Outfit change** — person and place stay, clothes change.
  3. **Character change** — place/pose stay, the person changes (to a cast
     character with a reference, or a described new person).
  ReelWright will send the edit kind in the prompt words and `style` for now;
  if the workflow needs its own blank (e.g. `editKind`), the friend must say
  so in the handoff and ReelWright adds it before launch — not silently.
- **Outputs:** one image file, same rules as text-to-image. The starting
  picture is never overwritten.
- **Safety:** shared rules, plus: editing a real person's picture needs their
  consent (ReelWright records it); outfit changes must never remove clothes
  from a real person's photo or make intimate images of real people.
- **Test criteria:** at least 20 edits — at least 6 of each edit kind — on
  starting pictures ReelWright supplies; check the part that should stay
  really stayed (face, pose, background); same-seed repeat check; VRAM/time
  recorded; a too-small or wrong-kind starting file fails with a plain error.

## 3. Text-to-video (`text_to_video`)

Make a video from words only. Free up to 10s; Starter up to 60s; Pro up to
180s. Anything longer than one short clip is built from chunks — see
`LONG-VIDEO.md`. One workflow run makes **one chunk** (15 seconds or less);
ReelWright stitches chunks for 60/180-second videos.

- **Inputs:** `positivePrompt`, `negativePrompt`, `style`, `aspect`,
  `durationSeconds` (this chunk, or the whole video when it is one chunk),
  `maxDurationSeconds`, `seed`, `cast`, `voice`, `scenePlan` (long videos).
- **Outputs:** one video file per chunk (MP4, frame rate stated by the
  recipe, e.g. 24 fps), with the voice track already in it or as a separate
  audio file — the friend states which. Captions are added by ReelWright
  later, not baked in, unless the handoff says otherwise.
- **Safety:** shared rules. Faceless animation (no people) must work well —
  it is a main use, not an afterthought.
- **Test criteria:** at least 20 clips: short (3–5s), Free-length (10s), one
  full 60s and one full 180s stitched video; character face stays the same
  across chunks; motion is smooth, no melting faces/hands in the good takes;
  honest good/failed count recorded (a recipe goes live only when most takes
  are usable — the exact bar is set with the owner from these results);
  VRAM/time per chunk recorded so users can pick a GPU size.

## 4. Image-to-video (`image_to_video`)

Animate a starting picture: a character portrait, a book cover scene, a
product shot. Same plan lengths as text-to-video. This is also how Recipe 1
story shots work (still first, then animate).

- **Inputs:** `referenceFileId` (starting picture), `positivePrompt` (what
  moves and how the camera moves), `negativePrompt`, `style`, `aspect`,
  `durationSeconds`, `maxDurationSeconds`, `seed`, `cast`, `voice`,
  `scenePlan` (long videos; later chunks may start from the last frame of the
  chunk before — see `LONG-VIDEO.md`).
- **Outputs:** one MP4 per chunk, same rules as text-to-video.
- **Safety:** shared rules; animating a real person's photo needs their
  consent, same as image edits.
- **Test criteria:** at least 20 clips from ReelWright-supplied starting
  pictures (portrait, two people, no people/faceless, book-cover style);
  the person still looks like the starting picture at the end of the clip;
  10s / 60s / 180s lengths tried; VRAM/time recorded.

## 5. Video-to-video (`video_to_video`)

Restyle or rework a starting video: new style (e.g. cartoon), new background,
character change, faceless animation from a real clip. **Starter and Pro
only** (Free gets `maxDurationSeconds: 0` for this mode, and ReelWright
refuses it before queueing). Starter up to 60s, Pro up to 180s, in chunks of
15 seconds or less like the other video modes.

- **Inputs:** `sourceFileId` (starting video), `positivePrompt` (the change
  wanted), `negativePrompt`, `style`, `aspect` (default: keep the starting
  video's shape), `durationSeconds`, `maxDurationSeconds`, `seed`, `cast`,
  `voice` (keep original sound, replace with voice, or silent — the friend
  states what the workflow can do).
- **Outputs:** one MP4 per chunk. The starting video is never overwritten.
- **Safety:** shared rules; restyling someone else's video or a real person's
  likeness needs consent/rights recorded by ReelWright.
- **Test criteria:** at least 20 clips across at least two style changes and
  one background/character change; movement timing matches the starting clip;
  faces do not flicker between frames in good takes; VRAM/time recorded,
  including the biggest starting file size the workflow can take.

## 6. Voice (`voice` blank, used by the video modes)

Full plan: `VOICE-PLAN.md`. Three kinds, chosen by `voice.mode`:

| Mode | What it means | Plans | Blanks |
| --- | --- | --- | --- |
| `none` | No spoken voice (music/silence only, or original sound for video-to-video). | All | — |
| `preset` | A ready voice from the fixed ReelWright list (calm narrator, warm storyteller, young woman, deep man, book trailer, faceless animation, cartoon character, energetic creator). | All | `presetCode` (catalog code), `text`, `language` |
| `designed` | A new adult voice from choices: presentation, age feel (adult only), tone/emotion, speed, strength, accent, language. | Starter, Pro | `voiceId`, `design` object, `description`, `text`, `language` |
| `cloned` | A copy of the user's own voice, or a voice with clear written permission, from a consented sample. | Starter (max 2), Pro (max 10) | `voiceId`, `text`, `language`, `consentConfirmed: true` |

- **Engine first test:** Chatterbox (MIT/commercial). Do not build on
  F5-TTS main weights (non-commercial). Narration + captions first;
  lip-sync is phase 2.
- **Inputs:** `voice.text` is the exact words to speak (up to 4,000
  characters — enough for a 3-minute video). `voice.language` is a short
  code like `en`, `en-GB`, `es`. The friend states which languages really
  work; ReelWright only offers those. Worker/helper refuse unknown preset
  codes and designed fields outside the allowed adult-only choices.
- **Sample:** best 30–60 seconds clean speech, minimum 10 seconds, quiet
  room, one person, no music, WAV/MP3 under 25 MB, reading paragraph
  provided in Studio. Private upload/storage is not connected yet; saved
  voices stay `pending_sample` and no audio is stored in the database.
- **Outputs:** speech audio per scene, either mixed into the video file or
  as a separate audio file with timings per sentence if the workflow can
  give them (timings help captions — see `LONG-VIDEO.md`).
- **Consent foundation (non-negotiable):**
  - A clone is made only from a sample the voice owner gave for this
    purpose, with the saved permission statement (`voice-consent-v2`):
    own voice or clear written permission, account can be blocked for
    unpermitted cloning, no celebrity/famous/child/online-found voices.
    The job carries `consentConfirmed: true`, and the worker/Helper
    **refuse a cloned voice job without it**.
  - Fanvue cloning also needs the Fanvue lock (18+ declaration, ID check
    passed, persona approved).
  - Users can report a voice and the owner can block it; a blocked voice
    cannot be chosen for new generation.
  - The user can delete a cloned/designed voice at any time; deleting
    clears sample details and, once storage exists, removes the stored
    sample object.
  - Where the law or a platform asks for it, videos with a cloned voice
    are labelled as AI voice. ReelWright handles the label; the workflow
    just makes the audio.
- **Safety:** voice text is checked like any prompt. A cloned voice must
  never be used to pretend to be someone in calls, messages or money
  requests — ReelWright is for the user's own videos only.
- **Test criteria:** 10 consented voice samples; every preset voice speaks
  a 10-second and a 60-second script clearly; designed voices from the
  structured choices; cloned voice compared side by side with the
  original; each claimed language tried; emotion range checked; time to
  make 60 seconds of speech and GPU/VRAM recorded. Lip-sync checked
  separately in phase 2, with an honest score.

## What "done" means for each mode

A mode is real only when **all** of these are true:

1. The friend's handoff pack for that mode is complete
   (`FRIEND-HANDOFF-CHECKLIST.md`) — real workflow JSON, real model manifest
   with licences and checksums, pinned custom nodes, named input/output nodes.
2. It runs end to end on both power types: the RunPod worker and the PC
   Helper, on a GPU size users will realistically rent or own.
3. Its test criteria above pass, results are recorded in Admin → Recipes,
   and the owner sets it live by hand.
4. ReelWright's pages say plainly what it costs (own power), how long it can
   be on each plan, and what it cannot do yet.

Until then the mode stays labelled in-build. Placeholder workflows are
refused by the worker/Helper with `recipe_not_ready` — that is correct
behaviour, not a bug.
