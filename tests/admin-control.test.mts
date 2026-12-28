import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelJob,
  canRetryJob,
  classifyLoadError,
  cleanSearchText,
  humanizeCode,
  isMissingTableError,
  maskId,
  parseHelpPriority,
  parseHelpTicketStatus,
  parseIdeaStatus,
  parseSafetyDecision,
  parseSafetyReportStatus,
  plainErrorLabel,
  plainSafetyReasonLabel,
  planJobRetry,
  safeAuditMetadata,
  shortId,
  validateAdminText,
  validateSafetyDecision,
} from "../lib/admin/control-validation.ts";
import { adminActiveHref, adminNavLinks } from "../components/dashboard/admin-nav.ts";

test("admin nav covers every control-room section and marks the current page", () => {
  const hrefs = adminNavLinks("/admin/jobs").map((link) => link.href);
  assert.deepEqual(hrefs, [
    "/admin",
    "/admin/users",
    "/admin/jobs",
    "/admin/power",
    "/admin/safety",
    "/admin/help",
    "/admin/ideas",
    "/admin/recipes",
    "/admin/money",
    "/admin/settings",
    "/admin/demo/author",
    "/admin/demo/creator",
    "/admin/demo/fanvue",
    "/admin/styleguide",
  ]);
  const active = adminNavLinks("/admin/jobs").filter((link) => link.active);
  assert.deepEqual(active.map((link) => link.href), ["/admin/jobs"]);
  // A help ticket page counts as Help.
  const ticketActive = adminNavLinks("/admin/help/abc").filter((link) => link.active);
  assert.deepEqual(ticketActive.map((link) => link.href), ["/admin/help"]);
  assert.equal(adminActiveHref("/admin/help/abc"), "/admin/help");
  assert.equal(adminActiveHref("/admin/users"), "/admin/users");
  assert.equal(adminNavLinks().some((link) => link.active), false);
});

test("status parsers only accept database enum values", () => {
  assert.equal(parseSafetyReportStatus("reviewing"), "reviewing");
  assert.equal(parseSafetyReportStatus("deleted"), null);
  assert.equal(parseSafetyReportStatus(42), null);
  assert.equal(parseSafetyDecision("close_account"), "close_account");
  assert.equal(parseSafetyDecision(""), null);
  assert.equal(parseSafetyDecision("ban"), null);
  assert.equal(parseHelpTicketStatus("waiting_user"), "waiting_user");
  assert.equal(parseHelpTicketStatus("open; drop"), null);
  assert.equal(parseHelpPriority("high"), "high");
  assert.equal(parseHelpPriority("urgent"), null);
  assert.equal(parseIdeaStatus("building"), "building");
  assert.equal(parseIdeaStatus("maybe"), null);
});

test("plain error labels explain known codes and humanise new ones", () => {
  assert.match(plainErrorLabel("runpod_unauthorized") ?? "", /RunPod said no/);
  assert.match(plainErrorLabel("helper_failed") ?? "", /PC Helper/);
  assert.equal(plainErrorLabel("some_new_code"), "Some New Code");
  assert.equal(plainErrorLabel(null), null);
  assert.equal(plainErrorLabel(""), null);
  assert.equal(plainSafetyReasonLabel("underage"), "Possible underage person");
  assert.equal(plainSafetyReasonLabel("weird_reason"), "Weird Reason");
  assert.equal(plainSafetyReasonLabel(null), "No reason given");
  assert.equal(humanizeCode("waiting_admin"), "Waiting Admin");
  assert.equal(humanizeCode(undefined), "Not set");
});

test("maskId never returns the full value", () => {
  assert.equal(maskId("endpoint-123456"), "endp…56");
  assert.equal(maskId("short"), "••••");
  assert.equal(maskId("12345678"), "••••");
  assert.equal(maskId(""), null);
  assert.equal(maskId(null), null);
  assert.equal(maskId("  abcdefghij  "), "abcd…ij");
  assert.equal(shortId("12345678-90ab-cdef"), "12345678");
  assert.equal(shortId(null), "—");
});

