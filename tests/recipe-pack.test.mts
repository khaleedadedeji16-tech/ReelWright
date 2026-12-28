import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { RECIPE_1_PACK, recipe1ImportValues } from "../lib/recipes/recipe-1.ts";
import { isPlaceholderValue, validateRecipePack } from "../lib/recipes/recipe-pack.ts";

function clonePack(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(RECIPE_1_PACK)) as Record<string, unknown>;
}

test("Recipe 1 pack is a structurally valid template but not ready/live", () => {
  const result = validateRecipePack(RECIPE_1_PACK);
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.deepEqual(result.errors, []);
  // Placeholder models/checksums/node ids must block readiness.
  assert.equal(result.ready, false);
  assert.ok(result.readinessBlockers.length > 0);
  assert.ok(result.readinessBlockers.some((b) => /checksum is a placeholder/i.test(b)));
  assert.ok(result.readinessBlockers.some((b) => /node/i.test(b)));
  assert.equal(RECIPE_1_PACK.status, "testing");
  assert.equal(RECIPE_1_PACK.isActive, false);
});

test("import values are testing and inactive, never live", () => {
  const values = recipe1ImportValues();
  assert.equal(values.recipe_key, "recipe-1");
  assert.equal(values.version, 1);
  assert.equal(values.status, "testing");
  assert.equal(values.is_active, false);
});

test("pack.json and workflow-template.json mirror the code pack", () => {
  const packJson = JSON.parse(readFileSync("recipes/recipe-1/pack.json", "utf8")) as unknown;
  assert.deepEqual(packJson, JSON.parse(JSON.stringify(RECIPE_1_PACK)));
  const workflowJson = JSON.parse(
    readFileSync("recipes/recipe-1/workflow-template.json", "utf8"),
  ) as unknown;
  assert.deepEqual(workflowJson, JSON.parse(JSON.stringify(RECIPE_1_PACK.workflow)));
});

test("missing input blanks and stages are structural errors", () => {
  const noSeed = clonePack();
  noSeed.inputBlanks = (noSeed.inputBlanks as Array<{ key: string }>).filter(
    (blank) => blank.key !== "seed",
  );
  const seedResult = validateRecipePack(noSeed);
  assert.equal(seedResult.ok, false);
  assert.ok(seedResult.errors.some((e) => e.includes('"seed"')));

  const swapped = clonePack();
  swapped.stages = [...(swapped.stages as unknown[])].reverse();
  const stageResult = validateRecipePack(swapped);
  assert.equal(stageResult.ok, false);
  assert.ok(stageResult.errors.some((e) => /still.*animate/i.test(e)));

  const noStages = clonePack();
  noStages.stages = [];
  assert.equal(validateRecipePack(noStages).ok, false);
});

test("a pack can never declare itself live or active", () => {
  const live = clonePack();
  live.status = "live";
  live.isActive = true;
  const result = validateRecipePack(live);
  assert.equal(result.ok, false);
  assert.equal(result.ready, false);
});

test("missing checksum field is an error; placeholder checksum only blocks readiness", () => {
  const missing = clonePack();
  const manifest = missing.modelManifest as { models: Array<Record<string, unknown>> };
  delete manifest.models[0].checksumSha256;
  const missingResult = validateRecipePack(missing);
  assert.equal(missingResult.ok, false);
  assert.ok(missingResult.errors.some((e) => e.includes("checksumSha256")));

  // The shipped template keeps placeholder checksums: structurally fine,
  // explicitly not validated/ready.
  const template = validateRecipePack(RECIPE_1_PACK);
  assert.equal(template.ok, true);
  assert.equal(template.ready, false);
  assert.equal(isPlaceholderValue("TODO_SHA256_OF_THE_REAL_FILE"), true);
  assert.equal(isPlaceholderValue("a".repeat(64)), false);
});

test("a pack with real models, checksums and node ids can be ready", () => {
  const ready = clonePack();
  const workflow = ready.workflow as Record<string, unknown>;
  delete workflow.templateStatus;
  ready.stages = [
    { id: "still", label: "Still", description: "x", nodeIds: ["1", "2"] },
    { id: "animate", label: "Animate", description: "x", nodeIds: ["3", "4"] },
  ];
  ready.inputMap = {
    characterImage: { nodeId: "1", input: "image" },
    scene: { nodeId: "2", input: "text" },
    voiceover: { nodeId: "3", input: "text" },
    hook: { nodeId: "3", input: "hook" },
    aspect: { nodeId: "2", input: "aspect" },
    length: { nodeId: "4", input: "length_seconds" },
    seed: { nodeId: "2", input: "seed" },
  };
  ready.modelManifest = {
    manifestVersion: 1,
    models: [
      {
        role: "still_image_model",
        name: "real-model.safetensors",
        folder: "checkpoints",
        checksumSha256: "b".repeat(64),
        source: "vendor download page, checked 2026-12-28",
        license: "permissive",
      },
    ],
    customNodes: [],
  };
  const result = validateRecipePack(ready);
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.ready, true, result.readinessBlockers.join("; "));
  // Even a ready pack still imports as testing/inactive.
  assert.equal(ready.status, "testing");
  assert.equal(ready.isActive, false);
});

test("non-object packs are rejected", () => {
  assert.equal(validateRecipePack(null).ok, false);
  assert.equal(validateRecipePack("recipe-1").ok, false);
  assert.equal(validateRecipePack([]).ok, false);
});
