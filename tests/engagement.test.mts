import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCaptionPack,
  buildCaptionText,
  canCancelTarget,
  canMarkTargetPosted,
  captionPackFilename,
  coarseUserAgentFamily,
  derivePostSummaryStatus,
  destinationKindForPlatforms,
  extractReferrerHost,
  findBestTrackedLink,
  formatConversionRate,
  isBotUserAgent,
  isMissingEngagementTableError,
  isValidTimeZone,
  isValidTrackedCode,
  normalizeCountryCode,
  parseManualConversion,
  parsePlatforms,
  parseSafeDestinationUrl,
  parseScheduledDateTime,
  plainPostStatus,
  plainTargetStatus,
  plainTrackedLinkStatus,
  storyDayIsPosted,
  summarizeResults,
  validatePlatformsForRole,
  validateSafeDestinationUrl,
  PLATFORM_LABELS,
  PUBLIC_PLATFORMS,
} from "../lib/engagement/validation.ts";

test("platforms parse, de-duplicate and keep list order", () => {
  assert.deepEqual(parsePlatforms(["tiktok", "instagram", "tiktok"]), {
    ok: true,
    platforms: ["instagram", "tiktok"],
  });
  assert.equal(parsePlatforms([]).ok, false);
  assert.equal(parsePlatforms(["myspace"]).ok, false);
  assert.equal(PLATFORM_LABELS.fanvue, "Fanvue");
  assert.equal(PUBLIC_PLATFORMS.includes("fanvue"), false);
});

test("Fanvue separation guard keeps promo and Fanvue-only apart", () => {
  // Author/creator can never target Fanvue.
  assert.match(
    validatePlatformsForRole("author", ["instagram", "fanvue"]) ?? "",
    /only for Fanvue creators/,
  );
  assert.match(
    validatePlatformsForRole("creator", ["fanvue"]) ?? "",
    /only for Fanvue creators/,
  );
  assert.equal(validatePlatformsForRole("author", ["instagram", "tiktok"]), undefined);

  // Fanvue promo cannot include Fanvue; Fanvue-only can include nothing else.
  assert.match(
    validatePlatformsForRole("fanvue", ["instagram", "fanvue"], "promo") ?? "",
    /separate boxes/,
  );
  assert.equal(
    validatePlatformsForRole("fanvue", ["instagram", "tiktok"], "promo"),
    undefined,
  );
  assert.match(
    validatePlatformsForRole("fanvue", ["fanvue", "x"], "fanvue_only") ?? "",
    /only go to Fanvue/,
  );
  assert.equal(validatePlatformsForRole("fanvue", ["fanvue"], "fanvue_only"), undefined);
  assert.match(validatePlatformsForRole("fanvue", ["instagram"]) ?? "", /Choose whether/);
  assert.match(
    validatePlatformsForRole("fanvue", ["instagram"], "standard") ?? "",
    /Choose whether/,
  );

  assert.equal(destinationKindForPlatforms("fanvue", ["instagram"]), "promo");
  assert.equal(destinationKindForPlatforms("fanvue", ["fanvue"]), "fanvue_only");
  assert.equal(destinationKindForPlatforms("fanvue", ["fanvue", "x"]), "mixed");
  assert.equal(destinationKindForPlatforms("author", ["instagram"]), "standard");
});

test("caption text and pack include hashtags and tracked link once", () => {
  const text = buildCaptionText({
    caption: "Day 4: she opens the letter.",
    hashtags: ["booktok", "#fantasy"],
    trackedUrl: "https://reel-wright.vercel.app/r/AbC123xYz_-9",
  });
  assert.equal(
    text,
    "Day 4: she opens the letter.\n\n#booktok #fantasy\n\nhttps://reel-wright.vercel.app/r/AbC123xYz_-9",
  );

  const alreadyThere = buildCaptionText({
    caption: "Read it: https://example.com/book",
    hashtags: "#booktok",
    trackedUrl: "https://example.com/book",
  });
  assert.equal(alreadyThere, "Read it: https://example.com/book\n\n#booktok");

  const pack = buildCaptionPack({
    title: "Day 4 teaser",
    storyLabel: "Launch story · Day 4",
    destinationKind: "promo",
    platforms: ["instagram", "tiktok"],
    scheduledLabel: "28 Dec 2026, 18:00 (Europe/London)",
    caption: "Day 4: she opens the letter.",
    hashtags: ["booktok"],
    trackedUrl: "https://reel-wright.vercel.app/r/AbC123xYz_-9",
  });
  assert.match(pack, /Box: Public promo/);
  assert.match(pack, /Apps: Instagram, TikTok/);
  assert.match(pack, /does not post directly yet/);
  assert.match(pack, /mark each app as posted/);
  assert.equal(captionPackFilename("Day 4: The Letter!"), "day-4-the-letter-caption-pack.txt");
  assert.equal(captionPackFilename(""), "reelwright-post-caption-pack.txt");
});

