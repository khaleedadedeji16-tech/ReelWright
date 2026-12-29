import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildComfyPrompt,
  configDir,
  configPath,
  extractOutputReference,
  normalizeBlanks,
  parseArgs,
  plainErrorCode,
  redactConfig,
  validateClaimedJob,
  validateServerUrl,
} from "../helper/src/lib.mjs";

test("config path is OS-appropriate", () => {
  assert.equal(
    configDir({ platform: "linux", env: {}, homeDir: "/home/sam" }),
    "/home/sam/.config/reelwright-helper",
  );
  assert.equal(
    configDir({ platform: "linux", env: { XDG_CONFIG_HOME: "/xdg" }, homeDir: "/home/sam" }),
    "/xdg/reelwright-helper",
  );
  assert.equal(
    configPath({ platform: "darwin", env: {}, homeDir: "/Users/sam" }),
    "/Users/sam/Library/Application Support/ReelWrightHelper/config.json",
  );
  assert.equal(
    configPath({ platform: "win32", env: { APPDATA: "C:\\Users\\sam\\AppData\\Roaming" }, homeDir: "C:\\Users\\sam" }),
    "C:\\Users\\sam\\AppData\\Roaming\\ReelWrightHelper\\config.json",
  );
});

test("server URL must be https except localhost, and carry no password", () => {
  assert.equal(validateServerUrl("https://reel-wright.vercel.app/"), "https://reel-wright.vercel.app");
  assert.equal(validateServerUrl("http://localhost:3000"), "http://localhost:3000");
  assert.throws(() => validateServerUrl("http://example.com"), /https/);
  assert.throws(() => validateServerUrl("https://user:pass@example.com"), /password/);
  assert.throws(() => validateServerUrl("not a url"), /valid/);
});

test("token is never shown by redactConfig", () => {
  const redacted = redactConfig({ server: "https://x", token: "secret-token-value" });
  assert.equal(redacted.token, "[hidden]");
  assert.equal(JSON.stringify(redacted).includes("secret-token-value"), false);
});

test("blanks are normalized from story-job names and bounded", () => {
  const blanks = normalizeBlanks({ scenePrompt: "  A dawn scene  ", voiceoverText: "Hi", seed: 7 }) as unknown as Record<string, unknown>;
  assert.equal(blanks.scene, "A dawn scene");
  assert.equal(blanks.voiceover, "Hi");
  assert.equal(blanks.aspect, "9:16");
  assert.throws(() => normalizeBlanks({ scenePrompt: "" }), /scene/);
  assert.throws(() => normalizeBlanks({ scene: "x", aspect: "4:3" }), /Aspect/);
  assert.throws(() => normalizeBlanks({ scene: "x", length: 60 }), /Length/);
  assert.throws(() => normalizeBlanks({ scene: "x", seed: -1 }), /Seed/);
  // Structured values are dropped, never interpreted.
  const dropped = normalizeBlanks({ scene: "x", evil: { run: "rm -rf" } });
  assert.equal("evil" in dropped, false);
});

test("mock job validates and builds a prompt without mutating the snapshot", () => {
  const parsed = JSON.parse(readFileSync("helper/examples/mock-job.json", "utf8")) as {
    job: Record<string, unknown>;
  };
  const before = JSON.stringify(parsed.job);
  const job = validateClaimedJob(parsed.job);
  assert.equal(job.prompt["6"].inputs.text, "A lighthouse keeper opens a glowing book at dawn");
  assert.equal(JSON.stringify(parsed.job), before);
});

test("placeholder recipe snapshots are refused as not ready", () => {
  assert.throws(
    () =>
      buildComfyPrompt(
        {
          workflow: {
            templateStatus: "placeholder_needs_validation",
            comfyui: { prompt: { TODO_NODE: { class_type: "TODO_X", inputs: {} } } },
          },
          inputMap: {},
        },
        { scene: "x" },
      ),
    /template/,
  );
});

test("output reference extraction rejects path traversal", () => {
  assert.throws(
    () => extractOutputReference({ p1: { outputs: { "9": { videos: [{ filename: "../x.mp4" }] } } } }, "p1"),
    /without an output/,
  );
  const ref = extractOutputReference(
    { p1: { outputs: { "9": { videos: [{ filename: "clip.mp4", subfolder: "reelwright", type: "output" }] } } } },
    "p1",
  );
  assert.deepEqual(ref, { filename: "clip.mp4", subfolder: "reelwright", type: "output" });
});

const generationInput = (overrides: Record<string, unknown> = {}) => ({
  mode: "text_to_video",
  positivePrompt: "Ada and Ben relight a lighthouse",
  negativePrompt: "blurry, watermark",
  style: "cinematic, warm light",
  aspect: "21:9",
  durationSeconds: 60,
  maxDurationSeconds: 60,
  seed: 7,
  cast: [
    { name: "Ada", role: "hero", characterId: "char-ada-1" },
    { name: "Ben", role: "friend", referenceFileId: "file-ben-1" },
  ],
  voice: {
    mode: "preset",
    presetCode: "warm-storyteller",
    text: "Some doors only open once.",
    language: "en-GB",
  },
  scenePlan: Array.from({ length: 6 }, (_, i) => ({
    prompt: `Scene ${i}`,
    durationSeconds: 10,
    voiceText: "Line.",
  })),
  ...overrides,
});

