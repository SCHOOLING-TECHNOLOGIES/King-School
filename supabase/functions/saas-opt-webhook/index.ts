import { parseOptAmountMinor, sha256Hex, verifyOptGatewaySignature } from "../_shared/optgateway.ts";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function supabaseConfig() {
  const url = Deno.env.get("SUPABASE_URL");
  const secret = (() => {
    try {
      const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "") as Record<string, unknown>;
      return typeof parsed.default === "string" ? parsed.default : null;
    } catch { return null; }
  })();
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = secret ?? legacy ?? null;
  if (!url || !key) return null;
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return { url, headers };
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function readJson(response: Response): Promise<any> {
  try { return await response.json(); } catch { return null; }
}

const ACCEPTED_EVENTS = new Set([
  "checkout.session.completed",
  "payment.succeeded",
  "payment.failed",
  "payment.expired",
  "payment.cancelled",
  "payment.review_required",
  "payment.refunded",
  "checkout.session.expired",
  "checkout.session.cancelled",
]);

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const secret = Deno.env.get("OPTGATEWAY_WEBHOOK_SECRET") ?? "";
  if (!secret.startsWith("whsec_")) return reply({ error: "webhook_not_configured" }, 503);

  let rawBody: string;
  let event: any;
  try {
    rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 262144) {
      return reply({ error: "request_too_large" }, 413);
    }

    const signature = request.headers.get("OPTGateway-Signature");
    const valid = await verifyOptGatewaySignature(rawBody, signature, secret);
    if (!valid) return reply({ error: "invalid_signature" }, 400);

    event = JSON.parse(rawBody);
  } catch {
    return reply({ error: "invalid_webhook_request" }, 400);
  }

  if (!event || typeof event.id !== "string" || typeof event.type !== "string" ||
      !event.data || typeof event.data !== "object") {
    return reply({ error: "invalid_event" }, 400);
  }

  // Ignore signed event types unrelated to SaaS checkout. Only known events
  // can change a pending intent or create a subscription.
  if (!ACCEPTED_EVENTS.has(event.type)) return reply({ accepted: true, ignored: true }, 200);

  const reference = event.data.reference;
  const amountMinor = parseOptAmountMinor(event.data.amount);
  const currency = event.data.currency;
  if (typeof reference !== "string" || !reference.startsWith("KS-") ||
      amountMinor === null || currency !== "USD") {
    return reply({ error: "invalid_checkout_event_data" }, 400);
  }

  const sessionId = event.type === "checkout.session.completed"
    ? (typeof event.data.id === "string" ? event.data.id : null)
    : null;
  if (event.type === "checkout.session.completed" && !sessionId) {
    return reply({ error: "missing_checkout_session_id" }, 400);
  }

  const config = supabaseConfig();
  if (!config) return reply({ error: "server_configuration_error" }, 503);

  const feesPaidBy = Deno.env.get("OPTGATEWAY_FEES_PAID_BY");
  const eventFeesPaidBy = event.data.fees_paid_by;
  const isPaymentSuccess = event.type === "checkout.session.completed" || event.type === "payment.succeeded";
  const feeModeConfirmed = feesPaidBy === "customer" &&
      (eventFeesPaidBy === undefined || eventFeesPaidBy === "customer");
  // A verified refund remains a refund event and is recorded for manual billing review.
  // It does not automatically cancel the subscription or block access to school data.
  const effectiveEventType = isPaymentSuccess && !feeModeConfirmed
    ? "payment.review_required"
    : event.type;

  const payloadHash = await sha256Hex(rawBody);
  let resultResponse: Response;
  try {
    resultResponse = await fetch(`${config.url}/rest/v1/rpc/ks3_process_opt_checkout_webhook`, {
      method: "POST",
      headers: config.headers,
      body: JSON.stringify({
        p_event_id: event.id,
        p_payload_hash: payloadHash,
        p_event_type: effectiveEventType,
        p_reference: reference,
        p_amount_minor: amountMinor,
        p_currency: currency,
        p_session_id: sessionId,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Transient DB/network errors must be retried by OPTGateway; do not return 4xx.
    return reply({ error: "webhook_backend_unavailable" }, 503);
  }

  const result = await readJson(resultResponse);
  if (!resultResponse.ok) return reply({ error: "webhook_processing_failed" }, 503);
  return reply({ accepted: result?.accepted !== false, result }, 200);
});