test("scheduled date-time converts wall time in the named zone to ISO", () => {
  assert.deepEqual(parseScheduledDateTime("", "Europe/London"), {
    ok: true,
    iso: null,
    timeZone: "Europe/London",
  });
  // British Summer Time is UTC+1; winter is UTC.
  assert.deepEqual(parseScheduledDateTime("2026-06-01T18:00", "Europe/London"), {
    ok: true,
    iso: "2026-06-01T17:00:00.000Z",
    timeZone: "Europe/London",
  });
  assert.deepEqual(parseScheduledDateTime("2026-01-01T18:00", "Europe/London"), {
    ok: true,
    iso: "2026-01-01T18:00:00.000Z",
    timeZone: "Europe/London",
  });
  assert.deepEqual(parseScheduledDateTime("2026-12-28T09:00", "America/Los_Angeles"), {
    ok: true,
    iso: "2026-12-28T17:00:00.000Z",
    timeZone: "America/Los_Angeles",
  });
  assert.deepEqual(parseScheduledDateTime("2026-12-28T09:00:30", "UTC"), {
    ok: true,
    iso: "2026-12-28T09:00:30.000Z",
    timeZone: "UTC",
  });
});

test("scheduled date-time rejects bad zones, unreal times and clock changes", () => {
  assert.equal(isValidTimeZone("Europe/London"), true);
  assert.equal(isValidTimeZone("London"), false);
  assert.equal(isValidTimeZone("Not/AZone"), false);
  const badZone = parseScheduledDateTime("2026-06-01T18:00", "London");
  assert.equal(badZone.ok, false);
  if (!badZone.ok) assert.equal(badZone.field, "timeZone");

  assert.equal(parseScheduledDateTime("2026-02-29T18:00", "UTC").ok, false);
  assert.equal(parseScheduledDateTime("2026-06-01 18:00", "UTC").ok, false);
  assert.equal(parseScheduledDateTime("next tuesday", "UTC").ok, false);

  // 01:30 never happens in London on spring-forward day...
  const gap = parseScheduledDateTime("2026-03-29T01:30", "Europe/London");
  assert.equal(gap.ok, false);
  if (!gap.ok) assert.match(gap.error, /never happens/);
  // ...and happens twice on fall-back day.
  const repeated = parseScheduledDateTime("2026-10-25T01:30", "Europe/London");
  assert.equal(repeated.ok, false);
  if (!repeated.ok) assert.match(repeated.error, /happens twice/);
});

test("manual conversions are bounded and value/currency go together", () => {
  assert.deepEqual(parseManualConversion({ count: "3" }), {
    ok: true,
    count: 3,
    value: null,
    currency: null,
  });
  assert.deepEqual(
    parseManualConversion({ count: "2", value: "9.99", currency: "gbp" }),
    { ok: true, count: 2, value: 9.99, currency: "GBP" },
  );
  assert.equal(parseManualConversion({ count: "0" }).ok, false);
  assert.equal(parseManualConversion({ count: "1001" }).ok, false);
  assert.equal(parseManualConversion({ count: "1.5" }).ok, false);
  assert.equal(parseManualConversion({ count: "1", value: "9.99" }).ok, false);
  assert.equal(parseManualConversion({ count: "1", currency: "GBP" }).ok, false);
  assert.equal(
    parseManualConversion({ count: "1", value: "£9.99", currency: "GBP" }).ok,
    false,
  );
  assert.equal(
    parseManualConversion({ count: "1", value: "9.999", currency: "GBP" }).ok,
    false,
  );
  assert.equal(
    parseManualConversion({ count: "1", value: "0", currency: "GBP" }).ok,
    false,
  );
  assert.equal(
    parseManualConversion({ count: "1", value: "9.99", currency: "GB" }).ok,
    false,
  );
});

