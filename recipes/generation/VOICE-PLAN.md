# Voice plan — ready, designed and cloned voices

Approved by the owner on 2026-12-29. This is the build plan and the
friend's test brief. **Nothing here makes real audio yet**: private sample
upload/storage and the ComfyUI voice workflow are not connected. Saved
voices stay `pending_sample` ("waiting for sample") until both are built,
tested with real samples, and set live by the owner.

Sell it as **"Clone your own voice safely"** — never "clone any voice".

## The three choices

| Choice | What it is | Free | Starter $19 | Pro $39 |
|---|---|---|---|---|
| Ready / preset voice | Fixed ReelWright list: calm narrator, warm storyteller, young woman, deep man, book trailer, faceless animation, cartoon character, energetic creator | Yes | Yes | Yes |
| Designed voice | New adult voice from choices: presentation (woman/man/neutral), age feel (young adult/adult/mature adult — **adult only**), tone/emotion, speed, strength, accent, language | No | Yes | Yes |
| Cloned voice | Copy of the user's own voice, or a voice with clear written permission | No | Up to 2 | Up to 10 |

Plan rights are enforced in the server actions and generation validation
(`lib/generation/catalog.ts`), not only hidden in the page. Blocked cloned
voices still count towards the limit, so blocking cannot quietly make room
for another clone.

## Safety rules (non-negotiable)

- Permission tick, saved with the voice and its statement version
  (`voice-consent-v2`): own voice, or clear written permission from the
  voice owner; the account can be blocked for cloning without permission;
  no celebrity, famous person, child, or voice found online.
- No child voice cloning and no child designed voices. Age feel is adult
  only in the form, the database check, and worker/helper validation.
- Fanvue voice cloning only after the full Fanvue lock passes: 18+
  declaration, ID check `passed`, and an approved persona. This applies
  when saving a clone and when using one, even for a public promo.
- Users can delete a saved voice at any time. Deleting clears the sample
  details and stops it being chosen. When private storage is connected,
  deleting must also remove the stored sample object (see storage below).
- Users can report a voice ("Voice cloned without permission"); the report
  links to the voice row. The owner can block/unblock a voice in
  Admin → Safety with a plain reason the user sees. A blocked voice cannot
  be chosen for new generation; the row and consent record stay for proof.
- Worker and PC helper refuse a cloned voice without
  `consentConfirmed: true`, refuse unknown preset codes, and refuse
  designed fields outside the allowed adult-only choices.
- Never put a real person's voice sample in a recipe pack, test fixture,
  screenshot or chat. Test samples come from the owner/friend with their
  own consent, or from licensed preset assets.

## Clone sample: what the user is told

- Best: **30–60 seconds** of clean speech. Minimum **10 seconds**.
- Quiet room, one person only, no music/TV/fan noise/echo if avoidable.
- Natural speaking, about one hand-span from the microphone; no whispering
  or shouting.
- **WAV best, MP3 also works, under 25 MB.**
- ReelWright shows a reading paragraph (in `lib/generation/catalog.ts` as
  `VOICE_READING_PARAGRAPH`) so every sample covers varied sounds.
- The Studio can record a practice sample in the browser
  (`MediaRecorder`): local playback and download only. Nothing is uploaded
  and nothing is stored in the database or browser storage. Browser
  recordings are usually WebM, so they are practice/download only; the
  saved sample facts accept WAV/MP3 only.
- Choosing a WAV/MP3 file checks name, type, size and duration in the
  browser. The file itself is **not uploaded yet** and the page says so.

## Sample checks: now and later

Checked now (browser + server, metadata only): WAV/MP3 name and type,
size under 25 MB, duration 10–600 seconds, ownership basis, consent tick,
plan limit, Fanvue lock.

Must be checked when upload is connected, before a voice can become
`ready`:

1. Real file type by content, not only the name; decode succeeds.
2. Duration, sample rate, channels; convert to the workflow's format.
3. Loudness in a sane range; not clipped, not near-silent.
4. Silence ratio: mostly speech, not long gaps.
5. One speaker only (diarisation or a simpler energy/embedding check);
   reject music/TV in the background where detectable.
6. Language matches what the user picked, where detectable.
7. A short test sentence is generated and the user listens before saving
   the voice to a character.

