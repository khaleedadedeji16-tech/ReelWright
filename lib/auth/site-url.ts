/**
 * The one address auth links should point at.
 *
 * Email confirmation, password reset and Google sign-in links must never
 * be built from request headers: a crafted request could otherwise make
 * Supabase email a link to somebody else's site. The address comes from
 * configuration instead, in this order:
 *
 * 1. NEXT_PUBLIC_SITE_URL, when set to a valid site address.
 * 2. On Vercel production, the live site address.
 * 3. On a Vercel preview, that preview's own address (VERCEL_BRANCH_URL,
 *    then VERCEL_URL), so test links stay on the test site.
 * 4. Local development: http://localhost:3000 (or $PORT).
 */

export type SiteUrlEnv = {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_ENV?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_URL?: string;
  PORT?: string;
};

const PRODUCTION_ORIGIN = "https://reel-wright.vercel.app";
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Turns a configured value into a bare origin, or null when it is not a
 * safe site address. Only https is accepted, except plain http on this
 * computer for local development. Any path, query or sign-in details in
 * the value are dropped or rejected, never carried into auth links.
 */
function configuredOrigin(value: string | undefined): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const isLocal = LOCAL_HOSTNAMES.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    return null;
  }
  return url.origin;
}

/** A Vercel system address (a bare host name) as an https origin. */
function vercelOrigin(host: string | undefined): string | null {
  if (!host) return null;
  const trimmed = host.trim().toLowerCase();
  // Host names only: letters, numbers, dots and dashes. Anything else
  // (a path, a port, sign-in details) is not a Vercel system address.
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(trimmed)) {
    return null;
  }
  return `https://${trimmed}`;
}

function localOrigin(port: string | undefined): string {
  const parsed = Number(port);
  const safePort =
    Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : 3000;
  return `http://localhost:${safePort}`;
}

export function resolveSiteOrigin(env: SiteUrlEnv): string {
  const configured = configuredOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (configured) return configured;

  if (env.VERCEL_ENV === "production") return PRODUCTION_ORIGIN;

  const preview =
    vercelOrigin(env.VERCEL_BRANCH_URL) ?? vercelOrigin(env.VERCEL_URL);
  if (preview) return preview;

  return localOrigin(env.PORT);
}

/** The site origin for auth links. Server code only reads the settings. */
export function getSiteOrigin(): string {
  return resolveSiteOrigin({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
    VERCEL_URL: process.env.VERCEL_URL,
    PORT: process.env.PORT,
  });
}