test("tracked code format matches the database check", () => {
  assert.equal(isValidTrackedCode("AbC123xYz_-9"), true);
  assert.equal(isValidTrackedCode("abc12"), false);
  assert.equal(isValidTrackedCode("has space in it"), false);
  assert.equal(isValidTrackedCode("a".repeat(65)), false);
  assert.equal(isValidTrackedCode("../etc/passwd"), false);
});

test("destination safety needs a full public host and no sign-in details", () => {
  assert.equal(
    parseSafeDestinationUrl("https://example.com/book")?.href,
    "https://example.com/book",
  );
  assert.equal(parseSafeDestinationUrl("http://shop.example.co.uk/x?y=1")?.hostname, "shop.example.co.uk");
  assert.equal(parseSafeDestinationUrl("javascript:alert(1)"), null);
  assert.equal(parseSafeDestinationUrl("data:text/html,hi"), null);
  assert.equal(parseSafeDestinationUrl("//example.com/book"), null);
  assert.equal(parseSafeDestinationUrl("https://user:pass@example.com/"), null);
  assert.equal(parseSafeDestinationUrl("https://example.com/a b"), null);
  assert.equal(parseSafeDestinationUrl("https://localhost:3000/book"), null);
  assert.equal(parseSafeDestinationUrl("https://127.0.0.1/book"), null);
  assert.equal(parseSafeDestinationUrl("https://192.168.1.10/book"), null);
  assert.equal(parseSafeDestinationUrl("https://intranet/book"), null);
  assert.equal(parseSafeDestinationUrl("https://printer.local/book"), null);
  // Localhost is only ever allowed when a caller explicitly opts in for
  // local development, and never for a stored destination.
  assert.notEqual(
    parseSafeDestinationUrl("http://localhost:3000/book", {
      allowLocalhost: true,
      requireFullHost: false,
    }),
    null,
  );
  assert.equal(
    parseSafeDestinationUrl("http://localhost:3000/book", { allowLocalhost: true }),
    null,
  );
  assert.match(validateSafeDestinationUrl("", { required: true }) ?? "", /Add the link/);
  assert.equal(validateSafeDestinationUrl(""), undefined);
  assert.match(
    validateSafeDestinationUrl("https://user@example.com/") ?? "",
    /no sign-in details/,
  );
});

test("referrer host keeps only a public host name", () => {
  assert.equal(
    extractReferrerHost("https://www.tiktok.com/@someone/video/123?x=1"),
    "www.tiktok.com",
  );
  assert.equal(extractReferrerHost("https://Instagram.COM/p/abc"), "instagram.com");
  assert.equal(extractReferrerHost("not a url"), null);
  assert.equal(extractReferrerHost(null), null);
  assert.equal(extractReferrerHost("https://127.0.0.1:3000/page"), null);
  assert.equal(extractReferrerHost("http://localhost:3000/page"), null);
  assert.equal(extractReferrerHost("android-app://com.example.app"), null);
});

