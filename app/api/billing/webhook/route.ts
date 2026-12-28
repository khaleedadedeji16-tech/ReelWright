import {
  BILLING_SIGNATURE_HEADER,
  safeEventType,
  verifyWebhookSignature,
  WEBHOOK_MAX_BODY_BYTES,
} from "@/lib/money/webhook";

// Billing webhook skeleton (POST only; other methods get Next's 405).
//
// No payment provider is connected yet, so this route deliberately does
// NOT apply events: it checks the generic ReelWright signature
// (x-reelwright-signature: t=<unix seconds>,v1=<HMAC-SHA256 hex of
// "<t>.<raw body>", see lib/money/webhook.ts), then answers
// 202 "accepted-not-applied". It never logs the body, the signature or
// the secret — only the safe event-type label.
//
// TODO(provider adapter): when a provider is chosen, verify THAT
// provider's real signature scheme, map its events onto
// subscriptions/payments/refunds with idempotency (provider ids are
// already unique-indexed in migration 0009), and only then apply them.
// Until that adapter exists and is tested, nothing here may change a
// subscription or a payment.

function json(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const secret = process.env.REELWRIGHT_BILLING_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return json(
      {
        ok: false,
        error: {
          code: "billing_setup_needed",
          message:
            "Billing webhooks are not set up yet. The owner needs to set REELWRIGHT_BILLING_WEBHOOK_SECRET on the server.",
        },
      },
      503,
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > WEBHOOK_MAX_BODY_BYTES) {
    return json(
      { ok: false, error: { code: "body_too_large", message: "Webhook body is too large." } },
      413,
    );
  }
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > WEBHOOK_MAX_BODY_BYTES) {
    return json(
      { ok: false, error: { code: "body_too_large", message: "Webhook body is too large." } },
      413,
    );
  }

  const verified = verifyWebhookSignature({
    secret,
    rawBody,
    signatureHeader: request.headers.get(BILLING_SIGNATURE_HEADER),
  });
  if (!verified.ok) {
    // One plain answer for every signature problem; the reason stays
    // server-side so the route cannot be used as a signature oracle.
    console.warn("[billing webhook] signature refused", { reason: verified.reason });
    return json(
      {
        ok: false,
        error: { code: "bad_signature", message: "Webhook signature check failed." },
      },
      401,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody || "{}") as unknown;
  } catch {
    return json(
      { ok: false, error: { code: "bad_json", message: "Webhook body must be JSON." } },
      400,
    );
  }

  const eventType = safeEventType(parsed);
  console.info("[billing webhook] accepted-not-applied", { eventType });
  return json(
    {
      ok: true,
      applied: false,
      status: "accepted-not-applied",
      eventType,
      message:
        "Signature accepted. No payment provider is connected yet, so this event was not applied to any subscription or payment.",
    },
    202,
  );
}
