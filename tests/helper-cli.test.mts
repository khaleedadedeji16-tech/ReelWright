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

test("args and error codes are plain and bounded", () => {
  assert.deepEqual(parseArgs(["pair", "--code", "ABC123", "--server", "https://x"]), {
    command: "pair",
    options: { code: "ABC123", server: "https://x" },
  });
  assert.deepEqual(parseArgs(["dry-run", "--mock-job", "f.json"]).command, "dry-run");
  assert.throws(() => parseArgs(["pair", "--code"]), /needs a value/);
  assert.equal(plainErrorCode(new Error("boom")), "helper_failed");
});
