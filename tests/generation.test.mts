import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  checkGenerationEntitlement,
  checkVoiceEntitlement,
  generationEntitlement,
  planGenerationLines,
  planSceneChunks,
  PRESET_VOICES,
  validateVoiceSampleMetadata,
  VOICE_CONSENT_STATEMENT,
  VOICE_READING_PARAGRAPH,
  validateGenerationRequest,
  validateVoiceInput,
  MAX_CAST,
  type GenerationRequestInput,
} from "../lib/generation/catalog.ts";

function input(overrides: Partial<GenerationRequestInput> = {}): GenerationRequestInput {
  return {
    role: "author",
    mode: "text_to_image",
    destination: "standard",
    title: "Market scene",
    positivePrompt: "Maya and Jonah in a rainy market",
    negativePrompt: "blurry, watermark",
    style: "cinematic",
    aspect: "9:16",
    durationSeconds: "",
    editInstruction: "",
    sourceDescription: "",
    referenceCharacterId: "",
    referencePersonaId: "",
    cast: [],
    voiceMode: "none",
    voiceId: "",
    voicePresetCode: "",
    voiceText: "",
    ...overrides,
  };
}

test("images are included on every plan in any style", () => {
  for (const plan of ["free", "starter", "pro", "unknown"]) {
    assert.equal(checkGenerationEntitlement(plan, "text_to_image", null).ok, true);
    assert.equal(checkGenerationEntitlement(plan, "image_to_image", null).ok, true);
    assert.match(planGenerationLines(plan)[0], /Images included/);
  }
  const result = validateGenerationRequest(input({ style: "anime" }), "free");
  assert.equal(result.ok, true);
});

test("video modes and duration caps follow Free, Starter and Pro", () => {
  assert.deepEqual(generationEntitlement("free").videoModes, [
    "text_to_video",
    "image_to_video",
  ]);
  assert.equal(generationEntitlement("free").maxVideoSeconds, 10);
  assert.equal(generationEntitlement("starter").maxVideoSeconds, 60);
  assert.equal(generationEntitlement("pro").maxVideoSeconds, 180);
  assert.equal(checkGenerationEntitlement("free", "video_to_video", 10).ok, false);
  assert.equal(checkGenerationEntitlement("free", "text_to_video", 11).ok, false);
  assert.equal(checkGenerationEntitlement("starter", "video_to_video", 60).ok, true);
  assert.equal(checkGenerationEntitlement("starter", "text_to_video", 61).ok, false);
  assert.equal(checkGenerationEntitlement("pro", "video_to_video", 180).ok, true);
  assert.equal(checkGenerationEntitlement("pro", "text_to_video", 181).ok, false);
});

test("long videos are planned as short stitched scene clips", () => {
  assert.deepEqual(planSceneChunks(10), [{ index: 0, startSecond: 0, durationSeconds: 10 }]);
  assert.deepEqual(
    planSceneChunks(60).map((chunk) => chunk.durationSeconds),
    [15, 15, 15, 15],
  );
  const pro = planSceneChunks(180);
  assert.equal(pro.length, 12);
  assert.equal(pro.reduce((sum, chunk) => sum + chunk.durationSeconds, 0), 180);
  assert.ok(pro.every((chunk) => chunk.durationSeconds <= 15));
});

test("reference modes need cast/reference and cast is capped at six", () => {
  const noReference = validateGenerationRequest(input({ mode: "image_to_image" }), "free");
  assert.equal(noReference.ok, false);
  if (!noReference.ok) assert.ok(noReference.fieldErrors.reference);

  const cast = Array.from({ length: MAX_CAST + 1 }, (_, index) => ({
    characterId: null,
    personaId: null,
    displayName: `Character ${index + 1}`,
    roleInScene: null,
  }));
  const tooMany = validateGenerationRequest(input({ cast }), "pro");
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.match(tooMany.fieldErrors.cast, /at most 6/);

  const multi = validateGenerationRequest(
    input({
      mode: "image_to_video",
      durationSeconds: "10",
      cast: cast.slice(0, 3),
      voiceMode: "preset",
      voicePresetCode: "calm-narrator",
      voiceText: "We made it. Now run!",
    }),
    "free",
  );
  assert.equal(multi.ok, true);
  if (multi.ok) {
    assert.equal(multi.values.cast.length, 3);
    assert.equal(multi.values.voicePresetCode, "calm-narrator");
    assert.equal(multi.values.sceneChunks.length, 1);
  }
});

