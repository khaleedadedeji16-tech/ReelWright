import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  buildStoryDaySeeds,
  formatHashtags,
  isMissingStoryTableError,
  isUuid,
  parseDateOnly,
  parseHashtags,
  parsePlannedDays,
  storyEndsOn,
  validateDestinationUrl,
  STORY_GOALS,
} from "../lib/content/validation.ts";

test("story goals match each audience", () => {
  assert.deepEqual(STORY_GOALS, {
    author: "book_sales",
    creator: "followers",
    fanvue: "paid_fans",
  });
});

test("destination URL must be a full http link", () => {
  assert.equal(validateDestinationUrl("https://example.com/book"), undefined);
  assert.match(validateDestinationUrl("example.com/book") ?? "", /full web link/);
  assert.match(validateDestinationUrl("javascript:alert(1)") ?? "", /full web link|https/);
  assert.match(validateDestinationUrl("", { required: true }) ?? "", /needed|visit/);
  assert.equal(validateDestinationUrl(""), undefined);
});

test("planned days and dates are bounded and real", () => {
  assert.equal(parsePlannedDays("14"), 14);
  assert.equal(parsePlannedDays("0"), null);
  assert.equal(parsePlannedDays("31"), null);
  assert.equal(parsePlannedDays("14.5"), null);
  assert.equal(parseDateOnly("2026-02-29"), null);
  assert.equal(parseDateOnly("2028-02-29"), "2028-02-29");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(storyEndsOn("2026-12-28", 14), "2027-01-10");
});

test("story day seeds are ordered with scheduled dates", () => {
  const seeds = buildStoryDaySeeds(3, "2026-12-30");
  assert.deepEqual(
    seeds.map((seed) => [seed.day_number, seed.scheduled_for, seed.title]),
    [
      [1, "2026-12-30", "Day 1"],
      [2, "2026-12-31", "Day 2"],
      [3, "2027-01-01", "Day 3"],
    ],
  );
});

test("hashtags are cleaned and de-duplicated", () => {
  assert.deepEqual(parseHashtags("#BookTok, booktok #Fantasy  romance"), [
    "booktok",
    "fantasy",
    "romance",
  ]);
  assert.equal(formatHashtags(["booktok", "#fantasy"]), "#booktok #fantasy");
});

test("uuid and missing story table checks", () => {
  assert.equal(isUuid("123e4567-e89b-42d3-a456-426614174000"), true);
  assert.equal(isUuid("not-an-id"), false);
  assert.equal(isMissingStoryTableError({ code: "42P01", message: "relation missing" }), true);
  assert.equal(
    isMissingStoryTableError({
      code: "PGRST205",
      message: "Could not find the table 'public.story_plans' in the schema cache",
    }),
    true,
  );
  assert.equal(isMissingStoryTableError({ code: "42501", message: "permission denied" }), false);
});
