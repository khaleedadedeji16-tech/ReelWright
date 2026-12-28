# Recipe 1 — 20-video test checklist and scoring sheet

Run this before Recipe 1 (or any new version of it) is set live. Use the
**same character image** for all 20 videos, like a real 14-day story plus
extras. Test on both power types if you can: the user's RunPod worker and
the PC Helper. Record the result in Admin → Recipes → Record a recipe test.

## Before you start

- [ ] Pack validation says structurally valid **and ready** (no placeholder
      model names, checksums or node ids left).
- [ ] Model files on the test machine match the manifest checksums
      (`sha256sum` each file and compare).
- [ ] Custom node packs are the pinned versions from the manifest.
- [ ] ComfyUI starts clean and the exported API-format workflow runs by
      hand once, end to end, with test blanks.
- [ ] You know the GPU type and VRAM used for the test (write it below).

Test setup: date __________ · recipe version ____ · power (RunPod / PC) __________
GPU / VRAM __________ · ComfyUI version __________ · Helper/worker version __________

## The 20 videos

Vary the scene, hook and seed; keep the character image the same. Include
at least: 3 indoor scenes, 3 outdoor scenes, 2 close-ups, 2 wide shots,
2 with strong movement, 2 quiet/talking shots, and 1 each of `1:1` and
`16:9` (the rest `9:16`).

Score each video 0–2 per column: **2** = good, **1** = usable with a flaw,
**0** = failed. A video counts as "good" overall only if no column is 0
and the total is at least 8/10.

| # | Scene (short) | Aspect | Length | Seed | Face same? | Hands/body | Motion smooth | Hook/voiceover | No artifacts | Total /10 | Seconds taken | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 2 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 3 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 4 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 5 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 6 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 7 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 8 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 9 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 10 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 11 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 12 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 13 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 14 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 15 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 16 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 17 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 18 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 19 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |
| 20 |  | 9:16 |  |  |  |  |  |  |  |  |  |  |

## Failure checks (do these on purpose)

- [ ] A scene with no character image is refused with a plain message.
- [ ] The same blanks + same seed twice give the same (or near-same) result.
- [ ] Killing ComfyUI mid-job gives a plain error code, not a hang or a crash dump.
- [ ] A job that runs too long times out and reports a plain error code.
- [ ] Output file is a playable `mp4` at the asked aspect and length.

## Pass bar (suggested — owner decides)

- [ ] At least **16 of 20** videos count as good.
- [ ] No video has a different person's face.
- [ ] Average time per video is acceptable for the GPU users will pay for.
- [ ] Total test cost recorded (RunPod) or $0 noted (own PC).

## Result to record in Admin → Recipes

- Total videos: 20 · Good: ____ · Failed: ____
- Average seconds: ______ · Total cost (USD): ______
- Status: passed / failed · Notes: ______________________________________

If it fails: fix the graph or models, bump the recipe version if anything
in the pack changed, and run the full 20 again. Do not set a failed or
untested recipe live.