test("fanvue destination is separated and standard roles cannot pick fanvue-only", () => {
  const fanvue = validateGenerationRequest(
    input({ role: "fanvue", destination: "fanvue_only" }),
    "free",
  );
  assert.equal(fanvue.ok, true);
  if (fanvue.ok) assert.equal(fanvue.values.destination, "fanvue_only");
  const author = validateGenerationRequest(
    input({ role: "author", destination: "fanvue_only" }),
    "free",
  );
  assert.equal(author.ok, true);
  if (author.ok) assert.equal(author.values.destination, "standard");
});

test("cloned voices require own/licensed ownership and consent", () => {
  const refused = validateVoiceInput({
    name: "Celebrity voice",
    kind: "cloned",
    ownershipBasis: "",
    language: "English",
    description: "",
    consentAttested: false,
    sampleFileName: "sample.wav",
    sampleDurationSeconds: "30",
  });
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.ok(refused.fieldErrors.ownershipBasis);
    assert.ok(refused.fieldErrors.consentAttested);
  }

  const allowed = validateVoiceInput({
    name: "My narrator",
    kind: "cloned",
    ownershipBasis: "own_voice",
    language: "English",
    description: "",
    consentAttested: true,
    sampleFileName: "my-voice.wav",
    sampleDurationSeconds: "45",
  });
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    assert.equal(allowed.values.consentAttested, true);
    assert.equal(allowed.values.sampleMetadata.storage, "not_uploaded_yet");
  }
});

test("migration 0013 mirrors modes, voice consent and RLS rules", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/0013_generation_studio_and_voices.sql", import.meta.url),
    "utf8",
  );
  for (const needle of [
    "text_to_image",
    "image_to_image",
    "text_to_video",
    "image_to_video",
    "video_to_video",
    "generation_requests",
    "generation_request_cast",
    "voices",
    "consent_attested_at",
    "enable row level security",
    "grant select",
  ]) {
    assert.ok(sql.includes(needle), `migration 0013 should contain ${needle}`);
  }
});


test("voice plan: Free ready only, Starter 2 cloned, Pro 10 cloned", () => {
  assert.deepEqual(generationEntitlement("free").voiceModes, ["none", "preset"]);
  assert.equal(generationEntitlement("free").maxClonedVoices, 0);
  assert.equal(generationEntitlement("starter").maxClonedVoices, 2);
  assert.equal(generationEntitlement("pro").maxClonedVoices, 10);
  assert.equal(checkVoiceEntitlement("free", "preset").ok, true);
  assert.equal(checkVoiceEntitlement("free", "designed").ok, false);
  assert.equal(checkVoiceEntitlement("free", "cloned", 0).ok, false);
  assert.equal(checkVoiceEntitlement("starter", "designed").ok, true);
  assert.equal(checkVoiceEntitlement("starter", "cloned", 1).ok, true);
  assert.equal(checkVoiceEntitlement("starter", "cloned", 2).ok, false);
  assert.equal(checkVoiceEntitlement("pro", "cloned", 9).ok, true);
  assert.equal(checkVoiceEntitlement("pro", "cloned", 10).ok, false);
  assert.match(planGenerationLines("free").join(" "), /ready voices included/);
  assert.match(planGenerationLines("starter").join(" "), /up to 2 cloned voices/);
  assert.match(planGenerationLines("pro").join(" "), /up to 10 cloned voices/);

  const freeClone = validateGenerationRequest(
    input({
      mode: "text_to_video",
      durationSeconds: "10",
      voiceMode: "cloned",
      voiceId: "123e4567-e89b-42d3-a456-426614174000",
      voiceText: "Hello",
    }),
    "free",
  );
  assert.equal(freeClone.ok, false);
  if (!freeClone.ok) assert.match(freeClone.fieldErrors.voiceMode, /Starter/);

  const badPreset = validateGenerationRequest(
    input({
      mode: "text_to_video",
      durationSeconds: "10",
      voiceMode: "preset",
      voicePresetCode: "celebrity-voice",
      voiceText: "Hello",
    }),
    "free",
  );
  assert.equal(badPreset.ok, false);
  if (!badPreset.ok) assert.ok(badPreset.fieldErrors.voicePresetCode);
});