test("missing table errors are setup, other errors are failures", () => {
  assert.equal(isMissingTableError({ code: "42P01", message: "relation does not exist" }), true);
  assert.equal(isMissingTableError({ code: "PGRST205", message: "schema cache" }), true);
  assert.equal(isMissingTableError({ code: "42703", message: "column does not exist" }), true);
  assert.equal(
    isMissingTableError({ message: "Could not find the 'last_error_code' column" }),
    true,
  );
  assert.equal(isMissingTableError({ code: "42501", message: "permission denied" }), false);
  assert.equal(isMissingTableError(null), false);
  assert.equal(isMissingTableError("boom"), false);
  assert.equal(classifyLoadError({ code: "42P01" }), "setupNeeded");
  assert.equal(classifyLoadError(new Error("network")), "failed");
});

test("search text cannot break out of an ilike filter", () => {
  assert.equal(cleanSearchText("Ada Lovelace"), "Ada Lovelace");
  assert.equal(cleanSearchText("a%,b_(c)\\d\"e"), "a b c d e");
  assert.equal(cleanSearchText("  spaced   out  "), "spaced out");
  assert.equal(cleanSearchText(undefined), "");
  assert.equal(cleanSearchText("x".repeat(200)).length, 80);
});

test("admin text validation enforces required and length", () => {
  assert.match(validateAdminText("", "Reply", { required: true, max: 10 }) ?? "", /needed/);
  assert.match(validateAdminText("12345678901", "Reply", { max: 10 }) ?? "", /10 characters/);
  assert.equal(validateAdminText("ok", "Reply", { required: true, max: 10 }), undefined);
  assert.equal(validateAdminText("", "Note", { max: 10 }), undefined);
});

test("safety status and decision must agree", () => {
  assert.equal(validateSafetyDecision("open", null), undefined);
  assert.match(validateSafetyDecision("open", "block") ?? "", /still open/);
  assert.equal(validateSafetyDecision("allowed", "allow"), undefined);
  assert.equal(validateSafetyDecision("allowed", "no_action"), undefined);
  assert.match(validateSafetyDecision("allowed", "block") ?? "", /Allowed|allowed/);
  assert.equal(validateSafetyDecision("blocked", "close_account"), undefined);
  assert.match(validateSafetyDecision("blocked", null) ?? "", /blocked/);
  assert.equal(validateSafetyDecision("warned", "warn"), undefined);
  assert.match(validateSafetyDecision("warned", "allow") ?? "", /Warn/);
  assert.equal(validateSafetyDecision("closed", null), undefined);
});

test("job retry keeps attempts unless the admin explicitly resets them", () => {
  assert.equal(canRetryJob("failed"), true);
  assert.equal(canRetryJob("cancelled"), true);
  assert.equal(canRetryJob("running"), false);
  assert.equal(canCancelJob("queued"), true);
  assert.equal(canCancelJob("running"), true);
  assert.equal(canCancelJob("succeeded"), false);

  assert.deepEqual(
    planJobRetry({ status: "failed", attemptCount: 1, maxAttempts: 3 }, false),
    { allowed: true, attemptCount: 1, resetAttempts: false },
  );
  const exhausted = planJobRetry({ status: "failed", attemptCount: 3, maxAttempts: 3 }, false);
  assert.equal(exhausted.allowed, false);
  assert.deepEqual(
    planJobRetry({ status: "failed", attemptCount: 3, maxAttempts: 3 }, true),
    { allowed: true, attemptCount: 0, resetAttempts: true },
  );
  assert.deepEqual(
    planJobRetry({ status: "cancelled", attemptCount: 0, maxAttempts: 3 }, false),
    { allowed: true, attemptCount: 0, resetAttempts: false },
  );
  assert.equal(
    planJobRetry({ status: "succeeded", attemptCount: 1, maxAttempts: 3 }, true).allowed,
    false,
  );
});

test("audit metadata drops secret-looking keys and non-primitive values", () => {
  assert.deepEqual(
    safeAuditMetadata({
      status: "blocked",
      attemptCount: 2,
      resetAttempts: true,
      decision: null,
      apiKey: "should-not-stored",
      runpod_token: "nope",
      endpoint_id: "hidden",
      nested: { a: 1 },
      list: ["x"],
      long: "y".repeat(500),
    }),
    {
      status: "blocked",
      attemptCount: 2,
      resetAttempts: true,
      decision: null,
      long: "y".repeat(200),
    },
  );
  assert.deepEqual(safeAuditMetadata(null), {});
  assert.deepEqual(safeAuditMetadata(undefined), {});
});
