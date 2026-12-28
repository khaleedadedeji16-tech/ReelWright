import type { NextConfig } from "next";

/**
 * Safety headers sent with every page.
 *
 * Deliberately conservative: no script/style Content-Security-Policy yet,
 * because Next.js, Supabase, Vercel preview tools and future payment or
 * video embeds each need their own allowances. A wrong strict policy
 * would break sign-in. The small policy below only stops other sites
 * framing ReelWright, stops a page changing where its relative links
 * point, and stops plugin content. Add the rest of CSP later, in
 * report-only mode first, once the real embed and payment providers
 * are known.
 */
const securityHeaders = [
  // Browsers must use the content type the server sent, never guess.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites learn only that a visitor came from ReelWright, never
  // the full page address (auth links carry one-time codes in theirs).
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Only ReelWright itself may show ReelWright inside a frame. If a
  // public embed feature is built later, loosen this for that path only.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  },
  // Keep this site's browsing context separate, while still allowing
  // sign-in popups from providers such as Google.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Features the app does not use. Camera and microphone are left alone
  // because creators may record with them later.
  {
    key: "Permissions-Policy",
    value: "geolocation=(), browsing-topics=()",
  },
  // HTTPS only for two years. No preload: that is a one-way choice for
  // a final custom domain, not for a vercel.app address.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