test("preset catalog and consent statement cover the approved plan", () => {
  const labels = PRESET_VOICES.map((voice) => voice.label);
  for (const label of [
    "Calm narrator",
    "Young woman",
    "Deep man",
    "Cartoon character",
    "Book trailer",
    "Faceless animation",
  ]) {
    assert.ok(labels.includes(label), `preset voices should include ${label}`);
  }
  assert.match(VOICE_CONSENT_STATEMENT, /clear written permission/);
  assert.match(VOICE_CONSENT_STATEMENT, /account can be blocked/);
  assert.match(VOICE_CONSENT_STATEMENT, /celebrity, famous person, child, or a voice found online/);
  assert.ok(VOICE_READING_PARAGRAPH.length > 100);
});

test("designed voices need structured adult-only fields", () => {
  const missing = validateVoiceInput({
    name: "Narrator",
    kind: "designed",
    ownershipBasis: "own_voice",
    language: "English",
    description: "",
    consentAttested: false,
    sampleFileName: "",
    sampleDurationSeconds: "",
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.ok(missing.fieldErrors.designedPresentation);
    assert.ok(missing.fieldErrors.designedAgeFeel);
  }
  const child = validateVoiceInput({
    name: "Child voice",
    kind: "designed",
    ownershipBasis: "own_voice",
    language: "English",
    description: "",
    consentAttested: false,
    sampleFileName: "",
    sampleDurationSeconds: "",
    designedPresentation: "neutral",
    designedAgeFeel: "child",
    designedTone: "playful",
    designedSpeed: "natural",
    designedStrength: "natural",
    designedAccent: "",
  });
  assert.equal(child.ok, false);
  if (!child.ok) assert.match(child.fieldErrors.designedAgeFeel, /adult/);

  const allowed = validateVoiceInput({
    name: "Warm narrator",
    kind: "designed",
    ownershipBasis: "own_voice",
    language: "English",
    description: "Clear pauses",
    consentAttested: false,
    sampleFileName: "",
    sampleDurationSeconds: "",
    designedPresentation: "woman",
    designedAgeFeel: "adult",
    designedTone: "warm",
    designedSpeed: "slow",
    designedStrength: "soft",
    designedAccent: "British",
  });
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    assert.equal(allowed.values.designed?.ageFeel, "adult");
    assert.match(allowed.values.description ?? "", /British accent/);
  }
});

test("clone sample metadata: WAV/MP3, 10s minimum, size cap", () => {
  assert.ok(
    validateVoiceSampleMetadata({ fileName: "sample.webm", durationSeconds: 30 })
      .sampleFileName,
  );
  assert.ok(
    validateVoiceSampleMetadata({ fileName: "sample.wav", durationSeconds: 5 })
      .sampleDurationSeconds,
  );
  assert.ok(
    validateVoiceSampleMetadata({
      fileName: "sample.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 26 * 1024 * 1024,
      durationSeconds: 45,
    }).sampleFileName,
  );
  assert.deepEqual(
    validateVoiceSampleMetadata({
      fileName: "sample.wav",
      mimeType: "audio/wav",
      sizeBytes: 1024,
      durationSeconds: 45,
    }),
    {},
  );
  const tooShort = validateVoiceInput({
    name: "My voice",
    kind: "cloned",
    ownershipBasis: "own_voice",
    language: "English",
    description: "",
    consentAttested: true,
    sampleFileName: "my-voice.mp3",
    sampleDurationSeconds: "5",
  });
  assert.equal(tooShort.ok, false);
});

test("migration 0014 mirrors designed fields, preset snapshot and voice reports", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/0014_voice_plan.sql", import.meta.url),
    "utf8",
  );
  for (const needle of [
    "preset_code",
    "designed_presentation",
    "designed_age_feel",
    "young_adult",
    "blocked_reason",
    "voice_preset_code",
    "voice_id",
    "safety_reports",
  ]) {
    assert.ok(sql.includes(needle), `migration 0014 should contain ${needle}`);
  }
  assert.ok(!sql.includes("'child'"), "child age feel must not be allowed");
});