test("generation blanks are simple, mirrored and bounded like the worker", () => {
  const blanks = normalizeBlanks(generationInput()) as unknown as Record<string, unknown>;
  assert.equal(blanks.mode, "text_to_video");
  assert.equal(blanks.scene, blanks.positivePrompt);
  assert.equal(blanks.length, 60);
  assert.equal(blanks.aspect, "21:9");
  assert.equal(blanks.castCount, 2);
  assert.match(String(blanks.cast), /"name":"Ada"/);
  assert.equal(blanks.voiceMode, "preset");
  assert.equal(blanks.voicePresetCode, "warm-storyteller");
  assert.equal(blanks.voiceText, "Some doors only open once.");
  assert.equal(blanks.sceneCount, 6);
  assert.ok(Object.values(blanks).every((v) => ["string", "number"].includes(typeof v)));
});

test("plan caps, cast/voice/scene-plan limits and unsafe ids are refused", () => {
  // Free cap 10, Starter cap 60, Pro cap 180; 0 = mode not allowed.
  for (const [durationSeconds, maxDurationSeconds] of [[11, 10], [61, 60], [181, 180], [10, 0]]) {
    assert.throws(
      () => normalizeBlanks(generationInput({ durationSeconds, maxDurationSeconds, scenePlan: null })),
      /plan allows|Duration/,
    );
  }
  const pro = normalizeBlanks(
    generationInput({
      mode: "video_to_video",
      durationSeconds: 180,
      maxDurationSeconds: 180,
      scenePlan: Array.from({ length: 12 }, () => ({ prompt: "x", durationSeconds: 15 })),
    }),
  ) as unknown as Record<string, unknown>;
  assert.equal(pro.durationSeconds, 180);

  const badInputs = [
    generationInput({ cast: Array.from({ length: 7 }, (_, i) => ({ name: `C${i}` })) }),
    generationInput({ cast: [{ name: "Ada", referenceFileId: "https://evil.example/x.png" }] }),
    generationInput({ cast: [{ name: "Ada", run: "rm -rf" }] }),
    generationInput({ cast: [{ role: "hero" }] }),
    generationInput({ voice: { mode: "cloned", voiceId: "v1", text: "Hi" } }),
    generationInput({ voice: { mode: "preset", text: "x".repeat(4001) } }),
    generationInput({ voice: { mode: "preset", language: "english!" } }),
    generationInput({ voice: { mode: "preset", presetCode: "celebrity-voice", text: "Hi" } }),
    generationInput({ voice: { mode: "preset", text: "Hi" } }),
    generationInput({
      voice: { mode: "designed", text: "Hi", design: { ageFeel: "child" } },
    }),
    generationInput({ scenePlan: Array.from({ length: 4 }, () => ({ prompt: "x", durationSeconds: 16 })) }),
    generationInput({
      durationSeconds: 180,
      maxDurationSeconds: 180,
      scenePlan: Array.from({ length: 37 }, () => ({ prompt: "x", durationSeconds: 5 })),
    }),
    generationInput({ scenePlan: [{ prompt: "x", durationSeconds: 10 }] }),
    generationInput({ mode: "text_to_film" }),
    generationInput({ style: "x".repeat(121) }),
    generationInput({ negativePrompt: "x".repeat(2001) }),
    generationInput({ sourceFileId: "../secret.mp4" }),
    generationInput({ durationSeconds: Number.NaN }),
  ];
  for (const data of badInputs) assert.throws(() => normalizeBlanks(data));
});

test("image modes need no duration; cloned voice needs consent", () => {
  for (const aspect of ["4:5", "3:4", "21:9"]) {
    const blanks = normalizeBlanks({
      mode: "text_to_image",
      positivePrompt: "A poster",
      aspect,
    }) as unknown as Record<string, unknown>;
    assert.equal(blanks.aspect, aspect);
    assert.equal("durationSeconds" in blanks, false);
  }
  const cloned = normalizeBlanks(
    generationInput({
      voice: { mode: "cloned", voiceId: "clone-1", text: "Hello", language: "en", consentConfirmed: true },
    }),
  ) as unknown as Record<string, unknown>;
  assert.equal(cloned.voiceMode, "cloned");
  assert.match(String(cloned.voice), /"consentConfirmed":true/);
  const designed = normalizeBlanks(
    generationInput({
      voice: {
        mode: "designed",
        text: "Hello",
        design: {
          presentation: "woman",
          ageFeel: "adult",
          tone: "warm",
          speed: "slow",
          strength: "soft",
          accent: "British",
        },
      },
    }),
  ) as unknown as Record<string, unknown>;
  assert.match(String(designed.voiceDesign), /"ageFeel":"adult"/);
});

test("mock generation job validates and maps JSON-text blanks", () => {
  const parsed = JSON.parse(
    readFileSync("helper/examples/mock-generation-job.json", "utf8"),
  ) as { job: Record<string, unknown> };
  const job = validateClaimedJob(parsed.job);
  assert.equal(job.blanks.mode, "text_to_video");
  assert.equal(job.blanks.durationSeconds, 60);
  assert.equal(job.blanks.castCount, 2);
  assert.match(job.prompt["8"].inputs.text, /"name":"Ada"/);
  assert.match(job.prompt["10"].inputs.text, /"durationSeconds":10/);
  assert.equal(job.prompt["11"].inputs.text, "Some doors only open once.");
});

test("args and error codes are plain and bounded", () => {
  assert.deepEqual(parseArgs(["pair", "--code", "ABC123", "--server", "https://x"]), {
    command: "pair",
    options: { code: "ABC123", server: "https://x" },
  });
  assert.deepEqual(parseArgs(["dry-run", "--mock-job", "f.json"]).command, "dry-run");
  assert.throws(() => parseArgs(["pair", "--code"]), /needs a value/);
  assert.equal(plainErrorCode(new Error("boom")), "helper_failed");
});
