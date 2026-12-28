import assert from "node:assert/strict";
import test from "node:test";
import { resolveAccess } from "../lib/auth/access.ts";
import { safeInternalPath } from "../lib/auth/safe-path.ts";
import { resolveSiteOrigin } from "../lib/auth/site-url.ts";
import nextConfig from "../next.config.ts";

test("configured site URL wins and is reduced to its origin", () => {
  assert.equal(
    resolveSiteOrigin({
      NEXT_PUBLIC_SITE_URL: "https://reel-wright.vercel.app/some/page?x=1",
      VERCEL_ENV: "preview",
      VERCEL_BRANCH_URL: "preview.example.vercel.app",
    }),
    "https://reel-wright.vercel.app",
  );
});

test("unsafe configured site URLs are ignored", () => {
  for (const value of [
    "http://evil.example",
    "https://user:pass@evil.example",
    "not a url",
    "//evil.example",
  ]) {
    assert.equal(
      resolveSiteOrigin({ NEXT_PUBLIC_SITE_URL: value }),
      "http://localhost:3000",
      value,
    );
  }
});

test("local http site URL is allowed for development", () => {
  assert.equal(
    resolveSiteOrigin({ NEXT_PUBLIC_SITE_URL: "http://localhost:3001/" }),
    "http://localhost:3001",
  );
});

test("production falls back to the live site, preview to its own address", () => {
  assert.equal(
    resolveSiteOrigin({ VERCEL_ENV: "production" }),
    "https://reel-wright.vercel.app",
  );
  assert.equal(
    resolveSiteOrigin({
      VERCEL_ENV: "preview",
      VERCEL_BRANCH_URL: "reel-wright-git-test.example.vercel.app",
      VERCEL_URL: "reel-wright-abc123.example.vercel.app",
    }),
    "https://reel-wright-git-test.example.vercel.app",
  );
  assert.equal(
    resolveSiteOrigin({
      VERCEL_ENV: "preview",
      VERCEL_BRANCH_URL: "evil.example/path",
      VERCEL_URL: "reel-wright-abc123.example.vercel.app",
    }),
    "https://reel-wright-abc123.example.vercel.app",
  );
});

test("local fallback uses a valid port only", () => {
  assert.equal(resolveSiteOrigin({ PORT: "4000" }), "http://localhost:4000");
  assert.equal(resolveSiteOrigin({ PORT: "99999" }), "http://localhost:3000");
  assert.equal(resolveSiteOrigin({}), "http://localhost:3000");
});

test("safeInternalPath only accepts paths inside this site", () => {
  assert.equal(safeInternalPath("/author?tab=books"), "/author?tab=books");
  for (const value of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/author\nSet-Cookie: x",
    "",
    null,
    42,
  ]) {
    assert.equal(safeInternalPath(value), null, String(value));
  }
});

test("access rules keep guests, roles and admins in their areas", () => {
  assert.deepEqual(resolveAccess("/author", null), {
    type: "redirect",
    to: "/login?next=%2Fauthor",
  });
  assert.deepEqual(resolveAccess("/author", { role: null, isAdmin: false }), {
    type: "redirect",
    to: "/onboarding",
  });
  assert.deepEqual(resolveAccess("/creator", { role: "author", isAdmin: false }), {
    type: "redirect",
    to: "/author",
  });
  assert.deepEqual(resolveAccess("/admin", { role: "author", isAdmin: false }), {
    type: "not-found",
  });
  assert.deepEqual(resolveAccess("/admin", { role: "author", isAdmin: true }), {
    type: "allow",
  });
  assert.deepEqual(resolveAccess("/reset-password", { role: null, isAdmin: false }), {
    type: "allow",
  });
  // The temporary security-check route was removed in Step 5; access rules
  // no longer special-case it, so Next.js returns its normal not-found page.
  assert.deepEqual(resolveAccess("/security-check", null), { type: "allow" });
});

test("security headers are present without a strict script policy", async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  const rules = await nextConfig.headers?.();
  assert.ok(rules);
  const all = rules.flatMap((rule) => rule.headers);
  const byKey = new Map(all.map((header) => [header.key, header.value]));
  assert.equal(byKey.get("X-Content-Type-Options"), "nosniff");
  assert.equal(
    byKey.get("Referrer-Policy"),
    "strict-origin-when-cross-origin",
  );
  assert.equal(byKey.get("X-Frame-Options"), "SAMEORIGIN");
  assert.match(byKey.get("Content-Security-Policy") ?? "", /frame-ancestors 'self'/);
  assert.doesNotMatch(byKey.get("Content-Security-Policy") ?? "", /script-src/);
  assert.match(
    byKey.get("Strict-Transport-Security") ?? "",
    /max-age=63072000/,
  );
});
