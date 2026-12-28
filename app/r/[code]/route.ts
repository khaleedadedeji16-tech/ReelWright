import {
  coarseUserAgentFamily,
  extractReferrerHost,
  isBotUserAgent,
  isValidTrackedCode,
  normalizeCountryCode,
  parseSafeDestinationUrl,
} from "@/lib/engagement/validation";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";

/**
 * Public tracked-link redirect: /r/<code>
 *
 * Looks the code up with the admin client (visitors are signed out, and
 * link_clicks/tracked_links are server-recorded), counts the tap, then
 * sends the visitor to the stored destination only — never to an
 * address taken from the request. Only the referring host, a coarse
 * browser family, an optional country code and a bot flag are stored.
 * No IP address is read or kept.
 */

function plainResponse(status: number, heading: string, detail: string): Response {
  const body = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} — ReelWright</title></head>
<body style="font-family: system-ui, sans-serif; margin: 3rem auto; max-width: 32rem; padding: 0 1rem; line-height: 1.5;">
<h1 style="font-size: 1.25rem;">${heading}</h1>
<p>${detail}</p>
</body>
</html>`;
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function logRedirectError(label: string, error: unknown) {
  const detail =
    error && typeof error === "object"
      ? {
          code: "code" in error ? String(error.code) : undefined,
          message: "message" in error ? String(error.message) : "Unknown database error",
        }
      : { message: String(error) };
  console.error(`[tracked link] ${label} failed`, detail);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<Response> {
  const { code } = await context.params;
  if (!isValidTrackedCode(code)) {
    return plainResponse(
      404,
      "This link was not found",
      "Check the link and try again, or ask the person who shared it for a fresh one.",
    );
  }

  if (!hasSupabaseEnv() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return plainResponse(
      503,
      "This link is not ready yet",
      "ReelWright is still being set up. Please try again later.",
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    logRedirectError("create admin client", error);
    return plainResponse(
      503,
      "This link is not ready yet",
      "ReelWright is still being set up. Please try again later.",
    );
  }

  const { data: link, error } = await admin
    .from("tracked_links")
    .select("id, user_id, code, destination_url, status, expires_at")
    .eq("code", code)
    .maybeSingle();
  if (error) {
    logRedirectError("look up tracked link", error);
    return plainResponse(
      503,
      "This link could not be opened",
      "Something went wrong on our side. Please try again in a minute.",
    );
  }
  if (!link) {
    return plainResponse(
      404,
      "This link was not found",
      "Check the link and try again, or ask the person who shared it for a fresh one.",
    );
  }
  if (
    link.status !== "active" ||
    (link.expires_at && new Date(link.expires_at).getTime() <= Date.now())
  ) {
    return plainResponse(
      410,
      "This link is no longer working",
      "The person who shared it has turned it off, or it has run out of time.",
    );
  }

  // Destination safety first: only a stored, full public web address is
  // ever redirected to, with no sign-in details inside it.
  const destination = parseSafeDestinationUrl(link.destination_url);
  if (!destination) {
    logRedirectError("stored destination is not safe", {
      message: `tracked link ${link.id} has an unsafe destination`,
    });
    return plainResponse(
      410,
      "This link is no longer working",
      "The person who shared it needs to check where it points.",
    );
  }

  const userAgent = request.headers.get("user-agent");
  const { error: clickError } = await admin.from("link_clicks").insert({
    tracked_link_id: link.id,
    user_id: link.user_id,
    kind: "click",
    clicked_at: new Date().toISOString(),
    referrer_host: extractReferrerHost(
      request.headers.get("referer") ?? request.headers.get("referrer"),
    ),
    user_agent_family: coarseUserAgentFamily(userAgent),
    country_code: normalizeCountryCode(request.headers.get("x-vercel-ip-country")),
    is_bot: isBotUserAgent(userAgent),
    conversion_value: null,
    conversion_currency: null,
  });
  if (clickError) {
    // Counting must never block the visitor: log and still redirect.
    logRedirectError("record click", clickError);
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: destination.href,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