Failures get plain messages ("Too much background noise — record in a
quieter room"), never a raw error code.

## Storage design (to build)

- Private Cloudflare R2 bucket (same storage plan as other files). Voice
  samples are **never public** and never in the database.
- Upload flow: server checks plan/consent/Fanvue lock, creates the voice
  row as `pending_sample`, returns a **one-time signed upload URL** for
  exactly one object key (`voices/<user-id>/<voice-id>/sample.<ext>`),
  short expiry, size and content-type bound where the provider allows.
- After upload, a server check reads object metadata (size/type), runs the
  sample checks above, writes a `files` row, sets `voices.sample_file_id`,
  and only then may the voice move towards `ready` once a test sentence
  passes.
- Playback of a sample or test audio uses short-lived signed download URLs
  for the owner (and admin only for a safety report, audit-logged).
- Delete: remove the R2 object, clear `sample_file_id`, sample metadata
  and `provider_voice_id`, keep the consent/audit record. If object
  deletion fails, keep a retry record — do not pretend it is gone.
- The worker/helper never receives a public URL for a sample. When a job
  needs the sample, ReelWright sends a short-lived signed download link
  inside the job payload, or the helper downloads it with its token. The
  link is never logged.

## Engine: Chatterbox first

- First test: **Chatterbox** (MIT licence, commercial use allowed) for
  short-sample cloning and emotion control, inside the user's own RunPod
  box or PC ComfyUI — never on the owner's RunPod.
- Do **not** build on F5-TTS main weights: non-commercial licence.
- Ready voices need licensed voice assets or fixed workflow settings per
  preset code, with the licence recorded per voice.
- Designed voices: the friend must show how presentation/age feel/tone/
  speed/strength/accent/language map to real workflow inputs. If the model
  cannot truly design a voice, say so plainly and map the choices to the
  closest preset + settings instead of pretending.

## Friend deliverables for voice (exact)

For the voice workflow, the friend provides everything in
`FRIEND-HANDOFF-CHECKLIST.md`, plus:

1. API-format and UI-format ComfyUI workflow JSON for: preset voice,
   designed voice, cloned voice (three graphs, or one graph with the
   differences clearly marked).
2. Input map with exact node IDs/fields for: preset code, designed
   fields (presentation, age feel, tone, speed, strength, accent),
   language, spoken words, voice sample file, emotion/strength controls,
   seed.
3. Output map: audio node, format (WAV preferred), sample rate, and how
   duration is reported.
4. Model files: name, source link, folder, size, licence, SHA-256.
   Chatterbox version/commit and licence file included.
5. Custom nodes: name, repo, exact version/commit, licence, extra Python
   packages/versions. Exact ComfyUI/Python/PyTorch/CUDA versions tested.
6. Preset voice assets/settings for each ReelWright preset code, with the
   licence for each voice and a sample clip per preset.
7. Test pack: 10 voice samples (owner/friend consent only), good and bad
   outputs, settings/seeds, time per 10 seconds of speech, GPU/VRAM,
   cold vs warm start, failure examples (noise, two speakers, too short).
8. Language/emotion tests: which languages truly work, emotion control
   range, long-text behaviour (sentence splitting, pauses).
9. How a designed voice is saved and reused (settings only, or a saved
   embedding/file — and its size/format).
10. No secret keys, passwords, or anyone's private voice sample in the
    pack beyond the consented test samples above.

## How voice joins a video

1. Each character can have its own voice; each scene has spoken words.
2. Voice audio is made scene by scene, so one bad scene can be remade
   without redoing the whole film.
3. Audio timeline: voice clips placed per scene, music under at low
   volume, captions from the spoken words with scene timings (word timings
   later if the workflow reports them).
4. Narration + captions first. **Lip-sync is phase 2**: bad lip-sync is
   worse than clean narration. Only add it after voice quality passes the
   10-sample test and a lip-sync workflow is tested on its own.

## Build order from here

1. Friend tests Chatterbox; owner judges 10 samples.
2. Private R2 upload + sample checks + delete-object flow.
3. Voice workflow live in the RunPod box / PC helper; test sentence step.
4. Scene voice audio + music + captions in the stitching step.
5. Lip-sync as its own tested workflow, later.