test("coarse browser family and bot detection", () => {
  const chrome =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
  const edge = `${chrome} Edg/120.0`;
  const safari =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0";
  assert.equal(coarseUserAgentFamily(chrome), "Chrome");
  assert.equal(coarseUserAgentFamily(edge), "Edge");
  assert.equal(coarseUserAgentFamily(safari), "Safari");
  assert.equal(coarseUserAgentFamily(firefox), "Firefox");
  assert.equal(coarseUserAgentFamily(""), null);
  assert.equal(coarseUserAgentFamily(null), null);

  assert.equal(isBotUserAgent(chrome), false);
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1"), true);
  assert.equal(isBotUserAgent("curl/8.0"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(coarseUserAgentFamily("Twitterbot/1.0"), "Bot / preview");

  assert.equal(normalizeCountryCode("gb"), "GB");
  assert.equal(normalizeCountryCode("GBR"), null);
  assert.equal(normalizeCountryCode(null), null);
});

test("results summary totals, rate and best post", () => {
  const links = [
    { id: "a", clickCount: 100, conversionCount: 5, status: "active" },
    { id: "b", clickCount: 40, conversionCount: 8, status: "active" },
    { id: "c", clickCount: 0, conversionCount: 0, status: "disabled" },
  ];
  const summary = summarizeResults(links);
  assert.equal(summary.clicks, 140);
  assert.equal(summary.conversions, 13);
  assert.equal(summary.activeLinks, 2);
  assert.equal(summary.disabledLinks, 1);
  assert.equal(summary.best?.id, "b");
  assert.match(formatConversionRate(summary.conversionRate), /9\.3%/);
  assert.equal(formatConversionRate(null), "—");
  assert.equal(summarizeResults([]).best, null);
  assert.equal(
    findBestTrackedLink([{ id: "x", clickCount: 0, conversionCount: 0 }]),
    null,
  );
  // Conversions win; clicks break a tie.
  assert.equal(
    findBestTrackedLink([
      { id: "a", clickCount: 10, conversionCount: 2 },
      { id: "b", clickCount: 30, conversionCount: 2 },
    ])?.id,
    "b",
  );
});

test("plain status helpers and summary derivation", () => {
  assert.equal(plainPostStatus("scheduled").label, "Planned");
  assert.match(plainPostStatus("scheduled").detail, /does not post directly/);
  assert.equal(plainTargetStatus("cancelled").label, "Cancelled");
  assert.equal(plainTrackedLinkStatus("disabled").label, "Off");
  assert.equal(
    plainTrackedLinkStatus("active", "2020-01-01T00:00:00Z").label,
    "Expired",
  );
  assert.equal(plainTrackedLinkStatus("active").label, "Working");

  assert.equal(canMarkTargetPosted("scheduled"), true);
  assert.equal(canMarkTargetPosted("posted"), false);
  assert.equal(canCancelTarget("draft"), true);
  assert.equal(canCancelTarget("posting"), false);

  assert.equal(derivePostSummaryStatus([]), "draft");
  assert.equal(
    derivePostSummaryStatus([{ status: "posted" }, { status: "cancelled" }]),
    "posted",
  );
  assert.equal(
    derivePostSummaryStatus([{ status: "posted" }, { status: "scheduled" }]),
    "scheduled",
  );
  assert.equal(
    derivePostSummaryStatus([{ status: "cancelled" }, { status: "cancelled" }]),
    "draft",
  );
  assert.equal(derivePostSummaryStatus([{ status: "failed" }]), "failed");
  // Partly posted, rest failed, no planned time: never "scheduled"
  // without a time, because the database forbids that summary.
  assert.equal(
    derivePostSummaryStatus([{ status: "posted" }, { status: "failed" }]),
    "draft",
  );
  assert.equal(
    derivePostSummaryStatus([
      { status: "posted", scheduledAt: "2026-12-28T18:00:00Z" },
      { status: "failed", scheduledAt: "2026-12-28T18:00:00Z" },
    ]),
    "scheduled",
  );
  assert.equal(derivePostSummaryStatus([{ status: "posting" }]), "posting");
  assert.equal(
    derivePostSummaryStatus([{ status: "draft", scheduledAt: "2026-12-28T18:00:00Z" }]),
    "scheduled",
  );

  assert.equal(storyDayIsPosted([{ status: "posted" }, { status: "cancelled" }]), true);
  assert.equal(storyDayIsPosted([{ status: "posted" }, { status: "draft" }]), false);
  assert.equal(storyDayIsPosted([{ status: "cancelled" }]), false);
});

test("missing engagement table errors are recognised for setup-needed", () => {
  assert.equal(
    isMissingEngagementTableError({
      code: "PGRST205",
      message: "Could not find the table 'public.tracked_links' in the schema cache",
    }),
    true,
  );
  assert.equal(
    isMissingEngagementTableError({
      code: "42P01",
      message: 'relation "public.post_targets" does not exist',
    }),
    true,
  );
  assert.equal(
    isMissingEngagementTableError({
      code: "42703",
      message: "column scheduled_posts.tracked_link_id does not exist",
    }),
    true,
  );
  assert.equal(
    isMissingEngagementTableError({ code: "42501", message: "permission denied" }),
    false,
  );
  assert.equal(isMissingEngagementTableError(null), false);
});
