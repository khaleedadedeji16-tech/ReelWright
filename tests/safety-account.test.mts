import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAccountTimeZone,
  validateDisplayName,
} from "../lib/account/validation.ts";
import {
  accountCanUsePlatform,
  checkFanvueAdultLock,
  fanvuePostNeedsAdultLock,
  parseAccountAdminAction,
  parseIdCheckStatus,
  parseReportCategory,
  planAccountAction,
  validateAccountReason,
  validateFanvueTargets,
  validateReportDetails,
} from "../lib/safety/validation.ts";

test("blocked and closed accounts cannot use the platform; warned can", () => {
  assert.equal(accountCanUsePlatform({ accountStatus: "active" }).ok, true);
  assert.equal(accountCanUsePlatform({ accountStatus: "warned" }).ok, true);
  // Unknown status (before migration 0011) never locks everybody out.
  assert.equal(accountCanUsePlatform({ accountStatus: null }).ok, true);
  assert.equal(accountCanUsePlatform({ accountStatus: undefined }).ok, true);

  const blocked = accountCanUsePlatform({ accountStatus: "blocked" });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.match(blocked.message, /Settings and Help/);
  const closed = accountCanUsePlatform({ accountStatus: "closed" });
  assert.equal(closed.ok, false);
  if (!closed.ok) assert.match(closed.message, /closed/);

  // Admins are never locked out by an account status.
  assert.equal(
    accountCanUsePlatform({ accountStatus: "blocked", isAdmin: true }).ok,
    true,
  );
  assert.equal(
    accountCanUsePlatform({ accountStatus: "closed", isAdmin: true }).ok,
    true,
  );
});

test("Fanvue adult lock needs declaration, passed age check and approved persona", () => {
  assert.deepEqual(
    checkFanvueAdultLock({
      ageConfirmed: true,
      idCheckStatus: "passed",
      personaApprovalStatus: "approved",
    }),
    { ok: true, missing: [] },
  );

  const none = checkFanvueAdultLock({
    ageConfirmed: false,
    idCheckStatus: "not_started",
    personaApprovalStatus: "pending",
  });
  assert.equal(none.ok, false);
  if (!none.ok) {
    assert.equal(none.missing.length, 3);
    assert.match(none.message, /Public promo planning still works/);
  }

  // A self-declaration alone is not an ID check.
  const declaredOnly = checkFanvueAdultLock({
    ageConfirmed: true,
    idCheckStatus: "pending",
    personaApprovalStatus: "approved",
  });
  assert.equal(declaredOnly.ok, false);
  if (!declaredOnly.ok) assert.deepEqual(declaredOnly.missing, ["pass the age check"]);

  const rejected = checkFanvueAdultLock({
    ageConfirmed: true,
    idCheckStatus: "passed",
    personaApprovalStatus: "rejected",
  });
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.deepEqual(rejected.missing, ["get your persona approved"]);
  }
});

test("only Fanvue-only posts need the adult lock; promo stays open", () => {
  assert.equal(fanvuePostNeedsAdultLock("fanvue", ["instagram"], "promo"), false);
  assert.equal(fanvuePostNeedsAdultLock("fanvue", ["fanvue"], "fanvue_only"), true);
  assert.equal(fanvuePostNeedsAdultLock("fanvue", ["fanvue"]), true);
  assert.equal(fanvuePostNeedsAdultLock("author", ["instagram"], "standard"), false);
  assert.equal(fanvuePostNeedsAdultLock("creator", ["tiktok"], "standard"), false);
});

test("promo and Fanvue-only targets never mix", () => {
  assert.equal(validateFanvueTargets("fanvue", ["instagram"], "promo"), undefined);
  assert.equal(validateFanvueTargets("fanvue", ["fanvue"], "fanvue_only"), undefined);
  assert.match(
    validateFanvueTargets("fanvue", ["instagram", "fanvue"], "promo") ?? "",
    /cannot include Fanvue/,
  );
  assert.match(
    validateFanvueTargets("fanvue", ["fanvue", "tiktok"], "fanvue_only") ?? "",
    /only go to Fanvue/,
  );
  assert.match(
    validateFanvueTargets("author", ["fanvue"], "standard") ?? "",
    /only for Fanvue creators/,
  );
});

test("report categories and details are validated", () => {
  assert.equal(parseReportCategory("underage"), "underage");
  assert.equal(parseReportCategory("nonsense"), null);
  assert.equal(parseReportCategory(42), null);
  assert.match(validateReportDetails("  ") ?? "", /what is wrong/);
  assert.equal(validateReportDetails("This post worries me."), undefined);
  assert.match(validateReportDetails("x".repeat(5001)) ?? "", /5000/);
});

test("admin account actions follow safe transitions", () => {
  assert.deepEqual(
    planAccountAction({ currentStatus: "active", action: "warn", targetIsAdmin: false }),
    { ok: true, nextStatus: "warned", countWarning: true, clearBlockFields: false },
  );
  assert.deepEqual(
    planAccountAction({ currentStatus: "warned", action: "block", targetIsAdmin: false }),
    { ok: true, nextStatus: "blocked", countWarning: false, clearBlockFields: false },
  );
  assert.deepEqual(
    planAccountAction({ currentStatus: "blocked", action: "reactivate", targetIsAdmin: false }),
    { ok: true, nextStatus: "active", countWarning: false, clearBlockFields: true },
  );
  assert.equal(
    planAccountAction({ currentStatus: "blocked", action: "warn", targetIsAdmin: false }).ok,
    false,
  );
  assert.equal(
    planAccountAction({ currentStatus: "active", action: "reactivate", targetIsAdmin: false }).ok,
    false,
  );
  assert.equal(
    planAccountAction({ currentStatus: "closed", action: "block", targetIsAdmin: false }).ok,
    false,
  );
  // Admins can never be warned, blocked or closed here.
  for (const action of ["warn", "block", "close"] as const) {
    assert.equal(
      planAccountAction({ currentStatus: "active", action, targetIsAdmin: true }).ok,
      false,
      action,
    );
  }
  assert.equal(parseAccountAdminAction("block"), "block");
  assert.equal(parseAccountAdminAction("delete"), null);
  assert.equal(parseIdCheckStatus("passed"), "passed");
  assert.equal(parseIdCheckStatus("approved"), null);
});

test("block and close need a plain reason the user can see", () => {
  assert.match(validateAccountReason("", "block") ?? "", /reason/);
  assert.match(validateAccountReason("  ", "close") ?? "", /reason/);
  assert.equal(validateAccountReason("", "warn"), undefined);
  assert.equal(validateAccountReason("Repeated spam", "block"), undefined);
  assert.match(validateAccountReason("x".repeat(1001), "block") ?? "", /1000/);
});

test("account settings name and time zone validation", () => {
  assert.equal(validateDisplayName("Ada"), undefined);
  assert.match(validateDisplayName("  ") ?? "", /name/);
  assert.match(validateDisplayName("x".repeat(101)) ?? "", /100/);
  assert.equal(parseAccountTimeZone("Europe/London"), "Europe/London");
  assert.equal(parseAccountTimeZone("UTC"), "UTC");
  assert.equal(parseAccountTimeZone("Not/AZone"), null);
  assert.equal(parseAccountTimeZone(""), null);
  assert.equal(parseAccountTimeZone(42), null);
});
