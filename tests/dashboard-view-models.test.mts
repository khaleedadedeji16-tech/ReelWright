import assert from "node:assert/strict";
import test from "node:test";
import {
  checklistProgress,
  formatDashboardDate,
  humanizeStatus,
  splitFanvueTargets,
  statusTone,
  summarizePower,
  summarizeTrackedLinks,
} from "../lib/dashboard/view-models.ts";

test("tracked link summary totals clicks/conversions and picks the best post", () => {
  const summary = summarizeTrackedLinks([
    { id: "1", code: "a", destinationUrl: "https://shop.example/book", clickCount: 100, conversionCount: 2 },
    { id: "2", code: "b", destinationUrl: "https://shop.example/book", clickCount: 40, conversionCount: 9 },
    { id: "3", code: "c", destinationUrl: "https://shop.example/book", clickCount: 500, conversionCount: 9 },
  ]);
  assert.equal(summary.clicks, 640);
  assert.equal(summary.conversions, 20);
  assert.equal(summary.best?.id, "3");
  assert.equal(summarizeTrackedLinks([]).best, null);
  assert.equal(
    summarizeTrackedLinks([
      { id: "x", code: "x", destinationUrl: "https://example.com", clickCount: 0, conversionCount: 0 },
    ]).best,
    null,
  );
});

test("power summary reports ready, connected-not-ready and not-connected", () => {
  assert.equal(summarizePower({ gpuConnections: [], pcHelpers: [] }).state, "not-connected");
  assert.equal(
    summarizePower({
      gpuConnections: [{ id: "g", provider: "runpod", status: "pending" }],
      pcHelpers: [],
    }).state,
    "connected",
  );
  const ready = summarizePower({
    gpuConnections: [],
    pcHelpers: [{ id: "p", name: "Studio PC", status: "ready", isReady: true }],
  });
  assert.equal(ready.state, "ready");
  assert.equal(ready.items[0].status, "Ready");
});

test("Fanvue targets are split from public promo targets", () => {
  const split = splitFanvueTargets([
    { platform: "instagram" },
    { platform: "fanvue" },
    { platform: "tiktok" },
  ]);
  assert.deepEqual(split.promo.map((t) => t.platform), ["instagram", "tiktok"]);
  assert.deepEqual(split.fanvue.map((t) => t.platform), ["fanvue"]);
});

test("status labels, tones, dates and checklist progress are plain and safe", () => {
  assert.equal(humanizeStatus("in_progress"), "In Progress");
  assert.equal(humanizeStatus(null), "Not set");
  assert.equal(statusTone("approved"), "success");
  assert.equal(statusTone("failed"), "warning");
  assert.equal(statusTone("blocked"), "danger");
  assert.equal(formatDashboardDate(null), "No date set");
  assert.equal(formatDashboardDate("not-a-date"), "No date set");
  assert.match(formatDashboardDate("2026-12-28T19:00:00Z", "America/Los_Angeles"), /28 Dec 2026/);
  assert.deepEqual(
    checklistProgress([
      { label: "a", detail: "", done: true },
      { label: "b", detail: "", done: false },
    ]),
    { done: 1, total: 2, percent: 50 },
  );
});
